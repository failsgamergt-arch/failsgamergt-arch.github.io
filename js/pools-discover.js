/* DJ POOL WORLD - descubrir: barra de generos + "nuevo para ti" + vista calendario, "escuchar este pack",
 * contador real de DJs suscritos y opiniones (de opiniones.json, solo opiniones REALES con permiso del cliente).
 * Usa lo que define pools.html (DATA, MONTHS, currentMonth, refreshView, cardFor, getTrackList, TRACKS,
 * showDownloadModal, esc...) y DPW, DPWTracks, DPWPlayer.
 */
'use strict';

// ============================================================
// ESTADO
// ============================================================
let currentGenre = null;          // id de genero o null
let onlyNew = false;              // solo lo nuevo desde la ultima visita
let viewMode = (() => { try { return localStorage.getItem('dpw_view') === 'cal' ? 'cal' : 'list'; } catch (e) { return 'list'; } })();

// ============================================================
// "NUEVO PARA TI": lo subido desde la ultima visita
// localStorage.dpw_seen = { t, keys: ["fecha|pool|nombre", ...] } (lo que habia la ultima vez).
// sessionStorage.dpw_new = lo nuevo calculado al entrar (asi no se pierde al recargar en la misma visita).
// La primera visita no marca nada.
// ============================================================
let NEW_KEYS = new Set();          // "fecha|pool"
function packKeys(data) {
  const out = [];
  Object.keys(data.days).forEach(date => Object.keys(data.days[date]).forEach(pool =>
    data.days[date][pool].forEach(f => out.push(date + '|' + pool + '|' + f.name))));
  return out;
}
function computeNewSinceLastVisit(data) {
  try {
    const cached = sessionStorage.getItem('dpw_new');
    if (cached) { NEW_KEYS = new Set(JSON.parse(cached)); return; }
    const all = packKeys(data);
    const prev = JSON.parse(localStorage.getItem('dpw_seen') || 'null');
    const fresh = new Set();
    if (prev && Array.isArray(prev.keys)) {
      const seen = new Set(prev.keys);
      all.forEach(k => { if (!seen.has(k)) fresh.add(k.split('|').slice(0, 2).join('|')); });
    }
    NEW_KEYS = fresh;
    sessionStorage.setItem('dpw_new', JSON.stringify([...fresh]));
    localStorage.setItem('dpw_seen', JSON.stringify({ t: new Date().toISOString(), keys: all }));
  } catch (e) { NEW_KEYS = new Set(); /* sin almacenamiento: no se marca nada */ }
}
function isNewForYou(pool, date) { return NEW_KEYS.has(date + '|' + pool); }
function newMarkHtml(pool, date) {
  return isNewForYou(pool, date) ? '<span class="new-dot" title="Nuevo desde tu ultima visita"></span>' : '';
}

// ============================================================
// FILTROS (genero / solo nuevo) sobre los dias que se van a pintar
// ============================================================
/** @returns {{days: object[], needsTracks: boolean}} */
function discoverView(days) {
  let needsTracks = false;
  const keep = (pool, date) => {
    if (onlyNew && !isNewForYou(pool, date)) return false;
    if (!currentGenre) return true;
    const tracks = getTrackList(pool, date);
    if (!tracks && !TRACKS.has(date.slice(0, 7))) needsTracks = true;
    return DPWTracks.packHasGenre(pool, tracks, currentGenre);
  };
  const out = days.map(d => Object.assign({}, d, { pools: d.pools.filter(p => keep(p, d.date)) })).filter(d => d.pools.length);
  return { days: out, needsTracks };
}
function setGenre(id) { currentGenre = id || null; refreshView(); }
function setOnlyNew(v) { onlyNew = !!v; refreshView(); }
function setViewMode(m) {
  viewMode = m === 'cal' ? 'cal' : 'list';
  try { localStorage.setItem('dpw_view', viewMode); } catch (e) { /* sin almacenamiento */ }
  refreshView();
}

// Barra: generos + nuevo para ti + lista/calendario
function renderViewBar() {
  const bar = document.getElementById('view-bar');
  if (!bar) return;
  const chip = (action, value, label, active, extra) =>
    '<button type="button" data-action="' + action + '" data-value="' + esc(value) + '" class="flex-shrink-0 px-3 py-1.5 rounded-full text-[10px] sm:text-[11px] font-black tracking-widest transition-all ' +
    (active ? 'bg-brand-neon text-white shadow-[0_0_12px_rgba(37,99,235,.45)]' : 'border border-zinc-700 bg-[#0a0a16]/80 text-zinc-300 hover:border-fuchsia-400 hover:text-fuchsia-300') + (extra || '') + '">' + label + '</button>';
  const newCount = NEW_KEYS.size;
  bar.innerHTML =
    '<div class="flex flex-wrap items-center justify-between gap-3">' +
      '<div class="order-2 sm:order-1 w-full sm:w-auto sm:flex-1 min-w-0 flex items-center gap-2 overflow-x-auto no-scrollbar py-1 -my-1 genre-scroll">' +
        '<span class="flex-shrink-0 text-[10px] font-black tracking-widest text-zinc-500 mr-1">GÉNERO</span>' +
        chip('genre', '', 'TODOS', !currentGenre) +
        DPWTracks.genres().map(g => chip('genre', g.id, esc(g.label), currentGenre === g.id)).join('') +
        (newCount ? chip('only-new', onlyNew ? '' : '1', '★ NUEVO PARA TI (' + newCount + ')', onlyNew, ' !border-pink-500/60') : '') +
      '</div>' +
      '<div class="order-1 sm:order-2 ml-auto flex-shrink-0 inline-flex rounded-lg border border-zinc-700 overflow-hidden text-[10px] font-black tracking-widest">' +
        '<button type="button" data-action="view-mode" data-value="list" class="px-3 py-1.5 ' + (viewMode === 'list' ? 'bg-brand-neon text-white' : 'bg-[#0a0a16]/80 text-zinc-400 hover:text-white') + '">☰ LISTA</button>' +
        '<button type="button" data-action="view-mode" data-value="cal" class="px-3 py-1.5 ' + (viewMode === 'cal' ? 'bg-brand-neon text-white' : 'bg-[#0a0a16]/80 text-zinc-400 hover:text-white') + '">▦ CALENDARIO</button>' +
      '</div>' +
    '</div>';
}

// ============================================================
// VISTA CALENDARIO: cuadricula del mes con los logos de las pools de cada dia
// ============================================================
const WEEK_DAYS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
const CAL_MAX_LOGOS = 6;
function calLogo(pool, date) {
  const inner = POOL_LOGOS.has(pool)
    ? '<img src="img/pools/' + esc(pool.toLowerCase().replace(/ /g, '-')) + '.jpg?v=' + POOL_LOGOS_VERSION + '" alt="' + esc(pool) + '" class="w-full h-full object-cover" loading="lazy" decoding="async">'
    : '<span class="w-full h-full flex items-center justify-center text-[8px] font-black leading-none text-white bg-gradient-to-br from-brand-neon/70 to-fuchsia-700/70">' + esc(pool.slice(0, 3)) + '</span>';
  return '<button type="button" data-action="download" data-pool="' + esc(pool) + '" data-date="' + esc(date) + '" title="' + esc(pool) + '" class="relative w-7 h-7 sm:w-9 sm:h-9 rounded-md overflow-hidden ring-1 ring-white/10 hover:ring-brand-neon hover:scale-110 transition-transform">' + inner +
    (isNewForYou(pool, date) ? '<span class="absolute top-0 right-0 w-2 h-2 rounded-full bg-pink-500 ring-1 ring-black"></span>' : '') + '</button>';
}
function renderCalendar(days, monthId) {
  const c = document.getElementById('sections-container');
  const byDate = {};
  days.forEach(d => { byDate[d.date] = d; });
  const [y, m] = monthId.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1));
  const lead = (first.getUTCDay() + 6) % 7;                 // lunes = 0
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cells = [];
  for (let i = 0; i < lead; i++) cells.push('<div class="hidden sm:block"></div>');
  for (let d = 1; d <= daysInMonth; d++) {
    const date = monthId + '-' + String(d).padStart(2, '0');
    const info = byDate[date];
    const pools = info ? info.pools : [];
    const more = pools.length - CAL_MAX_LOGOS;
    cells.push(
      '<div class="rounded-xl border ' + (pools.length ? 'border-brand-neon/50 bg-[#0a0a16]/85' : 'border-white/5 bg-[#0a0a16]/40') + ' p-1.5 sm:p-2 min-h-[64px] sm:min-h-[104px] flex flex-col' + (pools.length ? '' : ' hidden sm:flex') + '">' +
        (pools.length
          ? '<button type="button" data-action="cal-day" data-date="' + date + '" class="self-start text-xs sm:text-sm font-black text-white hover:text-brand-neon">' + d + ' <span class="sm:hidden text-[10px] text-zinc-500 font-bold">' + WEEK_DAYS[(lead + d - 1) % 7] + '</span></button>'
          : '<span class="text-xs sm:text-sm font-bold text-zinc-600">' + d + '</span>') +
        '<div class="mt-1 flex flex-wrap gap-1">' + pools.slice(0, CAL_MAX_LOGOS).map(p => calLogo(p, date)).join('') +
          (more > 0 ? '<button type="button" data-action="cal-day" data-date="' + date + '" class="w-7 h-7 sm:w-9 sm:h-9 rounded-md bg-zinc-800 text-[10px] font-black text-zinc-300 hover:bg-brand-neon hover:text-white">+' + more + '</button>' : '') +
        '</div>' +
      '</div>');
  }
  c.innerHTML =
    '<div class="rounded-3xl border border-brand-neon/40 bg-[#0a0a16]/70 p-3 sm:p-5">' +
      '<div class="hidden sm:grid grid-cols-7 gap-2 mb-2">' + WEEK_DAYS.map(w => '<div class="text-center text-[10px] font-black tracking-widest text-zinc-500">' + w + '</div>').join('') + '</div>' +
      '<div class="grid grid-cols-4 sm:grid-cols-7 gap-1.5 sm:gap-2">' + cells.join('') + '</div>' +
      (days.length ? '' : '<p class="text-center text-sm text-zinc-500 font-bold tracking-widest py-6">NO HAY PUBLICACIONES CON ESTE FILTRO</p>') +
      '<p class="mt-3 text-[10px] text-zinc-500 text-center">Pulsa un logo para abrir el pack, o el numero del dia para verlo en la lista.</p>' +
    '</div>';
}
// Del calendario a la lista, en ese dia
function goToDay(date) {
  setViewMode('list');
  requestAnimationFrame(() => {
    const sec = document.querySelector('#sections-container section[data-date="' + date + '"]');
    if (sec) { sec.classList.add('visible'); window.scrollTo({ top: sec.getBoundingClientRect().top + window.scrollY - 100, behavior: 'smooth' }); }
  });
}

// ============================================================
// "▶ ESCUCHAR ESTE PACK": suenan seguidas las vistas previas de esa pool ese dia
// ============================================================
async function playPack(btn) {
  const { pool, date } = btn.dataset;
  const label = btn.querySelector('span');
  const old = label ? label.textContent : '';
  if (label) label.textContent = 'CARGANDO...';
  try {
    await TRACKS.ensure([date.slice(0, 7)]);
    const map = await DPWPlayer.loadMap(date);
    const items = (getTrackList(pool, date) || []).map(track => ({ src: map && DPWPlayer.urlFrom(map, pool, track), track, pool, date })).filter(x => x.src);
    if (!items.length || !DPWPlayer.playQueue(items, 0)) {
      if (label) { label.textContent = 'SIN VISTA PREVIA'; setTimeout(() => { label.textContent = old; }, 2000); }
      return;
    }
  } catch (e) { /* sin red: se deja el boton como estaba */ }
  if (label && label.textContent === 'CARGANDO...') label.textContent = old;
}

// ============================================================
// CONTADOR REAL DE DJS + OPINIONES REALES
// ============================================================
let MEMBER_COUNT = null;
function loadMemberCount() {
  return DPWGitHub.fetchKeysPublic().then(keys => {
    MEMBER_COUNT = keys && Array.isArray(keys.principals) ? keys.principals.filter(p => p.kind === 'member').length : null;
    renderMemberCount();
  }).catch(() => {});
}
function renderMemberCount() {
  const el = document.getElementById('stat-djs');
  if (!el || !MEMBER_COUNT) return;
  el.textContent = '+' + MEMBER_COUNT;
  el.parentElement.classList.remove('hidden');
  const cta = document.getElementById('cta-djs');
  if (cta) cta.textContent = '+' + MEMBER_COUNT + ' DJS YA DESCARGAN AQUÍ';
  const op = document.getElementById('op-djs');
  if (op) op.textContent = '+' + MEMBER_COUNT + ' DJs ya descargan aquí';
}

// opiniones.json = [{ "nombre": "...", "ciudad": "...", "texto": "...", "estrellas": 5 }]
// SOLO opiniones de clientes reales que hayan dado permiso para publicarlas. Vacio = la seccion no sale.
// Vista previa del diseño: con ?ver=opiniones en la direccion se cargan opiniones-ejemplo.json (inventadas)
// con un aviso de "ejemplo". Quien entra a la web normal nunca las ve.
const OPINIONS_PREVIEW = /[?&]ver=opiniones\b/.test(location.search);
function renderOpinions() {
  const box = document.getElementById('opiniones');
  if (!box) return;
  fetchJson(OPINIONS_PREVIEW ? 'opiniones-ejemplo.json' : 'opiniones.json').then(list => {
    const ok = (Array.isArray(list) ? list : []).filter(o => o && typeof o.texto === 'string' && o.texto.trim() && typeof o.nombre === 'string' && o.nombre.trim()).slice(0, 12);
    if (!ok.length) { box.classList.add('hidden'); return; }
    const stars = n => '★★★★★'.slice(0, Math.max(1, Math.min(5, Number(n) || 5)));
    box.innerHTML =
      (OPINIONS_PREVIEW ? '<p class="text-center text-[10px] font-black tracking-widest text-amber-300 mb-3">VISTA PREVIA CON OPINIONES DE EJEMPLO · SOLO SE VE CON ESTE ENLACE</p>' : '') +
      '<div class="text-center mb-6"><p class="text-[10px] font-black tracking-[0.25em] text-pink-400">OPINIONES</p><h2 class="text-xl sm:text-2xl font-black tracking-widest text-white">LO QUE DICEN LOS DJS</h2>' +
      '<p id="op-djs" class="text-xs text-zinc-400 font-bold tracking-wider mt-1">' + (MEMBER_COUNT ? '+' + MEMBER_COUNT + ' DJs ya descargan aquí' : '') + '</p></div>' +
      '<div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">' + ok.map(o =>
        '<figure class="rounded-2xl border border-white/10 bg-[#0a0a16]/85 p-5">' +
          '<p class="text-amber-400 text-sm tracking-widest">' + stars(o.estrellas) + '</p>' +
          '<blockquote class="mt-2 text-sm text-zinc-200 leading-relaxed">“' + esc(o.texto.trim()) + '”</blockquote>' +
          '<figcaption class="mt-3 text-[11px] font-black tracking-wider text-zinc-400">' + esc(o.nombre.trim()) + (o.ciudad ? ' · <span class="text-zinc-500">' + esc(String(o.ciudad)) + '</span>' : '') + '</figcaption>' +
        '</figure>').join('') + '</div>';
    box.classList.remove('hidden');
  });
}
