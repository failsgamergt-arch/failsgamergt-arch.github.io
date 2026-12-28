/* DJ POOL WORLD - vista previa (trozos en OpenDrive: 30 s hasta marzo 2026, 60 s desde abril) y reproductor fijo abajo.
 *
 * previews/index.json = { days: [...] } y previews/<dia>.json = { "ARTISTA": { "cancion.mp3": "<FileId>/<id>" } }
 * -> https://web.opendrive.com/api/v1/download/file.json/<FileId>?inline=1 (solo referencias con ese formato exacto).
 * (Antes od.lk/d/<FileId>/<id>.mp3: od.lk pasa por Cloudflare y a veces no carga; ver DPW.directUrl.)
 *
 * Cada boton de play lleva la cancion (data-track/pool/date/src). Al pulsarlo, la lista que suena es la de
 * su contenedor [data-pv-list] (un pack, los resultados del buscador, las novedades o los favoritos):
 * al acabar una pasa a la siguiente. La barra de abajo tiene play/pausa, anterior, siguiente, avance y corazon.
 * Necesita DPW (dpw-data.js) y DPWTracks (dpw-tracks.js). Navegador: window.DPWPlayer.
 */
(function (root) {
  'use strict';
  var DPW = root.DPW, DPWTracks = root.DPWTracks;
  var REF_RE = /^[A-Za-z0-9_-]{10,64}\/[0-9a-f]{16}$/;
  var CLIP_BASE = 'https://web.opendrive.com/api/v1/download/file.json/';
  var SRC_RE = /^https:\/\/web\.opendrive\.com\/api\/v1\/download\/file\.json\/[A-Za-z0-9_-]{10,64}\?inline=1$/;
  var ICONS =
    '<svg class="i-play w-2.5 h-2.5 ml-px" viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.5v15a1 1 0 001.52.85l12-7.5a1 1 0 000-1.7l-12-7.5A1 1 0 007 4.5z"/></svg>' +
    '<svg class="i-pause w-2.5 h-2.5" viewBox="0 0 24 24" fill="currentColor"><path d="M6 4h4v16H6zM14 4h4v16h-4z"/></svg>';

  var days = null;            // Promise<Set<dia>>
  var maps = {};              // dia -> Promise<obj|null>
  var audio = null;
  var queue = [];             // [{ src, track, pool, date }]
  var pos = -1;
  var loading = false;
  var playToken = 0;
  var listeners = [];

  function fetchJson(url) {
    return fetch(url, { cache: 'no-cache' }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
  }

  /** @returns {Promise<object|null>} trozos de un dia */
  function loadMap(date) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return Promise.resolve(null);
    // un fallo de red no se queda guardado: se vuelve a pedir la proxima vez
    if (!days) days = fetchJson('previews/index.json').then(function (j) {
      if (!j || !Array.isArray(j.days)) { days = null; return new Set(); }
      return new Set(j.days);
    });
    return days.then(function (set) {
      if (!set.has(date)) return null;
      if (!maps[date]) maps[date] = fetchJson('previews/' + date + '.json').then(function (m) { if (!m) delete maps[date]; return m; });
      return maps[date];
    });
  }
  /** @returns {string|null} url del trozo de una cancion */
  function urlFrom(map, pool, track) {
    var byPool = map && Object.prototype.hasOwnProperty.call(map, pool) ? map[pool] : null;
    var ref = byPool && Object.prototype.hasOwnProperty.call(byPool, track) ? byPool[track] : null;
    return typeof ref === 'string' && REF_RE.test(ref) ? CLIP_BASE + ref.split('/')[0] + '?inline=1' : null;
  }

  function current() { return pos >= 0 ? queue[pos] : null; }
  function isPlaying() { return !!audio && !audio.paused; }

  /** Boton de play para una cancion (si tiene trozo). */
  function buttonHtml(item, url) {
    var c = current();
    var on = c && c.src === url && (isPlaying() || loading);
    return '<button type="button" data-action="preview" data-src="' + DPW.esc(url) + '" data-track="' + DPW.esc(item.track) +
      '" data-pool="' + DPW.esc(item.pool) + '" data-date="' + DPW.esc(item.date) + '" class="pv-btn' + (on ? ' playing' : '') + (on && loading ? ' loading' : '') +
      '" title="Escuchar vista previa" aria-label="Escuchar vista previa">' + ICONS + '</button>';
  }
  /** Rellena un hueco .pv-slot con el boton (si hay url). */
  function fill(slot, item, url) {
    if (slot && url) slot.innerHTML = buttonHtml(item, url);
  }

  function itemOf(btn) {
    var d = btn.dataset;
    return { src: d.src, track: d.track || '', pool: d.pool || '', date: d.date || '' };
  }

  // Marca como "sonando" todos los botones de la cancion actual (puede haber varios: buscador + pack...)
  function sync() {
    var c = current();
    var on = isPlaying() || loading;
    document.querySelectorAll('.pv-btn').forEach(function (b) {
      var me = !!c && b.dataset.src === c.src && on;
      b.classList.toggle('playing', me);
      b.classList.toggle('loading', me && loading);
    });
    renderBar();
    listeners.forEach(function (f) { try { f(c); } catch (e) { /* un oyente roto no para el reproductor */ } });
  }

  function ensureAudio() {
    if (audio) return audio;
    audio = new Audio();
    audio.preload = 'none';
    audio.addEventListener('playing', function () { loading = false; sync(); });
    audio.addEventListener('waiting', function () { loading = true; sync(); });
    audio.addEventListener('pause', function () { loading = false; sync(); });
    audio.addEventListener('ended', function () { if (!next()) sync(); });
    audio.addEventListener('error', function () { loading = false; if (!next()) sync(); });
    audio.addEventListener('timeupdate', renderProgress);
    return audio;
  }

  function playAt(i) {
    if (i < 0 || i >= queue.length) return false;
    var a = ensureAudio();
    pos = i;
    var src = queue[i].src;
    if (!SRC_RE.test(src)) { if (next()) return true; sync(); return false; }
    if (a.src !== src) a.src = src;
    loading = true;
    sync();
    // Cambiar de cancion mientras otra carga rechaza el play() anterior con AbortError: solo el ultimo cuenta.
    var token = ++playToken;
    a.play().catch(function (err) {
      if (token === playToken && (!err || err.name !== 'AbortError')) { loading = false; sync(); }
    });
    return true;
  }
  function next() { return pos + 1 < queue.length ? playAt(pos + 1) : false; }
  function prev() {
    if (audio && audio.currentTime > 3) { audio.currentTime = 0; return true; }
    return pos > 0 ? playAt(pos - 1) : false;
  }

  /** Boton de play pulsado: pausa/sigue si es la misma; si no, suena esa y la lista de su contenedor. */
  function toggle(btn) {
    var item = itemOf(btn);
    if (!SRC_RE.test(item.src)) return;
    var c = current();
    if (c && c.src === item.src && audio) {
      if (audio.paused) { audio.play().catch(function () {}); } else { audio.pause(); }
      return;
    }
    var list = btn.closest('[data-pv-list]');
    var btns = list ? Array.prototype.slice.call(list.querySelectorAll('.pv-btn')) : [btn];
    var seen = {};
    queue = btns.map(itemOf).filter(function (x) { if (!SRC_RE.test(x.src) || seen[x.src]) return false; seen[x.src] = 1; return true; });
    var i = queue.findIndex(function (x) { return x.src === item.src; });
    playAt(i < 0 ? 0 : i);
  }
  /** Suena una lista ya preparada: [{ src, track, pool, date }] (p.ej. "Escuchar este pack"). @returns {boolean} */
  function playQueue(items, start) {
    var seen = {};
    var list = (items || []).filter(function (x) { if (!x || !SRC_RE.test(x.src) || seen[x.src]) return false; seen[x.src] = 1; return true; });
    if (!list.length) return false;
    if (audio) audio.pause();
    queue = list.map(function (x) { return { src: x.src, track: x.track || '', pool: x.pool || '', date: x.date || '' }; });
    return playAt(Math.min(Math.max(start || 0, 0), queue.length - 1));
  }
  /** Suena toda la lista de un contenedor desde la primera. */
  function playList(container) {
    var first = container && container.querySelector('.pv-btn');
    if (first) { stop(); toggle(first); }
  }
  function pauseOrPlay() {
    if (!audio || pos < 0) return;
    if (audio.paused) audio.play().catch(function () {}); else audio.pause();
  }
  /** Para y cierra la barra. */
  function stop() {
    if (audio) { audio.pause(); audio.removeAttribute('src'); audio.load(); }
    queue = []; pos = -1; loading = false;
    sync();
  }

  // ---------------------------------------------------------------- barra de abajo
  function fmt(s) { s = Math.max(0, Math.floor(s || 0)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }
  function renderProgress() {
    var fill = document.getElementById('pb-fill'), time = document.getElementById('pb-time');
    if (!fill || !audio) return;
    var d = audio.duration && isFinite(audio.duration) ? audio.duration : 30;
    fill.style.width = Math.min(100, (audio.currentTime / d) * 100) + '%';
    if (time) time.textContent = fmt(audio.currentTime) + ' / ' + fmt(d);
  }
  // Titulo de la barra: si no cabe, se desliza despacio para que se lea entero (y sale completo al dejar el raton encima).
  function setTitle(text) {
    var box = document.getElementById('pb-title');
    var inner = document.getElementById('pb-title-in') || box;
    if (inner.textContent === text && box.dataset.measured === '1') return;
    inner.textContent = text;
    box.title = text;
    box.classList.remove('is-long');
    box.dataset.measured = '0';
    requestAnimationFrame(function () {
      var extra = inner.scrollWidth - box.clientWidth;
      if (box.clientWidth > 0) box.dataset.measured = '1';
      if (extra > 4) {
        box.style.setProperty('--pb-shift', -(extra + 8) + 'px');
        box.style.setProperty('--pb-dur', Math.max(5, Math.round(extra / 25) + 4) + 's');
        box.classList.add('is-long');
      }
    });
  }
  if (typeof window !== 'undefined') window.addEventListener('resize', function () {
    var box = document.getElementById('pb-title');
    if (box) box.dataset.measured = '0';
    var c = current();
    if (c) setTitle(DPWTracks.cleanName(c.track));
  });
  function renderBar() {
    var bar = document.getElementById('player-bar');
    if (!bar) return;
    var c = current();
    document.body.classList.toggle('has-player', !!c);
    bar.classList.toggle('hidden', !c);
    if (!c) return;
    setTitle(DPWTracks.cleanName(c.track));
    document.getElementById('pb-sub').textContent = c.pool + ' · ' + DPW.formatDate(c.date) + (queue.length > 1 ? ' · ' + (pos + 1) + '/' + queue.length : '');
    bar.classList.toggle('is-playing', isPlaying() || loading);
    bar.classList.toggle('is-loading', loading);
    document.getElementById('pb-prev').disabled = pos <= 0;
    document.getElementById('pb-next').disabled = pos + 1 >= queue.length;
    renderProgress();
  }
  function seek(ev) {
    var track = document.getElementById('pb-track');
    if (!audio || !track || !audio.duration) return;
    var r = track.getBoundingClientRect();
    audio.currentTime = Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)) * audio.duration;
  }

  root.DPWPlayer = {
    loadMap: loadMap, urlFrom: urlFrom, buttonHtml: buttonHtml, fill: fill,
    toggle: toggle, playList: playList, playQueue: playQueue, pauseOrPlay: pauseOrPlay, next: next, prev: prev, stop: stop, seek: seek,
    current: current, isPlaying: isPlaying, sync: sync,
    /** @param {(item: object|null) => void} f se llama cada vez que cambia lo que suena */
    onChange: function (f) { listeners.push(f); }
  };
}(typeof self !== 'undefined' ? self : this));
