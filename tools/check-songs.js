#!/usr/bin/env node
// Comprueba las canciones sueltas: baja canciones al azar con el MISMO codigo que la web (js/dpw-songs.js) y mira que
// salen enteras (ZIP: CRC igual que el del pack; RAR: unrar comprueba el CRC) y que empiezan como un MP3/WAV de verdad.
// Uso: node tools/check-songs.js [--n 60] [--packs 15] [--month 2026-03]
'use strict';
const fs = require('fs');
const path = require('path');
global.window = global; global.self = global;
const DPW = global.DPW = require('../js/dpw-data.js');
const A = global.DPWArchive = require('../js/dpw-archive.js');
require('../js/vendor/dpw-unrar.js');
global.DPWUnrarWasm = fs.readFileSync(path.join(__dirname, '..', 'js', 'vendor', 'unrar.wasm')).buffer;
require('../js/dpw-songs.js');
const store = require('./dpw-store.js');

const ROOT = path.join(__dirname, '..');
const argv = process.argv.slice(2);
const opt = (n, d) => (argv.includes(n) ? argv[argv.indexOf(n) + 1] : d);
const N = Number(opt('--n', 60)), NP = Number(opt('--packs', 15)), MONTH = opt('--month', null);
const pick = (arr, k) => { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a.slice(0, k); };

function looksLikeAudio(name, u8) {
  if (/\.mp3$/i.test(name)) return (u8[0] === 0x49 && u8[1] === 0x44 && u8[2] === 0x33) || (u8[0] === 0xff && (u8[1] & 0xe0) === 0xe0);
  if (/\.wav$/i.test(name)) return u8[0] === 0x52 && u8[1] === 0x49 && u8[2] === 0x46 && u8[3] === 0x46;
  return u8.length > 1000;
}

async function main() {
  const { data } = await store.open();
  const samples = [];
  const idx = JSON.parse(fs.readFileSync(path.join(ROOT, 'songs', 'index.json'), 'utf8'));
  idx.days.filter(d => !MONTH || d.startsWith(MONTH)).forEach(d => {
    const day = JSON.parse(fs.readFileSync(path.join(ROOT, 'songs', d + '.json'), 'utf8'));
    Object.keys(day).forEach(artist => Object.keys(day[artist].t).forEach(t => {
      const e = day[artist].t[t], pack = day[artist].p[e[0]];
      const f = DPW.getFiles(data, d, artist).find(x => x.name === pack);
      samples.push({ where: d + ' ' + artist, track: t, e, url: f && f.url });
    }));
  });
  let chosen = pick(samples, N);
  ['djnev', '2teamdjs'].forEach(dir => {
    const file = path.join(ROOT, dir, 'songs.json');
    if (MONTH || !fs.existsSync(file)) return;
    const idxP = JSON.parse(fs.readFileSync(file, 'utf8'));
    const all = [];
    Object.keys(idxP).forEach(id => Object.keys(idxP[id].t).forEach(t => {
      const p = DPW.packsList(data).find(x => x.id === id);
      all.push({ where: dir + ' ' + id, track: t, e: idxP[id].t[t], url: p && p.url });
    }));
    chosen = chosen.concat(pick(all, NP));
  });
  console.log('canciones en el indice: ' + samples.length + ' | a probar: ' + chosen.length);
  const zipLists = {};
  let ok = 0; const bad = [];
  for (const s of chosen) {
    try {
      if (!s.url) throw new Error('sin enlace');
      const url = DPW.directUrl(s.url);
      const bytes = await DPWSongs.extract(url, s.e);
      if (!looksLikeAudio(s.track, bytes)) throw new Error('no parece audio');
      if (s.e[1] === A.ZIP) {
        if (!zipLists[url]) {
          const read = (a, b) => fetch(url, { headers: { Range: 'bytes=' + a + '-' + b } }).then(r => r.arrayBuffer()).then(b2 => new Uint8Array(b2));
          const size = Number((await fetch(url, { headers: { Range: 'bytes=0-0' } })).headers.get('content-range').split('/')[1]);
          zipLists[url] = await A.listZip(read, size);
        }
        const ent = zipLists[url].find(x => x.off === s.e[2]);
        if (!ent || ent.usize !== bytes.length || ent.crc !== A.crc32(bytes)) throw new Error('CRC o tamaño distinto');
      }
      ok++;
    } catch (e) { bad.push(s.where + ' | ' + s.track + ' | ' + e.message); }
  }
  console.log('bien: ' + ok + ' de ' + chosen.length);
  bad.forEach(b => console.log('  MAL ' + b));
  process.exit(bad.length ? 1 : 0);
}
main().catch(e => { console.error('ERROR', e.message); process.exit(1); });
