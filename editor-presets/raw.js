/*
 * Soporte para archivos RAW de cámara (ARW de Sony, CR2/CR3 de Canon, NEF de Nikon,
 * DNG, RAF de Fujifilm, ORF, RW2, PEF…).
 *
 *  1) Revelado completo con LibRaw (WebAssembly, versión de un solo hilo),
 *     a la resolución real del sensor. Funciona en cualquier hosting.
 *  2) Si eso no está disponible o falla, usa la vista previa JPEG que la cámara
 *     guarda dentro del RAW (menor resolución, pero funciona en cualquier sitio).
 */
(() => {
  "use strict";
  const RAW_EXT = ["arw", "srf", "sr2", "cr2", "cr3", "crw", "nef", "nrw", "dng", "raf", "orf",
    "rw2", "pef", "srw", "x3f", "3fr", "iiq", "erf", "kdc", "mrw", "raw", "rwl"];

  const isRaw = (file) => RAW_EXT.includes((file.name.split(".").pop() || "").toLowerCase());

  // ---------- 1) Revelado completo con LibRaw ----------
  // Revelado en luz LINEAL de 16 bits, sin brillo automático (el brillo automático de LibRaw
  // quemaba las luces de conciertos). Después: exposición igualada a la vista previa de la cámara
  // (lo que ves al elegir la foto) y un hombro suave que recupera las altas luces.
  const toLin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const enc = (v) => (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);
  function medianLin(getLum, n, step) {
    const h = new Uint32Array(4096); let cnt = 0;
    for (let i = 0; i < n; i += step) { h[Math.min(4095, (getLum(i) * 4095) | 0)]++; cnt++; }
    let acc = 0; for (let k = 0; k < 4096; k++) { acc += h[k]; if (acc >= cnt / 2) return Math.max(1e-4, k / 4095); }
    return 0.18;
  }
  let lastPreview = null;
  async function previewMedian(buffer) {
    try {
      const c = await decodePreview(buffer.slice(0)); lastPreview = c; const w = 96, h = Math.max(1, Math.round(96 * c.height / c.width));
      const t = document.createElement("canvas"); t.width = w; t.height = h; const g = t.getContext("2d"); g.drawImage(c, 0, 0, w, h);
      const d = g.getImageData(0, 0, w, h).data;
      return medianLin((i) => 0.2126 * toLin(d[i * 4] / 255) + 0.7152 * toLin(d[i * 4 + 1] / 255) + 0.0722 * toLin(d[i * 4 + 2] / 255), w * h, 1);
    } catch (e) { return null; }
  }
  async function decodeFull(buffer) {
    const { default: LibRaw } = await import(new URL("vendor/libraw/index.js", document.baseURI).href);
    const target = await previewMedian(buffer);
    const raw = new LibRaw();
    try {
      await raw.open(new Uint8Array(buffer), {
        useCameraWb: true,   // balance de blancos de la cámara
        noAutoBright: true,  // sin brillo automático
        bright: 1,
        outputBps: 16,
        gamm: [1, 1],        // salida lineal: la curva la ponemos nosotros
        outputColor: 1,      // sRGB
        userQual: 3,         // interpolación AHD
        highlight: 2,        // mezcla en altas luces (sin manchas rosadas)
      });
      const img = await raw.imageData();
      if (!img || !img.data) throw new Error("LibRaw no devolvió imagen");
      const { width, height, colors, data } = img;
      const max = data instanceof Uint8Array || data instanceof Uint8ClampedArray ? 255 : 65535;
      const n = width * height, C = colors || 3;
      const lum = (i) => { const j = i * C; return (0.2126 * data[j] + 0.7152 * data[j + (C > 1 ? 1 : 0)] + 0.0722 * data[j + (C > 2 ? 2 : 0)]) / max; };
      const mRaw = medianLin(lum, n, Math.max(1, (n / 40000) | 0));
      const gain = Math.min(16, Math.max(0.5, (target || 0.12) / mRaw));
      // tabla: valor lineal del sensor → sRGB 8 bits con hombro suave
      const mid = Math.max(0.02, (target || 0.12)), S = 0.72, lut = new Uint8ClampedArray(65536);
      for (let v = 0; v < 65536; v++) { let x = v / 65535 * gain; if (x > 0) x = mid * Math.pow(x / mid, 1.18); if (x > S) x = S + (1 - S) * (1 - Math.exp(-(x - S) / (1 - S))); lut[v] = Math.round(enc(Math.min(1, x)) * 255); }
      const sc = 65535 / max;
      // iPhone/iPad: Safari no permite lienzos de más de ~16,7 MP (una A7 IV tiene 33 MP) → se reduce lo justo
      const iOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
      const LIM = iOS ? 16.5e6 : 64e6, k0 = Math.min(1, Math.sqrt(LIM / n));
      const W = Math.round(width * k0), H = Math.round(height * k0);
      const canvas = document.createElement("canvas");
      canvas.width = W; canvas.height = H;
      const ctx = canvas.getContext("2d");
      const out = ctx.createImageData(W, H);
      const px = out.data, o3 = [0, 0, 0];
      const pix = (j) => {   // un píxel del sensor → sRGB 8 bits (hombro sobre el canal más alto)
        const r = data[j] * sc, g = (C > 1 ? data[j + 1] : data[j]) * sc, b = (C > 2 ? data[j + 2] : data[j]) * sc;
        const m = Math.max(r, g, b) | 0;
        if (m * gain / 65535 > S && m > 0) { const f = lut[Math.min(65535, m)] / 255, lm = toLinTab[Math.round(f * 255)], kk = lm / (m * gain / 65535);
          o3[0] = enc(Math.min(1, r * gain / 65535 * kk)) * 255; o3[1] = enc(Math.min(1, g * gain / 65535 * kk)) * 255; o3[2] = enc(Math.min(1, b * gain / 65535 * kk)) * 255; }
        else { o3[0] = lut[r | 0]; o3[1] = lut[g | 0]; o3[2] = lut[b | 0]; }
      };
      if (k0 === 1) {
        for (let i = 0, j = 0, k = 0; i < n; i++, j += C, k += 4) { pix(j); px[k] = o3[0]; px[k + 1] = o3[1]; px[k + 2] = o3[2]; px[k + 3] = 255; }
      } else {   // 2×2 muestras por píxel de salida (sin dientes de sierra)
        const inv = 1 / k0;
        for (let y = 0, k = 0; y < H; y++) for (let x = 0; x < W; x++, k += 4) {
          let R = 0, G = 0, B = 0;
          for (let sy = 0; sy < 2; sy++) for (let sx = 0; sx < 2; sx++) {
            const X = Math.min(width - 1, ((x + 0.25 + sx * 0.5) * inv) | 0), Y = Math.min(height - 1, ((y + 0.25 + sy * 0.5) * inv) | 0);
            pix((Y * width + X) * C); R += o3[0]; G += o3[1]; B += o3[2]; }
          px[k] = R / 4; px[k + 1] = G / 4; px[k + 2] = B / 4; px[k + 3] = 255;
        }
      }
      if (lastPreview) matchToPreview(px, W, H, lastPreview);
      chromaDenoise(px, W, H);
      ctx.putImageData(out, 0, 0);
      return canvas;
    } finally {
      raw.dispose();
    }
  }
  // Igualar el color y el contraste a la foto de la cámara (lo que muestra la galería):
  // emparejamiento de histogramas por canal entre el revelado y la vista previa incrustada.
  function hist3(d, step) { const h = [new Float64Array(256), new Float64Array(256), new Float64Array(256)];
    for (let i = 0; i < d.length; i += 4 * step) { h[0][d[i]]++; h[1][d[i + 1]]++; h[2][d[i + 2]]++; } return h; }
  function cdf(h) { const c = new Float64Array(256); let a = 0, t = 0; for (const v of h) t += v; for (let i = 0; i < 256; i++) { a += h[i]; c[i] = a / t; } return c; }
  function matchToPreview(px, w, h, prev) {
    const pw = Math.min(prev.width, 640), ph = Math.round(pw * prev.height / prev.width);
    const t = document.createElement("canvas"); t.width = pw; t.height = ph; const g = t.getContext("2d"); g.drawImage(prev, 0, 0, pw, ph);
    const hp = hist3(g.getImageData(0, 0, pw, ph).data, 1), hr = hist3(px, Math.max(1, ((w * h) / (pw * ph)) | 0));
    const luts = [0, 1, 2].map((c) => { const a = cdf(hr[c]), b = cdf(hp[c]), L = new Uint8Array(256); let j = 0;
      for (let i = 0; i < 256; i++) { while (j < 255 && b[j] < a[i]) j++; L[i] = j; }
      // suavizar la tabla para no crear saltos
      const S = new Uint8Array(256); for (let i = 0; i < 256; i++) { let s = 0, n = 0; for (let k = -3; k <= 3; k++) { const q = i + k; if (q >= 0 && q < 256) { s += L[q]; n++; } } S[i] = Math.round(s / n); }
      for (let i = 1; i < 256; i++) if (S[i] < S[i - 1]) S[i] = S[i - 1]; return S; });
    for (let i = 0; i < px.length; i += 4) { px[i] = luts[0][px[i]]; px[i + 1] = luts[1][px[i + 1]]; px[i + 2] = luts[2][px[i + 2]]; }
  }
  // Ruido de color: suavizar solo el color (Cb/Cr) y dejar intacto el detalle de luz
  // (a 1/4 de resolución para no agotar la memoria del iPhone)
  function chromaDenoise(px, w, h) {
    const F = 4, sw = Math.ceil(w / F), sh = Math.ceil(h / F), m = sw * sh;
    const cb = new Float32Array(m), cr = new Float32Array(m), cnt = new Float32Array(m), tmp = new Float32Array(m);
    for (let y = 0; y < h; y++) for (let x = 0, k = y * w * 4; x < w; x++, k += 4) {
      const r = px[k], g = px[k + 1], b = px[k + 2], Y = 0.299 * r + 0.587 * g + 0.114 * b, q = ((y / F) | 0) * sw + ((x / F) | 0);
      cb[q] += b - Y; cr[q] += r - Y; cnt[q]++; }
    for (let i = 0; i < m; i++) { cb[i] /= cnt[i]; cr[i] /= cnt[i]; }
    const R = 1, box = (a) => { for (let pass = 0; pass < 2; pass++) {
      for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) { let s = 0, n = 0; for (let d = -R; d <= R; d++) { const xx = x + d; if (xx >= 0 && xx < sw) { s += a[y * sw + xx]; n++; } } tmp[y * sw + x] = s / n; }
      for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) { let s = 0, n = 0; for (let d = -R; d <= R; d++) { const yy = y + d; if (yy >= 0 && yy < sh) { s += tmp[yy * sw + x]; n++; } } a[y * sw + x] = s / n; } } };
    box(cb); box(cr);
    for (let y = 0; y < h; y++) { const fy = Math.min(sh - 1.001, Math.max(0, (y + 0.5) / F - 0.5)), y0 = fy | 0, ty = fy - y0;
      for (let x = 0, k = y * w * 4; x < w; x++, k += 4) { const fx = Math.min(sw - 1.001, Math.max(0, (x + 0.5) / F - 0.5)), x0 = fx | 0, tx = fx - x0;
        const i00 = y0 * sw + x0, i01 = i00 + 1, i10 = i00 + sw, i11 = i10 + 1;
        const Cb = (cb[i00] * (1 - tx) + cb[i01] * tx) * (1 - ty) + (cb[i10] * (1 - tx) + cb[i11] * tx) * ty;
        const Cr = (cr[i00] * (1 - tx) + cr[i01] * tx) * (1 - ty) + (cr[i10] * (1 - tx) + cr[i11] * tx) * ty;
        const r = px[k], g = px[k + 1], b = px[k + 2], Y = 0.299 * r + 0.587 * g + 0.114 * b;
        const R2 = Y + Cr, B2 = Y + Cb; px[k] = R2; px[k + 1] = (Y - 0.299 * R2 - 0.114 * B2) / 0.587; px[k + 2] = B2; } }
  }
  const toLinTab = new Float32Array(256).map((_, i) => toLin(i / 255));

  // ---------- 2) Vista previa JPEG incrustada ----------
  // Ojo: en un DNG exportado desde Lightroom esta vista previa puede venir YA editada.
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
  async function load(file, onStatus = () => {}, opt = {}) {
    const buffer = await file.arrayBuffer();
    if (opt.previewOnly) return { canvas: await decodePreview(buffer), full: false };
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
