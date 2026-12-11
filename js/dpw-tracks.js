/* DJ POOL WORLD - canciones de cada publicacion, cargadas por meses (tracks/YYYY-MM.json),
 * y lectura del BPM y la tonalidad (Camelot, p.ej. "8A") que muchas pools ponen en el nombre.
 * Navegador: window.DPWTracks. Node (tests): require('./dpw-tracks.js').
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.DPWTracks = api;
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var AUDIO_EXT = /\.(mp3|wav|m4a|aiff?|flac)$/i;
  var MONTH_RE = /^\d{4}-\d{2}$/;
  // "128 bpm", "96-Bpm", "(120 Bpm)", "95Bpm"
  var BPM_WORD = /(\d{2,3})\s*-?\s*bpm\b/i;
  // numero al final: "... (Clean) 128", "... 4A 114", "... ) 92"
  var BPM_TAIL = /[\s)\]](\d{2,3})\s*$/;
  // Camelot: "8A", "[2A]", "- 11B -" (numero 1-12 + A/B, como palabra suelta)
  var KEY_RE = /(?:^|[\s[(\-_])(1[0-2]|[1-9])([AB])(?=$|[\s\])\-_])/;
  var BPM_MIN = 60, BPM_MAX = 200;

  /** @param {string} track @returns {string} nombre sin extension */
  function cleanName(track) {
    return String(track == null ? '' : track).replace(AUDIO_EXT, '');
  }

  /** @param {string} track @returns {number|null} BPM (60-200) o null si el nombre no lo dice */
  function parseBpm(track) {
    var t = cleanName(track);
    var m = t.match(BPM_WORD) || t.match(BPM_TAIL);
    if (!m) return null;
    var b = Number(m[1]);
    return b >= BPM_MIN && b <= BPM_MAX ? b : null;
  }

  /** @param {string} track @returns {string|null} tonalidad Camelot ("8A") o null */
  function parseKey(track) {
    var m = cleanName(track).match(KEY_RE);
    return m ? m[1] + m[2] : null;
  }

  /** Tonalidades que mezclan bien con `key` (misma, +-1 en la rueda y la relativa A/B).
   * @param {string} key @returns {string[]} */
  function compatibleKeys(key) {
    var m = /^(1[0-2]|[1-9])([AB])$/.exec(String(key || ''));
    if (!m) return [];
    var n = Number(m[1]), l = m[2];
    var wrap = function (x) { return ((x + 11) % 12) + 1; };
    return [n + l, wrap(n - 1) + l, wrap(n + 1) + l, n + (l === 'A' ? 'B' : 'A')];
  }

  /** Lista de tonalidades Camelot para el selector (1A..12B). @returns {string[]} */
  function allKeys() {
    var out = [];
    for (var i = 1; i <= 12; i++) out.push(i + 'A', i + 'B');
    return out;
  }

  // ---------------------------------------------------------------- carga por meses (navegador)
  /**
   * @param {(url: string) => Promise<any>} fetchJson devuelve el JSON o null
   * @param {string} [base] carpeta, por defecto "tracks/"
   */
  function createStore(fetchJson, base) {
    var dir = base || 'tracks/';
    var byDate = {};     // "YYYY-MM-DD" -> { ARTISTA: [canciones] }
    var loading = {};    // "YYYY-MM" -> Promise
    var loaded = {};     // "YYYY-MM" -> true cuando ya llegaron sus canciones
    var indexPromise = null;

    function loadMonth(month) {
      if (!MONTH_RE.test(month)) return Promise.resolve();
      if (!loading[month]) {
        loading[month] = fetchJson(dir + month + '.json').then(function (days) {
          // si no llego (sin conexion, 404...) se olvida para poder pedirlo otra vez
          if (!days || typeof days !== 'object') { delete loading[month]; return; }
          loaded[month] = true;
          Object.keys(days).forEach(function (date) {
            var byArtist = days[date];
            if (date.slice(0, 7) !== month || !byArtist || typeof byArtist !== 'object') return;
            var clean = {};
            Object.keys(byArtist).forEach(function (a) {
              if (Array.isArray(byArtist[a])) clean[a] = byArtist[a].filter(function (t) { return typeof t === 'string'; });
            });
            byDate[date] = clean;
          });
        }, function () { delete loading[month]; });
      }
      return loading[month];
    }

    return {
      /** Carga los meses indicados (los que ya estan cargados no se vuelven a pedir). */
      ensure: function (months) { return Promise.all((months || []).map(loadMonth)).then(function () {}); },
      /** @returns {boolean} si las canciones de ese mes ya llegaron */
      has: function (month) { return !!loaded[month]; },
      /** @returns {string[]|null} canciones de una pool un dia (null si no hay o no esta cargado) */
      get: function (pool, date) {
        var d = byDate[date];
        return d && Object.prototype.hasOwnProperty.call(d, pool) ? d[pool] : null;
      },
      /** @returns {string[]} dias cargados, del mas nuevo al mas viejo */
      dates: function () { return Object.keys(byDate).sort().reverse(); },
      /** @returns {Object<string,string[]>} pools de un dia cargado */
      day: function (date) { return byDate[date] || {}; },
      /** tracks/index.json: { total, months: { 'YYYY-MM': n } } (o null) */
      index: function () {
        if (!indexPromise) indexPromise = fetchJson(dir + 'index.json').then(function (j) { return j && j.months ? j : null; }, function () { return null; });
        return indexPromise;
      }
    };
  }

  return {
    cleanName: cleanName, parseBpm: parseBpm, parseKey: parseKey,
    compatibleKeys: compatibleKeys, allKeys: allKeys, createStore: createStore
  };
}));
