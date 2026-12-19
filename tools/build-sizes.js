#!/usr/bin/env node
// Genera packs-size.json (nombre publicado del pack -> bytes) para que la ventana de descarga muestre lo que ocupa.
// Lee los enlaces (cifrados) con dpw-store y el tamaño de cada archivo de la carpeta DjPoolWorld de OpenDrive con rclone.
// Los tamaños y los nombres ya son publicos (no lleva enlaces). Uso: node tools/build-sizes.js [--dry-run]
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const store = require('./dpw-store.js');
const DPW = require('../js/dpw-data.js');

const RCLONE = process.env.DPW_RCLONE ||
  'C:/Users/Javier/AppData/Local/Microsoft/WinGet/Packages/Rclone.Rclone_Microsoft.Winget.Source_8wekyb3d8bbwe/rclone-v1.76.0-windows-amd64/rclone.exe';
const REMOTE = 'opendrive:DjPoolWorld';
const OUT = path.join(__dirname, '..', 'packs-size.json');
const OD_NAME_RE = /^https:\/\/od\.lk\/d\/[^/]+\/(.+)$/;

/** @returns {Map<string, number>} nombre de archivo en OpenDrive -> bytes */
function remoteSizes() {
  const out = execFileSync(RCLONE, ['lsjson', REMOTE, '--files-only', '--max-depth', '1'], { maxBuffer: 64 * 1024 * 1024 });
  return new Map(JSON.parse(out.toString('utf8')).map(f => [f.Name, f.Size]));
}

async function main() {
  const dry = process.argv.includes('--dry-run');
  const sizes = remoteSizes();
  const { data } = await store.open();
  const result = {};
  const missing = [];
  const add = (f, where) => {
    const m = OD_NAME_RE.exec(f.url || '');
    const file = m ? decodeURIComponent(m[1]) : null;
    const bytes = file ? sizes.get(file) : undefined;
    if (Number.isInteger(bytes) && bytes > 0) result[f.name] = bytes;
    else missing.push(where + ': ' + f.name);
  };
  Object.keys(data.days).forEach(date => Object.keys(data.days[date]).forEach(artist => data.days[date][artist].forEach(f => add(f, date + ' ' + artist))));
  // packs sueltos (p.ej. DJ NEV), que no van por dias
  DPW.packsList(data).forEach(p => add(p, p.col + ' / ' + p.cat));
  const sorted = Object.fromEntries(Object.keys(result).sort().map(k => [k, result[k]]));
  console.log(`Packs con tamaño: ${Object.keys(sorted).length} | sin tamaño: ${missing.length}`);
  missing.slice(0, 10).forEach(m => console.log('  SIN TAMAÑO', m));
  if (dry) return console.log('[dry-run] no se ha escrito nada');
  fs.writeFileSync(OUT, JSON.stringify(sorted) + '\n');
  console.log('Escrito ' + path.basename(OUT) + ' (falta commit + push de la web)');
}

main().catch(e => { console.error('ERROR: ' + e.message); process.exitCode = 1; });
