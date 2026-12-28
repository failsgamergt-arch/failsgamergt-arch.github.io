#!/usr/bin/env node
// Parte pools-tracks.js (todas las canciones, ~5 MB y creciendo) en un archivo por mes para la web:
//   tracks/YYYY-MM.json = { "YYYY-MM-DD": { "ARTISTA": ["cancion.mp3", ...] } }
//   tracks/index.json   = { version: 1, total, months: { "YYYY-MM": canciones } }
//   tracks/counts.json  = { "YYYY-MM-DD": { ARTISTA: n } }   (cifras sin bajar los meses)
//   tracks/latest.json  = { "YYYY-MM-DD": { ARTISTA: [canciones] } } de los ultimos dias (NOVEDADES)
// La web solo descarga el mes que se ve (y todos solo si se usa el buscador).
// pools-tracks.js sigue siendo la fuente (lo escriben los scripts de publicacion); despues hay que
// ejecutar esto: `node tools/build-tracks.js` (publish_nov.js ya lo hace solo). El test comprueba que esten al dia.
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SOURCE = path.join(ROOT, 'pools-tracks.js');
const OUT_DIR = path.join(ROOT, 'tracks');
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const LATEST_DAYS = 3; // dias que van en tracks/latest.json (NOVEDADES)

function readSource(file) {
  const src = fs.readFileSync(file, 'utf8');
  const start = src.indexOf('= ');
  const end = src.lastIndexOf(';');
  if (start < 0 || end < start) throw new Error('pools-tracks.js no tiene el formato "const TRACK_LIST = {...};"');
  return JSON.parse(src.slice(start + 2, end));
}

// Mismo orden siempre (dias, artistas): asi un mes que no cambia da el mismo archivo y git no ve cambios.
function sortedObject(obj, mapValue) {
  const out = {};
  Object.keys(obj).sort().forEach(k => { out[k] = mapValue ? mapValue(obj[k]) : obj[k]; });
  return out;
}

// -> { files: { 'YYYY-MM.json': texto, 'index.json': texto } }
function buildFiles(trackList) {
  const months = {};
  Object.keys(trackList).forEach(date => {
    if (!DATE_RE.test(date)) throw new Error('Fecha no valida en pools-tracks.js: ' + date);
    const m = date.slice(0, 7);
    (months[m] = months[m] || {})[date] = trackList[date];
  });
  const files = {};
  const counts = {};
  let total = 0;
  Object.keys(months).sort().forEach(m => {
    const days = sortedObject(months[m], byArtist => sortedObject(byArtist));
    let n = 0;
    Object.values(days).forEach(byArtist => Object.values(byArtist).forEach(list => { n += list.length; }));
    counts[m] = n;
    total += n;
    files[m + '.json'] = JSON.stringify(days) + '\n';
  });
  files['index.json'] = JSON.stringify({ version: 1, total, months: counts }, null, 2) + '\n';
  // Para entrar rapido: cuantas canciones tiene cada pack (cifras de la portada) y las canciones de los ultimos dias
  // (NOVEDADES), sin bajar el mes entero.
  const allDates = Object.keys(trackList).sort();
  const perDay = {};
  allDates.forEach(date => { perDay[date] = sortedObject(trackList[date], list => list.length); });
  files['counts.json'] = JSON.stringify(perDay) + '\n';
  const latest = {};
  allDates.slice(-LATEST_DAYS).forEach(date => { latest[date] = sortedObject(trackList[date]); });
  files['latest.json'] = JSON.stringify(latest) + '\n';
  return { files, total, counts };
}

// Escribe tracks/ y borra meses que ya no existan. -> resumen
function build(opts) {
  const o = Object.assign({ source: SOURCE, outDir: OUT_DIR, dryRun: false }, opts);
  const { files, total, counts } = buildFiles(readSource(o.source));
  const changed = [];
  if (!o.dryRun) fs.mkdirSync(o.outDir, { recursive: true });
  Object.entries(files).forEach(([name, text]) => {
    const file = path.join(o.outDir, name);
    const old = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
    if (old === text) return;
    changed.push(name);
    if (!o.dryRun) fs.writeFileSync(file, text);
  });
  const stale = fs.existsSync(o.outDir) ? fs.readdirSync(o.outDir).filter(f => f.endsWith('.json') && !files[f]) : [];
  stale.forEach(f => { changed.push(f + ' (borrado)'); if (!o.dryRun) fs.unlinkSync(path.join(o.outDir, f)); });
  return { total, counts, changed };
}

module.exports = { buildFiles, build, readSource };

if (require.main === module) {
  const dryRun = process.argv.includes('--dry-run');
  const r = build({ dryRun });
  Object.entries(r.counts).forEach(([m, n]) => console.log('  ' + m + ': ' + n.toLocaleString('es-ES') + ' canciones'));
  console.log('Total ' + r.total.toLocaleString('es-ES') + ' | ' + (r.changed.length ? 'cambiados: ' + r.changed.join(', ') : 'sin cambios') + (dryRun ? ' [dry-run]' : ''));
}
