/* DJ POOL WORLD - partes de pools.html que van aparte para que la pagina no crezca sin fin:
 *  - buscador de canciones con filtro de BPM / tono y play en cada resultado
 *  - favoritos (corazon) y la ventana MIS FAVORITOS
 *  - marca de packs ya descargados (en la ventana de descarga y en las pestañas de cada dia)
 *  - NOVEDADES: lo ultimo subido, "escucha lo ultimo" y la llamada a suscribirse para quien no tiene cuenta
 *  - estadisticas de visitas (Cloudflare Web Analytics, sin cookies) si hay token
 * Usa lo que define pools.html (DATA, MONTHS, TRACKS, esc, cardFor, allDays, showDownloadModal, getCurrentUser...)
 * y DPW, DPWTracks, DPWLibrary, DPWPlayer.
 */
'use strict';

// ============================================================
// ICONOS Y PIEZAS COMUNES
// ============================================================
const HEART_ICONS =
  '<svg class="i-empty w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linejoin="round" d="M12 20s-7-4.4-9-8.7C1.6 8.1 3.6 4.5 7 4.5c2 0 3.6 1.1 5 2.8 1.4-1.7 3-2.8 5-2.8 3.4 0 5.4 3.6 4 6.8C19 15.6 12 20 12 20z"/></svg>' +
  '<svg class="i-full w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor"><path d="M12 20.5s-7.4-4.5-9.5-9C1 8.1 3.1 4.3 6.8 4.3c2.1 0 3.8 1.2 5.2 3 1.4-1.8 3.1-3 5.2-3 3.7 0 5.8 3.8 4.3 7.2-2.1 4.5-9.5 9-9.5 9z"/></svg>';
const MUSIC_ICON = '<svg class="w-4 h-4 text-zinc-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 19V6l12-3v13M9 19c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zm12-3c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zM9 10l12-3"/></svg>';

/** Corazon de una cancion. @param {{track:string,pool:string,date:string}} item */
function favButtonHtml(item) {
  const on = DPWLibrary.isFavorite(item);
  return '<button type="button" data-action="fav" data-track="' + esc(item.track) + '" data-pool="' + esc(item.pool) + '" data-date="' + esc(item.date) +
    '" class="fav-btn' + (on ? ' is-fav' : '') + '" title="Favorito" aria-label="Guardar en favoritos">' + HEART_ICONS + '</button>';
}
/** Etiquetas de BPM y tono (si el nombre los trae). */
function trackTagsHtml(track) {
  const bpm = DPWTracks.parseBpm(track), key = DPWTracks.parseKey(track);
  return (bpm ? '<span class="tag-bpm">' + bpm + ' BPM</span>' : '') + (key ? '<span class="tag-key">' + esc(key) + '</span>' : '');
}
// ============================================================
// TAMAÑO DE CADA PACK (packs-size.json: nombre publicado -> bytes; lo genera tools/build-sizes.js)
// ============================================================
let PACK_SIZES = null;
const packSizesReady = fetch('packs-size.json?v=' + Math.floor(Date.now() / 3600000))
  .then(r => (r.ok ? r.json() : {}))
  .catch(() => ({}))
  .then(map => {
    PACK_SIZES = map && typeof map === 'object' ? map : {};
    document.querySelectorAll('.pack-size[data-name]').forEach(el => { el.textContent = packSizeText(el.dataset.name); });
    return PACK_SIZES;
  });
/** "1,2 GB" / "312 MB" (vacio si no se sabe) */
function formatBytes(n) {
  if (!Number.isFinite(n) || n <= 0) return '';
  const gb = n / 1073741824;
  if (gb >= 1) return gb.toLocaleString('es-ES', { maximumFractionDigits: 1, minimumFractionDigits: 1 }) + ' GB';
  return Math.max(1, Math.round(n / 1048576)).toLocaleString('es-ES') + ' MB';
}
function packSizeText(name) {
  const t = PACK_SIZES ? formatBytes(Number(PACK_SIZES[name])) : '';
  return t || '';
}
/** Hueco con el tamaño del pack (se rellena solo si el archivo de tamaños llega despues). */
function packSizeHtml(name) {
  return '<span class="pack-size font-bold text-zinc-300" data-name="' + esc(name) + '">' + esc(packSizeText(name)) + '</span>';
}
function itemFrom(el) { return { track: el.dataset.track || '', pool: el.dataset.pool || '', date: el.dataset.date || '' }; }

// Pone el play en los huecos .pv-slot de un contenedor (cada hueco con data-track/pool/date).
function fillPreviewSlots(container) {
  if (!container) return;
  if (window.DPWSongs) DPWSongs.fill(container);
  const slots = [...container.querySelectorAll('.pv-slot[data-track]')];
  const dates = [...new Set(slots.map(s => s.dataset.date))];
  dates.forEach(date => DPWPlayer.loadMap(date).then(map => {
    if (!map) return;
    slots.forEach(slot => {
      if (slot.dataset.date !== date || !slot.isConnected) return;
      const item = itemFrom(slot);
      DPWPlayer.fill(slot, item, DPWPlayer.urlFrom(map, item.pool, item.track));
    });
  }));
}

// ============================================================
// FAVORITOS
// ============================================================
function toggleFav(el) {
  DPWLibrary.toggleFavorite(itemFrom(el));
  syncFavs();
}
function syncFavs() {
  document.querySelectorAll('.fav-btn').forEach(b => b.classList.toggle('is-fav', DPWLibrary.isFavorite(itemFrom(b))));
  const n = DPWLibrary.favorites().length;
  const c = document.getElementById('fav-count');
  if (c) c.textContent = n;
  if (!document.getElementById('fav-modal').classList.contains('hidden')) renderFavList();
}
function renderFavList() {
  const box = document.getElementById('fav-list');
  const favs = DPWLibrary.favorites();
  if (!favs.length) {
    box.innerHTML = '<p class="text-sm text-zinc-500 text-center py-8">Todavia no tienes favoritos.<br><span class="text-xs">Pulsa el corazon junto a cualquier cancion para guardarla aqui.</span></p>';
    return;
  }
  box.innerHTML =
    '<button type="button" data-action="favs-play" class="mb-3 inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-gradient-to-r from-fuchsia-600 to-pink-600 text-white text-[11px] font-black tracking-widest">▶ ESCUCHAR TODOS</button>' +
    '<div class="space-y-0.5" data-pv-list id="fav-rows">' +
    favs.map(f => {
      const exists = DATA && DPW.getFiles(DATA, f.date, f.pool).length > 0;
      return '<div class="flex items-center gap-2 py-1.5 px-2 rounded hover:bg-zinc-800/50">' +
        '<span class="pv-slot flex-shrink-0 w-[22px] h-[22px] flex items-center justify-center" data-track="' + esc(f.track) + '" data-pool="' + esc(f.pool) + '" data-date="' + esc(f.date) + '">' + MUSIC_ICON + '</span>' +
        DPWSongs.slotHtml(f.track, 'day|' + f.date + '|' + f.pool) +
        (exists
          ? '<button type="button" data-action="fav-open" data-pool="' + esc(f.pool) + '" data-date="' + esc(f.date) + '" class="flex-1 min-w-0 text-left">'
          : '<div class="flex-1 min-w-0">') +
          '<p class="text-xs text-zinc-200 break-words leading-snug">' + esc(DPWTracks.cleanName(f.track)) + '</p>' +
          '<p class="text-[10px] text-zinc-500 mt-0.5 flex flex-wrap items-center gap-1.5">' + esc(f.pool) + ' · ' + DPW.formatDate(f.date) + (exists ? '' : ' · ya no esta publicado') + ' ' + trackTagsHtml(f.track) + '</p>' +
        (exists ? '</button>' : '</div>') +
        favButtonHtml(f) +
      '</div>';
    }).join('') + '</div>';
  fillPreviewSlots(document.getElementById('fav-rows'));
}
function showFavModal() {
  renderFavList();
  const m = document.getElementById('fav-modal');
  m.classList.remove('hidden'); m.classList.add('flex');
}
function hideFavModal() {
  const m = document.getElementById('fav-modal');
  m.classList.add('hidden'); m.classList.remove('flex');
}

// ============================================================
// PACKS DESCARGADOS (marca en este navegador)
// ============================================================
function packNames(date, pool) { return DATA ? DPW.getFiles(DATA, date, pool).map(f => f.name) : []; }
/** ✓ en la pestaña de una pool si ya se bajaron todos sus packs de ese dia. */
function dlMarkHtml(pool, date) {
  return DPWLibrary.allDownloaded(date, pool, packNames(date, pool))
    ? '<span class="dl-mark ml-1.5 text-emerald-400" title="Ya lo descargaste">✓</span>' : '';
}
function refreshDlMarks() {
  document.querySelectorAll('[data-action=tab][data-pool][data-date]').forEach(t => {
    const old = t.querySelector('.dl-mark');
    if (old) old.remove();
    const mark = dlMarkHtml(t.dataset.pool, t.dataset.date);
    if (mark) t.insertAdjacentHTML('beforeend', mark);
  });
}
/** Linea "✓ DESCARGADO EL ..." bajo un enlace de la ventana de descarga. */
function downloadedLineHtml(date, pool, name) {
  const on = DPWLibrary.downloadedOn(date, pool, name);
  return on ? '<p class="text-[10px] font-bold text-emerald-400 mt-0.5">✓ DESCARGADO EL ' + DPW.formatDate(on) + '</p>' : '';
}
function markDownloaded(el) {
  const { date, pool, name } = el.dataset;
  DPWLibrary.markDownloaded(date, pool, name);
  const slot = el.querySelector('.dl-line');
  if (slot) slot.innerHTML = downloadedLineHtml(date, pool, name);
  refreshDlMarks();
}

// ============================================================
// BUSCADOR (texto + BPM / tono) con play en cada resultado
// ============================================================
let searchTimeout = null;
let searchToken = 0;
function readFilters() {
  const num = id => { const v = Number(document.getElementById(id).value); return v >= 60 && v <= 200 ? v : null; };
  const key = document.getElementById('f-key').value;
  const compat = document.getElementById('f-key-compat').checked;
  const genre = document.getElementById('f-genre').value || null;
  return { min: num('f-bpm-min'), max: num('f-bpm-max'), keys: key ? (compat ? DPWTracks.compatibleKeys(key) : [key]) : null, genre };
}
function hasFilters(f) { return !!(f.min || f.max || f.keys || f.genre); }
function setupFilters() {
  const sel = document.getElementById('f-key');
  sel.innerHTML = '<option value="">Cualquiera</option>' + DPWTracks.allKeys().map(k => '<option value="' + k + '">' + k + '</option>').join('');
  document.getElementById('f-genre').innerHTML = '<option value="">Cualquiera</option>' + DPWTracks.genres().map(g => '<option value="' + g.id + '">' + esc(g.label) + '</option>').join('');
  ['f-bpm-min', 'f-bpm-max', 'f-key', 'f-key-compat', 'f-genre'].forEach(id => document.getElementById(id).addEventListener('input', () => handleSongSearch()));
  ['f-key', 'f-genre'].forEach(id => document.getElementById(id).addEventListener('change', () => handleSongSearch()));
}
function clearFilters() {
  ['f-bpm-min', 'f-bpm-max', 'f-key', 'f-genre'].forEach(id => { document.getElementById(id).value = ''; });
  document.getElementById('f-key-compat').checked = false;
  handleSongSearch();
}
function matchTrack(track, pool, q, f) {
  if (q && !track.toLowerCase().includes(q)) return false;
  if (f.genre && DPWTracks.trackGenres(track, pool).indexOf(f.genre) === -1) return false;
  if (f.min || f.max) {
    const b = DPWTracks.parseBpm(track);
    if (!b || (f.min && b < f.min) || (f.max && b > f.max)) return false;
  }
  if (f.keys) {
    const k = DPWTracks.parseKey(track);
    if (!k || f.keys.indexOf(k) === -1) return false;
  }
  return true;
}
function findTracks(q, f, limit) {
  const out = [];
  for (const date of TRACKS.dates()) {
    const day = TRACKS.day(date);
    for (const pool of Object.keys(day)) {
      if (!DPW.getFiles(DATA, date, pool).length) continue;
      for (const track of day[pool]) {
        if (matchTrack(track, pool, q, f)) {
          out.push({ track, pool, date });
          if (out.length >= limit) return out;
        }
      }
    }
  }
  return out;
}
// query: texto (si no se pasa, se lee del buscador)
function handleSongSearch(query) {
  clearTimeout(searchTimeout);
  const input = document.getElementById('song-search');
  const results = document.getElementById('search-results');
  const q = (query == null ? input.value : query).trim().toLowerCase();
  const f = readFilters();
  if (q.length < 2 && !hasFilters(f)) {
    ++searchToken; // una busqueda que aun cargaba ya no debe pintarse
    results.classList.add('hidden');
    results.innerHTML = '';
    return;
  }
  const token = ++searchToken;
  searchTimeout = setTimeout(() => {
    if (!DATA) return;
    const all = MONTHS.map(m => m.id);
    if (!all.every(m => TRACKS.has(m))) {
      results.innerHTML = '<div class="px-4 py-6 text-center text-zinc-500 text-sm">Buscando en todas las canciones...</div>';
      results.classList.remove('hidden');
    }
    TRACKS.ensure(all).then(() => { if (token === searchToken) renderSearch(q, f); });
  }, 250);
}
function renderSearch(q, f) {
  const results = document.getElementById('search-results');
  const matches = findTracks(q.length >= 2 ? q : '', f, 50);
  if (!matches.length) {
    results.innerHTML = '<div class="px-4 py-6 text-center text-zinc-500 text-sm">No se encontraron resultados</div>';
    results.classList.remove('hidden');
    return;
  }
  const needle = q.length >= 2 ? new RegExp('(' + q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'gi') : null;
  const highlight = text => needle
    ? text.split(needle).map((part, i) => i % 2 ? '<span class="search-highlight">' + esc(part) + '</span>' : esc(part)).join('')
    : esc(text);
  results.innerHTML =
    '<div class="px-4 py-2 border-b border-zinc-800 text-[10px] font-bold tracking-widest text-zinc-500">' + matches.length + (matches.length >= 50 ? '+' : '') + ' RESULTADOS</div>' +
    matches.map(m =>
      '<div class="flex items-start gap-2 sm:gap-3 px-3 sm:px-4 py-2.5 hover:bg-zinc-800/50 transition-colors">' +
        '<span class="pv-slot flex-shrink-0 w-[22px] h-[22px] flex items-center justify-center" data-track="' + esc(m.track) + '" data-pool="' + esc(m.pool) + '" data-date="' + esc(m.date) + '">' + MUSIC_ICON + '</span>' +
        DPWSongs.slotHtml(m.track, 'day|' + m.date + '|' + m.pool) +
        '<button type="button" data-action="search-hit" data-pool="' + esc(m.pool) + '" data-date="' + esc(m.date) + '" class="flex-1 min-w-0 text-left">' +
          '<p class="text-xs text-zinc-200 break-words leading-snug" title="' + esc(DPWTracks.cleanName(m.track)) + '">' + highlight(DPWTracks.cleanName(m.track)) + '</p>' +
          '<p class="text-[10px] text-zinc-500 mt-0.5 flex flex-wrap items-center gap-1.5">' + esc(m.pool) + ' - ' + DPW.formatDate(m.date) + ' ' + trackTagsHtml(m.track) + '</p>' +
        '</button>' +
        favButtonHtml(m) +
      '</div>'
    ).join('');
  results.classList.remove('hidden');
  fillPreviewSlots(results);
}
function hideSearchResults() {
  document.getElementById('search-results').classList.add('hidden');
  document.getElementById('song-search').value = '';
}

// ============================================================
// NOVEDADES + LLAMADA A SUSCRIBIRSE
// ============================================================
const NOV_PACKS = 20;      // packs en el carrusel de novedades
const NOV_SECONDS_PER_PACK = 3.5; // velocidad del carrusel
const NOV_TRACKS = 10;     // canciones en "escucha lo ultimo"
let novToken = 0;

function miniCard(pool, date, isNew) {
  const logo = POOL_LOGOS.has(pool)
    ? '<img src="img/pools/' + esc(pool.toLowerCase().replace(/ /g, '-')) + '.jpg?v=' + POOL_LOGOS_VERSION + '" alt="' + esc(pool) + '" class="w-full h-full object-cover" loading="lazy" decoding="async">'
    : '<div class="w-full h-full flex items-center justify-center p-2 text-center text-xs font-black tracking-wider text-white bg-gradient-to-br from-brand-neon/60 to-fuchsia-700/60">' + esc(pool) + '</div>';
  return '<button type="button" data-action="download" data-pool="' + esc(pool) + '" data-date="' + esc(date) + '" class="nov-card flex-shrink-0 w-28 sm:w-32 mr-3 sm:mr-4 text-left group">' +
      '<div class="relative w-28 h-28 sm:w-32 sm:h-32 rounded-xl overflow-hidden ring-1 ring-white/10 bg-black group-hover:ring-brand-neon group-hover:shadow-[0_0_18px_rgba(37,99,235,.5)] transition-all">' + logo +
        (isNew ? '<span class="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-pink-600 text-[9px] font-black tracking-widest text-white">NUEVO</span>' : '') +
      '</div>' +
      '<p class="mt-2 text-[11px] font-black tracking-wider text-zinc-200 truncate group-hover:text-brand-neon">' + esc(pool) + '</p>' +
      '<p class="text-[10px] text-zinc-500">' + DPW.formatDate(date) + '</p>' +
    '</button>';
}

// Carrusel que pasa solo (como un slideshow): las caratulas van dos veces seguidas y la fila se desplaza
// la mitad de su ancho en bucle, asi no se nota el salto. Se para con el raton encima o al tocarlo;
// con "reducir movimiento" del sistema queda una fila normal que se desliza a mano.
function novCarousel(cards) {
  const dup = cards.map(c => c.replace('<button type="button"', '<button type="button" tabindex="-1" aria-hidden="true" data-dup="1"')).join('');
  return '<div class="nov-marquee relative overflow-hidden pb-2" style="--nov-dur:' + Math.max(20, cards.length * NOV_SECONDS_PER_PACK) + 's">' +
      '<div class="nov-track flex w-max">' + cards.join('') + dup + '</div>' +
    '</div>';
}

function latestPacks(days) {
  const out = [];
  for (const d of days) {
    for (const p of d.pools) { out.push({ pool: p, date: d.date }); if (out.length >= NOV_PACKS) return out; }
  }
  return out;
}

// Canciones de los ultimos dias con vista previa, alternando pools (una de cada, luego otra...).
async function latestPreviewTracks(days) {
  const recent = days.slice(0, 3);
  await TRACKS.ensureLatest();
  // si algun dia de los que se enseñan no viene en latest.json, se baja su mes
  const missing = recent.filter(d => d.pools.some(p => !getTrackList(p, d.date)));
  if (missing.length) await TRACKS.ensure([...new Set(missing.map(d => d.date.slice(0, 7)))]);
  const maps = await Promise.all(recent.map(d => DPWPlayer.loadMap(d.date)));
  const buckets = [];
  recent.forEach((d, i) => {
    if (!maps[i]) return;
    d.pools.forEach(pool => {
      const list = (getTrackList(pool, d.date) || []).filter(t => DPWPlayer.urlFrom(maps[i], pool, t));
      if (list.length) buckets.push(list.map(track => ({ track, pool, date: d.date })));
    });
  });
  const out = [];
  for (let round = 0; out.length < NOV_TRACKS && buckets.some(b => b.length > round); round++) {
    buckets.forEach(b => { if (b[round] && out.length < NOV_TRACKS) out.push(b[round]); });
  }
  return out;
}

function ctaHtml(stats) {
  return '<div class="rounded-2xl border border-fuchsia-500/40 bg-gradient-to-br from-fuchsia-950/50 to-[#0a0a16] p-5 sm:p-6 flex flex-col">' +
      '<p class="text-[10px] font-black tracking-[0.25em] text-fuchsia-400">ACCESO COMPLETO</p>' +
      '<p class="mt-1 text-2xl font-black text-white leading-tight">Todas las pools por <span class="text-pink-400">100€/año</span></p>' +
      '<div class="grid grid-cols-2 gap-3 my-5">' +
        [['cta-tracks', stats.tracks, 'CANCIONES'], ['', stats.pools, 'POOLS'], ['', stats.packs, 'PACKS'], ['', 'A DIARIO', 'NOVEDADES']].map(([id, n, l]) =>
          '<div class="rounded-xl bg-black/30 border border-white/5 px-3 py-2.5"><p' + (id ? ' id="' + id + '"' : '') + ' class="text-lg font-black text-white leading-none">' + esc(String(n)) + '</p><p class="text-[9px] font-black tracking-widest text-zinc-500 mt-1">' + l + '</p></div>').join('') +
      '</div>' +
      '<p id="cta-djs" class="text-center text-[11px] font-black tracking-widest text-pink-300 mb-3">' + (MEMBER_COUNT ? '+' + MEMBER_COUNT + ' DJS YA DESCARGAN AQUÍ' : '') + '</p>' +
      '<button type="button" onclick="showSubscribeModal()" class="w-full py-3 rounded-xl bg-gradient-to-r from-fuchsia-600 to-pink-600 text-white text-xs font-black tracking-widest shadow-[0_0_18px_rgba(236,72,153,.4)] hover:from-fuchsia-500 hover:to-pink-500 transition-all">SUSCRIBIRSE</button>' +
      '<button type="button" onclick="showLoginModal()" class="mt-2 w-full py-2 text-[11px] font-black tracking-widest text-zinc-400 hover:text-white">YA SOY SUSCRIPTOR · ENTRAR</button>' +
    '</div>';
}

async function renderNovedades() {
  const box = document.getElementById('novedades');
  if (!box || !DATA || !MONTHS.length) return;
  const show = !currentPool && currentMonth === MONTHS[0].id;
  box.classList.toggle('hidden', !show);
  if (!show) return;
  const token = ++novToken;
  const days = allDays();
  const newest = days.length ? days[0].date : '';
  const packs = latestPacks(days);
  const guest = !getCurrentUser();
  const totalPacks = days.reduce((n, d) => n + d.pools.reduce((k, p) => k + DPW.getFiles(DATA, d.date, p).length, 0), 0);
  const totalPools = new Set(days.flatMap(d => d.pools)).size;
  box.innerHTML =
    '<div class="rounded-3xl border border-brand-neon/40 bg-[#0a0a16]/85 p-4 sm:p-6 lg:p-7 shadow-[0_0_25px_rgba(37,99,235,0.15),0_0_40px_rgba(236,72,153,0.06)]">' +
      '<div class="flex flex-wrap items-end justify-between gap-2 mb-4">' +
        '<div><p class="text-[10px] font-black tracking-[0.25em] text-pink-400">ACTUALIZADO A DIARIO</p><h2 class="text-xl sm:text-2xl font-black tracking-widest text-white">NOVEDADES</h2></div>' +
        '<p class="text-[11px] text-zinc-500 font-bold tracking-wider">Ultimo dia: ' + (newest ? DPW.formatDate(newest) : '-') + '</p>' +
      '</div>' +
      novCarousel(packs.map(x => miniCard(x.pool, x.date, x.date === newest))) +
      '<div class="mt-5 grid grid-cols-1 gap-5 ' + (guest ? 'lg:grid-cols-[minmax(0,1fr)_360px]' : '') + '">' +
        '<div class="min-w-0">' +
          '<div class="flex flex-wrap items-center justify-between gap-2 mb-2">' +
            '<h3 class="text-sm font-black tracking-widest text-zinc-200">▶ ESCUCHA LO ULTIMO</h3>' +
            '<button type="button" data-action="nov-play" class="px-3 py-1.5 rounded-lg border border-zinc-700 text-[10px] font-black tracking-widest text-zinc-300 hover:border-fuchsia-400 hover:text-fuchsia-300">ESCUCHAR TODO</button>' +
          '</div>' +
          '<div id="nov-tracks" data-pv-list class="rounded-xl bg-black/30 border border-white/5 p-2 min-h-[120px]"><p class="text-xs text-zinc-500 p-3">Cargando...</p></div>' +
        '</div>' +
        (guest ? ctaHtml({ tracks: '…', pools: totalPools, packs: totalPacks }) : '') +
      '</div>' +
    '</div>';
  if (guest) TRACKS.index().then(ix => {
    if (token !== novToken || !ix) return;
    const cta = document.getElementById('cta-tracks');
    if (cta) cta.textContent = Number(ix.total).toLocaleString('es-ES') + '+';
  });
  const tracks = await latestPreviewTracks(days);
  if (token !== novToken) return;
  const list = document.getElementById('nov-tracks');
  list.innerHTML = tracks.length ? tracks.map(t =>
    '<div class="flex items-center gap-2 py-1.5 px-2 rounded hover:bg-zinc-800/50">' +
      '<span class="pv-slot flex-shrink-0 w-[22px] h-[22px] flex items-center justify-center" data-track="' + esc(t.track) + '" data-pool="' + esc(t.pool) + '" data-date="' + esc(t.date) + '">' + MUSIC_ICON + '</span>' +
        DPWSongs.slotHtml(t.track, 'day|' + t.date + '|' + t.pool) +
      '<button type="button" data-action="download" data-pool="' + esc(t.pool) + '" data-date="' + esc(t.date) + '" class="flex-1 min-w-0 text-left">' +
        '<p class="text-xs text-zinc-200 break-words leading-snug" title="' + esc(DPWTracks.cleanName(t.track)) + '">' + esc(DPWTracks.cleanName(t.track)) + '</p>' +
        '<p class="text-[10px] text-zinc-500 mt-0.5 flex flex-wrap items-center gap-1.5">' + esc(t.pool) + ' · ' + DPW.formatDate(t.date) + ' ' + trackTagsHtml(t.track) + '</p>' +
      '</button>' + favButtonHtml(t) +
    '</div>').join('') : '<p class="text-xs text-zinc-500 p-3">Pronto habra vistas previas de lo ultimo.</p>';
  fillPreviewSlots(list);
}

// Llamada a suscribirse en la portada (solo sin sesion)
function renderHeroCta() {
  const el = document.getElementById('hero-cta');
  if (!el) return;
  const guest = !getCurrentUser();
  el.classList.toggle('hidden', !guest);
  el.classList.toggle('flex', guest);
}

// ============================================================
// ESTADISTICAS DE VISITAS (Cloudflare Web Analytics: sin cookies, gratis)
// Para activarlas: poner el token del sitio (dash.cloudflare.com -> Web Analytics -> Add a site) aqui.
// ============================================================
const ANALYTICS_TOKEN = 'b38e880570b646fc843d87fa0f5159e4';
(function loadAnalytics() {
  if (!/^[0-9a-f]{32}$/.test(ANALYTICS_TOKEN) || location.hostname !== 'djpoolworld.com') return;
  const s = document.createElement('script');
  s.defer = true;
  s.src = 'https://static.cloudflareinsights.com/beacon.min.js';
  s.setAttribute('data-cf-beacon', JSON.stringify({ token: ANALYTICS_TOKEN }));
  document.head.appendChild(s);
}());

// En el movil no hay "raton encima": al tocar el carrusel se para y sigue 2,5 s despues de soltar.
document.addEventListener('touchstart', e => {
  const m = e.target.closest && e.target.closest('.nov-marquee');
  if (m) { m.classList.add('paused'); clearTimeout(m._resume); }
}, { passive: true });
document.addEventListener('touchend', e => {
  const m = e.target.closest && e.target.closest('.nov-marquee');
  if (m) m._resume = setTimeout(() => m.classList.remove('paused'), 2500);
}, { passive: true });
