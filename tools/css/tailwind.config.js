// Misma configuracion que llevaban las paginas con el CDN de Tailwind (tailwind.config en pools.html/djnev.html/2teamdjs.html).
// Si se añaden clases nuevas en esas paginas o en js/*.js: cd tools/css && npm run build  (regenera css/dpw.css).
module.exports = {
  darkMode: 'class',
  content: ['../../pools.html', '../../djnev.html', '../../2teamdjs.html', '../../js/*.js'],
  theme: {
    extend: {
      colors: {
        brand: { black: '#0a0a0c', card: '#121216', surface: '#18181f', neon: '#2563eb', neonHover: '#3b82f6', neonMuted: '#1e3a8a', border: '#23232b' }
      },
      fontFamily: { sans: ['Montserrat', 'Inter', 'system-ui', 'sans-serif'] }
    }
  },
  plugins: [require('@tailwindcss/forms'), require('@tailwindcss/container-queries')]
};
