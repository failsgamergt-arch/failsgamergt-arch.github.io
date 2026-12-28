#!/usr/bin/env node
// Apunta en que punto de cada pack (ZIP/RAR en OpenDrive) esta cada cancion, para que la web pueda bajar canciones sueltas
// leyendo solo ese trozo. Lee los enlaces (cifrados) con dpw-store y cada pack con peticiones Range (sin bajarlo entero).
// Escribe songs/<dia>.json + songs/index.json (pools por dias) y <dir>/songs.json (DJ NEV, 2TEAMDJS).
// Los indices NO llevan enlaces: solo nombre del pack y posiciones (sin el enlace cifrado no sirven para nada).
// Guarda lo ya leido en ~/.dpw/songs-cache.json (por FileId + tamaño): repetirlo solo lee los packs nuevos.
// Uso: node tools/build-songs.js [--months 2026-01,2026-02] [--no-packs] [--limit N] [--dry-run]
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const store = require('./dpw-store.js');
const DPW = require('../js/dpw-data.js');
const A = require('../js/dpw-archive.js');

const ROOT = path.join(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'songs');
const CACHE_FILE = path.join(os.homedir(), '.dpw', 'songs-cache.json');
const PACK_DIRS = { 'DJ NEV': 'djnev', '2TEAMDJS': '2teamdjs' };
const OD_RE = /^https:\/\/od\.lk\/d\/([A-Za-z0-9_-]{10,64})\/(.+)$/;
const CONCURRENCY = 8;
const MAX_READS = 6000;

const argv = process.argv.slice(2);
const opt = (n, d) => (argv.includes(n) ? argv[argv.indexOf(n) + 1] : d);
const DRY = argv.includes('--dry-run');
const MONTHS = opt('--months', null);
const LIMIT = Number(opt('--limit', 0)) || 0;
const NO_PACKS = argv.includes('--no-packs');

const CP437_80 = 'ÇüéâäàåçêëèïîìÄÅ';
const fixCp437 = s => s.replace(/╠([ÇüéâäàåçêëèïîìÄÅ])/g, (_, c) => String.fromCharCode(0x300 + CP437_80.indexOf(c)));
const looseKey = s => fixCp437(String(s)).normalize('NFD').replace(/\p{M}+/gu, '').toLowerCase().replace(/\.[a-z0-9]{2,4}$/, '').replace(/[^\p{L}\p{N}]+/gu, '');

function loadCache() {
  try { return JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8')); } catch (e) { return {}; }
}
function saveCache(cache) {
  const tmp = CACHE_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(cache));
  fs.renameSync(tmp, CACHE_FILE);
}

function rangeReader(fileId) {
  const url = DPW.directUrl('https://od.lk/d/' + fileId + '/x');
  const stats = { bytes: 0, reqs: 0, size: 0 };
  async function read(a, b) {
    // tope de seguridad: un pack normal necesita 1 lectura por cancion; si pasa de esto algo va mal (archivo dañado)
    if (stats.reqs >= MAX_READS) throw new Error('demasiadas lecturas (archivo dañado?)');
    for (let attempt = 1; ; attempt++) {
      try {
        const r = await fetch(url, { headers: { Range: 'bytes=' + a + '-' + b }, signal: AbortSignal.timeout(60000) });
        if (r.status !== 206) throw new Error('HTTP ' + r.status);
        stats.size = Number((r.headers.get('content-range') || '').split('/')[1]) || stats.size;
        const u8 = new Uint8Array(await r.arrayBuffer());
        stats.reqs++; stats.bytes += u8.length;
        return u8;
      } catch (e) {
        if (attempt >= 5) throw e;
        await new Promise(res => setTimeout(res, 1500 * attempt));
      }
    }
  }
  return { read, stats };
}

/** Lee la estructura de un pack. @returns {{kind, size, entries:[[name, k, a, b, c]]} | {error}} */
async function scanPack(fileId) {
  const { read, stats } = rangeReader(fileId);
  try {
    const head = await read(0, 15);
    const size = stats.size;
    const kind = A.detect(head);
    if (kind === 'zip') {
      const list = await A.listZip(read, size);
      const entries = list.filter(e => !(e.flags & 1) && (e.method === 0 || e.method === 8) && A.AUDIO_RE.test(e.name))
        .map(e => [e.name, A.ZIP, e.off, e.csize, e.method]);
      return { kind, size, entries, reqs: stats.reqs };
    }
    if (kind === 'rar5') {
      const list = await A.listRar(read, size);
      return { kind, size, entries: list.filter(e => A.AUDIO_RE.test(e.name)).map(e => [e.name, A.RAR, e.off, e.hlen, e.dlen]), reqs: stats.reqs };
    }
    return { error: kind ? kind + ' (no se puede)' : 'formato desconocido', size };
  } catch (e) {
    // fallos de conexion (corte de internet, OpenDrive caido): no se guardan como definitivos, se repiten la proxima vez
    const net = /fetch failed|ENOTFOUND|ECONNRESET|ETIMEDOUT|timeout|aborted|HTTP 5\d\d|HTTP 429|socket/i.test(String(e && (e.message + ' ' + (e.cause && e.cause.code))));
    return { error: e.message, size: stats.size, retry: net };
  }
}

/** Casa las canciones del pack con los nombres que enseña la web. @returns {Object<string, Array>} cancion -> [k, a, b, c] */
function matchEntries(entries, trackList) {
  const exact = new Set(trackList);
  const loose = new Map();
  trackList.forEach(t => { const k = looseKey(t); loose.set(k, loose.has(k) ? null : t); });
  const out = {};
  entries.forEach(([name, k, a, b, c]) => {
    const key = A.trackKey(name);
    const track = exact.has(key) ? key : loose.get(looseKey(key));
    if (track && !out[track]) out[track] = [k, a, b, c];
  });
  return out;
}

async function runPool(items, worker) {
  let i = 0;
  const runners = Array.from({ length: Math.min(CONCURRENCY, items.length) }, async () => {
    while (i < items.length) { const it = items[i++]; await worker(it); }
  });
  await Promise.all(runners);
}

function writeJson(file, obj) {
  if (DRY) return;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(obj));
}

async function main() {
  const { data } = await store.open();
  const cache = loadCache();
  const tracksByMonth = {};
  const tracksFor = (date, artist) => {
    const m = date.slice(0, 7);
    if (!(m in tracksByMonth)) {
      const f = path.join(ROOT, 'tracks', m + '.json');
      tracksByMonth[m] = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {};
    }
    return ((tracksByMonth[m] || {})[date] || {})[artist] || [];
  };

  // 1) que packs hay que mirar
  const jobs = [];
  const months = MONTHS ? new Set(MONTHS.split(',')) : null;
  Object.keys(data.days).sort().forEach(date => {
    if (months && !months.has(date.slice(0, 7))) return;
    Object.keys(data.days[date]).forEach(artist => data.days[date][artist].forEach(f => {
      const m = OD_RE.exec(f.url || '');
      if (m) jobs.push({ type: 'day', date, artist, name: f.name, fileId: m[1] });
    }));
  });
  if (!NO_PACKS) DPW.packsList(data).forEach(p => {
    const m = OD_RE.exec(p.url || '');
    if (m && PACK_DIRS[p.col]) jobs.push({ type: 'pack', col: p.col, id: p.id, name: p.name, fileId: m[1] });
  });
  const todo = jobs.filter(j => !cache[j.fileId] || cache[j.fileId].retry);
  const run = LIMIT ? todo.slice(0, LIMIT) : todo;
  console.log('packs: ' + jobs.length + ' | ya leidos: ' + (jobs.length - todo.length) + ' | a leer ahora: ' + run.length);

  // 2) leer los que faltan (se guarda la cache cada 50)
  let done = 0, reqs = 0;
  const t0 = Date.now();
  await runPool(run, async job => {
    const res = await scanPack(job.fileId);
    cache[job.fileId] = res.error ? { error: res.error, size: res.size, retry: !!res.retry } : { kind: res.kind, size: res.size, entries: res.entries };
    reqs += res.reqs || 0;
    if (++done % 50 === 0) {
      if (!DRY) saveCache(cache);
      console.log('  ' + done + '/' + run.length + ' (' + Math.round((Date.now() - t0) / 1000) + ' s, ' + reqs + ' peticiones)');
    }
  });
  if (!DRY) saveCache(cache);

  // 3) indices
  const days = {};
  const packIdx = {};
  const stats = { packs: 0, songs: 0, noMatch: 0, errors: [] };
  jobs.forEach(job => {
    const c = cache[job.fileId];
    if (!c) return;
    if (c.error) { stats.errors.push((job.date || job.col) + ' ' + job.name + ': ' + c.error + (c.retry ? ' (conexion: se repetira)' : '')); return; }
    stats.packs++;
    if (job.type === 'day') {
      const list = tracksFor(job.date, job.artist);
      const matched = matchEntries(c.entries, list);
      const day = days[job.date] = days[job.date] || {};
      const art = day[job.artist] = day[job.artist] || { p: [], t: {} };
      const pi = art.p.push(job.name) - 1;
      Object.keys(matched).forEach(t => { if (!art.t[t]) { art.t[t] = [pi].concat(matched[t]); stats.songs++; } });
      stats.noMatch += c.entries.length - Object.keys(matched).length;
    } else {
      const dir = PACK_DIRS[job.col];
      const cat = JSON.parse(fs.readFileSync(path.join(ROOT, dir, 'catalog.json'), 'utf8'));
      const list = ((cat.packs || {})[job.id] || {}).tracks || [];
      const matched = matchEntries(c.entries, list);
      const idx = packIdx[dir] = packIdx[dir] || {};
      idx[job.id] = { p: [job.name], t: Object.fromEntries(Object.keys(matched).map(t => [t, [0].concat(matched[t])])) };
      stats.songs += Object.keys(matched).length;
      stats.noMatch += c.entries.length - Object.keys(matched).length;
    }
  });

  // dias: se reescriben solo los de los meses mirados (o todos)
  const writtenDays = Object.keys(days).sort();
  writtenDays.forEach(d => writeJson(path.join(OUT_DIR, d + '.json'), days[d]));
  const existing = fs.existsSync(OUT_DIR) ? fs.readdirSync(OUT_DIR).filter(f => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).map(f => f.slice(0, 10)) : [];
  const allDays = [...new Set(existing.concat(writtenDays))].sort().reverse();
  writeJson(path.join(OUT_DIR, 'index.json'), { version: 1, days: allDays });
  Object.keys(packIdx).forEach(dir => writeJson(path.join(ROOT, dir, 'songs.json'), packIdx[dir]));

  console.log('packs con canciones sueltas: ' + stats.packs + ' | canciones: ' + stats.songs + ' | del pack sin cancion en la web: ' + stats.noMatch);
  console.log('dias escritos: ' + writtenDays.length + ' | colecciones: ' + Object.keys(packIdx).join(', '));
  if (stats.errors.length) {
    console.log('packs que NO se pueden (' + stats.errors.length + '):');
    stats.errors.slice(0, 40).forEach(e => console.log('  ' + e));
  }
  if (DRY) console.log('[dry-run] no se ha escrito nada');
}

main().catch(e => { console.error('ERROR', e.message); process.exit(1); });
