/* Tests for js/dpw-data.js, js/dpw-vault.js, js/dpw-keys.js and the real dpw-data/pools.json.  Run: node tools/test-dpw.js */
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const DPW = require('../js/dpw-data.js');

const URL1 = 'https://mega.nz/file/HuR3hQZK#bHlBxUmn8iAJNWTdkejmQPRFTBQljxyGfGbQecgF7XY';
const URL2 = 'https://mega.nz/file/W6wnBJrL#FrcnZwJWnIEHasM2hM8Bc8uzu20A1yefyaYeQ5t6k4g';
const URL3 = 'https://mega.nz/folder/AbCdEfGh#1234567890abcdefghij12';

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; } catch (e) { console.error('FAIL ' + name + '\n  ' + e.message); process.exitCode = 1; }
}

function base() {
  let d = DPW.emptyData();
  d = DPW.addArtist(d, 'bpm supreme');
  d = DPW.addArtist(d, 'Club Killers');
  return DPW.addEntries(d, [
    { date: '2026-09-01', artist: 'BPM SUPREME', url: URL1 },
    { date: '2026-09-02', artist: 'CLUB KILLERS', url: URL2, name: 'Club Killers 02 09 2026 - Dj Pool World [DPW]' }
  ]).data;
}

test('real data/pools.json is a valid public catalogue WITHOUT links', () => {
  const text = fs.readFileSync(path.join(__dirname, '..', 'dpw-data', 'pools.json'), 'utf8');
  assert(!/mega\.nz/i.test(text), 'pools.json must never contain MEGA links (they go encrypted in pools.enc)');
  const r = DPW.validate(JSON.parse(text), { public: true });
  assert.deepStrictEqual(r.errors, []);
});

test('publicView strips links; public validation refuses them', () => {
  const pub = DPW.publicView(base());
  assert.deepStrictEqual(pub.days['2026-09-01']['BPM SUPREME'], [{ name: 'Bpm Supreme 01 09 2026 - Dj Pool World [DPW]' }]);
  assert(!/mega/.test(DPW.serialize(pub)), 'no link left in the public file');
  assert.deepStrictEqual(DPW.validate(pub, { public: true }).errors, []);
  assert(!DPW.validate(pub).ok, 'a catalogue without links is not valid full data');
  assert(DPW.validate(base(), { public: true }).errors.some(e => /no puede llevar enlaces/.test(e)), 'links in the public file are an error');
  assert.deepStrictEqual(DPW.sanitize(base(), { public: true }), JSON.parse(JSON.stringify(DPW.sanitize(pub, { public: true }))));
});

test('real data round-trips through serialize unchanged', () => {
  const text = fs.readFileSync(path.join(__dirname, '..', 'dpw-data', 'pools.json'), 'utf8').replace(/\r\n/g, '\n');
  assert.strictEqual(DPW.serialize(JSON.parse(text)), text);
});

test('dates', () => {
  assert(DPW.isValidDate('2026-02-28'));
  assert(!DPW.isValidDate('2026-02-30'));
  assert(DPW.isValidDate('2028-02-29'));
  assert(!DPW.isValidDate('2026-13-01'));
  assert(!DPW.isValidDate('31_08'));
  assert.strictEqual(DPW.addDays('2026-08-31', 1), '2026-09-01');
  assert.strictEqual(DPW.monthLabel('2026-08'), 'AGOSTO 2026');
  assert.strictEqual(DPW.formatDate('2026-08-03'), '03/08/2026');
});

test('mega url normalisation', () => {
  assert.strictEqual(DPW.normalizeMegaUrl('  ' + URL1 + ' '), URL1);
  assert.strictEqual(DPW.normalizeMegaUrl('https://mega.nz/#!HuR3hQZK!bHlBxUmn8iAJNWTdkejmQPRFTBQljxyGfGbQecgF7XY'), URL1);
  assert.strictEqual(DPW.normalizeMegaUrl('https://mega.co.nz/file/HuR3hQZK#bHlBxUmn8iAJNWTdkejmQPRFTBQljxyGfGbQecgF7XY'), URL1);
  assert.strictEqual(DPW.normalizeMegaUrl(URL3), URL3);
  assert.strictEqual(DPW.normalizeMegaUrl('javascript:alert(1)'), null);
  assert.strictEqual(DPW.normalizeMegaUrl('https://evil.com/file/HuR3hQZK#bHlBxUmn8iAJNWTdkejmQPRFTBQljxyGfGbQecgF7XY'), null);
  assert.strictEqual(DPW.normalizeMegaUrl('https://mega.nz/file/HuR3hQZK'), null);
  assert.strictEqual(DPW.normalizeMegaUrl(''), null);
  assert.strictEqual(DPW.normalizeMegaUrl(URL1.slice(0, -1)), null, 'key cut by one char (half-edited link) is rejected');
  assert.strictEqual(DPW.normalizeMegaUrl(URL1 + 'x'), null, 'key too long is rejected');
  assert.strictEqual(DPW.normalizeMegaUrl(URL3.slice(0, -1)), null, 'folder key cut is rejected');
  assert.strictEqual(DPW.normalizeMegaUrl(URL3 + '/file/AbCdEfGh'), URL3 + '/file/AbCdEfGh');
});

test('opendrive url normalisation and validation', () => {
  const OD = 'https://od.lk/d/NTBfMzU5MTg4MjlfWjh0YTI/Latin%20Remixes%2001%2010%202026%20-%20Dj%20Pool%20World%20%5BDPW%5D.zip';
  assert.strictEqual(DPW.normalizeLinkUrl('  ' + OD + ' '), OD);
  assert.strictEqual(DPW.normalizeLinkUrl('http://od.lk/d/NTBfMzU5MTg4MjlfWjh0YTI/Pack 01.zip'), 'https://od.lk/d/NTBfMzU5MTg4MjlfWjh0YTI/Pack%2001.zip', 'spaces are encoded');
  assert.strictEqual(DPW.normalizeLinkUrl('https://od.lk/d/NTBfMzU5MTg4MjlfWjh0YTI/Latin Remixes 01 10 2026 - Dj Pool World [DPW].zip'), OD, 'raw copied name is encoded like OpenDrive does');
  assert.strictEqual(DPW.normalizeLinkUrl('https://od.lk/d/NTBfMzU5MTg4MjlfWjh0YTI/Pack%20(1).zip'), 'https://od.lk/d/NTBfMzU5MTg4MjlfWjh0YTI/Pack%20%281%29.zip', 'already encoded is not double encoded');
  assert.strictEqual(DPW.normalizeLinkUrl('https://od.lk/d/NTBfMzU5MTg4MjlfWjh0YTI'), null, 'link without the file name does not download');
  assert.strictEqual(DPW.normalizeLinkUrl('https://od.lk/d/NTBfMzU5MTg4MjlfWjh0YTI/'), null);
  assert.strictEqual(DPW.normalizeLinkUrl('https://od.lk/f/NTBfMzU5MTg4MjlfWjh0YTI'), null, 'file page link is not a download');
  assert.strictEqual(DPW.normalizeLinkUrl('https://od.lk/d/NTBfMzU5MTg4MjlfWjh0YTI/a"onmouseover="x.zip'), null, 'quotes are rejected');
  assert.strictEqual(DPW.normalizeLinkUrl('https://od.lk.evil.com/d/NTBfMzU5MTg4MjlfWjh0YTI/x.zip'), null);
  assert.strictEqual(DPW.normalizeLinkUrl('https://od.lk/d/NTBfMzU5MTg4MjlfWjh0YTI/x.zip?dl=1'), null);
  assert.strictEqual(DPW.linkHost(OD), 'OpenDrive');
  assert.strictEqual(DPW.linkHost(URL1), 'MEGA');
  assert.strictEqual(DPW.normalizeMegaUrl(URL1), URL1, 'old name still works');
  let d = DPW.addArtist(DPW.emptyData(), 'LATIN REMIXES');
  d = DPW.addEntries(d, [{ date: '2026-10-01', artist: 'LATIN REMIXES', url: OD }, { date: '2026-10-01', artist: 'LATIN REMIXES', url: URL1 }]).data;
  assert.deepStrictEqual(DPW.getFiles(d, '2026-10-01', 'LATIN REMIXES').map(f => f.url).sort(), [OD, URL1].sort(), 'MEGA and OpenDrive links live together');
  assert.deepStrictEqual(DPW.validate(d).errors || [], [], 'data with OpenDrive links validates');
  assert(!DPW.serialize(DPW.publicView(d)).includes('od.lk'), 'public catalogue carries no OpenDrive link');
  assert(!DPW.isValidFileName('pack od.lk/d/abc'), 'an OpenDrive link inside a name is rejected');
});

test('matchArtistInfo: learned names, normalised variants, fuzzy flagged', () => {
  const artists = ['THEMASHUP', 'DIGITAL MUSIC', 'LATIN REMIXES', 'BEATFREAKZ', 'CLUB KILLERS', 'DJ CITY', 'DJ CITY LATINO'];
  const data = { version: 1, artists, days: { '2026-08-08': { THEMASHUP: [{ name: 'TheMashUp - Toilet Break 08 08 2026 - Dj Pool World [DPW]', url: URL1 }] } } };
  const learned = DPW.learnArtistPrefixes(data);
  assert.deepStrictEqual(DPW.matchArtistInfo('TheMashUp - Toilet Break', artists, learned), { artist: 'THEMASHUP', exact: true });
  assert.deepStrictEqual(DPW.matchArtistInfo('Digital Music Pool', artists), { artist: 'DIGITAL MUSIC', exact: true });
  assert.deepStrictEqual(DPW.matchArtistInfo('LatinRemixes.com', artists), { artist: 'LATIN REMIXES', exact: true });
  assert.deepStrictEqual(DPW.matchArtistInfo('TheBeatfreakz', artists), { artist: 'BEATFREAKZ', exact: true });
  assert.deepStrictEqual(DPW.matchArtistInfo('Dj City Latino', artists), { artist: 'DJ CITY LATINO', exact: true });
  assert.deepStrictEqual(DPW.matchArtistInfo('Club Killers Latin', artists), { artist: 'CLUB KILLERS', exact: false }, 'sub-brand only guessed');
  assert.deepStrictEqual(DPW.matchArtistInfo('Totally New Pool', artists), { artist: null, exact: false });
});

test('artists: add / duplicate / invalid / rename / remove', () => {
  let d = base();
  assert.deepStrictEqual(d.artists, ['BPM SUPREME', 'CLUB KILLERS']);
  assert.throws(() => DPW.addArtist(d, 'bpm  supreme'), /ya existe/);
  assert.throws(() => DPW.addArtist(d, '<script>'), /no valido/);
  assert.throws(() => DPW.addArtist(d, ''), /no valido/);
  assert.throws(() => DPW.removeArtist(d, 'BPM SUPREME'), /publicacion/);
  const r = DPW.renameArtist(d, 'BPM SUPREME', 'bpm supreme latino');
  assert(r.days['2026-09-01']['BPM SUPREME LATINO']);
  assert(!r.days['2026-09-01']['BPM SUPREME']);
  assert.throws(() => DPW.renameArtist(d, 'BPM SUPREME', 'club killers'), /Ya existe/);
  d = DPW.addArtist(d, 'Da Zone');
  assert.deepStrictEqual(DPW.removeArtist(d, 'DA ZONE').artists, ['BPM SUPREME', 'CLUB KILLERS']);
  assert(DPW.validate(r).ok);
});

test('addEntries: defaults, skips, new artists, immutability', () => {
  const d = base();
  const before = JSON.stringify(d);
  const r = DPW.addEntries(d, [
    { date: '2026-09-01', artist: 'BPM SUPREME', url: URL1 },
    { date: '2026-09-31', artist: 'BPM SUPREME', url: URL2 },
    { date: '2026-09-03', artist: 'NOPE', url: URL2 },
    { date: '2026-09-03', artist: 'BPM SUPREME', url: 'x' },
    { date: '2026-09-03', artist: 'da zone', url: URL3 }
  ], { newArtists: ['Da Zone'] });
  assert.strictEqual(JSON.stringify(d), before, 'input must not be mutated');
  assert.strictEqual(r.added.length, 1);
  assert.strictEqual(r.added[0].name, 'Da Zone 03 09 2026 - Dj Pool World [DPW]');
  assert.deepStrictEqual(r.skipped.map(s => s.reason), ['Ya estaba publicado en ese dia', 'Fecha no valida', 'Artista no registrado: NOPE', 'Enlace no valido (MEGA u OpenDrive)']);
  assert(r.data.artists.includes('DA ZONE'));
  assert(DPW.validate(r.data).ok);
  assert.strictEqual(DPW.getFiles(base(), '2026-09-01', 'BPM SUPREME')[0].name, 'Bpm Supreme 01 09 2026 - Dj Pool World [DPW]');
});

test('second link for same day+artist is appended', () => {
  const r = DPW.addEntries(base(), [{ date: '2026-09-01', artist: 'BPM SUPREME', url: URL3, name: 'Parte 2' }]);
  assert.strictEqual(r.data.days['2026-09-01']['BPM SUPREME'].length, 2);
});

test('updateFile: edit in place, move, conflicts', () => {
  const d = base();
  const e = DPW.updateFile(d, { date: '2026-09-01', artist: 'BPM SUPREME', index: 0 }, { name: 'Nuevo nombre' });
  assert.strictEqual(e.days['2026-09-01']['BPM SUPREME'][0].name, 'Nuevo nombre');
  const m = DPW.updateFile(d, { date: '2026-09-01', artist: 'BPM SUPREME', index: 0 }, { date: '2026-09-02', artist: 'CLUB KILLERS' });
  assert(!m.days['2026-09-01'], 'empty day removed');
  assert.strictEqual(m.days['2026-09-02']['CLUB KILLERS'].length, 2);
  assert.throws(() => DPW.updateFile(d, { date: '2026-09-01', artist: 'BPM SUPREME', index: 0 }, { url: 'bad' }), /no valido/);
  assert.throws(() => DPW.updateFile(d, { date: '2026-09-01', artist: 'BPM SUPREME', index: 5 }, {}), /ya no existe/);
  assert.throws(() => DPW.updateFile(d, { date: '2026-09-01', artist: 'BPM SUPREME', index: 0 }, { artist: 'X' }), /no existe/);
  assert.throws(() => DPW.updateFile(d, { date: '2026-09-01', artist: 'BPM SUPREME', index: 0 }, { date: '2026-09-02', artist: 'CLUB KILLERS', url: URL2 }), /destino/);
  assert.throws(() => DPW.updateFile(d, { date: '2026-09-01', artist: 'BPM SUPREME', index: 0 }, { name: '<b>' }), /Nombre/);
  [e, m].forEach(x => assert(DPW.validate(x).ok));
});

test('remove file / entry / day', () => {
  const d = DPW.addEntries(base(), [{ date: '2026-09-01', artist: 'CLUB KILLERS', url: URL3 }]).data;
  const a = DPW.removeFile(d, { date: '2026-09-01', artist: 'CLUB KILLERS', index: 0 });
  assert(!a.days['2026-09-01']['CLUB KILLERS']);
  const b = DPW.removeEntry(d, '2026-09-01', 'BPM SUPREME');
  assert.deepStrictEqual(Object.keys(b.days['2026-09-01']), ['CLUB KILLERS']);
  const c = DPW.removeDay(d, '2026-09-01');
  assert(!c.days['2026-09-01']);
  assert.throws(() => DPW.removeDay(d, '2026-01-01'), /No hay/);
  assert.throws(() => DPW.removeEntry(d, '2026-09-01', 'DA ZONE'), /No existe/);
  [a, b, c].forEach(x => assert(DPW.validate(x).ok));
});

test('validate rejects broken data', () => {
  const bad = [
    null, [], { version: 2, artists: [], days: {} }, { version: 1, artists: 'x', days: {} },
    { version: 1, artists: ['A'], days: { '2026-02-30': { A: [{ name: 'n', url: URL1 }] } } },
    { version: 1, artists: ['A'], days: { '2026-02-01': { B: [{ name: 'n', url: URL1 }] } } },
    { version: 1, artists: ['A'], days: { '2026-02-01': { A: [] } } },
    { version: 1, artists: ['A'], days: { '2026-02-01': { A: [{ name: 'n', url: 'javascript:x' }] } } },
    { version: 1, artists: ['A'], days: { '2026-02-01': { A: [{ name: '<img onerror=x>', url: URL1 }] } } },
    { version: 1, artists: ['A', 'A'], days: {} },
    { version: 1, artists: ['A'], days: { '2026-02-01': { A: [{ name: 'n', url: URL1 }, { name: 'm', url: URL1 }] } } },
    { version: 1, artists: ['A'], days: { '2026-02-01': {} } }
  ];
  bad.forEach((b, i) => assert(!DPW.validate(b).ok, 'case ' + i + ' should fail'));
  assert.throws(() => DPW.parse('{bad json'), /JSON mal formado/);
});

test('sanitize keeps only valid parts', () => {
  const s = DPW.sanitize({ version: 1, artists: ['A', '<x>'], days: {
    '2026-02-01': { A: [{ name: 'ok', url: URL1 }, { name: 'bad', url: 'http://x' }], '<x>': [{ name: 'n', url: URL2 }] },
    'nope': { A: [] },
    '2026-02-02': { B: [{ name: 'auto', url: URL2 }] }
  } });
  assert(DPW.validate(s).ok);
  assert.deepStrictEqual(s.days['2026-02-01'], { A: [{ name: 'ok', url: URL1 }] });
  assert(s.artists.includes('B'));
  assert.deepStrictEqual(DPW.sanitize(null), DPW.emptyData());
});

test('queries: months, monthDays, usage, findUrl', () => {
  const d = DPW.addEntries(base(), [{ date: '2026-08-31', artist: 'BPM SUPREME', url: URL3 }]).data;
  const months = DPW.listMonths(d);
  assert.deepStrictEqual(months.map(m => m.id), ['2026-09', '2026-08']);
  assert.strictEqual(months[0].files, 2);
  assert.deepStrictEqual(DPW.monthDays(d, '2026-09').map(x => x.date), ['2026-09-02', '2026-09-01']);
  assert.deepStrictEqual(DPW.artistUsage(d), { 'BPM SUPREME': 2, 'CLUB KILLERS': 1 });
  assert.deepStrictEqual(DPW.findUrl(d, URL3), [{ date: '2026-08-31', artist: 'BPM SUPREME', index: 0 }]);
  const withEmpty = DPW.clone(d);
  withEmpty.days['2026-09-05'] = {};
  assert.deepStrictEqual(DPW.monthDays(withEmpty, '2026-09').map(x => x.date), ['2026-09-02', '2026-09-01'], 'empty day never rendered');
});

test('periodDays', () => {
  assert.deepStrictEqual(DPW.periodDays('2026-09-30', 'day'), ['2026-09-30']);
  assert.deepStrictEqual(DPW.periodDays('2026-09-30', '2days'), ['2026-09-30', '2026-10-01']);
  assert.strictEqual(DPW.periodDays('2026-09-10', 'week').length, 7);
  const feb = DPW.periodDays('2026-02-15', 'month');
  assert.strictEqual(feb.length, 28);
  assert.strictEqual(feb[0], '2026-02-01');
  assert.deepStrictEqual(DPW.periodDays('2026-09-01', 'custom', '2026-09-03'), ['2026-09-01', '2026-09-02', '2026-09-03']);
  assert.deepStrictEqual(DPW.periodDays('2026-09-05', 'custom', '2026-09-01'), ['2026-09-05']);
  assert.strictEqual(DPW.periodDays('2026-01-01', 'custom', '2027-01-01').length, 62);
  assert.deepStrictEqual(DPW.periodDays('bad', 'day'), []);
});

test('parseReleaseName + matchArtist', () => {
  const artists = ['AREYOUKIDY', 'DIGITAL MUSIC', 'DJ CITY', 'DJ CITY LATINO', 'LATIN REMIXES', 'THEMASHUP', 'BEATFREAKZ', 'BPM SUPREME'];
  const cases = [
    ['AreYouKidy 03 08 2026 - Dj Pool World [DPW].zip', 'AREYOUKIDY', '2026-08-03'],
    ['Digital Music Pool 01 08 2026 - Dj Pool World [DPW].rar', 'DIGITAL MUSIC', '2026-08-01'],
    ['Dj City Latino 10 08 2026 - Dj Pool World [DPW]', 'DJ CITY LATINO', '2026-08-10'],
    ['Dj City 10 08 2026 - Dj Pool World [DPW]', 'DJ CITY', '2026-08-10'],
    ['LatinRemixes.com 07 08 2026 - Dj Pool World [DPW].zip', 'LATIN REMIXES', '2026-08-07'],
    ['TheMashUp - Latin 05 08 2026 - Dj Pool World [DPW].zip', 'THEMASHUP', '2026-08-05'],
    ['TheBeatfreakz 12 08 2026.rar', 'BEATFREAKZ', '2026-08-12'],
    ['Bpm Supreme 31 08 2026.zip', 'BPM SUPREME', '2026-08-31']
  ];
  cases.forEach(([name, artist, date]) => {
    const p = DPW.parseReleaseName(name);
    assert.strictEqual(p.date, date, name);
    assert.strictEqual(DPW.matchArtist(p.prefix, artists), artist, name);
  });
  assert.strictEqual(DPW.parseReleaseName('AreYouKidy 0107', '2026').date, '2026-07-01');
  assert.strictEqual(DPW.parseReleaseName('Something 31 02 2026').date, null);
  assert.strictEqual(DPW.matchArtist('Unknown Pool', artists), null);
});

test('esc', () => {
  assert.strictEqual(DPW.esc('<a href="x">\'&'), '&lt;a href=&quot;x&quot;&gt;&#39;&amp;');
});

test('pools-tracks.js keys use YYYY-MM-DD and match data', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'pools-tracks.js'), 'utf8');
  const tracks = JSON.parse(src.slice(src.indexOf('= ') + 2, src.lastIndexOf(';')));
  const d = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'dpw-data', 'pools.json'), 'utf8'));
  Object.keys(tracks).forEach(k => {
    assert(DPW.isValidDate(k), 'bad key ' + k);
    Object.keys(tracks[k]).forEach(a => assert(d.days[k] && d.days[k][a], 'tracks without publication: ' + k + ' ' + a));
  });
});

test('tracks/ (lo que lee la web) esta al dia con pools-tracks.js', () => {
  const { buildFiles, readSource } = require('./build-tracks.js');
  const { files } = buildFiles(readSource(path.join(__dirname, '..', 'pools-tracks.js')));
  Object.entries(files).forEach(([name, text]) => {
    const file = path.join(__dirname, '..', 'tracks', name);
    assert(fs.existsSync(file) && fs.readFileSync(file, 'utf8') === text, 'tracks/' + name + ' desactualizado: ejecuta node tools/build-tracks.js');
  });
});

test('ocultar pools en la web (sin borrar)', () => {
  let d = DPW.emptyData();
  d = DPW.addArtist(DPW.addArtist(d, 'LATIN BOX'), 'UNLIMITED LATIN');
  d = DPW.addEntries(d, [
    { date: '2026-11-10', artist: 'UNLIMITED LATIN', url: 'https://od.lk/d/NTBfMzYxMTc4OTlfUmJlMEY/Unlimited%20Latin%2010%2011%202026.zip' },
    { date: '2026-11-10', artist: 'LATIN BOX', url: 'https://od.lk/d/NTBfMzYxMTc4OTlfUmJlMEZ/Latin%20Box%2010%2011%202026.zip' },
    { date: '2026-10-05', artist: 'UNLIMITED LATIN', url: 'https://od.lk/d/NTBfMzYxMTc4OTlfUmJlMEa/Unlimited%20Latin%2005%2010%202026.zip' }
  ]).data;
  const h = DPW.setHidden(d, 'UNLIMITED LATIN', '2026-11', true);
  assert(!d.hidden, 'puro: no cambia el original');
  assert.deepStrictEqual(h.hidden, [{ artist: 'UNLIMITED LATIN', month: '2026-11' }]);
  assert(DPW.validate(h).ok && DPW.validate(DPW.publicView(h), { public: true }).ok);
  assert(DPW.publicView(h).hidden, 'el catalogo publico lleva lo oculto (la web lo necesita)');
  assert(DPW.isHidden(h, 'UNLIMITED LATIN', '2026-11-10') && !DPW.isHidden(h, 'UNLIMITED LATIN', '2026-10-05'));
  const v = DPW.visibleView(h);
  assert(!v.days['2026-11-10']['UNLIMITED LATIN'] && v.days['2026-11-10']['LATIN BOX'] && v.days['2026-10-05']['UNLIMITED LATIN'], 'solo se oculta ese mes');
  assert(h.days['2026-11-10']['UNLIMITED LATIN'], 'los datos guardados no pierden nada');
  const all = DPW.setHidden(h, 'UNLIMITED LATIN', '', true);
  assert(!DPW.visibleView(all).days['2026-10-05'], 'sin mes = todos los meses (dia vacio fuera)');
  const shown = DPW.setHidden(DPW.setHidden(all, 'UNLIMITED LATIN', '', false), 'UNLIMITED LATIN', '2026-11', false);
  assert(!shown.hidden && DPW.serialize(shown) === DPW.serialize(d), 'mostrar deja todo como estaba');
  const renamed = DPW.renameArtist(h, 'UNLIMITED LATIN', 'UNLIMITED');
  assert.deepStrictEqual(renamed.hidden, [{ artist: 'UNLIMITED', month: '2026-11' }], 'renombrar mantiene lo oculto');
  assert(!DPW.validate(Object.assign({}, d, { hidden: [{ artist: 'NADIE' }] })).ok, 'oculto de un artista que no existe = error');
  assert.throws(() => DPW.setHidden(d, 'LATIN BOX', '2026-13', true), /Mes no valido/);
  assert.deepStrictEqual(DPW.sanitize(h).hidden, h.hidden, 'sanitize lo conserva');
  assert.strictEqual(DPW.visibleView(d), d, 'sin nada oculto devuelve lo mismo');
  const day = DPW.setHidden(d, 'UNLIMITED LATIN', '2026-11-10', true);
  assert(DPW.validate(day).ok && DPW.isHidden(day, 'UNLIMITED LATIN', '2026-11-10') && !DPW.isHidden(day, 'UNLIMITED LATIN', '2026-11-11'), 'oculto por dia: solo ese dia');
  assert.throws(() => DPW.setHidden(d, 'LATIN BOX', '2026-11-32', true), /Mes no valido/);
});

test('packs sueltos (seccion DJ NEV): cifrados con todo, sin enlaces en el catalogo publico', () => {
  const OD = 'https://od.lk/d/NTBfMzYxNjA0MTZfOFc3Mkk/Pack%20Vip%20Dj%20Nev%20Vol.299.zip';
  const rows = [
    { id: 'djnev-pack-vip-vol-299', col: 'DJ NEV', cat: 'PACK VIP', name: 'Pack Vip Dj Nev Vol.299', url: OD },
    { id: 'djnev-packchanga-classics-vol-1', col: 'DJ NEV', cat: 'PACKCHANGA', name: 'PackChanga Classics Vol.1', url: URL1 }
  ];
  const d = DPW.setPacks(base(), rows);
  assert(DPW.validate(d).ok, DPW.validate(d).errors.join(', '));
  assert.strictEqual(DPW.packsList(d).length, 2);
  assert.strictEqual(DPW.packsList(base()).length, 0, 'sin packs no hay nada');
  assert(!('packs' in DPW.canonicalize(base())), 'sin packs no se guarda el campo');
  // canonico, puro y estable
  assert.strictEqual(DPW.serialize(JSON.parse(DPW.serialize(d))), DPW.serialize(d));
  assert(!('packs' in base()), 'setPacks no toca el original');
  // catalogo publico: los packs salen SIN enlace
  const pub = DPW.publicView(d);
  assert.strictEqual(pub.packs.length, 2);
  assert(pub.packs.every(p => p.url === undefined));
  assert(!/od\.lk|mega\.nz/.test(DPW.serialize(pub)));
  assert(DPW.validate(pub, { public: true }).ok);
  assert(!DPW.validate(d, { public: true }).ok, 'un enlace en el catalogo publico es un error');
  // reglas
  const bad = (row, why) => assert.throws(() => DPW.setPacks(base(), [row]), undefined, why);
  bad(Object.assign({}, rows[0], { id: 'Mal Id' }), 'id en minusculas y guiones');
  bad(Object.assign({}, rows[0], { cat: 'pack<vip>' }), 'categoria');
  bad(Object.assign({}, rows[0], { url: 'https://example.com/x.zip' }), 'enlace');
  bad(Object.assign({}, rows[0], { name: 'Pack https://mega.nz/x' }), 'nombre sin enlaces');
  assert.throws(() => DPW.setPacks(base(), [rows[0], rows[0]]), /repetido/);
  // sustituye por id y sanitize los conserva
  const d2 = DPW.setPacks(d, [Object.assign({}, rows[0], { name: 'Pack Vip Dj Nev Vol.299 (nuevo)' })]);
  assert.strictEqual(DPW.packsList(d2).length, 2);
  assert.strictEqual(DPW.packsList(d2).find(p => p.id === rows[0].id).name, 'Pack Vip Dj Nev Vol.299 (nuevo)');
  assert.deepStrictEqual(DPW.sanitize(d).packs, DPW.canonicalize(d).packs);
  assert.deepStrictEqual(DPW.sanitize(pub, { public: true }).packs, pub.packs);
  assert.strictEqual(DPW.sanitize({ version: 1, artists: [], days: {}, packs: [{ id: 'x', col: 'A', cat: 'B', name: 'n', url: 'nope' }] }).packs, undefined);
  // el resto de operaciones lo mantienen
  assert.strictEqual(DPW.packsList(DPW.addArtist(d, 'NUEVA')).length, 2);
  assert.strictEqual(DPW.packsList(DPW.visibleView(DPW.setHidden(d, 'BPM SUPREME', '', true))).length, 2);
});

test('enlace directo de OpenDrive (sin pasar por od.lk) para la web', () => {
  const od = 'https://od.lk/d/NTBfMzYxNzIyNTBfZFBiNjM/Pack%20Vip%20Dj%20Nev%20Vol.299%20-%20Dj%20Pool%20World%20%5BDPW%5D.zip';
  assert.strictEqual(DPW.directUrl(od), 'https://web.opendrive.com/api/v1/download/file.json/NTBfMzYxNzIyNTBfZFBiNjM?inline=0');
  assert.strictEqual(DPW.directUrl(URL1), URL1, 'MEGA se queda igual');
  assert.strictEqual(DPW.directUrl('javascript:alert(1)'), 'javascript:alert(1)', 'lo que no es OpenDrive no se toca (y nunca llega: se valida al guardar)');
  const P = require('../js/dpw-player.js').DPWPlayer;
  assert.strictEqual(P.urlFrom({ A: { 't.mp3': 'NTBfMzYxNzMxMzdfOThpbnk/4c68e764445a4cf4' } }, 'A', 't.mp3'),
    'https://web.opendrive.com/api/v1/download/file.json/NTBfMzYxNzMxMzdfOThpbnk?inline=1');
  assert.strictEqual(P.urlFrom({ A: { 't.mp3': 'javascript:alert(1)//x' } }, 'A', 't.mp3'), null);
});

test('BPM y tono desde el nombre de la cancion', () => {
  const T = require('../js/dpw-tracks.js');
  const cases = [
    ['Cardi B - Ah Ha (CK Intro - Clean) 9A 95.mp3', 95, '9A'],
    ['Pumpky - La Calabaza (Intro Break Outro) 130 BPM.mp3', 130, null],
    ['Plan-B-Candy-Acapella-Breakdown-2k26-96-Bpm-15644 (1).mp3', 96, null],
    ['Ozuna - El Farsante (F3LY Live Mashup) [120 Bpm] [2A].mp3', 120, '2A'],
    ['Adam Ten & Rafael - Beat Goes On (Clean Radio Edit).mp3', null, null],
    ['Kitty Hall - Witty (Transition 145-132) 12B 145.mp3', 145, '12B'],
    ['Song (Remix) 2026.mp3', null, null]
  ];
  cases.forEach(([t, bpm, key]) => {
    assert.strictEqual(T.parseBpm(t), bpm, 'bpm ' + t);
    assert.strictEqual(T.parseKey(t), key, 'key ' + t);
  });
  assert.deepStrictEqual(T.compatibleKeys('12A'), ['12A', '11A', '1A', '12B']);
  assert.deepStrictEqual(T.compatibleKeys('1B'), ['1B', '12B', '2B', '1A']);
  assert.deepStrictEqual(T.compatibleKeys('13A'), []);
  assert.strictEqual(T.allKeys().length, 24);
});

test('generos de canciones y packs', () => {
  const T = require('../js/dpw-tracks.js');
  assert.deepStrictEqual(T.trackGenres('Bad Bunny - Monaco (Reggaeton Intro) 95.mp3', 'BPM SUPREME').sort(), ['latin', 'reggaeton']);
  assert.deepStrictEqual(T.trackGenres('Mariah Carey - All I Want For Christmas Is You (Redrum).mp3', 'DJ CITY').sort(), ['clasicos', 'navidad']);
  assert.deepStrictEqual(T.trackGenres('Fisher - Losing It (Tech House Edit) 125.mp3', 'DA ZONE'), ['house']);
  assert.deepStrictEqual(T.trackGenres('Song (Clean).mp3', 'LATIN BOX'), ['latin'], 'las pools latinas son latin aunque el nombre no lo diga');
  assert.deepStrictEqual(T.trackGenres('Song (Clean).mp3', 'DJ CITY'), []);
  assert(T.packHasGenre('THEMASHUP', [], 'mashups'), 'genero de la pool');
  const xmas = ['a (Christmas Edit).mp3', 'b.mp3', 'c.mp3', 'd.mp3'];
  assert(T.packHasGenre('DJ CITY', xmas, 'navidad'), '25 % de canciones de navidad = pack de navidad');
  assert(!T.packHasGenre('DJ CITY', xmas.slice(1), 'navidad'));
  assert(!T.packHasGenre('DJ CITY', null, 'navidad'), 'sin canciones cargadas no se puede saber');
  assert.strictEqual(T.genres().length, 8);
});

test('favoritos y descargados (en el navegador de cada uno)', () => {
  const mem = {};
  const storage = { getItem: k => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); } };
  const L = require('../js/dpw-library.js').create(storage);
  const a = { track: 'a.mp3', pool: 'BPM SUPREME', date: '2026-11-30' };
  assert.strictEqual(L.toggleFavorite(a), true);
  assert.strictEqual(L.isFavorite(a), true);
  assert.strictEqual(L.favorites().length, 1);
  assert.strictEqual(L.toggleFavorite(a), false);
  assert.strictEqual(L.favorites().length, 0);
  assert.strictEqual(L.toggleFavorite({ track: 'x', pool: 'P', date: 'mal' }), false, 'datos raros no se guardan');
  mem.dpw_favs = '{roto';
  assert.deepStrictEqual(L.favorites(), [], 'almacen dañado -> lista vacia');
  assert.strictEqual(L.downloadedOn('2026-11-30', 'DA ZONE', 'Pack 1'), null);
  L.markDownloaded('2026-11-30', 'DA ZONE', 'Pack 1');
  assert(L.downloadedOn('2026-11-30', 'DA ZONE', 'Pack 1'));
  assert.strictEqual(L.allDownloaded('2026-11-30', 'DA ZONE', ['Pack 1', 'Pack 2']), false);
  L.markDownloaded('2026-11-30', 'DA ZONE', 'Pack 2');
  assert.strictEqual(L.allDownloaded('2026-11-30', 'DA ZONE', ['Pack 1', 'Pack 2']), true);
  assert.strictEqual(L.allDownloaded('2026-11-30', 'DA ZONE', []), false);
});

// ---------------------------------------------------------------- vault (async)
const V = require('../js/dpw-vault.js');
const TOKEN = 'github_pat_' + 'A1b2C3d4'.repeat(8);

async function vaultTests() {
  const owner = 'Shark-Music-Pass-2026x'.replace('Shark', 'Disco'), partner = 'Mezclas-Del-Mundo-88';
  const { access, mk } = await V.create(TOKEN, [{ user: 'SharkMusic', password: owner }]);
  const ok = await V.unlock(access, ' SHARKMUSIC ', owner);
  assert(ok && ok.token === TOKEN && ok.user === 'sharkmusic' && ok.mk === mk, 'unlock with right password');
  assert.strictEqual(await V.unlock(access, 'sharkmusic', owner + 'x'), null, 'wrong password');
  assert.strictEqual(await V.unlock(access, 'nadie', owner), null, 'unknown user');
  assert(!JSON.stringify(access).includes(owner) && !JSON.stringify(access).includes(TOKEN), 'no plaintext secrets stored');
  assert.deepStrictEqual(V.validateAccess(access), []);

  const a2 = await V.addAdmin(access, mk, 'socio', partner);
  assert((await V.unlock(a2, 'socio', partner)).token === TOKEN, 'new admin can unlock');
  await assert.rejects(V.addAdmin(a2, mk, 'Socio', 'Otra-Clave-12345'), /Ya existe/);
  await assert.rejects(V.addAdmin(a2, mk, 'x', partner), /Usuario/);
  await assert.rejects(V.addAdmin(a2, mk, 'tercero', 'admin2026'), /12 caracteres/);

  const a3 = await V.changePassword(a2, mk, 'socio', 'Nueva-Clave-777abc');
  assert.strictEqual(await V.unlock(a3, 'socio', partner), null, 'old password stops working');
  assert(await V.unlock(a3, 'socio', 'Nueva-Clave-777abc'), 'new password works');
  assert(await V.unlock(a3, 'sharkmusic', owner), 'other admins unaffected');

  const NEW_TOKEN = 'github_pat_' + 'Z9y8X7w6'.repeat(8);
  const a4 = await V.replaceToken(a3, mk, NEW_TOKEN);
  assert.strictEqual((await V.unlock(a4, 'socio', 'Nueva-Clave-777abc')).token, NEW_TOKEN, 'renewed key reaches every admin');

  const a5 = V.removeAdmin(a4, 'socio');
  assert.strictEqual(await V.unlock(a5, 'socio', 'Nueva-Clave-777abc'), null, 'removed admin cannot log in');
  assert.throws(() => V.removeAdmin(a5, 'sharkmusic'), /ultimo/);

  const swapped = JSON.parse(JSON.stringify(a4));
  swapped.admins[1].user = 'impostor';
  assert.strictEqual(await V.unlock(swapped, 'impostor', 'Nueva-Clave-777abc'), null, 'renamed slot is rejected (bound to user)');
  const flipped = JSON.parse(JSON.stringify(a4));
  flipped.token.ct = flipped.token.ct.replace(/^./, c => (c === 'A' ? 'B' : 'A'));
  await assert.rejects(V.unlock(flipped, 'sharkmusic', owner), 'tampered key is detected');
  assert(V.validateAccess({ version: 1, kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations: 10 }, token: a4.token, admins: a4.admins }).length, 'weak kdf rejected');

  ['admin2026', 'aaaaaaaaaaaa1', 'sinNumerosNunca', 'corto1A'].forEach(p => assert(V.passwordProblem(p), p + ' must be rejected'));
  assert.strictEqual(V.passwordProblem('Mezclas-Del-Mundo-88', 'sharkmusic'), '');
  assert(V.passwordProblem('sharkmusic-2026-xyz', 'sharkmusic'), 'password containing user rejected');
  for (let i = 0; i < 20; i++) assert.strictEqual(V.passwordProblem(V.generatePassword()), '', 'generated passwords are always valid');
  await assert.rejects(V.create('short', [{ user: 'abc', password: owner }]), /llave|clave/i);
  passed += 1;
}

// ---------------------------------------------------------------- protected links (async)
const K = require('../js/dpw-keys.js');

async function keysTests() {
  const mk = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64');
  const T = '2026-11-11';
  const cli = await K.newCli('cli-test');
  let { keys, ck } = await K.create([cli.principal]);
  assert.deepStrictEqual(K.validateKeys(keys), []);
  assert.strictEqual(await K.unlockCli(keys, 'cli-test', cli.priv), ck);
  assert(!JSON.stringify(keys).includes(ck), 'content key never stored in clear');

  // admins: registered pending, activated by someone holding the key
  keys = await K.registerAdmin(keys, mk);
  assert.strictEqual((await K.unlockAdmin(keys, mk)).status, 'pending');
  assert.deepStrictEqual(K.pending(keys).map(p => p.id), ['admins']);
  assert.strictEqual((await K.unlockAdmin(await K.syncWraps(keys, ck), mk)).status, 'pending', 'a pending access is not granted unless named');
  keys = await K.syncWraps(keys, ck, ['admins']);
  assert.strictEqual((await K.unlockAdmin(keys, mk)).ck, ck);
  const otherMk = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64');
  assert.strictEqual((await K.unlockAdmin(keys, otherMk)).status, 'foreign');

  // subscribers
  keys = (await K.putMember(keys, ck, 'DJPepe', 'Pepe-Pass-2026x', '2027-11-11')).keys;
  keys = (await K.putMember(keys, ck, 'ana', 'Ana-Pass-2026yy', '2026-10-01')).keys;
  await assert.rejects(K.putMember(keys, ck, 'djpepe', 'Otra-Pass-2026z', '2027-01-01'), /Ya existe/);
  await assert.rejects(K.putMember(keys, ck, 'x', 'Otra-Pass-2026z', '2027-01-01'), /Usuario/);
  const pepe = await K.unlockMember(keys, 'djpepe', 'Pepe-Pass-2026x', T);
  assert.strictEqual(pepe.status, 'ok');
  assert.strictEqual(pepe.ck, ck);
  assert.strictEqual((await K.unlockMember(keys, 'djpepe', 'mala', T)).status, 'wrong');
  assert.strictEqual((await K.unlockMember(keys, 'nadie', 'Pepe-Pass-2026x', T)).status, 'wrong');
  // pasada la fecha sigue entrando (solo se marca como vencida); deja de entrar cuando se le quita
  const ana = await K.unlockMember(keys, 'ana', 'Ana-Pass-2026yy', T);
  assert.strictEqual(ana.status, 'ok');
  assert.strictEqual(ana.expired, true);
  assert.strictEqual(pepe.expired, false);
  assert(!JSON.stringify(keys).includes('djpepe'), 'user names are not public');
  const pepeId = await K.memberId('djpepe');
  const swapped = JSON.parse(JSON.stringify(keys));
  const anaSlot = swapped.principals.find(p => p.id === pepeId);
  anaSlot.id = await K.memberId('impostor');
  assert.strictEqual((await K.unlockMember(swapped, 'impostor', 'Pepe-Pass-2026x', T)).status, 'wrong', 'slot bound to its user');

  // renew + new password
  keys = K.setMemberExp(keys, await K.memberId('ana'), '2027-10-01');
  assert.strictEqual((await K.unlockMember(keys, 'ana', 'Ana-Pass-2026yy', T)).status, 'ok');
  const oldSlots = JSON.parse(JSON.stringify(keys));
  const np = await K.putMember(keys, ck, 'ana', 'Ana-Nueva-2027q', '2027-10-01', true);
  assert.notStrictEqual(np.ck, ck, 'a new password changes the content key');
  keys = np.keys; ck = np.ck;
  assert.strictEqual((await K.unlockMember(keys, 'ana', 'Ana-Pass-2026yy', T)).status, 'wrong');
  assert.strictEqual((await K.unlockMember(keys, 'ana', 'Ana-Nueva-2027q', T)).ck, ck);
  assert.notStrictEqual((await K.unlockMember(oldSlots, 'ana', 'Ana-Pass-2026yy', T)).ck, ck, 'the old slot (repo history) does not open the new key');
  assert.strictEqual((await K.unlockMember(keys, 'djpepe', 'Pepe-Pass-2026x', T)).ck, ck, 'others keep access after the change');

  // a principal slipped into keys.json by someone with write access only never gets the key
  const evil = await K.newCli('cli-intruso');
  let injected = K.addPrincipal(keys, evil.principal);
  injected = await K.syncWraps(injected, ck);
  assert.strictEqual(await K.unlockCli(injected, 'cli-intruso', evil.priv), null, 'not granted on sync');
  const rotInj = await K.rotate(injected, ck);
  assert.strictEqual(await K.unlockCli(rotInj.keys, 'cli-intruso', evil.priv), null, 'not granted on rotation');
  const stolen = JSON.parse(JSON.stringify(keys));
  stolen.principals.find(p => p.id === pepeId).pub = evil.principal.pub;
  const rotSt = await K.rotate(stolen, ck);
  assert(!K.find(rotSt.keys, pepeId).wrap, 'a slot whose public key was swapped loses access on rotation');
  assert(!DPW.isValidFileName('pack https://mega.nz/file/abc'), 'a link inside a name is rejected');

  // details for admins only
  keys = await K.writeMeta(keys, mk, { [pepeId]: { user: 'djpepe', email: 'pepe@example.com' } });
  assert(!JSON.stringify(keys).includes('pepe@example.com'), 'e-mails are encrypted');
  assert.strictEqual((await K.readMeta(keys, mk))[pepeId].email, 'pepe@example.com');

  // links: encrypted; tampering detected
  const full = DPW.serialize(base());
  const box = await K.encryptPools(keys, ck, full);
  assert(!JSON.stringify(box).includes('mega.nz'));
  assert.strictEqual(await K.decryptPools(keys, ck, box), full);
  await assert.rejects(K.decryptPools(keys, ck, Object.assign({}, box, { ct: box.ct.replace(/^./, c => (c === 'A' ? 'B' : 'A')) })));

  // removing a subscriber changes the key: they lose access, the rest keep it, old versions still open
  const oldCk = ck;
  const r = await K.removeMembers(keys, ck, [pepeId]);
  keys = r.keys; ck = r.ck;
  assert.notStrictEqual(ck, oldCk);
  assert.strictEqual((await K.unlockMember(keys, 'djpepe', 'Pepe-Pass-2026x', T)).status, 'wrong');
  assert.strictEqual((await K.unlockMember(keys, 'ana', 'Ana-Nueva-2027q', T)).ck, ck);
  assert.strictEqual((await K.unlockAdmin(keys, mk)).ck, ck);
  assert.strictEqual(await K.unlockCli(keys, 'cli-test', cli.priv), ck);
  const box2 = await K.encryptPools(keys, ck, full);
  await assert.rejects(K.decryptPools(keys, oldCk, box2), 'old key cannot read new links');
  assert.strictEqual(await K.decryptPools(keys, ck, box), full, 'old versions open through history');
  const r2 = await K.rotate(keys, ck);
  assert.strictEqual(await K.decryptPools(r2.keys, r2.ck, box), full, 'history survives several rotations');
  assert.deepStrictEqual(K.validateKeys(r2.keys), []);
  passed += 1;
}

// Canciones sueltas: lector de ZIP/RAR (js/dpw-archive.js) e indices songs/ coherentes con lo publicado
async function archiveTests() {
  const A = require('../js/dpw-archive.js');
  const zlib = require('zlib');
  assert.strictEqual(A.crc32(Buffer.from('123456789')), 0xcbf43926);
  assert.strictEqual(A.trackKey('Pack 01/Sub\\Ñengo\u00a0Flow - Tema.mp3'), 'Ñengo Flow - Tema.mp3');
  // ZIP hecho a mano: una cancion guardada (cp437) y otra con deflate (UTF-8)
  const files = [{ name: 'A/uno.mp3', data: Buffer.from('ID3' + 'x'.repeat(5000)), method: 0, utf8: false },
                 { name: 'A/Ñengo.mp3', data: Buffer.from('ID3' + 'abc'.repeat(4000)), method: 8, utf8: true }];
  const parts = [], central = []; let off = 0;
  files.forEach(f => {
    const nameB = Buffer.from(f.name, 'utf8'), comp = f.method ? zlib.deflateRawSync(f.data) : f.data, crc = A.crc32(f.data);
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(f.utf8 ? 0x800 : 0, 6); lh.writeUInt16LE(f.method, 8);
    lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(f.data.length, 22); lh.writeUInt16LE(nameB.length, 26);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(f.utf8 ? 0x800 : 0, 8); ch.writeUInt16LE(f.method, 10);
    ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(f.data.length, 24); ch.writeUInt16LE(nameB.length, 28); ch.writeUInt32LE(off, 42);
    parts.push(lh, nameB, comp); central.push(ch, nameB); off += 30 + nameB.length + comp.length;
  });
  const cd = Buffer.concat(central), eo = Buffer.alloc(22);
  eo.writeUInt32LE(0x06054b50, 0); eo.writeUInt16LE(2, 8); eo.writeUInt16LE(2, 10); eo.writeUInt32LE(cd.length, 12); eo.writeUInt32LE(off, 16);
  const zip = new Uint8Array(Buffer.concat(parts.concat([cd, eo])));
  const read = async (a, b) => zip.subarray(a, Math.min(b, zip.length - 1) + 1);
  assert.strictEqual(A.detect(zip), 'zip');
  const list = await A.listZip(read, zip.length);
  assert.deepStrictEqual(list.map(e => e.name), ['A/uno.mp3', 'A/Ñengo.mp3']);
  for (let i = 0; i < 2; i++) {
    const e = list[i], r = A.entryRange([0, A.ZIP, e.off, e.csize, e.method]);
    const z = A.zipEntryBytes(await read(r[0], r[1]), e.csize);
    const out = e.method === 8 ? zlib.inflateRawSync(z.data) : Buffer.from(z.data);
    assert.ok(out.equals(files[i].data), 'zip entry ' + i);
    assert.strictEqual(A.crc32(out), e.crc);
  }
  // RAR minimo: la cabecera principal y el fin llevan su CRC bien
  const mini = A.rarMini(new Uint8Array(0));
  assert.strictEqual(A.detect(mini), 'rar5');
  const h = A.rarHeader(mini.subarray(8));
  assert.strictEqual(h.type, 1);
  assert.strictEqual(new DataView(mini.buffer).getUint32(8, true), A.crc32(mini.subarray(12, 12 + 1 + 3)));
  passed += 1;

  // indices reales: cada cancion apunta a un pack publicado ese dia y a una cancion que la web enseña
  const songsDir = path.join(__dirname, '..', 'songs');
  if (fs.existsSync(path.join(songsDir, 'index.json'))) {
    const pub = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'dpw-data', 'pools.json'), 'utf8'));
    const idx = JSON.parse(fs.readFileSync(path.join(songsDir, 'index.json'), 'utf8'));
    const tracks = {};
    const bad = [];
    idx.days.forEach(d => {
      const m = d.slice(0, 7);
      tracks[m] = tracks[m] || JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'tracks', m + '.json'), 'utf8'));
      const day = JSON.parse(fs.readFileSync(path.join(songsDir, d + '.json'), 'utf8'));
      Object.keys(day).forEach(artist => {
        const names = new Set(((pub.days[d] || {})[artist] || []).map(f => f.name));
        const list = new Set(((tracks[m][d] || {})[artist]) || []);
        day[artist].p.forEach(p => { if (!names.has(p)) bad.push(d + ' ' + artist + ' pack no publicado: ' + p); });
        Object.keys(day[artist].t).forEach(t => {
          const e = day[artist].t[t];
          if (!list.has(t)) bad.push(d + ' ' + artist + ' cancion que no sale en la web: ' + t);
          if (!day[artist].p[e[0]] || (e[1] !== 0 && e[1] !== 1) || e.length !== 5) bad.push(d + ' ' + artist + ' entrada rota: ' + t);
        });
      });
    });
    assert.deepStrictEqual(bad.slice(0, 5), [], 'songs/ coherente con pools.json y tracks/');
    passed += 1;
  }
}

Promise.all([vaultTests(), keysTests(), archiveTests()]).then(() => {
  console.log(passed + ' tests OK' + (process.exitCode ? ' (con fallos)' : ''));
}, e => {
  console.error('FAIL vault\n  ' + (e && e.stack || e));
  process.exitCode = 1;
  console.log(passed + ' tests OK (con fallos)');
});
