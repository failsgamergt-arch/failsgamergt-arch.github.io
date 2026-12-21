/* DJ POOL WORLD - fondo de estrellas y particulas (pools.html y djnev.html), pensado para que el ordenador no sufra.
 * Antes: 255 <div> cada uno con su animacion y su sombra (glow) -> ~60 % de un nucleo de CPU con la pagina quieta.
 * Ahora: las estrellas se dibujan UNA vez en 3 lienzos fijos y el titileo es la opacidad de cada lienzo (lo mueve la
 * tarjeta grafica, sin CPU); 14 particulas sin sombra que solo se desplazan (transform). Se redibuja al cambiar de
 * tamaño la ventana. Con "reducir movimiento" todo queda quieto (lo hace el CSS).
 */
(function () {
  'use strict';
  var box = document.getElementById('particles-container');
  if (!box) return;

  var STAR_COLORS = ['255,255,255', '255,255,255', '255,255,255', '255,255,255', '255,255,255', '255,255,255', '255,255,255',
    '255,170,220', '200,150,255', '100,200,255'];
  var BRIGHT_COLORS = ['100,200,255', '200,180,255', '255,255,255'];
  // posiciones fijas (fracciones de la pantalla): al cambiar de tamaño solo se escalan
  function rnd(n, f) { var a = []; for (var i = 0; i < n; i++) a.push(f()); return a; }
  var stars = rnd(200, function () {
    return { x: Math.random(), y: Math.random(), r: Math.random() * 0.75 + 0.1, a: Math.random() * 0.5 + 0.1,
      c: STAR_COLORS[Math.floor(Math.random() * STAR_COLORS.length)], layer: Math.floor(Math.random() * 3) };
  });
  var bright = rnd(15, function () {
    return { x: Math.random(), y: Math.random(), r: Math.random() * 1.25 + 0.75, a: Math.random() * 0.4 + 0.3,
      c: BRIGHT_COLORS[Math.floor(Math.random() * BRIGHT_COLORS.length)], layer: Math.floor(Math.random() * 3) };
  });

  var layers = [0, 1, 2].map(function (i) {
    var cv = document.createElement('canvas');
    cv.className = 'star-layer star-layer-' + i;
    cv.setAttribute('aria-hidden', 'true');
    box.appendChild(cv);
    return cv;
  });

  function draw() {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var w = window.innerWidth, h = window.innerHeight;
    layers.forEach(function (cv, i) {
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
      var ctx = cv.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      stars.forEach(function (s) {
        if (s.layer !== i) return;
        ctx.fillStyle = 'rgba(' + s.c + ',' + s.a + ')';
        ctx.beginPath(); ctx.arc(s.x * w, s.y * h, s.r, 0, 6.283); ctx.fill();
      });
      bright.forEach(function (s) {
        if (s.layer !== i) return;
        var x = s.x * w, y = s.y * h, glow = s.r * 8;
        var g = ctx.createRadialGradient(x, y, 0, x, y, glow);
        g.addColorStop(0, 'rgba(' + s.c + ',' + s.a + ')');
        g.addColorStop(0.15, 'rgba(' + s.c + ',' + (s.a * 0.6) + ')');
        g.addColorStop(1, 'rgba(' + s.c + ',0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(x, y, glow, 0, 6.283); ctx.fill();
      });
    });
  }
  draw();
  var t = null;
  window.addEventListener('resize', function () { clearTimeout(t); t = setTimeout(draw, 200); });

  // Particulas que flotan: pocas y sin sombra (la sombra animada era lo mas caro)
  var COLORS = ['37,99,235', '100,149,237', '139,92,246', '6,182,212', '255,255,255'];
  var ANIMS = ['floatA', 'floatB', 'floatC'];
  for (var i = 0; i < 14; i++) {
    var d = document.createElement('div');
    var col = COLORS[Math.floor(Math.random() * COLORS.length)];
    var sz = Math.random() * 4 + 2, op = Math.random() * 0.25 + 0.1;
    d.className = 'particle';
    d.style.cssText = 'width:' + sz * 3 + 'px;height:' + sz * 3 + 'px;top:' + Math.random() * 100 + '%;left:' + Math.random() * 100 + '%;' +
      'background:radial-gradient(circle,rgba(' + col + ',' + op + ') 0,rgba(' + col + ',' + op * 0.4 + ') 22%,transparent 60%);' +
      'animation:' + ANIMS[i % 3] + ' ' + (Math.random() * 14 + 10) + 's linear infinite;animation-delay:' + (Math.random() * -20) + 's';
    box.appendChild(d);
  }
}());
