/*
 * Motor estilo Lightroom.
 *  - parseXMP(texto)  → lee los ajustes "crs:" de un preset (.xmp) o de un DNG con preset.
 *  - process(imageData, lr, intensidad) → aplica esos ajustes a una imagen.
 *
 * Lightroom no publica sus fórmulas exactas; aquí cada control está aproximado
 * para que se comporte igual en dirección y fuerza parecida.
 */
(function (root) {
  "use strict";

  // ======================= LECTOR DE XMP =======================
  const NUM_KEYS = ["Temperature", "Tint", "Exposure2012", "Contrast2012", "Highlights2012", "Shadows2012",
    "Whites2012", "Blacks2012", "Texture", "Clarity2012", "Dehaze", "Vibrance", "Saturation",
    "Sharpness", "GrainAmount", "GrainSize", "PostCropVignetteAmount", "PostCropVignetteMidpoint",
    "PostCropVignetteFeather", "PostCropVignetteRoundness", "Glow", "GlowRange", "GlowWarmth", "GlowSpread",
    "SplitToningShadowHue", "SplitToningShadowSaturation", "SplitToningHighlightHue", "SplitToningHighlightSaturation",
    "SplitToningBalance", "ColorGradeMidtoneHue", "ColorGradeMidtoneSat", "ColorGradeGlobalHue", "ColorGradeGlobalSat",
    "ColorGradeShadowLum", "ColorGradeMidtoneLum", "ColorGradeHighlightLum", "ColorGradeBlending"];
  const BANDS = ["Red", "Orange", "Yellow", "Green", "Aqua", "Blue", "Purple", "Magenta"];

  function parseXMP(text) {
    // Solo la descripción principal (se ignoran los "Look" de perfiles como Adobe Color)
    const lookAt = text.search(/<crs:Look\b/);
    const main = lookAt > 0 ? text.slice(0, lookAt) : text;
    const out = {};
    const get = (k) => {
      const m = main.match(new RegExp("crs:" + k + '="([^"]*)"')) ||
                main.match(new RegExp("<crs:" + k + ">([^<]*)</crs:" + k + ">"));
      return m ? parseFloat(m[1]) : undefined;
    };
    for (const k of NUM_KEYS) { const v = get(k); if (v !== undefined && !isNaN(v)) out[k] = v; }
    for (const t of ["Hue", "Saturation", "Luminance"]) {
      const arr = BANDS.map((b) => get(t + "Adjustment" + b) || 0);
      if (arr.some((v) => v)) out["HSL" + t] = arr;
    }
    const wb = main.match(/crs:WhiteBalance="([^"]*)"/);
    if (wb && !/As Shot/i.test(wb[1])) out.WhiteBalance = wb[1]; else { delete out.Temperature; delete out.Tint; }
    for (const [key, name] of [["ToneCurve", "ToneCurvePV2012"], ["ToneCurveRed", "ToneCurvePV2012Red"],
      ["ToneCurveGreen", "ToneCurvePV2012Green"], ["ToneCurveBlue", "ToneCurvePV2012Blue"]]) {
      const m = main.match(new RegExp("<crs:" + name + ">([\\s\\S]*?)</crs:" + name + ">"));
      if (!m) continue;
      const pts = [...m[1].matchAll(/<rdf:li>\s*(\d+)\s*,\s*(\d+)\s*<\/rdf:li>/g)].map((x) => [+x[1], +x[2]]);
      const identity = pts.length === 2 && pts[0][0] === 0 && pts[0][1] === 0 && pts[1][0] === 255 && pts[1][1] === 255;
      if (pts.length >= 2 && !identity) out[key] = pts;
    }
    return out;
  }

  // ======================= UTILIDADES =======================
  const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
  const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

  // Curva monótona (Fritsch–Carlson) a partir de puntos 0–255 → tabla de 256 valores 0–1
  function curveTable(points) {
    const t = new Float32Array(256);
    if (!points) { for (let i = 0; i < 256; i++) t[i] = i / 255; return t; }
    const p = points.slice().sort((a, b) => a[0] - b[0]);
    const n = p.length, xs = p.map((q) => q[0]), ys = p.map((q) => q[1]);
    const d = [], m = new Array(n);
    for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i] || 1));
    m[0] = d[0]; m[n - 1] = d[n - 2];
    for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
    for (let i = 0; i < n - 1; i++) {
      if (d[i] === 0) { m[i] = m[i + 1] = 0; continue; }
      const a = m[i] / d[i], b = m[i + 1] / d[i], s = a * a + b * b;
      if (s > 9) { const k = 3 / Math.sqrt(s); m[i] = k * a * d[i]; m[i + 1] = k * b * d[i]; }
    }
    for (let x = 0; x < 256; x++) {
      let i = 0; while (i < n - 2 && x > xs[i + 1]) i++;
      if (x <= xs[0]) { t[x] = ys[0] / 255; continue; }
      if (x >= xs[n - 1]) { t[x] = ys[n - 1] / 255; continue; }
      const h = xs[i + 1] - xs[i], u = (x - xs[i]) / h;
      const h00 = 2 * u ** 3 - 3 * u ** 2 + 1, h10 = u ** 3 - 2 * u ** 2 + u, h01 = -2 * u ** 3 + 3 * u ** 2, h11 = u ** 3 - u ** 2;
      t[x] = clamp01((h00 * ys[i] + h10 * h * m[i] + h01 * ys[i + 1] + h11 * h * m[i + 1]) / 255);
    }
    return t;
  }
  const lookup = (t, v) => { const f = clamp01(v) * 255, i = f | 0; return i >= 255 ? t[255] : t[i] + (t[i + 1] - t[i]) * (f - i); };

  // Desenfoque de caja separable (3 pasadas ≈ gaussiano)
  function boxBlur(src, w, h, r) {
    r = Math.max(1, Math.round(r));
    let a = src.slice(), b = new Float32Array(src.length);
    for (let pass = 0; pass < 3; pass++) {
      for (let y = 0; y < h; y++) {           // horizontal a → b
        const row = y * w; let acc = 0;
        for (let x = -r; x <= r; x++) acc += a[row + Math.min(w - 1, Math.max(0, x))];
        for (let x = 0; x < w; x++) {
          b[row + x] = acc / (2 * r + 1);
          acc += a[row + Math.min(w - 1, x + r + 1)] - a[row + Math.max(0, x - r)];
        }
      }
      for (let x = 0; x < w; x++) {           // vertical b → a
        let acc = 0;
        for (let y = -r; y <= r; y++) acc += b[Math.min(h - 1, Math.max(0, y)) * w + x];
        for (let y = 0; y < h; y++) {
          a[y * w + x] = acc / (2 * r + 1);
          acc += b[Math.min(h - 1, y + r + 1) * w + x] - b[Math.max(0, y - r) * w + x];
        }
      }
    }
    return a;
  }
  // Desenfoque grande: reduce, desenfoca y devuelve una función de muestreo bilineal
  function bigBlur(src, w, h, r) {
    const f = Math.max(1, Math.floor(r / 3));
    const sw = Math.ceil(w / f), sh = Math.ceil(h / f), small = new Float32Array(sw * sh), cnt = new Float32Array(sw * sh);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const k = ((y / f) | 0) * sw + ((x / f) | 0); small[k] += src[y * w + x]; cnt[k]++; }
    for (let i = 0; i < small.length; i++) small[i] /= cnt[i] || 1;
    const bl = boxBlur(small, sw, sh, r / f / 1.7);
    return (x, y) => {
      const fx = Math.min(sw - 1, Math.max(0, x / f - 0.5)), fy = Math.min(sh - 1, Math.max(0, y / f - 0.5));
      const x0 = fx | 0, y0 = fy | 0, x1 = Math.min(sw - 1, x0 + 1), y1 = Math.min(sh - 1, y0 + 1), dx = fx - x0, dy = fy - y0;
      return (bl[y0 * sw + x0] * (1 - dx) + bl[y0 * sw + x1] * dx) * (1 - dy) + (bl[y1 * sw + x0] * (1 - dx) + bl[y1 * sw + x1] * dx) * dy;
    };
  }
  // Color puro (saturación 100%) para un tono 0–360, centrado en 0
  function hueOffset(h) {
    const k = (n) => (n + h / 30) % 12;
    const f = (n) => 0.5 - 0.5 * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
    return [f(0) - 0.5, f(8) - 0.5, f(4) - 0.5];
  }

  // ===== Luz estilo LightCraft/Lightroom: en luz lineal y en EV sobre el gris 0.18 =====
  // Exposición = 2^ev; Luces/Sombras con máscara sobre la luminancia desenfocada (conserva detalle);
  // Blancos/Negros con máscara sobre el propio píxel. Fórmulas tomadas de LIGHTCRAFT-PARAMETROS.md.
  const toLin = new Float32Array(256).map((_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  const toSRGB = (v) => (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);
  const sstep = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  // OkLab (Björn Ottosson) desde/hacia sRGB lineal
  function toOk(r, g, b) {
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
  }
  function fromOk(L, A, B) {
    const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3, m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3, s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
    return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
  }
  // ===== Ajustes del usuario, estilo LightCraft (ver LIGHTCRAFT-PARAMETROS.md) =====
  // Orden: balance de blancos → exposición → Luces/Sombras/Claridad/Textura (en EV) → contraste/blancos/negros
  // → hombro hacia el blanco → Intensidad/Saturación en OkLCh → viñeta → sRGB → curvas → grano
  function adjust(imageData, P) {
    const { width: w, height: h, data } = imageData, N = w * h, long = Math.max(w, h);
    const v = (k) => (P[k] || 0) / 100;
    const ev = P.exposure || 0, gain = Math.pow(2, ev);
    const hh = v("highlights"), ss0 = v("shadows"), wv = v("whites"), bv = v("blacks"), con = v("contrast");
    const tx0 = v("texture"), cl = v("clarity"), vib = v("vibrance"), bw = v("bw");
    const sat = bw ? Math.min(v("saturation"), -bw) : v("saturation");
    const t = v("temp"), tn = v("tint"), vig = v("vignette"), grain = v("grain");
    const ss = ss0 > 0 ? ss0 / (1 + 1.33 * ss0) : ss0;   // +100 actúa al 0.43, como LightCraft V13
    const tx = tx0 < 0 ? tx0 * 2 / 3 : tx0;
    // balance de blancos que conserva la luminancia
    let wr = (1 + 0.3 * t), wg = (1 - 0.22 * tn), wb = Math.max(1 - 0.3 * t, 0);
    const wl = 0.2126 * wr + 0.7152 * wg + 0.0722 * wb; wr /= wl; wg /= wl; wb /= wl;
    const R = new Float32Array(N), G = new Float32Array(N), B = new Float32Array(N), LL = new Float32Array(N);
    for (let p = 0, i = 0; p < N; p++, i += 4) {
      const r = toLin[data[i]] * wr * gain, g = toLin[data[i + 1]] * wg * gain, b = toLin[data[i + 2]] * wb * gain;
      R[p] = r; G[p] = g; B[p] = b; LL[p] = Math.log2(Math.max(1e-5, 0.2126 * r + 0.7152 * g + 0.0722 * b) / 0.18);
    }
    const base = (hh || ss || cl) ? bigBlur(LL, w, h, long / 60) : null;
    const clar = cl ? bigBlur(LL, w, h, long / 25) : null;
    const fine = tx ? boxBlur(LL, w, h, Math.max(1, long * 0.002)) : null;
    const cK = 1 + (con >= 0 ? 0.55 : 0.45) * con;   // contraste: pendiente en EV alrededor del gris
    const curves = [P.ToneCurve, P.ToneCurveRed, P.ToneCurveGreen, P.ToneCurveBlue].map((c) => (c ? curveTable(c) : null));
    const enc = new Float32Array(4096); for (let i = 0; i < 4096; i++) enc[i] = toSRGB(i / 4095);
    const E = (x) => enc[Math.min(4095, Math.max(0, x * 4095)) | 0];
    let seed = 2463534242; const rnd = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 4294967296; };
    const gK = grain * 0.1, skinH = 0.95;
    // Mezclador HSL: 8 bandas (rojo, naranja, amarillo, verde, aguamarina, azul, morado, magenta)
    const BANDS = [29, 53, 110, 143, -165, -96, -66, -32].map((d) => d * Math.PI / 180);
    const hH = [], hS = [], hL = []; for (let j = 0; j < 8; j++) { hH.push((P["hsl_h" + j] || 0) / 100 * Math.PI / 6); hS.push((P["hsl_s" + j] || 0) / 100); hL.push((P["hsl_l" + j] || 0) / 100 * 0.15); }
    const hslOn = hH.some((x) => x) || hS.some((x) => x) || hL.some((x) => x);
    // Gradación de color: sombras, medios, luces, global → desplazamiento en OkLab
    const CG = ["s", "m", "h", "g"].map((z, q) => { const sa = (P["cg_" + z + "_sat"] || 0) / 100 * 0.08 * (q === 3 ? 0.45 : 1), hu = (P["cg_" + z + "_hue"] || 0) * Math.PI / 180;
      return [sa * Math.cos(hu), sa * Math.sin(hu), (P["cg_" + z + "_lum"] || 0) / 100 * 0.1]; });
    const cgOn = CG.some((c) => c[0] || c[1] || c[2]), cgM = 0.5 - (P.cg_bal || 0) / 100 * 0.25, cgW = 0.15 + (P.cg_blend ?? 50) / 100 * 0.5;
    const okOn = vib || sat || hslOn || cgOn;
    for (let y = 0, p = 0; y < h; y++) for (let x = 0; x < w; x++, p++) {
      const l1 = LL[p]; let d = 0;
      if (base) {
        const bs = base(x, y);
        if (hh || ss) { const ws = 1 - sstep(-4.8, 0.3, bs); d += ss * 1.7 * ws * Math.sqrt(ws) + hh * 1.7 * sstep(-1.0, 2.8, bs); }
        if (clar) { const det = Math.max(-2.5, Math.min(2.5, l1 - clar(x, y))), q = bs / 3.2; d += cl * 0.85 * det * (0.35 + 0.65 * Math.exp(-q * q)); }
      }
      if (fine) { const det = l1 - fine[p], tame = 1 - 0.6 * sstep(0.4, 1.6, Math.abs(det)); d += tx * 1.1 * Math.max(-1, Math.min(1, det)) * tame; }
      if (wv) d += wv * 0.8 * sstep(0.5, 3.0, l1);
      if (bv) d += bv * 0.8 * (1 - sstep(-6, -1.5, l1));
      let L2 = l1 + d;
      if (cK !== 1) L2 = L2 * cK;
      let m = Math.pow(2, L2 - l1), r = R[p] * m, g = G[p] * m, b = B[p] * m;
      const Y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      if (Y > 0.75) { const k = (0.75 + 0.25 * (1 - Math.exp(-(Y - 0.75) / 0.25))) / Y; r *= k; g *= k; b *= k; }
      // Color en OkLab/OkLCh: HSL → Intensidad → Saturación → Gradación (ruedas)
      if (okOn) {
        const o = toOk(Math.max(r, 0), Math.max(g, 0), Math.max(b, 0)); let L = o[0], C = Math.hypot(o[1], o[2]), hue = Math.atan2(o[2], o[1]);
        if (hslOn && C > 1e-5) {
          // peso entre las dos bandas vecinas con medio coseno
          let k = 7; for (let j = 0; j < 8; j++) { const a0 = BANDS[j], a1 = BANDS[(j + 1) % 8]; let span = a1 - a0; if (span <= 0) span += 2 * Math.PI;
            let dd = hue - a0; while (dd < 0) dd += 2 * Math.PI; if (dd < span) { k = j; const sw = 0.5 - 0.5 * Math.cos(Math.PI * dd / span), k2 = (j + 1) % 8;
              const dh = hH[j] * (1 - sw) + hH[k2] * sw, ds = hS[j] * (1 - sw) + hS[k2] * sw, dl = hL[j] * (1 - sw) + hL[k2] * sw, cw = Math.min(C / 0.12, 1);
              hue += dh * cw; C *= Math.max(1 + ds, 0); L += dl * cw * Math.sqrt(Math.max(L, 0.05)); break; } }
        }
        if (C > 1e-5 && (vib || sat)) {
          let k = Math.max(1 + sat, 0);
          if (vib) { const low = 1 - Math.min(C / 0.22, 1), dh = hue - skinH;
            const skin = vib > 0 ? 1 - 0.6 * Math.exp(-((dh / 0.35) ** 2)) : 1; k *= Math.max(1 + vib * low * low * skin * 1.2, 0); }
          C *= k;
        }
        let A = C * Math.cos(hue), Bb = C * Math.sin(hue);
        if (cgOn) {
          const ws = 1 - sstep(cgM - cgW, cgM + cgW * 0.25, L), wh = sstep(cgM - cgW * 0.25, cgM + cgW, L), wm = Math.max(1 - ws - wh, 0), W = [ws, wm, wh, 1];
          for (let q = 0; q < 4; q++) if (W[q]) { A += CG[q][0] * W[q]; Bb += CG[q][1] * W[q]; L += CG[q][2] * W[q]; }
        }
        [r, g, b] = fromOk(L, A, Bb);
      }
      if (vig) {
        const u = (x - w / 2) / (w / 2), q = (y - h / 2) / (h / 2), dist = Math.sqrt((u * u + q * q) / 2), tv = sstep(0.35, 1.05, dist);
        if (vig < 0) { const k = 1 + vig * tv; r *= k; g *= k; b *= k; } else { const k = vig * tv * 0.85; r += (1 - r) * k; g += (1 - g) * k; b += (1 - b) * k; }
      }
      const mx = Math.max(r, g, b); if (mx > 1) { const l = Math.min(1, 0.2126 * r + 0.7152 * g + 0.0722 * b), k = (1 - l) / (mx - l || 1); r = l + (r - l) * k; g = l + (g - l) * k; b = l + (b - l) * k; }
      let er = E(r), eg = E(g), eb = E(b);
      if (curves[0]) { er = lookup(curves[0], er); eg = lookup(curves[0], eg); eb = lookup(curves[0], eb); }
      if (curves[1]) er = lookup(curves[1], er); if (curves[2]) eg = lookup(curves[2], eg); if (curves[3]) eb = lookup(curves[3], eb);
      if (gK) { const lum = 0.2126 * er + 0.7152 * eg + 0.0722 * eb, n = (rnd() + rnd() + rnd() - 1.5) * gK * (0.35 + 2.6 * lum * (1 - lum)); er += n; eg += n; eb += n; }
      const i = p * 4; data[i] = clamp01(er) * 255 + 0.5; data[i + 1] = clamp01(eg) * 255 + 0.5; data[i + 2] = clamp01(eb) * 255 + 0.5;
    }
    return imageData;
  }

  // ======================= PROCESADO =======================
  function process(imageData, lr, intensity = 1) {
    const g = (k, d = 0) => (lr[k] === undefined ? d : lr[k]);
    const { width: w, height: h, data } = imageData, N = w * h, long = Math.max(w, h);
    const orig = intensity < 1 ? data.slice() : null;

    // --- Parámetros ---
    const temp = g("Temperature") ? (g("Temperature") - 5000) / 5000 : 0;   // relativo a luz de día
    const tint = g("Tint") / 100;
    const wbR = 1 + 0.08 * temp + 0.015 * tint, wbG = 1 - 0.03 * tint, wbB = 1 - 0.08 * temp + 0.015 * tint;
    const expo = Math.pow(2, g("Exposure2012") / 2.2);
    const con = g("Contrast2012") / 100, hi = g("Highlights2012") / 100, hiS = g("HighlightsStrong") / 100, sh = g("Shadows2012") / 100;
    const wh = g("Whites2012") / 100, bl = g("Blacks2012") / 100, dh = g("Dehaze") / 100;
    const sat = 1 + g("Saturation") / 100 + 0.2 * dh, vib = g("Vibrance") / 100;
    const tex = g("Texture") / 100, cla = g("Clarity2012") / 100, shp = g("Sharpness") / 150;

    // Tabla tonal por luminancia (contraste, luces, sombras, blancos, negros, neblina)
    const bump = (x, c, s) => Math.exp(-(((x - c) / s) ** 2));
    const tone = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) {
      let x = i / 1023;
      if (dh) x = clamp01((x - 0.06 * dh) / (1 - 0.06 * dh));
      const c = con + 0.25 * dh, s3 = x * x * (3 - 2 * x);
      x += c * 0.45 * (s3 - x);
      x += 0.15 * hi * bump(x, 0.78, 0.18) + 0.12 * sh * bump(x, 0.2, 0.15);
      x += 0.12 * wh * bump(x, 0.95, 0.12) + 0.12 * bl * bump(x, 0.04, 0.09);
      if (hiS < 0) { const t = clamp01((x - 0.35) / 0.65); x -= -hiS * 0.3 * t * t * (3 - 2 * t) * (0.4 + 0.6 * x); }   // "Luces" del editor: recupera fuerte
      else if (hiS > 0) x += hiS * 0.22 * bump(x, 0.75, 0.22);
      tone[i] = clamp01(x);
    }
    const toneAt = (l) => { const f = clamp01(l) * 1023, i = f | 0; return i >= 1023 ? tone[1023] : tone[i] + (tone[i + 1] - tone[i]) * (f - i); };
    const cM = curveTable(lr.ToneCurve), cR = curveTable(lr.ToneCurveRed), cG = curveTable(lr.ToneCurveGreen), cB = curveTable(lr.ToneCurveBlue);

    // --- Pasada 1: global → R,G,B en flotante + luminancia ---
    const R = new Float32Array(N), G = new Float32Array(N), B = new Float32Array(N), L = new Float32Array(N);
    for (let p = 0, i = 0; p < N; p++, i += 4) {
      let r = data[i] / 255 * expo * wbR, gg = data[i + 1] / 255 * expo * wbG, b = data[i + 2] / 255 * expo * wbB;
      const l0 = 0.2126 * r + 0.7152 * gg + 0.0722 * b;
      if (l0 > 1e-4) { const k = toneAt(l0) / l0; r *= k; gg *= k; b *= k; } else { r = gg = b = toneAt(0); }
      // si un canal se sale de rango, comprime suavemente hacia la luminancia
      const mx = Math.max(r, gg, b);
      if (mx > 1) { const l = 0.2126 * r + 0.7152 * gg + 0.0722 * b, k = (1 - Math.min(l, 1)) / (mx - Math.min(l, 1) || 1); r = l + (r - l) * k; gg = l + (gg - l) * k; b = l + (b - l) * k; }
      r = lookup(cR, lookup(cM, r)); gg = lookup(cG, lookup(cM, gg)); b = lookup(cB, lookup(cM, b));
      R[p] = r; G[p] = gg; B[p] = b; L[p] = 0.2126 * r + 0.7152 * gg + 0.0722 * b;
    }

    // --- Contraste local: textura, claridad, nitidez ---
    let fine = null, coarse = null;
    if (tex || shp) fine = boxBlur(L, w, h, Math.max(1, long * 0.0018));
    if (cla || dh) coarse = bigBlur(L, w, h, long * 0.025);

    // --- Resplandor (Glow) ---
    let glow = null;
    const glowAmt = g("Glow") / 100;
    if (glowAmt) {
      const thr = 1 - 0.5 * (g("GlowRange", 50) / 100) - 0.15;
      const mask = new Float32Array(N);
      for (let p = 0; p < N; p++) mask[p] = smooth(thr, 1, L[p]);
      glow = bigBlur(mask, w, h, long * (0.01 + 0.04 * g("GlowSpread", 50) / 100));
    }
    const gw = g("GlowWarmth") / 100, glowCol = [1 + 0.25 * gw, 1, 1 - 0.25 * gw];

    // --- Color: HSL por bandas y gradación ---
    const hslH = lr.HSLHue, hslS = lr.HSLSaturation, hslL = lr.HSLLuminance;
    const centers = [0, 30, 60, 120, 180, 240, 285, 320, 360];
    const sTone = hueOffset(g("SplitToningShadowHue")), sAmt = g("SplitToningShadowSaturation") / 100 * 0.12;
    const hTone = hueOffset(g("SplitToningHighlightHue")), hAmt = g("SplitToningHighlightSaturation") / 100 * 0.1;
    const mTone = hueOffset(g("ColorGradeMidtoneHue")), mAmt = g("ColorGradeMidtoneSat") / 100 * 0.08;
    const gTone = hueOffset(g("ColorGradeGlobalHue")), gAmt = g("ColorGradeGlobalSat") / 100 * 0.08;
    const bal = g("SplitToningBalance") / 100, blend = 0.5 + g("ColorGradeBlending", 50) / 100;

    // --- Viñeta y grano ---
    const vAmt = g("PostCropVignetteAmount") / 100, vMid = g("PostCropVignetteMidpoint", 50) / 100, vFea = g("PostCropVignetteFeather", 50) / 100;
    const grain = g("GrainAmount") / 100 * 0.11;
    let seed = 2463534242;
    const rnd = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 4294967296; };

    for (let y = 0, p = 0; y < h; y++) {
      for (let x = 0; x < w; x++, p++) {
        let r = R[p], gg = G[p], b = B[p];
        const l = L[p];
        // contraste local
        let dl = 0;
        if (fine) dl += (tex * 0.55 + shp * 0.35) * (l - fine[p]);
        if (coarse) { const m = 1 - ((2 * l - 1) ** 2), c = coarse(x, y); dl += (cla * 0.3 + dh * 0.2) * m * (l - c); }
        if (dl) { r = clamp01(r + dl); gg = clamp01(gg + dl); b = clamp01(b + dl); }
        r = clamp01(r); gg = clamp01(gg); b = clamp01(b);

        // HSL por color + saturación + vibración
        const mx = Math.max(r, gg, b), mn = Math.min(r, gg, b), d = mx - mn;
        if (d > 1e-4 && (hslH || hslS || hslL || sat !== 1 || vib)) {
          let hue = mx === r ? ((gg - b) / d) % 6 : mx === gg ? (b - r) / d + 2 : (r - gg) / d + 4;
          hue = (hue * 60 + 360) % 360;
          const lum = (mx + mn) / 2; let s = d / Math.max(1e-4, 1 - Math.abs(2 * lum - 1)), ll = lum;
          let hs = 0, ss = 0, ls = 0;
          if (hslH || hslS || hslL) {
            let k = 0; while (k < 7 && hue >= centers[k + 1]) k++;
            const t = (hue - centers[k]) / (centers[k + 1] - centers[k]), a = k, c = (k + 1) % 8;
            const mixv = (arr) => (arr ? arr[a] * (1 - t) + arr[c] * t : 0);
            hs = mixv(hslH); ss = mixv(hslS); ls = mixv(hslL);
          }
          const hue2 = (hue + hs * 0.3 + 360) % 360;
          s = s * sat * (1 + ss / 100) * (1 + vib * (1 - s) * 0.8);
          ll = ll + (ls / 100) * 0.4 * Math.min(1, s) * (1 - Math.abs(2 * ll - 1) * 0.5);
          s = clamp01(s); ll = clamp01(ll);
          const C = (1 - Math.abs(2 * ll - 1)) * s, X = C * (1 - Math.abs(((hue2 / 60) % 2) - 1)), m0 = ll - C / 2;
          const seg = (hue2 / 60) | 0;
          [r, gg, b] = [[C, X, 0], [X, C, 0], [0, C, X], [0, X, C], [X, 0, C], [C, 0, X]][seg % 6].map((v) => v + m0);
        } else if (sat !== 1) { /* gris: nada */ }

        // gradación de color (sombras, medios, luces, global)
        const lw = clamp01(0.2126 * r + 0.7152 * gg + 0.0722 * b);
        const wS = Math.pow(1 - smooth(0, 0.5 + 0.25 * bal, lw), blend), wH = Math.pow(smooth(0.5 + 0.25 * bal, 1, lw), blend) * 1.0;
        const wM = 4 * lw * (1 - lw);
        for (let c = 0; c < 3; c++) {
          const o = sTone[c] * sAmt * wS + hTone[c] * hAmt * wH + mTone[c] * mAmt * wM + gTone[c] * gAmt;
          if (c === 0) r += o; else if (c === 1) gg += o; else b += o;
        }

        // resplandor (pantalla)
        if (glow) {
          const gv = glow(x, y) * glowAmt * 0.6;
          r = 1 - (1 - r) * (1 - gv * glowCol[0]); gg = 1 - (1 - gg) * (1 - gv * glowCol[1]); b = 1 - (1 - b) * (1 - gv * glowCol[2]);
        }
        // viñeta (elíptica, ajustada al encuadre)
        if (vAmt) {
          const nx = (x - w / 2) / (w / 2), ny = (y - h / 2) / (h / 2), dist = Math.sqrt((nx * nx + ny * ny) / 2);
          const start = 0.15 + 0.6 * vMid, v = smooth(start, start + 0.15 + 0.6 * vFea, dist);
          if (vAmt < 0) { const k = 1 + vAmt * v * 0.85; r *= k; gg *= k; b *= k; }
          else { const k = vAmt * v * 0.85; r += (1 - r) * k; gg += (1 - gg) * k; b += (1 - b) * k; }
        }
        // grano
        if (grain) { const n = (rnd() + rnd() - 1) * grain * (0.4 + 2.4 * lw * (1 - lw)); r += n; gg += n; b += n; }

        const i = p * 4;
        if (orig) {
          data[i] = (orig[i] + (clamp01(r) * 255 - orig[i]) * intensity);
          data[i + 1] = (orig[i + 1] + (clamp01(gg) * 255 - orig[i + 1]) * intensity);
          data[i + 2] = (orig[i + 2] + (clamp01(b) * 255 - orig[i + 2]) * intensity);
        } else { data[i] = clamp01(r) * 255; data[i + 1] = clamp01(gg) * 255; data[i + 2] = clamp01(b) * 255; }
      }
    }
    return imageData;
  }

  /*
   * Radial Blur (como el de Photoshop): Giro (spin) o Zoom, con el centro nítido.
   *  EdgeBlurAmount  0…100  fuerza del desenfoque
   *  EdgeBlurSize    0…100  tamaño de la zona nítida del centro
   *  EdgeBlurFeather 0…100  suavidad de la transición
   *  EdgeBlurSpin    0…100  0 = solo zoom (hacia afuera), 100 = solo giro; en medio = espiral
   *  EdgeBlurCenterY -50…50 mueve el centro nítido (negativo = más arriba → se desenfoca más el borde de abajo)
   */
  const mirror = (v, n) => { if (v < 0) v = -v - 1; if (v >= n) v = 2 * n - v - 1; return v < 0 ? 0 : v >= n ? n - 1 : v; };
  function spiralEdgeBlur(imageData, lr) {
    const g = (k, d = 0) => (lr[k] === undefined ? d : lr[k]);
    const { width: w, height: h, data } = imageData;
    const src = data.slice();
    const amt = g("EdgeBlurAmount") / 100, spin = g("EdgeBlurSpin", 60) / 100;
    const start = 0.15 + 0.6 * g("EdgeBlurSize", 40) / 100, feather = 0.1 + 0.6 * g("EdgeBlurFeather", 50) / 100;
    const cx = w / 2, cy = h / 2 + (g("EdgeBlurCenterY") / 100) * h, hw = w / 2, hh = h / 2;
    const steps = g("EdgeBlurSteps");               // > 0 = modo "cortado" (copias repetidas)
    const echo = steps > 0;
    const maxAng = (echo ? 0.32 : 0.3) * amt * spin, maxZoom = 0.3 * amt * (1 - spin * 0.85);
    // Cortado: cada copia es un pequeño barrido (SUB muestras) → copias ligeramente desenfocadas
    const SUB = echo ? 4 : 1, S = echo ? steps * SUB : 24;
    const decay = 0.88;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const dx = x - cx, dy = y - cy;
        const d = Math.sqrt((dx / hw) ** 2 + (dy / hh) ** 2) / Math.SQRT2;
        const m = smooth(start, start + feather, d);
        if (m < 0.01) continue;
        const r = Math.sqrt(dx * dx + dy * dy), a0 = Math.atan2(dy, dx);
        const ang = maxAng * m, zm = maxZoom * m;
        let ar = 0, ag = 0, ab = 0, an = 0;      // promedio (desenfoque)
        let mr = 0, mg = 0, mb = 0;              // máximo ponderado (copias brillantes / luces)
        for (let k = 0; k < S; k++) {
          let t, wk = 1;
          if (echo) {
            const copy = Math.floor(k / SUB), sub = (k % SUB) / SUB;          // copia y posición dentro de su barrido
            t = -(copy + sub * 0.45) / steps;                                   // copias hacia atrás, cada una con estela
            wk = Math.pow(decay, copy);
          } else t = k / (S - 1) - 0.5;
          const a = a0 + t * ang, rr = r * (1 + t * zm);
          // fuera de la foto: se refleja en el borde (antes se descartaba y los bordes quedaban dañados)
          const px = mirror(Math.round(cx + Math.cos(a) * rr), w), py = mirror(Math.round(cy + Math.sin(a) * rr), h);
          const j = (py * w + px) * 4;
          ar += src[j] * wk; ag += src[j + 1] * wk; ab += src[j + 2] * wk; an += wk;
          if (echo) {
            mr = Math.max(mr, src[j] * wk); mg = Math.max(mg, src[j + 1] * wk); mb = Math.max(mb, src[j + 2] * wk);
          }
        }
        if (!an) continue;
        const i = (y * w + x) * 4;
        ar /= an; ag /= an; ab /= an;
        if (echo) {
          // mezcla: desenfoque de las copias + luces arrastradas (máximo), según la zona
          const k1 = 0.5;
          const vr = ar * (1 - k1) + Math.max(ar, mr) * k1, vg = ag * (1 - k1) + Math.max(ag, mg) * k1, vb = ab * (1 - k1) + Math.max(ab, mb) * k1;
          data[i] = src[i] + (vr - src[i]) * m; data[i + 1] = src[i + 1] + (vg - src[i + 1]) * m; data[i + 2] = src[i + 2] + (vb - src[i + 2]) * m;
        } else {
          data[i] = ar; data[i + 1] = ag; data[i + 2] = ab;
        }
      }
    }
  }

  /*
   * Resplandor de luces (Glow) como efecto aparte.
   *  amount 0…100  fuerza · range 0…100 cuántas luces brillan · spread 0…100 tamaño del halo
   *  warmth -100…100 color del halo (negativo = frío/azul, positivo = cálido)
   */
  function glowLights(imageData, { amount = 80, range = 34, spread = 40, warmth = -49, mode = "normal" } = {}) {
    const { width: w, height: h, data } = imageData, N = w * h, long = Math.max(w, h);
    const L = new Float32Array(N), thr = 1 - 0.5 * (range / 100) - 0.15;
    for (let p = 0, i = 0; p < N; p++, i += 4)
      L[p] = smooth(thr, 1, (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) / 255);
    let glow;
    if (mode === "barrido" || mode === "interno") {
      // máscara reducida (1/4) para que las estelas sean rápidas
      const f = 4, sw = Math.ceil(w / f), sh = Math.ceil(h / f), S = new Float32Array(sw * sh);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const q = ((y / f) | 0) * sw + ((x / f) | 0); if (L[y * w + x] > S[q]) S[q] = L[y * w + x]; }
      const T = new Float32Array(sw * sh);
      if (mode === "barrido") {
        // estela hacia un lado (barrido horizontal a la derecha con caída exponencial)
        const len = sw * (0.12 + 0.35 * spread / 100), dec = Math.exp(-1 / len);
        for (let y = 0; y < sh; y++) { let a = 0; for (let x = 0; x < sw; x++) { const q = y * sw + x; a = Math.max(S[q], a * dec); T[q] = a; } }
      } else {
        // estelas que se internan hacia el centro (zoom hacia dentro)
        const cx = sw / 2, cy = sh / 2, n = 24, reach = 0.25 + 0.6 * spread / 100;
        for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
          let a = 0;
          for (let j = 0; j < n; j++) { const t = 1 + reach * j / n, sx = Math.round(cx + (x - cx) * t), sy = Math.round(cy + (y - cy) * t);
            if (sx < 0 || sy < 0 || sx >= sw || sy >= sh) break; a += S[sy * sw + sx] * (1 - j / n); }
          T[y * sw + x] = a / (n * 0.35);
        }
      }
      const B = bigBlur(T, sw, sh, sw * 0.006 + 1);
      glow = (x, y) => Math.min(1.5, B(x / f, y / f));
    } else glow = bigBlur(L, w, h, long * (0.015 + 0.05 * spread / 100));
    const k = (amount / 100) * 1.4, gw = warmth / 100, col = [1 + 0.5 * gw, 1 + 0.08 * Math.abs(gw) * (gw > 0 ? 0.3 : -0.3), 1 - 0.5 * gw];
    for (let y = 0, p = 0; y < h; y++) for (let x = 0; x < w; x++, p++) {
      const gv = glow(x, y) * k; if (gv < 0.002) continue;
      const i = p * 4;
      for (let c = 0; c < 3; c++) { const v = data[i + c] / 255; data[i + c] = (1 - (1 - v) * (1 - Math.min(1, gv * col[c]))) * 255; }
    }
    return imageData;
  }

  const api = { parseXMP, process, adjust, curveTable, radialBlur: spiralEdgeBlur, glowLights };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.Lightroom = api;
})(typeof window !== "undefined" ? window : globalThis);
