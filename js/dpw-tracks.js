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

  // ---------------------------------------------------------------- generos
  // Se sacan del nombre de la cancion (palabras clave) y, para las pools latinas, de la propia pool.
  var GENRES = [
    { id: 'latin', label: 'LATIN', re: /\b(reggaet[oó]n|regueton|bachata|salsa|merengue|cumbia|dembow|latin[oa]?|guaracha|moombahton|perreo|mambo|corridos?|cachengue|tribal|urbano)\b/i },
    { id: 'reggaeton', label: 'REGGAETÓN', re: /\b(reggaet[oó]n|regueton|reguet[oó]n|perreo|dembow)\b/i },
    { id: 'house', label: 'HOUSE', re: /\b(house|tech[ -]?house|afro[ -]?house|deep[ -]?house|techno|amapiano)\b/i },
    { id: 'hiphop', label: 'HIP HOP', re: /\b(hip[ -]?hop|rap|trap|r&b|rnb|drill)\b/i },
    { id: 'edm', label: 'EDM', re: /\b(edm|big[ -]?room|electro|hardstyle|trance|progressive|dance)\b/i },
    { id: 'navidad', label: 'NAVIDAD', re: /\b(christmas|navidad|x-?mas|santa|jingle|villancicos?|holiday)\b/i },
    { id: 'mashups', label: 'MASHUPS', re: /(mash[ -]?up|\bblend\b|\bbootleg\b)/i },
    { id: 'clasicos', label: 'CLÁSICOS', re: /(\b(70|80|90)'?s\b|\bremember\b|\bthrowback\b|\bclassics?\b|\bcl[aá]sicos?\b|re-?drum|\bretro\b|old[ -]?school)/i }
  ];
  var POOL_GENRES = {
    'BPM LATINO': ['latin'], 'LATIN REMIXES': ['latin'], 'DJ CITY LATINO': ['latin'], 'PRO LATIN': ['latin'],
    'ROMPE DISCOTECA': ['latin'], 'EXTENDED LATINO': ['latin'], 'INTENSA MUSIC': ['latin'], 'LATIN BOX': ['latin'],
    'UNLIMITED LATIN': ['latin'], 'EUROPA REMIX': ['latin'], 'URBAN ZONE': ['latin'], 'THEMASHUP': ['mashups']
  };
  var PACK_SHARE = 0.2;  // un pack es de un genero si lo es su pool o al menos el 20 % de sus canciones
  var PACK_MIN = 4;      // ... o al menos 4 canciones

  /** @returns {{id:string,label:string}[]} */
  function genres() { return GENRES.map(function (g) { return { id: g.id, label: g.label }; }); }
  /** Generos de una cancion (por su nombre y su pool). @returns {string[]} ids */
  function trackGenres(track, pool) {
    var t = cleanName(track);
    var out = GENRES.filter(function (g) { return g.re.test(t); }).map(function (g) { return g.id; });
    (POOL_GENRES[pool] || []).forEach(function (id) { if (out.indexOf(id) === -1) out.push(id); });
    return out;
  }
  /** Si un pack (pool + sus canciones) es de un genero. @param {string[]|null} tracks */
  function packHasGenre(pool, tracks, genreId) {
    if ((POOL_GENRES[pool] || []).indexOf(genreId) !== -1) return true;
    var g = GENRES.filter(function (x) { return x.id === genreId; })[0];
    if (!g || !tracks || !tracks.length) return false;
    var n = tracks.filter(function (t) { return g.re.test(cleanName(t)); }).length;
    return n >= PACK_MIN || n / tracks.length >= PACK_SHARE;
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
    var counts = null, countsPromise = null, latestPromise = null;

    function cleanDay(byArtist) {
      var clean = {};
      Object.keys(byArtist).forEach(function (a) {
        if (Array.isArray(byArtist[a])) clean[a] = byArtist[a].filter(function (t) { return typeof t === 'string'; });
      });
      return clean;
    }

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
            byDate[date] = cleanDay(byArtist);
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
      /** Canciones de los ultimos dias (tracks/latest.json), sin bajar el mes entero. */
      ensureLatest: function () {
        if (!latestPromise) latestPromise = fetchJson(dir + 'latest.json').then(function (days) {
          if (!days || typeof days !== 'object') { latestPromise = null; return; }
          Object.keys(days).forEach(function (date) {
            if (!byDate[date] && days[date] && typeof days[date] === 'object') byDate[date] = cleanDay(days[date]);
          });
        }, function () { latestPromise = null; });
        return latestPromise;
      },
      /** Cuantas canciones tiene cada pack (tracks/counts.json), para las cifras sin bajar los meses. */
      ensureCounts: function () {
        if (!countsPromise) countsPromise = fetchJson(dir + 'counts.json').then(function (j) {
          if (j && typeof j === 'object') counts = j; else countsPromise = null;
        }, function () { countsPromise = null; });
        return countsPromise;
      },
      /** @returns {number} canciones de una pool un dia (de la lista si esta cargada, si no del recuento) */
      count: function (pool, date) {
        var d = byDate[date];
        if (d && Object.prototype.hasOwnProperty.call(d, pool)) return d[pool].length;
        var c = counts && counts[date];
        return c && typeof c[pool] === 'number' ? c[pool] : 0;
      },
      /** tracks/index.json: { total, months: { 'YYYY-MM': n } } (o null) */
      index: function () {
        if (!indexPromise) indexPromise = fetchJson(dir + 'index.json').then(function (j) { return j && j.months ? j : null; }, function () { return null; });
        return indexPromise;
      }
    };
  }

  return {
    cleanName: cleanName, parseBpm: parseBpm, parseKey: parseKey,
    compatibleKeys: compatibleKeys, allKeys: allKeys, createStore: createStore,
    genres: genres, trackGenres: trackGenres, packHasGenre: packHasGenre
  };
}));
