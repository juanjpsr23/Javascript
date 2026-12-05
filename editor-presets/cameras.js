// Cámaras vintage: simulan el color y la textura de cámaras antiguas (se "revela" al tomar la foto)
(function () {
  const clamp = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);
  const curve = (pts) => { const t = new Uint8ClampedArray(256); for (let i = 0; i < 256; i++) { const x = i / 255; let k = 0;
    while (k < pts.length - 2 && x > pts[k + 1][0]) k++; const [x0, y0] = pts[k], [x1, y1] = pts[k + 1]; const u = (x - x0) / (x1 - x0 || 1);
    t[i] = 255 * (y0 + (y1 - y0) * (u * u * (3 - 2 * u))); } return t; };
  // r,g,b: curvas por canal · sat: saturación · grain: grano · vig: viñeta · extra: textura propia
  const CAMS = {
    desechable: { name: "Desechable 35mm", icon: "📸", css: "sepia(.18) saturate(1.35) contrast(1.12) brightness(1.05)",
      r: [[0, .06], [.5, .55], [1, 1]], g: [[0, .05], [.5, .52], [1, .97]], b: [[0, .1], [.5, .46], [1, .86]], sat: 1.25, grain: 22, vig: .45, flash: true, date: true },
    instantanea: { name: "Instantánea", icon: "🟨", css: "sepia(.22) saturate(.85) contrast(.92) brightness(1.08)",
      r: [[0, .12], [.5, .56], [1, .97]], g: [[0, .1], [.5, .53], [1, .95]], b: [[0, .16], [.5, .5], [1, .85]], sat: .82, grain: 10, vig: .35, frame: true },
    compacta90: { name: "Compacta 90s", icon: "🎞", css: "saturate(1.15) contrast(1.05) hue-rotate(-6deg)",
      r: [[0, .04], [.5, .52], [1, .98]], g: [[0, .07], [.5, .53], [1, .96]], b: [[0, .05], [.5, .47], [1, .9]], sat: 1.1, grain: 16, vig: .3, date: true, leak: true },
    camcorder: { name: "Videocámara", icon: "📼", css: "saturate(1.4) contrast(1.15) blur(.4px)",
      r: [[0, .05], [.5, .5], [1, 1]], g: [[0, .03], [.5, .5], [1, .98]], b: [[0, .08], [.5, .52], [1, 1]], sat: 1.35, grain: 8, vig: .2, vhs: true },
    cajabn: { name: "Caja B&N", icon: "⬛", css: "grayscale(1) contrast(1.25) brightness(.95)",
      r: [[0, .03], [.3, .22], [.7, .78], [1, .96]], g: [[0, .03], [.3, .22], [.7, .78], [1, .96]], b: [[0, .03], [.3, .22], [.7, .78], [1, .96]], sat: 0, grain: 30, vig: .6 },
  };
  function develop(canvas, key) {
    const C = CAMS[key], w = canvas.width, h = canvas.height, g = canvas.getContext("2d", { willReadFrequently: true });
    const id = g.getImageData(0, 0, w, h), d = id.data, R = curve(C.r), G = curve(C.g), B = curve(C.b);
    const cx = w / 2, cy = h / 2, md = Math.hypot(cx, cy), gs = C.grain * (Math.max(w, h) / 2000);
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) {
      let r = R[d[i]], gg = G[d[i + 1]], b = B[d[i + 2]];
      const l = 0.3 * r + 0.59 * gg + 0.11 * b; r = l + (r - l) * C.sat; gg = l + (gg - l) * C.sat; b = l + (b - l) * C.sat;
      const dd = Math.hypot(x - cx, y - cy) / md, v = 1 - C.vig * Math.pow(dd, 2.2);
      const n = (Math.random() - 0.5) * gs * (1.2 - l / 255);
      if (C.flash) { const f = 1 + 0.18 * (1 - dd); r *= f; gg *= f; b *= f; }
      d[i] = clamp(r * v + n); d[i + 1] = clamp(gg * v + n); d[i + 2] = clamp(b * v + n);
    }
    if (C.vhs) {   // separación de color y líneas de video
      const src = d.slice(), sh = Math.max(2, Math.round(w / 400)) * 4;
      for (let y = 0; y < h; y++) for (let x = 0, i = y * w * 4; x < w; x++, i += 4) {
        d[i] = src[Math.min(i + sh, (y + 1) * w * 4 - 4)]; if ((y >> 1) % 2) { d[i] *= .9; d[i + 1] *= .9; d[i + 2] *= .9; } }
    }
    g.putImageData(id, 0, 0);
    const S = Math.max(w, h) / 1000;
    if (C.leak) { const lg = g.createRadialGradient(w * 1.02, h * .15, 0, w * 1.02, h * .15, w * .7);
      lg.addColorStop(0, "rgba(255,120,40,.55)"); lg.addColorStop(.5, "rgba(255,60,30,.18)"); lg.addColorStop(1, "rgba(255,60,30,0)");
      g.globalCompositeOperation = "screen"; g.fillStyle = lg; g.fillRect(0, 0, w, h); g.globalCompositeOperation = "source-over"; }
    if (C.date || C.vhs) {
      const t = new Date(), p = (n) => String(n).padStart(2, "0");
      const txt = C.vhs ? `▶ PLAY   ${p(t.getHours())}:${p(t.getMinutes())}` : `'${String(t.getFullYear()).slice(2)} ${p(t.getMonth() + 1)} ${p(t.getDate())}`;
      g.font = `bold ${Math.round(34 * S)}px "Courier New", monospace`; g.textAlign = "right";
      g.shadowColor = C.vhs ? "rgba(0,0,0,.6)" : "rgba(255,90,0,.9)"; g.shadowBlur = 8 * S;
      g.fillStyle = C.vhs ? "rgba(255,255,255,.92)" : "rgba(255,150,40,.95)"; g.fillText(txt, w - 40 * S, h - 40 * S); g.shadowBlur = 0;
    }
    if (C.frame) {   // marco blanco de foto instantánea (más ancho abajo)
      const m = Math.round(Math.min(w, h) * .06), mb = m * 3.4, out = document.createElement("canvas");
      out.width = w + 2 * m; out.height = h + m + mb; const o = out.getContext("2d");
      o.fillStyle = "#f2efe6"; o.fillRect(0, 0, out.width, out.height); o.drawImage(canvas, m, m); return out;
    }
    return canvas;
  }
  window.VintageCams = { CAMS, develop };
})();
