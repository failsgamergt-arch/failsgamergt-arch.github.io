/* DJ POOL WORLD - bajar canciones sueltas (solo suscriptores y admins).
 * Cada fila de cancion lleva un hueco <span class="sd-slot" data-track="..." data-ref="day|<fecha>|<POOL>"> (o
 * data-ref="pack|<dir>|<id>" en DJ NEV / 2TEAMDJS). fill(contenedor) mira el indice (songs/<dia>.json o <dir>/songs.json,
 * lo escribe tools/build-songs.js) y pone el boton si esa cancion esta localizada dentro de su pack.
 * Al pulsar: pide a OpenDrive SOLO el trozo de esa cancion (Range), la saca del ZIP (deflate) o del RAR (unrar en wasm,
 * que se carga solo la primera vez) y la guarda con su nombre. Cada pagina dice como saber si hay sesion y como sacar
 * el enlace del pack con configure({ isLoggedIn, needLogin, packUrl(ref, packName) -> Promise<url> }). */
(function (root) {
  'use strict';
  var VERSION = '20261228b';
  var cfg = { isLoggedIn: function () { return false; }, needLogin: function () {}, packUrl: null };
  var dayIndexP = null;                 // songs/index.json -> Set de dias
  var cache = {};                       // url del indice -> promesa
  var unrarP = null;

  var ICON_DL = '<svg class="sd-i-dl" width="12" height="12" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M12 4v11m0 0l-4-4m4 4l4-4M5 20h14"/></svg>';
  var ICON_OK = '<svg class="sd-i-ok" width="12" height="12" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="3" d="M5 13l4 4L19 7"/></svg>';

  (function addStyle() {
    if (typeof document === 'undefined') return;
    var s = document.createElement('style');
    s.textContent = '.sd-btn{width:22px;height:22px;border-radius:9999px;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;color:#a1a1aa;border:1px solid #3f3f46;transition:all .15s;font-size:8px;font-weight:900;position:relative}' +
      '.sd-btn:hover{color:#fff;border-color:#2563eb;background:rgba(37,99,235,.2)}' +
      '.sd-btn .sd-i-ok,.sd-btn .sd-pct{display:none}' +
      '.sd-btn.busy{color:#fff;border-color:#2563eb;animation:pulseNeon 1s ease-in-out infinite}' +
      '.sd-btn.busy .sd-i-dl{display:none}.sd-btn.busy .sd-pct{display:block}' +
      '.sd-btn.done{color:#34d399;border-color:#065f46}.sd-btn.done .sd-i-dl{display:none}.sd-btn.done .sd-i-ok{display:block}' +
      '.sd-btn.fail{color:#f87171;border-color:#7f1d1d}';
    document.head.appendChild(s);
  })();

  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function getJson(url) {
    if (!cache[url]) cache[url] = fetch(url, { cache: 'no-cache' }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
    return cache[url];
  }
  function dayIndex() {
    if (!dayIndexP) dayIndexP = getJson('songs/index.json?v=' + Date.now()).then(function (j) { return new Set((j && j.days) || []); });
    return dayIndexP;
  }

  /** Entrada del indice para una cancion: { pack, e } o null. */
  function lookup(ref, track) {
    var parts = ref.split('|');
    if (parts[0] === 'day') {
      return dayIndex().then(function (days) {
        if (!days.has(parts[1])) return null;
        return getJson('songs/' + parts[1] + '.json').then(function (d) {
          var a = d && d[parts[2]];
          var e = a && a.t && a.t[track];
          return e ? { pack: a.p[e[0]], e: e } : null;
        });
      });
    }
    if (parts[0] === 'pack') {
      return getJson(parts[1] + '/songs.json').then(function (d) {
        var p = d && d[parts[2]];
        var e = p && p.t && p.t[track];
        return e ? { pack: p.p[e[0]], e: e } : null;
      });
    }
    return Promise.resolve(null);
  }

  /** Pone el boton de descarga en los huecos .sd-slot de un contenedor. */
  function fill(container) {
    if (!container) return;
    container.querySelectorAll('.sd-slot[data-track][data-ref]').forEach(function (slot) {
      if (slot.dataset.sdDone) return;
      slot.dataset.sdDone = '1';
      lookup(slot.dataset.ref, slot.dataset.track).then(function (hit) {
        if (!hit) return;
        slot.innerHTML = '<button type="button" data-sd="1" data-track="' + esc(slot.dataset.track) + '" data-ref="' + esc(slot.dataset.ref) +
          '" class="sd-btn" title="Descargar esta canción" aria-label="Descargar esta canción">' + ICON_DL + ICON_OK + '<span class="sd-pct"></span></button>';
      });
    });
  }

  function fetchRange(url, a, b, onProgress) {
    return fetch(url, { headers: { Range: 'bytes=' + a + '-' + b } }).then(function (r) {
      if (r.status !== 206) throw new Error('el servidor no deja bajar trozos (' + r.status + ')');
      var total = Number(r.headers.get('content-length')) || (b - a + 1);
      if (!r.body || !r.body.getReader) return r.arrayBuffer().then(function (ab) { return new Uint8Array(ab); });
      var reader = r.body.getReader(), chunks = [], got = 0;
      function pump() {
        return reader.read().then(function (st) {
          if (st.done) {
            var out = new Uint8Array(got), p = 0;
            chunks.forEach(function (c) { out.set(c, p); p += c.length; });
            return out;
          }
          chunks.push(st.value); got += st.value.length;
          if (onProgress) onProgress(Math.min(99, Math.floor(got * 100 / total)));
          return pump();
        });
      }
      return pump();
    });
  }

  function inflateRaw(u8) {
    if (typeof DecompressionStream === 'undefined') return Promise.reject(new Error('tu navegador es antiguo: actualízalo para bajar canciones sueltas'));
    var stream = new Blob([u8]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Response(stream).arrayBuffer().then(function (ab) { return new Uint8Array(ab); });
  }

  function loadUnrar() {
    if (unrarP) return unrarP;
    if (root.DPWUnrar && root.DPWUnrarWasm) return Promise.resolve(root.DPWUnrarWasm); // pruebas en Node
    unrarP = new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = 'js/vendor/dpw-unrar.js?v=' + VERSION;
      s.onload = function () { resolve(); };
      s.onerror = function () { reject(new Error('no se pudo cargar el lector de RAR')); };
      document.head.appendChild(s);
    }).then(function () {
      return fetch('js/vendor/unrar.wasm?v=' + VERSION).then(function (r) {
        if (!r.ok) throw new Error('no se pudo cargar el lector de RAR');
        return r.arrayBuffer();
      });
    }).catch(function (e) { unrarP = null; throw e; });
    return unrarP;
  }

  /** Saca los bytes de una cancion de su pack. e = [pack, tipo, a, b, c] del indice. */
  function extract(url, e, onProgress) {
    var A = root.DPWArchive;
    var range = A.entryRange(e);
    return fetchRange(url, range[0], range[1], onProgress).then(function (u8) {
      if (e[1] === A.ZIP) {
        var z = A.zipEntryBytes(u8, e[3]);
        var get = z.data ? Promise.resolve(z.data) :
          fetchRange(url, e[2], e[2] + z.need - 1, onProgress).then(function (u) { return A.zipEntryBytes(u, e[3]).data; });
        return get.then(function (data) { return e[4] === 8 ? inflateRaw(data) : data; });
      }
      var mini = A.rarMini(u8);
      return loadUnrar().then(function (wasm) {
        return root.DPWUnrar.createExtractorFromData({ wasmBinary: wasm, data: mini.buffer });
      }).then(function (ex) {
        var files = Array.from(ex.extract().files);
        if (!files.length || !files[0].extraction) throw new Error('no se pudo sacar la canción del RAR');
        return files[0].extraction;
      });
    });
  }

  function save(u8, fileName) {
    var blob = new Blob([u8], { type: /\.mp3$/i.test(fileName) ? 'audio/mpeg' : 'application/octet-stream' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 30000);
  }

  function setState(btn, state, pct, msg) {
    btn.classList.toggle('busy', state === 'busy');
    btn.classList.toggle('done', state === 'done');
    btn.classList.toggle('fail', state === 'fail');
    btn.querySelector('.sd-pct').textContent = state === 'busy' && pct ? pct + '%' : '';
    btn.title = msg || (state === 'done' ? 'Descargada' : 'Descargar esta canción');
  }

  /** Baja una cancion: { ref, track } (con boton opcional para enseñar el progreso). */
  function download(ref, track, btn) {
    if (!cfg.isLoggedIn()) { cfg.needLogin(); return Promise.resolve(false); }
    if (btn && btn.classList.contains('busy')) return Promise.resolve(false);
    if (btn) setState(btn, 'busy', 0, 'Bajando...');
    return lookup(ref, track).then(function (hit) {
      if (!hit) throw new Error('esta canción no se puede bajar suelta');
      return Promise.resolve(cfg.packUrl(ref, hit.pack)).then(function (url) {
        if (!url) throw new Error('no se encontró el enlace del pack');
        return extract(root.DPW.directUrl(url), hit.e, function (p) { if (btn) setState(btn, 'busy', p, 'Bajando... ' + p + '%'); });
      });
    }).then(function (bytes) {
      save(bytes, track);
      if (btn) setState(btn, 'done');
      return true;
    }).catch(function (err) {
      var msg = (err && err.message) || String(err);
      if (btn) setState(btn, 'fail', 0, 'No se pudo: ' + msg);
      if (err && err.expired) { cfg.needLogin(); return false; }
      if (typeof alert === 'function') alert('No se pudo bajar la canción: ' + msg);
      return false;
    });
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('click', function (ev) {
      var btn = ev.target.closest && ev.target.closest('button[data-sd]');
      if (!btn) return;
      ev.preventDefault();
      ev.stopPropagation();
      download(btn.dataset.ref, btn.dataset.track, btn);
    }, true);
  }

  root.DPWSongs = {
    configure: function (o) { Object.keys(o || {}).forEach(function (k) { cfg[k] = o[k]; }); },
    fill: fill, download: download, lookup: lookup, extract: extract,
    slotHtml: function (track, ref) { return '<span class="sd-slot flex-shrink-0 w-[22px] h-[22px] flex items-center justify-center" data-track="' + esc(track) + '" data-ref="' + esc(ref) + '"></span>'; }
  };
})(typeof self !== 'undefined' ? self : this);
