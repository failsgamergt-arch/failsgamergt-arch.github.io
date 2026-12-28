/* DJ POOL WORLD - leer canciones sueltas de un pack (ZIP o RAR5) que esta en OpenDrive sin bajarlo entero.
 * Lo usan tools/build-songs.js (apunta donde esta cada cancion dentro de cada pack) y la web (baja solo ese trozo).
 * read(a, b) es una funcion que devuelve una promesa con los bytes a..b (ambos incluidos) del archivo (peticion Range).
 * Formato de cada cancion en el indice (songs/<dia>.json):
 *   ZIP: [pack, 0, inicioCabeceraLocal, tamañoComprimido, metodo]   (metodo 0 = guardado, 8 = deflate)
 *   RAR: [pack, 1, inicioCabecera, largoCabecera, largoDatos]       (RAR5 no solido: se monta un RAR minimo y lo abre unrar) */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.DPWArchive = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var ZIP = 0, RAR = 1;
  var RAR5_SIG = [0x52, 0x61, 0x72, 0x21, 0x1a, 0x07, 0x01, 0x00];
  var RAR4_SIG = [0x52, 0x61, 0x72, 0x21, 0x1a, 0x07, 0x00];
  var ZIP_PAD = 4096;            // margen para el nombre + extra de la cabecera local del ZIP
  var RAR_CHUNK = 4096;          // trozo que se lee para cada cabecera del RAR
  var AUDIO_RE = /\.(mp3|wav|m4a|aac|flac|aiff?|ogg)$/i;

  var CRC_TABLE = (function () {
    var t = new Uint32Array(256);
    for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
    return t;
  })();
  function crc32(u8) {
    var c = 0xffffffff;
    for (var i = 0; i < u8.length; i++) c = CRC_TABLE[(c ^ u8[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }

  // Nombres de ZIP antiguos sin la marca UTF-8 vienen en cp437
  var CP437_HI = 'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■\u00a0';
  function decodeCp437(u8) {
    var s = '';
    for (var i = 0; i < u8.length; i++) s += u8[i] < 0x80 ? String.fromCharCode(u8[i]) : CP437_HI[u8[i] - 0x80];
    return s;
  }
  function decodeUtf8(u8) { return new TextDecoder('utf-8').decode(u8); }

  function startsWith(u8, sig) { for (var i = 0; i < sig.length; i++) if (u8[i] !== sig[i]) return false; return true; }
  /** 'zip' | 'rar5' | 'rar4' | null segun los primeros bytes */
  function detect(u8) {
    if (startsWith(u8, RAR5_SIG)) return 'rar5';
    if (startsWith(u8, RAR4_SIG)) return 'rar4';
    if (u8[0] === 0x50 && u8[1] === 0x4b && u8[2] === 0x03 && u8[3] === 0x04) return 'zip';
    return null;
  }

  /** Nombre de la cancion tal como sale en la web: solo el archivo, NFC y sin espacios duros. */
  function trackKey(path) {
    var base = String(path).split(/[\\/]/).pop();
    return base.replace(/\u00a0/g, ' ').normalize('NFC');
  }

  function u16(u8, p) { return u8[p] | (u8[p + 1] << 8); }
  function u32(u8, p) { return (u8[p] | (u8[p + 1] << 8) | (u8[p + 2] << 16)) + u8[p + 3] * 0x1000000; }
  function u64(u8, p) { return u32(u8, p) + u32(u8, p + 4) * 0x100000000; }

  function lastIndexOfSig(u8, a, b, c, d) {
    for (var i = u8.length - 22; i >= 0; i--) if (u8[i] === a && u8[i + 1] === b && u8[i + 2] === c && u8[i + 3] === d) return i;
    return -1;
  }

  /** Lista el ZIP leyendo solo el final (directorio central). @returns {Promise<Array<{name, method, csize, usize, off, flags, crc}>>} */
  async function listZip(read, size) {
    var tailStart = Math.max(0, size - 65558);
    var tail = await read(tailStart, size - 1);
    var eo = lastIndexOfSig(tail, 0x50, 0x4b, 0x05, 0x06);
    if (eo < 0) throw new Error('zip sin final');
    var count = u16(tail, eo + 10), cdSize = u32(tail, eo + 12), cdOff = u32(tail, eo + 16);
    if (count === 0xffff || cdSize === 0xffffffff || cdOff === 0xffffffff) {
      var loc = eo - 20;
      if (loc < 0 || u32(tail, loc) !== 0x07064b50) throw new Error('zip64 sin localizador');
      var z64 = await read(u64(tail, loc + 8), u64(tail, loc + 8) + 55);
      if (u32(z64, 0) !== 0x06064b50) throw new Error('zip64 mal');
      count = u64(z64, 32); cdSize = u64(z64, 40); cdOff = u64(z64, 48);
    }
    var cd = await read(cdOff, cdOff + cdSize - 1);
    var out = [], p = 0;
    for (var i = 0; i < count; i++) {
      if (u32(cd, p) !== 0x02014b50) throw new Error('zip: directorio central roto');
      var flags = u16(cd, p + 8), method = u16(cd, p + 10), crc = u32(cd, p + 16);
      var csize = u32(cd, p + 20), usize = u32(cd, p + 24);
      var nl = u16(cd, p + 28), xl = u16(cd, p + 30), cl = u16(cd, p + 32), off = u32(cd, p + 42);
      var rawName = cd.subarray(p + 46, p + 46 + nl);
      var x = p + 46 + nl, xEnd = x + xl;
      while (x + 4 <= xEnd) { // zip64: los campos a 0xffffffff van en el extra 0x0001, en este orden
        var id = u16(cd, x), len = u16(cd, x + 2), q = x + 4;
        if (id === 1) {
          if (usize === 0xffffffff) { usize = u64(cd, q); q += 8; }
          if (csize === 0xffffffff) { csize = u64(cd, q); q += 8; }
          if (off === 0xffffffff) { off = u64(cd, q); }
        }
        x += 4 + len;
      }
      out.push({ name: (flags & 0x800) ? decodeUtf8(rawName) : decodeCp437(rawName), method: method, csize: csize, usize: usize, off: off, flags: flags, crc: crc });
      p = xEnd + cl;
    }
    return out;
  }

  function vint(u8, p) {
    var v = 0, mul = 1, b;
    do { if (p >= u8.length) throw new Error('rar: cabecera cortada'); b = u8[p++]; v += (b & 0x7f) * mul; mul *= 128; } while (b & 0x80);
    return [v, p];
  }

  /** Lee una cabecera RAR5 al principio de u8. */
  function rarHeader(u8) {
    var r = vint(u8, 4), size = r[0], p = r[1];
    var hlen = p + size;
    var t = vint(u8, p); var type = t[0]; p = t[1];
    var f = vint(u8, p); var flags = f[0]; p = f[1];
    var extra = 0, data = 0;
    if (flags & 1) { r = vint(u8, p); extra = r[0]; p = r[1]; }
    if (flags & 2) { r = vint(u8, p); data = r[0]; p = r[1]; }
    var h = { type: type, flags: flags, hlen: hlen, dataSize: data, name: null, solid: false, archFlags: 0 };
    if (type === 1) { r = vint(u8, p); h.archFlags = r[0]; }
    if (type === 2 && hlen <= u8.length) {
      r = vint(u8, p); var ff = r[0]; p = r[1];
      r = vint(u8, p); p = r[1];          // tamaño sin comprimir
      r = vint(u8, p); p = r[1];          // atributos
      if (ff & 2) p += 4;                 // fecha
      if (ff & 4) p += 4;                 // crc
      r = vint(u8, p); var ci = r[0]; p = r[1];
      r = vint(u8, p); p = r[1];          // sistema
      r = vint(u8, p); var nl = r[0]; p = r[1];
      h.name = decodeUtf8(u8.subarray(p, p + nl));
      h.solid = !!(ci & 0x40);
      h.isDir = !!(ff & 1);
    }
    return h;
  }

  /** Lista un RAR5 saltando de cabecera en cabecera (una lectura pequeña por archivo).
   * @returns {Promise<Array<{name, off, hlen, dlen}>>} (lanza error si es solido, por volumenes o RAR4) */
  async function listRar(read, size) {
    var head = await read(0, Math.min(size, RAR_CHUNK) - 1);
    var kind = detect(head);
    if (kind !== 'rar5') throw new Error(kind === 'rar4' ? 'rar4 (antiguo)' : 'no es rar');
    var pos = 8, out = [];
    while (pos < size) {
      var buf = await read(pos, Math.min(size, pos + RAR_CHUNK) - 1);
      var h = rarHeader(buf);
      if (h.hlen > buf.length) {
        if (!(h.hlen < 1 << 21)) throw new Error('rar dañado (cabecera imposible)');
        buf = await read(pos, pos + h.hlen - 1); h = rarHeader(buf);
      }
      // cada cabecera RAR5 lleva su CRC32: si no cuadra, el archivo esta dañado (sin esto se recorre basura de 5 en 5 bytes)
      if (buf.length < h.hlen || crc32(buf.subarray(4, h.hlen)) !== u32(buf, 0)) throw new Error('rar dañado (crc de cabecera)');
      if (h.type === 1 && (h.archFlags & 0x05)) throw new Error('rar solido o por volumenes');
      if (h.type === 2) {
        if (h.flags & 0x18) throw new Error('rar por volumenes');
        if (h.solid) throw new Error('rar solido');
        if (!h.isDir) out.push({ name: h.name, off: pos, hlen: h.hlen, dlen: h.dataSize });
      }
      if (h.type === 5) break;
      pos += h.hlen + h.dataSize;
    }
    return out;
  }

  /** Datos comprimidos de una entrada ZIP a partir de los bytes que empiezan en su cabecera local.
   * Devuelve null si faltan bytes (hay que leer mas: need = cuantos). */
  function zipEntryBytes(u8, csize) {
    if (u32(u8, 0) !== 0x04034b50) throw new Error('zip: cabecera local rota');
    var start = 30 + u16(u8, 26) + u16(u8, 28);
    if (start + csize > u8.length) return { need: start + csize };
    return { data: u8.subarray(start, start + csize) };
  }

  function rarBlock(body) {
    var both = new Uint8Array(1 + body.length); both[0] = body.length; both.set(body, 1);
    var c = crc32(both), out = new Uint8Array(4 + both.length);
    out[0] = c & 0xff; out[1] = (c >>> 8) & 0xff; out[2] = (c >>> 16) & 0xff; out[3] = (c >>> 24) & 0xff;
    out.set(both, 4);
    return out;
  }
  /** RAR5 minimo con una sola cancion: firma + cabecera principal limpia + cabecera y datos de la cancion + fin. */
  function rarMini(headerAndData) {
    var main = rarBlock(new Uint8Array([1, 0, 0])), end = rarBlock(new Uint8Array([5, 0, 0]));
    var out = new Uint8Array(8 + main.length + headerAndData.length + end.length), p = 0;
    out.set(RAR5_SIG, p); p += 8; out.set(main, p); p += main.length;
    out.set(headerAndData, p); p += headerAndData.length; out.set(end, p);
    return out;
  }

  /** Rango a pedir para una cancion del indice: [desde, hasta]. */
  function entryRange(e) { return e[1] === ZIP ? [e[2], e[2] + 30 + e[3] + ZIP_PAD - 1] : [e[2], e[2] + e[3] + e[4] - 1]; }

  return {
    ZIP: ZIP, RAR: RAR, AUDIO_RE: AUDIO_RE, crc32: crc32, detect: detect, trackKey: trackKey, decodeCp437: decodeCp437,
    listZip: listZip, listRar: listRar, rarHeader: rarHeader, zipEntryBytes: zipEntryBytes, rarMini: rarMini, entryRange: entryRange
  };
});
