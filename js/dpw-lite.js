/* DJ POOL WORLD - modo ligero automatico (28/12/2026). Se carga en el <head> antes de pintar.
 * En moviles/tablets (sin raton), ordenadores con 4 nucleos o menos / 4 GB o menos, o con "ahorro de datos":
 * la Tierra del fondo queda quieta, sin nebulosas ni particulas, estrellas sin titilar, barras y neon quietos y el laser
 * de las caratulas solo al pasar el raton. En un ordenador normal no cambia nada.
 * Forzar para probar: localStorage.dpw_lite = '1' (ligero) o '0' (completo); quitarlo para volver a lo automatico. */
(function () {
  'use strict';
  var forced = null;
  try { forced = localStorage.getItem('dpw_lite'); } catch (e) { /* sin localStorage: automatico */ }
  var mq = function (q) { return !!(window.matchMedia && window.matchMedia(q).matches); };
  var nav = navigator || {};
  var auto = mq('(hover: none)') || mq('(pointer: coarse)') ||
    (nav.hardwareConcurrency && nav.hardwareConcurrency <= 4) ||
    (nav.deviceMemory && nav.deviceMemory <= 4) ||
    !!(nav.connection && nav.connection.saveData);
  var lite = forced === '1' ? true : forced === '0' ? false : auto;
  if (!lite) return;
  document.documentElement.classList.add('lite');
  var css = '.lite body::before{animation:none!important;transform:scale(1.04)!important;will-change:auto!important}' +
    '.lite .bg-glow{animation:none!important;opacity:.6}' +
    '.lite .bg-sweep,.lite .aurora,.lite .particle,.lite #particles-container{display:none!important}' +
    '.lite .star-layer{animation:none!important;will-change:auto!important}' +
    '.lite .neon-line::after{animation:none!important;display:none}' +
    '.lite [style*="eqBounce"]{animation:none!important}' +
    '.lite .pool-card-inner.artist-glow::after{animation:none!important;opacity:0!important}' +
    '.lite .pool-card-inner.artist-glow:hover::after{animation:laserSpin 1.8s linear infinite!important;opacity:1!important}';
  var st = document.createElement('style');
  st.id = 'dpw-lite-css';
  st.textContent = css;
  (document.head || document.documentElement).appendChild(st);
})();
