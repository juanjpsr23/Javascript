/*
 * Soporte para archivos RAW de cámara (ARW de Sony, CR2/CR3 de Canon, NEF de Nikon,
 * DNG, RAF de Fujifilm, ORF, RW2, PEF…).
 *
 *  1) Revelado completo con LibRaw (WebAssembly), a la resolución real del sensor.
 *     Necesita "aislamiento entre orígenes" (cabeceras COOP/COEP); el archivo
 *     coi-serviceworker.js lo activa solo, incluso en GitHub Pages.
 *  2) Si eso no está disponible o falla, usa la vista previa JPEG que la cámara
 *     guarda dentro del RAW (menor resolución, pero funciona en cualquier sitio).
 */
(() => {
  "use strict";
  const RAW_EXT = ["arw", "srf", "sr2", "cr2", "cr3", "crw", "nef", "nrw", "dng", "raf", "orf",
    "rw2", "pef", "srw", "x3f", "3fr", "iiq", "erf", "kdc", "mrw", "raw", "rwl"];

  const isRaw = (file) => RAW_EXT.includes((file.name.split(".").pop() || "").toLowerCase());

  // ---------- 1) Revelado completo con LibRaw ----------
  async function decodeFull(buffer) {
    if (!window.crossOriginIsolated) throw new Error("Sin aislamiento entre orígenes");
    const { default: LibRaw } = await import(new URL("vendor/libraw/index.js", document.baseURI).href);
    const raw = new LibRaw();
    try {
      await raw.open(new Uint8Array(buffer), {
        useCameraWb: true,   // balance de blancos de la cámara
        bright: 1.35,        // brillo base parecido al revelado de Lightroom
        outputBps: 8,
        outputColor: 1,      // sRGB
        userQual: 3,         // interpolación AHD
        highlight: 0,
      });
      const img = await raw.imageData();
      if (!img || !img.data) throw new Error("LibRaw no devolvió imagen");
      const { width, height, colors, data } = img;
      const canvas = document.createElement("canvas");
      canvas.width = width; canvas.height = height;
      const ctx = canvas.getContext("2d");
      const out = ctx.createImageData(width, height);
      const px = out.data, n = width * height;
      for (let i = 0, j = 0, k = 0; i < n; i++, j += colors, k += 4) {
        px[k] = data[j];
        px[k + 1] = colors > 1 ? data[j + 1] : data[j];
        px[k + 2] = colors > 2 ? data[j + 2] : data[j];
        px[k + 3] = 255;
      }
      ctx.putImageData(out, 0, 0);
      return canvas;
    } finally {
      raw.dispose();
    }
  }

  // ---------- 2) Vista previa JPEG incrustada ----------
  function findPreviews(buffer) {
    const dv = new DataView(buffer), len = buffer.byteLength;
    const found = []; let orientation = 1;
    const isJpeg = (off) => off + 3 < len && dv.getUint8(off) === 0xff && dv.getUint8(off + 1) === 0xd8;

    // Recorre la estructura TIFF (ARW, NEF, CR2, DNG, PEF, ORF, RW2… se basan en TIFF)
    const b0 = dv.getUint16(0);
    if (b0 === 0x4949 || b0 === 0x4d4d) {
      const le = b0 === 0x4949;
      const u16 = (o) => dv.getUint16(o, le), u32 = (o) => dv.getUint32(o, le);
      const seen = new Set();
      const walk = (ifd, depth, isRoot) => {
        if (!ifd || ifd + 2 > len || seen.has(ifd) || depth > 6) return;
        seen.add(ifd);
        const count = u16(ifd); if (count > 1000) return;
        const tags = {};
        for (let e = 0; e < count; e++) {
          const p = ifd + 2 + e * 12; if (p + 12 > len) break;
          const tag = u16(p), type = u16(p + 2), cnt = u32(p + 4);
          const size = { 3: 2, 4: 4, 13: 4 }[type] || 0;
          let vals = [];
          if (size) {
            const at = size * cnt <= 4 ? p + 8 : u32(p + 8);
            for (let i = 0; i < Math.min(cnt, 64) && at + i * size + size <= len; i++)
              vals.push(size === 2 ? u16(at + i * size) : u32(at + i * size));
          }
          tags[tag] = vals;
        }
        if (isRoot && tags[0x112]) orientation = tags[0x112][0] || 1;
        if (tags[0x201] && tags[0x202]) found.push([tags[0x201][0], tags[0x202][0]]);
        const comp = tags[0x103] && tags[0x103][0];
        if ((comp === 6 || comp === 7) && tags[0x111] && tags[0x117] && tags[0x111].length === 1)
          found.push([tags[0x111][0], tags[0x117][0]]);
        (tags[0x14a] || []).forEach((o) => walk(o, depth + 1, false));   // SubIFDs
        (tags[0x8769] || []).forEach((o) => walk(o, depth + 1, false));  // Exif IFD
        const next = ifd + 2 + count * 12;
        if (next + 4 <= len) walk(u32(next), depth + 1, isRoot);
      };
      walk(u32(4), 0, true);
    }

    // Respaldo: busca bloques JPEG completos en todo el archivo (CR3, RAF, etc.)
    const bytes = new Uint8Array(buffer);
    for (let i = 0; i < len - 3; i++) {
      if (bytes[i] === 0xff && bytes[i + 1] === 0xd8 && bytes[i + 2] === 0xff) {
        let j = i + 2, end = -1;
        while (j < len - 3) {  // salta segmentos del encabezado hasta SOS y luego busca EOI
          if (bytes[j] !== 0xff) break;
          const m = bytes[j + 1];
          if (m === 0xda) { for (let k = j; k < len - 1; k++) if (bytes[k] === 0xff && bytes[k + 1] === 0xd9) { end = k + 2; break; } break; }
          j += 2 + ((bytes[j + 2] << 8) | bytes[j + 3]);
        }
        if (end > 0) { found.push([i, end - i]); i = end - 1; }
      }
    }
    return {
      orientation,
      previews: found.filter(([o, l]) => l > 1000 && o + l <= len && isJpeg(o)).sort((a, b) => b[1] - a[1]),
    };
  }

  async function decodePreview(buffer) {
    const { previews, orientation } = findPreviews(buffer);
    for (const [off, size] of previews) {
      try {
        const blob = new Blob([new Uint8Array(buffer, off, size)], { type: "image/jpeg" });
        const bmp = await createImageBitmap(blob, { imageOrientation: "none" });
        if (bmp.width < 300) continue;
        return orient(bmp, orientation);
      } catch (_) { /* prueba la siguiente */ }
    }
    throw new Error("No se encontró una vista previa dentro del RAW");
  }

  function orient(src, o) {
    const swap = o >= 5 && o <= 8, w = src.width, h = src.height;
    const c = document.createElement("canvas");
    c.width = swap ? h : w; c.height = swap ? w : h;
    const ctx = c.getContext("2d");
    const t = { 2: [-1, 0, 0, 1, w, 0], 3: [-1, 0, 0, -1, w, h], 4: [1, 0, 0, -1, 0, h],
      5: [0, 1, 1, 0, 0, 0], 6: [0, 1, -1, 0, h, 0], 7: [0, -1, -1, 0, h, w], 8: [0, -1, 1, 0, 0, w] }[o];
    if (t) ctx.setTransform(...t);
    ctx.drawImage(src, 0, 0);
    return c;
  }

  // ---------- API pública ----------
  async function load(file, onStatus = () => {}) {
    const buffer = await file.arrayBuffer();
    try {
      onStatus("Revelando RAW a resolución completa… (puede tardar unos segundos)");
      return { canvas: await decodeFull(buffer.slice(0)), full: true };
    } catch (err) {
      console.warn("Revelado completo no disponible:", err.message);
      onStatus("Usando la vista previa del RAW…");
      return { canvas: await decodePreview(buffer), full: false };
    }
  }

  window.RawLoader = { isRaw, load, RAW_EXT };
})();
