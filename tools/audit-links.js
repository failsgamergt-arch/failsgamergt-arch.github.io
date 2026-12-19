// Revision completa de lo publicado: cada pack (dias + packs sueltos) contra OpenDrive, tamaños, canciones,
// vistas previas y una prueba REAL de descarga publica (sin cuenta) de cada pack.
// Necesita los listados de OpenDrive de od_links.js:  node tools/audit-links.js <od_links.json> <od_previews.json> [--no-http] [--clips N]
'use strict';
const fs = require('fs');
const path = require('path');
const DPW = require('../js/dpw-data.js');
const store = require('./dpw-store.js');

const ROOT = path.join(__dirname, '..');
const args = process.argv.slice(2);
const [LINKS_FILE, CLIPS_FILE] = args.filter(a => !a.startsWith('--'));
const NO_HTTP = args.includes('--no-http');
const CLIP_SAMPLE = args.includes('--clips') ? Number(args[args.indexOf('--clips') + 1]) : 300;
const OD_RE = /^https:\/\/od\.lk\/d\/([A-Za-z0-9_-]+)\/(.+)$/;
const readJson = f => JSON.parse(fs.readFileSync(f, 'utf8'));

async function head(url) {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(DPW.directUrl(url), { headers: { Range: 'bytes=0-0' }, signal: AbortSignal.timeout(30000) });
      const total = Number(((r.headers.get('content-range') || '').split('/')[1]) || r.headers.get('content-length'));
      if (r.body) await r.body.cancel();
      if (r.status === 206 || r.status === 200) return { ok: true, total };
      if (i === 2) return { ok: false, why: 'HTTP ' + r.status };
    } catch (e) { if (i === 2) return { ok: false, why: e.message }; }
    await new Promise(r => setTimeout(r, 2000));
  }
}
async function pool(items, n, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; await fn(items[k], k); } }));
}

async function main() {
  if (!LINKS_FILE || !CLIPS_FILE) throw new Error('uso: node tools/audit-links.js <od_links.json> <od_previews.json>');
  const odByName = readJson(LINKS_FILE);                       // archivo en DjPoolWorld -> enlace od.lk
  const clipIds = new Set(Object.values(readJson(CLIPS_FILE)).map(u => (OD_RE.exec(u) || [])[1]).filter(Boolean));
  const sizes = readJson(path.join(ROOT, 'packs-size.json'));
  const { data } = await store.open();
  const visible = DPW.visibleView(data);
  const problems = {};
  const add = (kind, msg) => (problems[kind] = problems[kind] || []).push(msg);

  // 1) cada enlace publicado: archivo existe en OpenDrive y el enlace es el actual
  const entries = [];
  Object.keys(data.days).forEach(date => Object.keys(data.days[date]).forEach(artist => data.days[date][artist].forEach(f => entries.push({ where: date + ' ' + artist, name: f.name, url: f.url, hidden: DPW.isHidden(data, artist, date) }))));
  DPW.packsList(data).forEach(p => entries.push({ where: p.col + ' / ' + p.cat, name: p.name, url: p.url, pack: p }));
  let mega = 0;
  for (const e of entries) {
    const m = OD_RE.exec(e.url);
    if (!m) { mega++; add('enlace MEGA (no OpenDrive)', e.where + ': ' + e.name); continue; }
    const file = decodeURIComponent(m[2]);
    if (!odByName[file]) add('archivo que NO esta en OpenDrive', e.where + ': ' + file);
    else if (odByName[file] !== e.url) add('enlace distinto al actual de OpenDrive', e.where + ': ' + file);
    if (!(sizes[e.name] > 0)) add('sin tamaño en packs-size.json', e.where + ': ' + e.name);
  }
  const dupes = {};
  entries.forEach(e => { dupes[e.url] = (dupes[e.url] || 0) + 1; });
  Object.entries(dupes).filter(([, n]) => n > 1).forEach(([u]) => add('mismo enlace publicado dos veces', decodeURIComponent((OD_RE.exec(u) || [, , u])[2])));

  // 2) canciones y vistas previas de lo que se ve en la web
  const trackMonths = {};
  fs.readdirSync(path.join(ROOT, 'tracks')).filter(f => /^\d{4}-\d{2}\.json$/.test(f)).forEach(f => { trackMonths[f.slice(0, 7)] = readJson(path.join(ROOT, 'tracks', f)); });
  const pvIndex = new Set(readJson(path.join(ROOT, 'previews', 'index.json')).days);
  let tracksTotal = 0, withClip = 0, refsBad = 0;
  for (const date of Object.keys(visible.days)) {
    const month = trackMonths[date.slice(0, 7)] || {};
    const dayTracks = (month.days || month)[date] || {};
    const pv = pvIndex.has(date) ? readJson(path.join(ROOT, 'previews', date + '.json')) : {};
    for (const artist of Object.keys(visible.days[date])) {
      const list = dayTracks[artist] || [];
      if (!list.length) add('pack sin canciones (VER CONTENIDO vacio)', date + ' ' + artist);
      tracksTotal += list.length;
      for (const t of list) {
        const ref = (pv[artist] || {})[t];
        if (!ref) continue;
        withClip++;
        if (!clipIds.has(ref.split('/')[0])) refsBad++;
      }
    }
  }
  const cat = readJson(path.join(ROOT, 'djnev', 'catalog.json')).packs;
  const nevPv = readJson(path.join(ROOT, 'djnev', 'previews.json'));
  for (const p of DPW.packsList(data)) {
    const c = cat[p.id];
    if (!c || !c.tracks.length) { add('pack DJ NEV sin canciones', p.name); continue; }
    if (c.cover && !fs.existsSync(path.join(ROOT, 'img', 'djnev', p.id + '.jpg'))) add('caratula que falta', p.id);
    tracksTotal += c.tracks.length;
    for (const t of c.tracks) {
      const ref = (nevPv[p.id] || {})[t];
      if (!ref) { add('cancion DJ NEV sin vista previa', p.name + ' / ' + t); continue; }
      withClip++;
      if (!clipIds.has(ref.split('/')[0])) refsBad++;
    }
  }
  if (refsBad) add('vistas previas que apuntan a un trozo que no existe', refsBad + ' trozos');

  console.log(`Publicados: ${entries.length} (${entries.filter(e => e.hidden).length} ocultos en la web) | OpenDrive: ${entries.length - mega} | MEGA: ${mega}`);
  console.log(`Canciones en la web: ${tracksTotal} | con vista previa: ${withClip} (${(100 * withClip / tracksTotal).toFixed(1)} %)`);

  // 3) prueba real de descarga publica de cada pack y de una muestra de trozos
  if (!NO_HTTP) {
    let ok = 0;
    await pool(entries.filter(e => OD_RE.test(e.url)), 8, async e => {
      const r = await head(e.url);
      if (!r.ok) add('NO se puede descargar sin cuenta', e.where + ': ' + e.name + ' (' + r.why + ')');
      else if (sizes[e.name] && r.total && r.total !== sizes[e.name]) add('tamaño distinto al de packs-size.json', e.name);
      else ok++;
    });
    console.log(`Descarga publica comprobada: ${ok} de ${entries.length - mega} packs`);
    const refs = [];
    for (const f of fs.readdirSync(path.join(ROOT, 'previews')).filter(x => /^\d{4}-\d{2}-\d{2}\.json$/.test(x))) {
      Object.values(readJson(path.join(ROOT, 'previews', f))).forEach(a => Object.values(a).forEach(r => refs.push(r)));
    }
    Object.values(nevPv).forEach(a => Object.values(a).forEach(r => refs.push(r)));
    const sample = refs.sort(() => Math.random() - 0.5).slice(0, CLIP_SAMPLE);
    let clipsOk = 0;
    await pool(sample, 8, async ref => {
      const r = await head('https://od.lk/d/' + ref.split('/')[0] + '/x.mp3');
      if (r.ok) clipsOk++; else add('trozo que no se puede escuchar', ref + ' (' + r.why + ')');
    });
    console.log(`Vistas previas comprobadas (muestra al azar): ${clipsOk} de ${sample.length}`);
  }

  const kinds = Object.keys(problems);
  console.log(kinds.length ? '\nPROBLEMAS:' : '\nSin problemas.');
  kinds.forEach(k => { console.log(`- ${k}: ${problems[k].length}`); problems[k].slice(0, 12).forEach(x => console.log('    ' + x)); });
}

main().catch(e => { console.error('ERROR: ' + e.message); process.exitCode = 1; });
