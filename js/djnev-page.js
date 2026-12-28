/* DJ POOL WORLD - paginas de PACKS VIP (djnev.html, 2teamdjs.html...): packs de un DJ por categorias, con vista previa
 * y descarga. Cada pagina dice cual es con window.DPW_PACKS = { col, dir, label, catOrder?, coverVersion? } antes de cargar
 * este archivo (sin eso es DJ NEV). Las rutas de abajo usan <dir>: djnev/, 2teamdjs/...
 * Datos:
 *  - dpw-data/pools.json -> packs [{id, col:'DJ NEV', cat, name}] (catalogo publico, SIN enlaces)
 *  - dpw-data/pools.enc  -> los mismos packs con su enlace (solo con sesion; ver loadLinks)
 *  - djnev/catalog.json  -> { packs: { id: { tracks: [..], cover: true } } } (canciones y si hay caratula)
 *  - djnev/previews.json -> { id: { cancion: "<FileId>/<id16>" } } (trozos de 30 s en OpenDrive)
 *  - packs-size.json     -> nombre publicado -> bytes
 * Usa DPW, DPWAuth, DPWGitHub, DPWKeys, DPWTracks y DPWPlayer. Nada de datos va dentro de JS en linea (data-action).
 */
'use strict';

const esc = DPW.esc;
const CFG = Object.assign({ col: 'DJ NEV', dir: 'djnev', label: 'DJ NEV', coverVersion: 2,
  catOrder: ['PACK VIP', 'MASHUP Y EXTENDED', 'PACKCHANGA', 'MÍTICAS', 'ARTISTAS', 'ESPECIALES', 'SUMMER'] }, window.DPW_PACKS || {});
const COLLECTION = CFG.col;
const SUFFIX_RE = / - Dj Pool World \[DPW\]$/i;
// Orden de las categorias en la pagina (las que no esten aqui van al final, por orden alfabetico)
const CAT_ORDER = CFG.catOrder || [];
const CAT_STYLE = {
  'PACK VIP': 'from-blue-700 to-indigo-950', 'MASHUP Y EXTENDED': 'from-fuchsia-700 to-purple-950',
  'PACKCHANGA': 'from-orange-600 to-rose-900', 'MÍTICAS': 'from-amber-600 to-zinc-950', 'ARTISTAS': 'from-pink-600 to-zinc-950',
  'ESPECIALES': 'from-cyan-700 to-blue-950', 'SUMMER': 'from-yellow-500 to-orange-800'
};
const COVER_VERSION = CFG.coverVersion; // subir (en la pagina) si se cambian las caratulas

let PACKS = [];        // [{id, cat, name, title, vol}]
let CATALOG = {};      // id -> {tracks, cover}
let PREVIEWS = null;   // id -> {cancion: ref}
let SIZES = {};
let currentCat = '';
let query = '';

// ============================================================
// CARGA
// ============================================================
function fetchJson(url, opts) {
  return fetch(url, opts || { cache: 'no-cache' }).then(r => (r.ok ? r.json() : null)).catch(() => null);
}
function volumeOf(title) {
  const m = /vol\.?\s*(\d+)/i.exec(title);
  return m ? Number(m[1]) : null;
}
function titleOf(name) { return String(name).replace(SUFFIX_RE, ''); }

function loadPacks() {
  return fetch(DPW.DATA_PATH + '?t=' + Date.now(), { cache: 'no-store' })
    .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
    .then(json => {
      const ok = DPW.validate(json, { public: true }).ok;
      return DPW.packsList(ok ? json : DPW.sanitize(json, { public: true }))
        .filter(p => p.col === COLLECTION)
        .map(p => ({ id: p.id, cat: p.cat, name: p.name, title: titleOf(p.name), vol: volumeOf(p.name) }));
    });
}
function loadPreviews() {
  if (!PREVIEWS) PREVIEWS = fetchJson(CFG.dir + '/previews.json').then(m => (m && typeof m === 'object' ? m : {}));
  return PREVIEWS;
}

// ============================================================
// UTILIDADES
// ============================================================
function fold(s) { return String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); }
function tracksOf(id) { return (CATALOG[id] && Array.isArray(CATALOG[id].tracks)) ? CATALOG[id].tracks : []; }
function formatBytes(n) {
  if (!Number.isFinite(n) || n <= 0) return '';
  const gb = n / 1073741824;
  if (gb >= 1) return gb.toLocaleString('es-ES', { maximumFractionDigits: 1, minimumFractionDigits: 1 }) + ' GB';
  return Math.max(1, Math.round(n / 1048576)).toLocaleString('es-ES') + ' MB';
}
function sizeOf(p) { return formatBytes(Number(SIZES[p.name])); }
function catRank(c) {
  const i = CAT_ORDER.indexOf(c);
  if (i >= 0) return i;
  return /^\d{4}$/.test(c) ? CAT_ORDER.length + (3000 - Number(c)) : CAT_ORDER.length + 5000;
}
function categories() {
  return [...new Set(PACKS.map(p => p.cat))].sort((a, b) => catRank(a) - catRank(b) || a.localeCompare(b));
}
// Lo mas nuevo arriba: por numero de volumen (de mayor a menor) y luego por nombre
function sortPacks(list) {
  return list.slice().sort((a, b) => (b.vol || 0) - (a.vol || 0) || a.title.localeCompare(b.title, 'es'));
}
// ============================================================
// PINTAR
// ============================================================
function coverHtml(p) {
  const info = CATALOG[p.id];
  if (info && info.cover) {
    return '<img src="img/' + CFG.dir + '/' + esc(p.id) + '.jpg?v=' + COVER_VERSION + '" alt="' + esc(p.title) + '" loading="lazy" decoding="async" class="absolute inset-0 w-full h-full object-cover rounded-[14px]">';
  }
  const hue = CAT_STYLE[p.cat] || 'from-sky-700 to-zinc-950';
  return '<div class="absolute inset-0 rounded-[14px] bg-gradient-to-br ' + hue + ' flex flex-col items-center justify-center text-center p-3">' +
    '<span class="text-[10px] font-black tracking-[0.3em] text-white/70">' + esc(CFG.label) + '</span>' +
    '<span class="mt-1 text-sm sm:text-base font-black uppercase text-white leading-tight line-clamp-2">' + esc(p.title.replace(new RegExp(CFG.label.replace(/\s+/g, '\\s*'), 'ig'), '').trim()) + '</span>' +
    (p.vol ? '<span class="mt-2 px-2 py-0.5 rounded bg-black/40 text-xs font-black text-white">VOL.' + p.vol + '</span>' : '') +
  '</div>';
}
function cardHtml(p, hits) {
  const n = tracksOf(p.id).length;
  const size = sizeOf(p);
  return '<article class="nev-card">' +
    '<div class="nev-cover aspect-square bg-black">' +
      '<button type="button" data-action="open" data-id="' + esc(p.id) + '" class="absolute inset-0 w-full h-full rounded-[14px] overflow-hidden" aria-label="Ver ' + esc(p.title) + '">' + coverHtml(p) + '</button>' +
      (n ? '<button type="button" data-action="play-pack" data-id="' + esc(p.id) + '" class="nev-play absolute bottom-2 right-2 w-11 h-11 rounded-full bg-gradient-to-br from-fuchsia-600 to-brand-neon text-white flex items-center justify-center shadow-[0_0_16px_rgba(217,70,239,.6)]" title="Escuchar el pack" aria-label="Escuchar ' + esc(p.title) + '">' +
        '<svg class="w-4 h-4 ml-0.5" viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.5v15a1 1 0 001.52.85l12-7.5a1 1 0 000-1.7l-12-7.5A1 1 0 007 4.5z"/></svg></button>' : '') +
    '</div>' +
    '<button type="button" data-action="open" data-id="' + esc(p.id) + '" class="block w-full text-left mt-2.5">' +
      '<h3 class="text-xs sm:text-sm font-bold text-zinc-100 leading-snug line-clamp-2" title="' + esc(p.title) + '">' + esc(p.title) + '</h3>' +
      '<p class="text-[10px] text-zinc-500 mt-1 font-bold tracking-wider">' + (n ? n + ' TRACKS' : '') + (n && size ? ' · ' : '') + esc(size) + '</p>' +
      (hits ? '<p class="text-[10px] text-fuchsia-400 mt-0.5 font-bold">' + hits + (hits === 1 ? ' canción coincide' : ' canciones coinciden') + '</p>' : '') +
    '</button>' +
  '</article>';
}
function gridHtml(list, hitsById) {
  return '<div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4 sm:gap-6">' +
    list.map(p => cardHtml(p, hitsById ? hitsById[p.id] : 0)).join('') + '</div>';
}
function sectionHtml(title, list, hitsById) {
  return '<section>' +
    '<div class="flex items-end justify-between gap-3 mb-4">' +
      '<h2 class="text-xl sm:text-2xl font-black tracking-wider text-white">' + esc(title) + ' <span class="text-sm text-zinc-500 font-bold">(' + list.length + ')</span></h2>' +
    '</div>' +
    '<div class="neon-line mb-5"></div>' +
    gridHtml(list, hitsById) +
  '</section>';
}

function renderCats() {
  const counts = {};
  PACKS.forEach(p => { counts[p.cat] = (counts[p.cat] || 0) + 1; });
  const chip = (value, label, n) => '<button type="button" data-action="cat" data-value="' + esc(value) + '" class="nev-chip' + (currentCat === value ? ' active' : '') +
    ' flex-shrink-0 whitespace-nowrap px-4 py-2 rounded-full border border-zinc-700 bg-[#0c0c14]/70 text-[11px] font-black tracking-widest text-zinc-300 hover:border-fuchsia-400 hover:text-white transition-all">' +
    esc(label) + ' <span class="opacity-70">' + n + '</span></button>';
  document.getElementById('nev-cats').innerHTML = chip('', 'TODOS', PACKS.length) + categories().map(c => chip(c, c, counts[c])).join('');
}

function render() {
  renderCats();
  const grid = document.getElementById('nev-grid');
  const status = document.getElementById('nev-status');
  let list = currentCat ? PACKS.filter(p => p.cat === currentCat) : PACKS;
  let hitsById = null;
  const q = fold(query.trim());
  if (q) {
    hitsById = {};
    list = list.filter(p => {
      const inTitle = fold(p.title).includes(q);
      const hits = tracksOf(p.id).filter(t => fold(t).includes(q)).length;
      if (hits) hitsById[p.id] = hits;
      return inTitle || hits > 0;
    });
  }
  status.classList.toggle('hidden', list.length > 0);
  if (!list.length) {
    status.textContent = q ? 'No hay packs ni canciones con "' + query.trim() + '".' : 'Todavía no hay packs aquí.';
    grid.innerHTML = '';
    return;
  }
  if (q || currentCat) {
    grid.innerHTML = sectionHtml(q ? 'RESULTADOS' : currentCat, sortPacks(list), hitsById);
    return;
  }
  grid.innerHTML = categories().map(c => sectionHtml(c, sortPacks(list.filter(p => p.cat === c)))).join('');
}

function renderStats() {
  document.getElementById('stat-packs').textContent = PACKS.length.toLocaleString('es-ES');
  document.getElementById('stat-tracks').textContent = PACKS.reduce((n, p) => n + tracksOf(p.id).length, 0).toLocaleString('es-ES');
  document.getElementById('stat-cats').textContent = categories().length;
}

// ============================================================
// VENTANA DEL PACK (canciones con vista previa + descarga)
// ============================================================
function packById(id) { return PACKS.find(p => p.id === id) || null; }

function trackListHtml(p) {
  const list = tracksOf(p.id);
  if (!list.length) return '';
  return '<div class="mb-4">' +
    '<div class="flex items-center justify-between gap-2 mb-2">' +
      '<p class="text-xs font-bold tracking-wider text-zinc-400">CONTENIDO (' + list.length + ' tracks)</p>' +
      '<button type="button" data-action="play-pack" data-id="' + esc(p.id) + '" class="px-3 py-1.5 rounded-lg bg-gradient-to-r from-fuchsia-600 to-pink-600 text-white text-[10px] font-black tracking-widest">▶ ESCUCHAR EL PACK</button>' +
    '</div>' +
    '<div class="rounded-lg bg-[#0a0a0e] border border-zinc-800/50 max-h-[45vh] overflow-y-auto">' +
      '<div class="p-3 space-y-0.5" data-pv-list>' +
        list.map((t, i) => {
          const s = splitBpm(t);
          const tags = trackTagsHtml(t, s.bpm);
          return '<div class="flex items-center gap-2 py-1.5 px-2 rounded text-xs text-zinc-400 hover:bg-zinc-800/50 hover:text-zinc-200 transition-colors">' +
            '<span class="text-zinc-600 font-mono text-[10px] w-5 text-right flex-shrink-0">' + (i + 1) + '</span>' +
            '<span class="pv-slot flex-shrink-0 w-[22px]" data-track="' + esc(t) + '"></span>' +
            DPWSongs.slotHtml(t, 'pack|' + CFG.dir + '|' + p.id) +
            '<span class="min-w-0 flex-1 break-words leading-snug" title="' + esc(DPWTracks.cleanName(t)) + '">' + esc(s.name) +
              (tags ? '<span class="flex flex-wrap gap-1 mt-0.5">' + tags + '</span>' : '') + '</span>' +
          '</div>';
        }).join('') +
      '</div>' +
    '</div>' +
  '</div>';
}
// BPM al final del nombre ("... 90 Bpm", y en las transiciones "... 95 110 Bpm"): sale como etiqueta azul debajo
// (igual que en las pools) y se quita del nombre para no repetirlo.
const BPM_END_RE = /\s+(\d{2,3})(?:\s*(?:-|>|a|to)?\s*(\d{2,3}))?\s*bpm$/i;
function splitBpm(track) {
  const name = DPWTracks.cleanName(track);
  const m = BPM_END_RE.exec(name);
  const ok = n => n >= 60 && n <= 200;
  if (m && ok(+m[1]) && (!m[2] || ok(+m[2]))) {
    return { name: name.slice(0, m.index).trim(), bpm: m[2] && m[2] !== m[1] ? m[1] + ' → ' + m[2] : m[1] };
  }
  const b = DPWTracks.parseBpm(track);
  return { name: name, bpm: b ? String(b) : '' };
}
function trackTagsHtml(track, bpm) {
  const key = DPWTracks.parseKey(track);
  return (bpm ? '<span class="tag-bpm">' + esc(bpm) + ' BPM</span>' : '') + (key ? '<span class="tag-key">' + esc(key) + '</span>' : '');
}

function fillSlots(p, box) {
  DPWSongs.fill(box);
  loadPreviews().then(map => {

    box.querySelectorAll('.pv-slot[data-track]').forEach(slot => {
      const track = slot.dataset.track;
      DPWPlayer.fill(slot, { track: track, pool: p.title, date: COLLECTION }, DPWPlayer.urlFrom(map, p.id, track));
    });
  });
}
function downloadHtml(p, link) {
  if (!link) return '<p class="text-zinc-500 text-sm text-center py-6">Este pack todavía no tiene enlace.</p>';
  const size = sizeOf(p);
  return '<a href="' + esc(DPW.directUrl(link.url)) + '" target="_blank" rel="noopener noreferrer" class="flex items-center gap-3 px-4 py-3 rounded-lg bg-[#0c0c10] border border-zinc-800 hover:border-fuchsia-500/60 hover:bg-fuchsia-500/5 transition-all duration-200 group">' +
    '<svg class="w-5 h-5 text-fuchsia-400 flex-shrink-0 group-hover:scale-110 transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M9 19l3 3m0 0l3-3m-3 3V10"/></svg>' +
    '<div class="flex-1 min-w-0">' +
      '<p class="text-sm font-bold text-zinc-200 break-words group-hover:text-fuchsia-300 transition-colors">' + esc(link.name) + '</p>' +
      (size ? '<p class="text-[10px] font-bold text-zinc-300">' + esc(size) + '</p>' : '') +
    '</div>' +
  '</a>';
}
function openPack(id) {
  const p = packById(id);
  if (!p) return;
  openPack.current = id;
  const user = DPWAuth.getCurrentUser();
  const linksEl = document.getElementById('dl-modal-links');
  const noAuth = document.getElementById('dl-modal-noauth');
  document.getElementById('dl-modal-title').textContent = p.title;
  document.getElementById('dl-modal-sub').textContent = CFG.label + ' · ' + p.cat;
  const tracks = trackListHtml(p);
  if (!user) {
    linksEl.innerHTML = tracks;
    noAuth.classList.remove('hidden');
  } else {
    noAuth.classList.add('hidden');
    const link = LINKS ? DPW.packsList(LINKS).find(x => x.id === id) : null;
    linksEl.innerHTML = tracks + (LINKS ? downloadHtml(p, link) : '<p class="text-zinc-500 text-sm text-center py-6" id="dl-links-wait">Cargando enlace...</p>');
    if (!LINKS) {
      loadLinks().then(() => {
        if (openPack.current === id && isOpen('download-modal')) openPack(id);
      }, err => {
        const w = document.getElementById('dl-links-wait');
        if (w) { w.textContent = err.message; w.className = 'text-red-400 text-sm text-center py-6'; }
        if (err.expired) noAuth.classList.remove('hidden');
      });
    }
  }
  showModal('download-modal');
  fillSlots(p, linksEl);
}
function playPack(id) {
  const p = packById(id);
  if (!p) return;
  loadPreviews().then(map => {

    const items = tracksOf(id).map(t => ({ src: DPWPlayer.urlFrom(map, id, t), track: t, pool: p.title, date: COLLECTION })).filter(x => x.src);
    if (!items.length) { alert('Este pack todavía no tiene vista previa.'); return; }
    DPWPlayer.playQueue(items, 0);
  });
}

// ============================================================
// ENLACES (pools.enc descifrado con la clave abierta al entrar; los packs van dentro)
// ============================================================
let LINKS = null;
let linksPromise = null;
function sessionExpired() {
  const e = new Error('Tu sesión ha caducado. Vuelve a iniciar sesión.');
  e.expired = true;
  return e;
}
function loadLinks() {
  if (!DPWAuth.getCurrentUser()) { dropLinks(); return Promise.reject(sessionExpired()); }
  if (LINKS) return Promise.resolve(LINKS);
  const c = DPWGitHub.getCk() || {};
  if (!linksPromise) {
    linksPromise = Promise.all([DPWGitHub.fetchKeysPublic(), DPWGitHub.fetchEncPublic()])
      .then(async ([keys, box]) => {
        if (!keys) throw new Error('Los enlaces no están disponibles ahora mismo.');
        let ck = c.ck;
        if (keys.kid !== c.kid && box.kid === c.kid) keys = Object.assign({}, keys, { kid: c.kid, history: {} });
        if (keys.kid !== c.kid) {
          const s = DPWGitHub.session();
          if (!s || !s.mk) throw sessionExpired();
          const r = await DPWKeys.unlockAdmin(keys, s.mk);
          if (r.status !== 'ok') throw new Error('Tu acceso de admin a los enlaces todavía no está activado (entra en el PANEL ADMIN).');
          ck = r.ck;
          DPWGitHub.setCk(ck, keys.kid);
        }
        let text;
        try { text = await DPWKeys.decryptPools(keys, ck, box); } catch (e) { throw sessionExpired(); }
        LINKS = DPW.sanitize(JSON.parse(text));
        return LINKS;
      })
      .catch(err => {
        linksPromise = null;
        if (err.expired) { DPWAuth.logout(); updateUserUI(); }
        throw err;
      });
  }
  return linksPromise;
}
function dropLinks() { LINKS = null; linksPromise = null; }

// Canciones sueltas (js/dpw-songs.js): sesion + enlace del pack
DPWSongs.configure({
  isLoggedIn: () => !!DPWAuth.getCurrentUser(),
  needLogin: () => showLoginModal(),
  packUrl: (ref) => loadLinks().then(L => {
    const id = ref.split('|')[2];
    const p = DPW.packsList(L).find(x => x.id === id);
    return p ? p.url : null;
  })
});

// ============================================================
// CUENTA (login, menu de usuario, ventanas)
// ============================================================
function isOpen(id) { return !document.getElementById(id).classList.contains('hidden'); }
function showModal(id) { const m = document.getElementById(id); m.classList.remove('hidden'); m.classList.add('flex'); }
function hideModal(id) { const m = document.getElementById(id); m.classList.add('hidden'); m.classList.remove('flex'); }
function showSubscribeModal() { showModal('subscribe-modal'); }
function hideSubscribeModal() { hideModal('subscribe-modal'); }
function hideDownloadModal() { hideModal('download-modal'); }
function hideLoginModal() { hideModal('login-modal'); }
function showLoginModal() {
  document.getElementById('login-error').classList.add('hidden');
  document.getElementById('login-user').value = '';
  document.getElementById('login-pass').value = '';
  showModal('login-modal');
  document.getElementById('login-user').focus();
}

let loginBusy = false;
async function handleLogin(e) {
  e.preventDefault();
  if (loginBusy) return;
  const errEl = document.getElementById('login-error');
  const btn = document.getElementById('login-submit');
  errEl.classList.add('hidden');
  loginBusy = true;
  btn.disabled = true;
  btn.textContent = 'COMPROBANDO...';
  try {
    const r = await DPWAuth.login(document.getElementById('login-user').value, document.getElementById('login-pass').value);
    if (r.ok) {
      dropLinks();
      hideLoginModal();
      updateUserUI();
      loadLinks().catch(() => {});
    } else {
      errEl.textContent = r.error;
      errEl.classList.remove('hidden');
    }
  } catch (err) {
    errEl.textContent = 'No se pudo iniciar sesión: ' + err.message;
    errEl.classList.remove('hidden');
  } finally {
    loginBusy = false;
    btn.disabled = false;
    btn.textContent = 'ENTRAR';
  }
}
function logout() {
  DPWAuth.logout();
  dropLinks();
  updateUserUI();
}
function updateUserUI() {
  const u = DPWAuth.getCurrentUser();
  const isAdmin = !!u && u.role === 'admin';
  const itemClass = 'block w-full text-left px-4 py-2.5 text-xs tracking-wider font-extrabold transition-all duration-150';
  document.getElementById('user-display').textContent = u ? u.user.toUpperCase() : 'MI CUENTA';
  ['admin-badge', 'nav-admin', 'mobile-admin', 'footer-admin'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.classList.toggle('hidden', !isAdmin);
  });
  ['btn-subscribe', 'mobile-subscribe'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.classList.toggle('!hidden', !!u);
  });
  const why = document.getElementById('why-dpw');
  if (why) why.classList.toggle('hidden', !!u);
  const cta = document.getElementById('hero-cta');
  cta.classList.toggle('hidden', !!u);
  cta.classList.toggle('flex', !u);
  const dd = document.getElementById('user-dropdown');
  if (u) {
    dd.innerHTML =
      '<div class="px-4 py-3 border-b border-zinc-800">' +
        '<p class="text-sm font-black text-white">' + esc(u.user.toUpperCase()) + '</p>' +
        '<p class="text-[10px] text-zinc-500 font-bold tracking-widest mt-0.5">' + (isAdmin ? 'ADMINISTRADOR' : 'SUSCRIPTOR') + '</p>' +
        (!isAdmin && u.exp ? (u.exp < DPW.todayISO()
          ? '<p class="text-[10px] text-amber-400 font-bold tracking-wider mt-1.5">VENCIDA EL ' + esc(DPW.formatDate(u.exp)) + '</p><p class="text-[10px] text-zinc-500 mt-0.5">Renuévala en djpoolworld@gmail.com</p>'
          : '<p class="text-[10px] text-zinc-400 font-bold tracking-wider mt-1.5">ACTIVA HASTA ' + esc(DPW.formatDate(u.exp)) + '</p>') : '') +
      '</div>' +
      (isAdmin ? '<a href="admin.html" class="' + itemClass + ' text-brand-neon hover:bg-brand-neon hover:text-white">PANEL ADMIN</a>' : '') +
      '<button type="button" data-action="logout" class="' + itemClass + ' text-red-400 hover:bg-red-950 hover:text-red-300">CERRAR SESION</button>';
  } else {
    dd.innerHTML =
      '<div class="px-4 py-3 border-b border-zinc-800"><p class="text-xs text-zinc-500 font-bold tracking-wider">No has iniciado sesion</p></div>' +
      '<button type="button" data-action="login" class="' + itemClass + ' text-brand-neon hover:bg-brand-neon hover:text-black">INICIAR SESION</button>';
  }
}

// ============================================================
// EVENTOS
// ============================================================
document.addEventListener('click', e => {
  const area = document.getElementById('user-area');
  if (area) {
    if (e.target.closest('#btn-login')) area.classList.toggle('open');
    else if (!area.contains(e.target)) area.classList.remove('open');
  }
  if (e.target.id === 'login-modal') hideLoginModal();
  if (e.target.id === 'download-modal') hideDownloadModal();
  if (e.target.id === 'subscribe-modal') hideSubscribeModal();

  const el = e.target.closest('[data-action]');
  if (!el) return;
  const a = el.dataset.action;
  if (a === 'open') openPack(el.dataset.id);
  else if (a === 'play-pack') playPack(el.dataset.id);
  else if (a === 'cat') { currentCat = el.dataset.value || ''; render(); }
  else if (a === 'preview') DPWPlayer.toggle(el);
  else if (a === 'player-toggle') DPWPlayer.pauseOrPlay();
  else if (a === 'player-next') DPWPlayer.next();
  else if (a === 'player-prev') DPWPlayer.prev();
  else if (a === 'player-close') DPWPlayer.stop();
  else if (a === 'player-seek') DPWPlayer.seek(e);
  else if (a === 'logout') logout();
  else if (a === 'login') showLoginModal();
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { hideLoginModal(); hideDownloadModal(); hideSubscribeModal(); }
});
let searchTimer = null;
document.getElementById('nev-search').addEventListener('input', e => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => { query = e.target.value; render(); }, 200);
});
const scrollBtn = document.getElementById('scroll-top');
window.addEventListener('scroll', () => {
  const show = window.scrollY > 400;
  scrollBtn.classList.toggle('opacity-0', !show);
  scrollBtn.classList.toggle('invisible', !show);
  scrollBtn.classList.toggle('translate-y-4', !show);
}, { passive: true });

// ============================================================
// ARRANQUE
// ============================================================
updateUserUI();
Promise.all([
  loadPacks(),
  fetchJson(CFG.dir + '/catalog.json?v=' + Math.floor(Date.now() / 3600000)),
  fetchJson('packs-size.json?v=' + Math.floor(Date.now() / 3600000))
]).then(([packs, catalog, sizes]) => {
  PACKS = packs;
  CATALOG = (catalog && catalog.packs) || {};
  SIZES = sizes || {};
  renderStats();
  render();
}).catch(err => {
  const status = document.getElementById('nev-status');
  status.textContent = 'No se pudieron cargar los packs (' + err.message + '). Recarga la página.';
  status.classList.remove('hidden');
});
