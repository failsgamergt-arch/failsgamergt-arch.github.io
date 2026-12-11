/* DJ POOL WORLD - cosas que cada usuario guarda en SU navegador (localStorage, no se suben a ningun sitio):
 *  - favoritos: canciones marcadas con el corazon  -> dpw_favs = [{ track, pool, date, added }]
 *  - descargados: packs que ya ha bajado            -> dpw_dl   = { "fecha|pool|nombre": "YYYY-MM-DD" }
 * Navegador: window.DPWLibrary (sobre localStorage). Node (tests): require(...).create(storageFalso).
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  // Si el navegador bloquea los datos del sitio, leer localStorage lanza un error: se trabaja sin guardar.
  else root.DPWLibrary = api.create((function () { try { return root.localStorage; } catch (e) { return null; } }()));
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var FAVS_KEY = 'dpw_favs';
  var DL_KEY = 'dpw_dl';
  var MAX_FAVS = 1000;
  var MAX_DL = 5000;
  var DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

  function isItem(x) {
    return x && typeof x.track === 'string' && typeof x.pool === 'string' && DATE_RE.test(x.date) &&
      x.track.length <= 300 && x.pool.length <= 60;
  }

  /** @param {Storage|null} storage */
  function create(storage) {
    function read(key, fallback) {
      try {
        var v = storage && JSON.parse(storage.getItem(key));
        return v == null ? fallback : v;
      } catch (e) { return fallback; }
    }
    function write(key, value) {
      try { if (storage) storage.setItem(key, JSON.stringify(value)); } catch (e) { /* lleno o bloqueado: no se guarda */ }
    }
    function favKey(x) { return x.date + '|' + x.pool + '|' + x.track; }
    function today() { return new Date().toISOString().slice(0, 10); }

    /** @returns {{track:string,pool:string,date:string,added:string}[]} del mas reciente al mas antiguo */
    function favorites() {
      var list = read(FAVS_KEY, []);
      return Array.isArray(list) ? list.filter(isItem) : [];
    }
    function isFavorite(item) {
      var k = favKey(item);
      return favorites().some(function (f) { return favKey(f) === k; });
    }
    /** Pone o quita una cancion de favoritos. @returns {boolean} si queda en favoritos */
    function toggleFavorite(item) {
      if (!isItem(item)) return false;
      var k = favKey(item);
      var list = favorites();
      var rest = list.filter(function (f) { return favKey(f) !== k; });
      var adding = rest.length === list.length;
      var next = adding
        ? [{ track: item.track, pool: item.pool, date: item.date, added: today() }].concat(rest).slice(0, MAX_FAVS)
        : rest;
      write(FAVS_KEY, next);
      return adding;
    }

    function dlKey(date, pool, name) { return date + '|' + pool + '|' + name; }
    function downloads() {
      var map = read(DL_KEY, {});
      return map && typeof map === 'object' && !Array.isArray(map) ? map : {};
    }
    /** @returns {string|null} dia en que lo marco como descargado */
    function downloadedOn(date, pool, name) {
      var v = downloads()[dlKey(date, pool, name)];
      return typeof v === 'string' && DATE_RE.test(v) ? v : null;
    }
    function markDownloaded(date, pool, name) {
      if (!DATE_RE.test(date) || typeof pool !== 'string' || typeof name !== 'string') return;
      var map = Object.assign({}, downloads());
      map[dlKey(date, pool, name)] = today();
      var keys = Object.keys(map);
      if (keys.length > MAX_DL) keys.sort(function (a, b) { return map[a] < map[b] ? -1 : 1; }).slice(0, keys.length - MAX_DL).forEach(function (k) { delete map[k]; });
      write(DL_KEY, map);
    }
    /** @param {string[]} names todos los packs de esa pool ese dia @returns {boolean} si los ha bajado todos */
    function allDownloaded(date, pool, names) {
      return names.length > 0 && names.every(function (n) { return !!downloadedOn(date, pool, n); });
    }

    return {
      favorites: favorites, isFavorite: isFavorite, toggleFavorite: toggleFavorite,
      downloadedOn: downloadedOn, markDownloaded: markDownloaded, allDownloaded: allDownloaded
    };
  }

  return { create: create };
}));
