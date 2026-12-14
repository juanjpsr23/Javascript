/*
 * Extras: curvas, efectos adicionales, inicio con galería y sección de creadores.
 */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const app = () => window.EditorApp;
  let previewT;
  const refresh = () => { clearTimeout(previewT); previewT = setTimeout(() => app().updatePreview(), 120); };

  // =================== CURVAS ===================
  const ID = () => [[0, 0], [255, 255]];
  let ch = "m", drag = -1;
  const COLORS = { m: "#f2f2f2", r: "#ff5a5a", g: "#5aff8a", b: "#5aa8ff" };
  const cv = $("curveCanvas"), cx = cv.getContext("2d");
  const pts = () => { const st = app().state; st.curve = st.curve || { m: ID(), r: ID(), g: ID(), b: ID() }; return st.curve[ch]; };
  const isId = (p) => p.length === 2 && p[0][0] === 0 && p[0][1] === 0 && p[1][0] === 255 && p[1][1] === 255;
  function draw() {
    const CW = cv.clientWidth || 300, CH = cv.clientHeight || 220, dpr = devicePixelRatio || 1;
    cv.width = CW * dpr; cv.height = CH * dpr; cx.setTransform(dpr, 0, 0, dpr, PAD * dpr, PAD * dpr);
    cx.clearRect(-PAD, -PAD, CW, CH);
    const W = CW - 2 * PAD, H = CH - 2 * PAD;
    cx.strokeStyle = "rgba(255,255,255,.25)"; cx.strokeRect(0, 0, W, H);
    cx.strokeStyle = "rgba(255,255,255,.12)"; cx.lineWidth = 1;
    for (let i = 1; i < 4; i++) { cx.beginPath(); cx.moveTo(W * i / 4, 0); cx.lineTo(W * i / 4, H); cx.moveTo(0, H * i / 4); cx.lineTo(W, H * i / 4); cx.stroke(); }
    cx.beginPath(); cx.moveTo(0, H); cx.lineTo(W, 0); cx.strokeStyle = "rgba(255,255,255,.18)"; cx.stroke();
    const p = pts(), t = window.Lightroom.curveTable(p);
    cx.beginPath();
    for (let i = 0; i < 256; i++) { const x = i / 255 * W, y = H - t[i] * H; i ? cx.lineTo(x, y) : cx.moveTo(x, y); }
    cx.strokeStyle = COLORS[ch]; cx.lineWidth = 2; cx.stroke();
    p.forEach(([x, y], i) => { cx.beginPath(); cx.arc(x / 255 * W, H - y / 255 * H, i === drag ? 11 : 8, 0, 7); cx.fillStyle = COLORS[ch]; cx.fill(); cx.lineWidth = 2; cx.strokeStyle = "rgba(0,0,0,.6)"; cx.stroke(); });
    document.querySelectorAll("#curveCh .tab").forEach((b) => b.classList.toggle("active", b.dataset.ch === ch));
  }
  const PAD = 18;   // margen: los puntos de los extremos quedan dentro y se pueden agarrar
  const inner = () => { const r = cv.getBoundingClientRect(); return { left: r.left + PAD, top: r.top + PAD, width: r.width - 2 * PAD, height: r.height - 2 * PAD }; };
  const toPt = (e) => { const r = inner();
    return [Math.max(0, Math.min(255, (e.clientX - r.left) / r.width * 255)), Math.max(0, Math.min(255, (1 - (e.clientY - r.top) / r.height) * 255))]; };
  let lastTap = 0;
  cv.addEventListener("pointerdown", (e) => {
    e.preventDefault(); cv.setPointerCapture(e.pointerId); app().remember();
    const p = pts(), [x, y] = toPt(e), r = inner();
    // el punto más cercano dentro de 34 px (en pantalla), así los extremos se agarran fácil
    let best = -1, bd = 34;
    p.forEach(([px, py], i) => { const dpx = Math.hypot((px - x) / 255 * r.width, (py - y) / 255 * r.height); if (dpx < bd) { bd = dpx; best = i; } });
    drag = best;
    if (drag > 0 && drag < p.length - 1 && Date.now() - lastTap < 300) { p.splice(drag, 1); drag = -1; draw(); refresh(); return; }
    lastTap = Date.now();
    if (drag < 0) { p.push([x, y]); p.sort((a, b) => a[0] - b[0]); drag = p.findIndex((q) => q[0] === x); }
    draw(); refresh();
  });
  cv.addEventListener("pointermove", (e) => {
    if (drag < 0) return;
    const p = pts(); let [x, y] = toPt(e);
    if (drag === 0) x = Math.min(x, p[1][0] - 4); else if (drag === p.length - 1) x = Math.max(x, p[drag - 1][0] + 4);
    else x = Math.max(p[drag - 1][0] + 4, Math.min(p[drag + 1][0] - 4, x));
    p[drag] = [Math.round(x), Math.round(y)]; draw(); refresh();
  });
  const end = () => { drag = -1; draw(); };
  cv.addEventListener("pointerup", end); cv.addEventListener("pointercancel", end);
  document.querySelectorAll("#curveCh .tab").forEach((b) => (b.onclick = () => { ch = b.dataset.ch; draw(); }));
  $("curveReset").onclick = () => { app().remember(); app().state.curve = null; draw(); refresh(); };
  window.Curves = {
    draw: () => requestAnimationFrame(draw),
    toLR(c) {
      const o = {}; let any = false;
      for (const [k, key] of [["m", "ToneCurve"], ["r", "ToneCurveRed"], ["g", "ToneCurveGreen"], ["b", "ToneCurveBlue"]])
        if (c[k] && !isId(c[k])) { o[key] = c[k].map((q) => q.slice()); any = true; }
      return any ? o : null;
    },
  };

  // =================== EFECTOS EXTRA ===================
  const FX = {
    stars: { label: "Estrellas", amount: 60, extra: { min: 75, count: 12, rot: 0, mode: "simple", op: 100, blur: 0, protect: true, tint: "arcoiris", hue: 120 } },
    eco: { label: "Eco", amount: 70, extra: { n: 3, dist: 30, ang: 0, fade: 40, blur: 20, mode: "aclarar" } },
    fisheye: { label: "Ojo de pez", amount: 40 },
    halation: { label: "Halación", amount: 60 },
    fade: { label: "Mate", amount: 40 },
    prism: { label: "Prisma", amount: 70, optic: true, extra: { pos: "br", size: 55 } },
  };
  function blur(src, w, h, r) {   // desenfoque de caja (3 pasadas)
    let a = src, b = new Float32Array(a.length);
    for (let pass = 0; pass < 3; pass++) {
      for (let y = 0; y < h; y++) { let s = 0; const o = y * w;
        for (let x = -r; x <= r; x++) s += a[o + Math.min(w - 1, Math.max(0, x))];
        for (let x = 0; x < w; x++) { b[o + x] = s / (2 * r + 1); s += a[o + Math.min(w - 1, x + r + 1)] - a[o + Math.max(0, x - r)]; } }
      for (let x = 0; x < w; x++) { let s = 0;
        for (let y = -r; y <= r; y++) s += b[Math.min(h - 1, Math.max(0, y)) * w + x];
        for (let y = 0; y < h; y++) { a[y * w + x] = s / (2 * r + 1); s += b[Math.min(h - 1, y + r + 1) * w + x] - b[Math.max(0, y - r) * w + x]; } }
    }
    return a;
  }

  // ---- Estrellas: cada punto de luz fuerte lanza rayos largos con borde arcoíris (filtro star) ----
  // desenfoque que funciona en todos los navegadores (Safari no soporta ctx.filter): reducir y volver a ampliar
  // Desenfoque suave de verdad (gaussiano aprox.: 3 pasadas de caja) sobre una copia algo reducida;
  // antes se reducía/ampliaba de golpe y los bordes salían pixelados.
  function softBlur(c, r) {
    const w = c.width, h = c.height, f = Math.max(1, r / 4), sw = Math.max(1, Math.round(w / f)), sh = Math.max(1, Math.round(h / f));
    let src = c, cw = w, ch = h;
    while (cw / 2 > sw) { const t = document.createElement("canvas"); t.width = Math.round(cw / 2); t.height = Math.round(ch / 2); const tx = t.getContext("2d"); tx.imageSmoothingQuality = "high"; tx.drawImage(src, 0, 0, t.width, t.height); src = t; cw = t.width; ch = t.height; }
    const a = document.createElement("canvas"); a.width = sw; a.height = sh; const ax = a.getContext("2d", { willReadFrequently: true }); ax.imageSmoothingQuality = "high"; ax.drawImage(src, 0, 0, sw, sh);
    const id = ax.getImageData(0, 0, sw, sh), d = id.data, rr = Math.max(1, Math.round(r / f / 1.7));
    const buf = new Float32Array(sw * sh * 3), tmp = new Float32Array(sw * sh * 3);
    for (let i = 0, j = 0; i < d.length; i += 4, j += 3) { buf[j] = d[i]; buf[j + 1] = d[i + 1]; buf[j + 2] = d[i + 2]; }
    const win = 2 * rr + 1;
    for (let pass = 0; pass < 3; pass++) {
      for (let y = 0; y < sh; y++) for (let ch3 = 0; ch3 < 3; ch3++) { const o = y * sw; let acc = 0;
        for (let x = -rr; x <= rr; x++) acc += buf[(o + Math.min(sw - 1, Math.max(0, x))) * 3 + ch3];
        for (let x = 0; x < sw; x++) { tmp[(o + x) * 3 + ch3] = acc / win; acc += buf[(o + Math.min(sw - 1, x + rr + 1)) * 3 + ch3] - buf[(o + Math.max(0, x - rr)) * 3 + ch3]; } }
      for (let x = 0; x < sw; x++) for (let ch3 = 0; ch3 < 3; ch3++) { let acc = 0;
        for (let y = -rr; y <= rr; y++) acc += tmp[(Math.min(sh - 1, Math.max(0, y)) * sw + x) * 3 + ch3];
        for (let y = 0; y < sh; y++) { buf[(y * sw + x) * 3 + ch3] = acc / win; acc += tmp[(Math.min(sh - 1, y + rr + 1) * sw + x) * 3 + ch3] - tmp[(Math.max(0, y - rr) * sw + x) * 3 + ch3]; } }
    }
    for (let i = 0, j = 0; i < d.length; i += 4, j += 3) { d[i] = buf[j]; d[i + 1] = buf[j + 1]; d[i + 2] = buf[j + 2]; d[i + 3] = 255; }
    ax.putImageData(id, 0, 0);
    const b = document.createElement("canvas"); b.width = w; b.height = h; const bx = b.getContext("2d"); bx.imageSmoothingQuality = "high"; bx.drawImage(a, 0, 0, w, h);
    return b;
  }
  // ---- Eco / fantasma: copias de la foto desplazadas que se van desvaneciendo ----
  function echoFx(id, k, o = {}) {
    const P = Object.assign({ n: 3, dist: 30, ang: 0, fade: 40, blur: 20, mode: "aclarar" }, o);
    const { width: w, height: h } = id, base = document.createElement("canvas"); base.width = w; base.height = h;
    base.getContext("2d").putImageData(id, 0, 0);
    const out = document.createElement("canvas"); out.width = w; out.height = h; const g = out.getContext("2d");
    g.drawImage(base, 0, 0);
    const diag = Math.hypot(w, h), step = diag * (P.dist / 100) * 0.12, a = P.ang * Math.PI / 180;
    const src = P.blur > 0 ? softBlur(base, diag / 1400 * (1 + P.blur * 0.25)) : base;
    for (let i = P.n; i >= 1; i--) {
      const alpha = k * Math.pow(1 - P.fade / 110, i - 1) * 0.85;
      const layer = src;
      g.save(); g.globalAlpha = alpha;
      g.globalCompositeOperation = P.mode === "normal" ? "source-over" : P.mode === "aclarar" ? "lighten" : "screen";
      if (P.mode === "zoom") { const sc = 1 + i * step / diag * 1.6; g.translate(w / 2, h / 2); g.scale(sc, sc); g.translate(-w / 2, -h / 2); g.drawImage(layer, 0, 0); }
      else g.drawImage(layer, Math.cos(a) * step * i, Math.sin(a) * step * i);
      g.restore();
    }
    if (P.mode !== "normal") { g.globalCompositeOperation = "lighten"; g.globalAlpha = 1; g.drawImage(base, 0, 0); }   // el sujeto original queda nítido encima
    id.data.set(g.getImageData(0, 0, w, h).data);
  }
  function starFx(id, k, o = {}) {
    const P = Object.assign({ min: 0, count: 12, rot: 0, dbl: false }, o);
    const { width: w, height: h, data: d } = id;
    const mk = (W, H) => { const c = document.createElement("canvas"); c.width = W; c.height = H; return c; };
    // 1) buscar puntos de luz en una versión pequeña
    const S = 360 / Math.max(w, h), sw = Math.max(8, Math.round(w * S)), sh = Math.max(8, Math.round(h * S));
    const full = mk(w, h); full.getContext("2d").putImageData(id, 0, 0);
    const small = mk(sw, sh), sx = small.getContext("2d", { willReadFrequently: true });
    // reducir por pasos (a la mitad cada vez) para que el resultado no dependa del tamaño de la foto
    let dsrc = full, cw = w, ch = h;
    while (cw / 2 > sw) { const nw = Math.round(cw / 2), nh = Math.round(ch / 2), t = mk(nw, nh), tx = t.getContext("2d"); tx.imageSmoothingQuality = "high"; tx.drawImage(dsrc, 0, 0, nw, nh); dsrc = t; cw = nw; ch = nh; }
    sx.imageSmoothingQuality = "high"; sx.drawImage(dsrc, 0, 0, sw, sh);
    const a = sx.getImageData(0, 0, sw, sh).data, L = new Float32Array(sw * sh), M = new Float32Array(sw * sh);
    for (let p = 0; p < L.length; p++) { L[p] = (a[p * 4] * 0.3 + a[p * 4 + 1] * 0.59 + a[p * 4 + 2] * 0.11) / 255; M[p] = Math.max(a[p * 4], a[p * 4 + 1], a[p * 4 + 2]) / 255; }
    // normalizar por la luz más fuerte de la foto (reflectores que no llegan a 255 también cuentan)
    let pk = 0; for (let p = 0; p < M.length; p++) if (M[p] > pk) pk = M[p];
    if (pk > 0.6 && pk < 1) for (let p = 0; p < M.length; p++) { M[p] = Math.min(1, M[p] / pk); L[p] = Math.min(1, L[p] / pk); }
    // Solo fuentes de luz reales: zonas QUEMADAS (casi 255), pequeñas y compactas, rodeadas de oscuridad.
    // Paredes, camisetas o cielos blancos son manchas grandes o sin contraste alrededor → se descartan.
    // Rango (0–100): alto = solo blanco casi puro con fondo oscuro; bajo = acepta luces menos puras y fondos más claros
    const rg0 = Math.min(1, Math.max(0, (P.min ?? 75) / 100)), cand = [];
    // detectar con el rango pedido y también con uno estricto (los reflectores fuertes nunca se pierden al bajar el rango)
    const detect = (rg, out) => {
    const thr = 0.9 + 0.09 * rg, lmin = thr - 0.1, ringMax = 0.75 - 0.5 * rg;
    const seen = new Uint8Array(sw * sh), cand = out, maxArea = sw * sh * (0.008 - 0.006 * rg), stack = [];
    for (let s0 = 0; s0 < L.length; s0++) {
      if (seen[s0] || M[s0] < thr || L[s0] < lmin) continue;
      let area = 0, cx = 0, cy = 0, x0 = 1e9, x1 = -1, y0 = 1e9, y1 = -1, best = 0, bp = s0;
      stack.push(s0); seen[s0] = 1;
      while (stack.length) {
        const p = stack.pop(), x = p % sw, y = (p / sw) | 0; area++; cx += x; cy += y;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (L[p] > best) { best = L[p]; bp = p; }
        for (const q of [p - 1, p + 1, p - sw, p + sw]) { if (q < 0 || q >= L.length || seen[q] || Math.abs((q % sw) - x) > 1) continue; if (M[q] >= thr && L[q] >= lmin) { seen[q] = 1; stack.push(q); } }
      }
      if (area > maxArea * 3) continue; const big = area > maxArea;                                   // mancha blanca grande: no es un bombillo
      const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
      if (Math.max(bw, bh) / Math.min(bw, bh) > 3 || area / (bw * bh) < 0.35) continue;   // forma de punto, no línea ni borde
      cx /= area; cy /= area;
      const r = Math.max(bw, bh) / 2 + 2; let ring = 0, n = 0;
      for (const rr of [r * 2, r * 3.2]) for (let t = 0; t < 12; t++) {
        const xx = Math.round(cx + Math.cos(t * 0.5236) * rr), yy = Math.round(cy + Math.sin(t * 0.5236) * rr);
        if (xx < 0 || yy < 0 || xx >= sw || yy >= sh) continue; ring += L[yy * sw + xx]; n++; }
      if (!n) continue;
      // Proteger personas: mirar la vecindad (piel o tela clara alrededor = está sobre una persona)
      const at = (rr) => { let su = 0, k2 = 0; for (let t = 0; t < 12; t++) { const xx = Math.round(cx + Math.cos(t * 0.5236) * rr), yy = Math.round(cy + Math.sin(t * 0.5236) * rr);
        if (xx >= 0 && yy >= 0 && xx < sw && yy < sh) { su += L[yy * sw + xx]; k2++; } } return k2 ? su / k2 : 0; };
      const halo = at(r * 1.5) - at(r * 4) >= 0.15 && at(r * 4) < 0.45 && area >= 6;
      // alrededor tiene que estar oscuro; un reflector con halo propio puede tener el fondo un poco más claro y ser más grande
      if ((big || ring / n > ringMax) && !(halo && ring / n < ringMax + 0.2)) continue;
      if (P.protect !== false) {
        let skin = 0, cloth = 0, m = 0; const R2 = Math.max(4, r * 3.5);
        for (let yy = Math.max(0, Math.round(cy - R2)); yy <= Math.min(sh - 1, Math.round(cy + R2)); yy++)
          for (let xx = Math.max(0, Math.round(cx - R2)); xx <= Math.min(sw - 1, Math.round(cx + R2)); xx++) {
            const dd = Math.hypot(xx - cx, yy - cy); if (dd < r * 1.3 || dd > R2) continue;
            const q = (yy * sw + xx) * 4, R = a[q], G = a[q + 1], B = a[q + 2], mx = Math.max(R, G, B), mn = Math.min(R, G, B); m++;
            if (R > 60 && R > G && G > B && R - B > 20 && (mx - mn) / mx < 0.6 && (mx - mn) / mx > 0.12) skin++;          // tono de piel
            else if (mx > 110 && (mx - mn) / mx < 0.45) cloth++;                                                                                     // superficie clara (tela, camiseta)                                                             // tela clara / blanca
          }
        const fs = skin / m, fc = cloth / m;
        // en piel: nunca. En tela: solo si es un brillo diminuto y muy nítido (joyería, aretes, correa)
        if (fs > 0.15) continue;
        const tiny = area <= 3 && best - ring / n > 0.5 && ring / n < 0.35;
        if (halo) { /* reflector con halo propio: ok aunque el fondo sea claro */ } else {
        if (fc > 0.25 && !tiny) continue;
        // superficie iluminada (no fuente de luz): alrededor claro y sin halo que se apague con la distancia
        if (!tiny && ring / n > 0.3) {
          if (at(r * 1.5) - at(r * 4) < 0.18) continue;
        } }
      }
      const v = Math.min(1, 0.6 + Math.sqrt(area) / 8 + (0.5 - ring / n) * 0.5), rank = v + Math.sqrt(area) / 20 + (halo ? 0.3 : 0);
      let hr = 0, hg = 0, hb = 0;   // color del halo alrededor de la luz (para pintar la estrella del color de la foto)
      for (let t = 0; t < 12; t++) for (const rr of [r * 1.6, r * 2.6]) { const xx = Math.min(sw - 1, Math.max(0, Math.round(cx + Math.cos(t * 0.5236) * rr))), yy = Math.min(sh - 1, Math.max(0, Math.round(cy + Math.sin(t * 0.5236) * rr))), q = (yy * sw + xx) * 4; hr += a[q]; hg += a[q + 1]; hb += a[q + 2]; }
      cand.push({ x: (cx + 0.5) / S, y: (cy + 0.5) / S, v, rank, halo, area, c: [a[bp * 4], a[bp * 4 + 1], a[bp * 4 + 2]], hc: [hr / 24, hg / 24, hb / 24] });
    }
    };
    const strict = []; detect(Math.max(rg0, 0.75), strict); detect(rg0, cand);
    strict.forEach((c) => { if (!cand.some((d) => Math.hypot(d.x - c.x, d.y - c.y) < Math.max(w, h) * 0.04)) cand.push(c); else { const i = cand.findIndex((d) => Math.hypot(d.x - c.x, d.y - c.y) < Math.max(w, h) * 0.04); if (c.halo && !cand[i].halo) cand[i] = c; } });
    const rg = rg0;
    cand.sort((p, q) => q.rank - p.rank);
    // iluminación mínima: quita las estrellas de las luces menos fuertes
    // si hay reflectores claros, los puntitos sueltos (que suelen caer sobre la persona) se ignoran salvo con el rango bajo
    const hasHalo = cand.some((c) => c.halo), pool = hasHalo && rg >= 0.4 ? cand.filter((c) => c.halo || c.area > 3) : cand;
    const ex = P.ex || [], exR = Math.hypot(w, h) * 0.06;   // zonas tocadas por el usuario para quitar estrellas
    const stars = pool.filter((c) => !ex.some(([ux, uy]) => Math.hypot(c.x - ux * w, c.y - uy * h) < exR)).slice(0, Math.max(1, Math.round(P.count)));
    if (!stars.length) return;
    // 2) dibujar los rayos
    const lay = mk(w, h), g = lay.getContext("2d", { willReadFrequently: true });
    g.fillStyle = "#000"; g.fillRect(0, 0, w, h); g.globalCompositeOperation = "lighter";
    const diag = Math.hypot(w, h), ang = -0.05 + P.rot * Math.PI / 180, lw = Math.max(1, diag / 1400);
    const warm = (c, al) => `rgba(${Math.min(255, c[0] + 40)},${Math.min(255, c[1] + 10)},${Math.max(0, c[2] - 30)},${al})`;
    // color de los rayos: arcoíris (original), de la foto (color del halo) o uno elegido con la barra de tono
    const vivid = (c) => { const mx = Math.max(...c), mn = Math.min(...c); if (mx - mn < 8) return [255, 255, 255]; return c.map((v) => Math.round(255 * Math.pow((v - mn) / (mx - mn), 0.8) * 0.85 + 38)); };
    const hueRGB = (hh) => { const f = (n) => { const k = (n + hh / 30) % 12; return Math.round(255 * (0.5 - 0.5 * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 0.8 + 50); }; return [f(0), f(8), f(4)]; };
    const tintOf = (s) => P.tint === "foto" ? vivid(s.hc || s.c) : P.tint === "elegir" ? hueRGB(P.hue ?? 120) : null;
    stars.forEach((s, i) => {
      const bz = (P.blur || 0) / 100, s0 = Math.min(1, s.v), str = s0 * (1 - 0.35 * bz), len = diag * (0.1 + 0.4 * k) * (0.35 + 0.65 * s0) * (i < 5 ? 1 : 0.55);
      const mode = P.mode || (P.dbl ? "doble" : "simple"), off = diag * 0.012;
      const centers = mode === "par" ? [[s.x - off, s.y], [s.x + off, s.y]] : [[s.x, s.y]];
      for (const [px, py] of centers) for (let r = 0; r < (mode === "doble" ? 8 : 4); r++) {
        const t = ang + r * Math.PI / 4 * (mode === "doble" ? 1 : 2), ex = px + Math.cos(t) * len, ey = py + Math.sin(t) * len;
        const gr = g.createLinearGradient(px, py, ex, ey);
        const tc = tintOf(s);
        if (tc) {   // estrella de un solo color: centro blanco que pasa al color elegido / de la foto
          const [R, G, B] = tc, rg = (al) => `rgba(${R},${G},${B},${al})`;
          gr.addColorStop(0, `rgba(255,255,255,${0.85 * str * (1 - 0.5 * bz)})`); gr.addColorStop(0.1, rg(0.7 * str)); gr.addColorStop(0.35, rg(0.4 * str)); gr.addColorStop(0.6, rg(0.2 * str)); gr.addColorStop(1, rg(0));
        } else {
        gr.addColorStop(0, `rgba(255,248,230,${0.85 * str * (1 - 0.5 * bz)})`);
        gr.addColorStop(0.1, warm(s.c, 0.6 * str));
        gr.addColorStop(0.24, `rgba(255,170,90,${0.4 * str})`);     // ámbar
        gr.addColorStop(0.34, `rgba(140,215,240,${0.32 * str})`);   // cian suave
        gr.addColorStop(0.42, `rgba(200,140,230,${0.22 * str})`);   // violeta
        gr.addColorStop(0.58, `rgba(255,140,60,${0.2 * str})`);     // naranja
        gr.addColorStop(1, "rgba(255,120,40,0)");
        }
        g.strokeStyle = gr; g.lineCap = "round";
        g.lineWidth = lw * (1.2 + 2.2 * str); g.beginPath(); g.moveTo(px, py); g.lineTo(ex, ey); g.stroke();
      }
    });
    // 3) suavizar: copia desenfocada (halo del rayo) + resplandor del punto
    const soft = mk(w, h), sg = soft.getContext("2d");
    sg.drawImage(softBlur(lay, lw * 5), 0, 0);
    g.filter = `blur(${lw * 0.6}px)`; g.globalAlpha = 1; g.drawImage(lay, 0, 0); g.filter = "none";
    g.globalAlpha = 1.3 > 1 ? 1 : 1; g.drawImage(soft, 0, 0); g.drawImage(soft, 0, 0); g.globalAlpha = 1;
    stars.slice(0, 14).forEach((s) => {
      const r = diag * (0.03 + 0.06 * k), gr = g.createRadialGradient(s.x, s.y, 0, s.x, s.y, r);
      const tc = tintOf(s), wc = tc ? (al) => `rgba(${tc[0]},${tc[1]},${tc[2]},${al})` : (al) => warm(s.c, al);
      gr.addColorStop(0, wc(0.55)); gr.addColorStop(0.3, wc(0.18)); gr.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = gr; g.fillRect(s.x - r, s.y - r, r * 2, r * 2);
    });
    let src = lay;
    if (P.blur > 0) {   // difuminado: todo (centro incluido) se suaviza para que la estrella se funda con la foto
      const bz = P.blur / 100, bl = softBlur(lay, lw * (2 + 14 * bz)), mixc = mk(w, h), mx = mixc.getContext("2d");
      mx.globalAlpha = 1 - 0.6 * bz; mx.drawImage(lay, 0, 0); mx.globalCompositeOperation = "lighter"; mx.globalAlpha = Math.min(1, 0.7 + 0.6 * bz); mx.drawImage(bl, 0, 0); if (bz > 0.5) mx.drawImage(bl, 0, 0); src = mixc; }
    const ov = src.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, w, h).data, op = (P.op ?? 100) / 100;   // opacidad
    for (let i = 0; i < d.length; i += 4) for (let j = 0; j < 3; j++) d[i + j] = 255 - (255 - d[i + j]) * (1 - op * ov[i + j] / 255);
  }

  // ---- Ojo de pez: bola un poco abombada que se funde con el fondo (eco borroso del círculo + negro con grano) ----
  function fisheyeFx(id, k, opts = {}) {
    const P = Object.assign({ size: 1, bulge: 1, edge: 1, echo: 1, bg: 1, noise: 0.35 }, opts);
    const { width: w, height: h, data: d } = id, src = d.slice();
    const cx = w / 2, cy = h / 2, Rr = Math.min(w * 0.52, h * 0.45) * P.size;
    let mr = 0, mg = 0, mb = 0, cnt = 0;
    for (let p = 0; p < src.length; p += 64) { mr += src[p]; mg += src[p + 1]; mb += src[p + 2]; cnt++; }
    mr /= cnt; mg /= cnt; mb /= cnt;
    // 1) la bola: centro un poquito inflado, bordes muy comprimidos (se "estiran" alrededor)
    const ball = new ImageData(w, h), b = ball.data, bulge = 1 + (0.04 + 0.08 * k) * P.bulge;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const dx = x - cx, dy = y - cy, r = Math.hypot(dx, dy) / Rr; if (r > 1) continue;
      const dist = r * Rr, ca = Math.abs(dx) / (dist || 1), sa = Math.abs(dy) / (dist || 1);
      const maxD = Math.min(ca > 1e-6 ? (w / 2) / ca : 1e9, sa > 1e-6 ? (h / 2) / sa : 1e9);
      const gD = (dist / bulge) * (1 + 1.6 * k * P.edge * r ** 4);   // centro un poco inflado, borde se aprieta
      const q = dist ? maxD * Math.tanh(gD / maxD) / dist : 1 / bulge;
      let sx = cx + dx * q, sy = cy + dy * q;
      sx = Math.max(0, Math.min(w - 1.001, sx)); sy = Math.max(0, Math.min(h - 1.001, sy));
      const x0 = sx | 0, y0 = sy | 0, fx = sx - x0, fy = sy - y0, j = (y0 * w + x0) * 4, i = (y * w + x) * 4;
      const vig = 1 - 0.35 * Math.pow(r, 5);
      for (let c = 0; c < 3; c++) b[i + c] = ((src[j + c] * (1 - fx) + src[j + 4 + c] * fx) * (1 - fy) + (src[j + w * 4 + c] * (1 - fx) + src[j + w * 4 + 4 + c] * fx) * fy) * vig;
      b[i + 3] = 255 * Math.min(1, (1 - r) / 0.02);   // borde suave
    }
    const mk = () => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
    const B = mk(); B.getContext("2d").putImageData(ball, 0, 0);
    // 2) composición: fondo con el color de la foto, eco borroso del círculo, anillo oscuro, bola
    const C = mk(), g = C.getContext("2d", { willReadFrequently: true });
    const bgk = 0.12 * P.bg, bgb = 16 * P.bg; g.fillStyle = `rgb(${bgb + mr * bgk},${bgb + mg * bgk},${bgb + 2 + mb * bgk})`; g.fillRect(0, 0, w, h);
    const S = Math.max(w, h);
    const draw = (scale, dyOff, blur, alpha, op = "source-over") => {
      g.save(); g.globalCompositeOperation = op; g.globalAlpha = alpha; g.filter = `blur(${blur}px)`;
      g.translate(cx, cy + dyOff); g.scale(scale, scale); g.drawImage(B, -cx, -cy); g.restore();
    };
    draw(1.06, S * 0.022, S * 0.012, Math.min(1, 0.85 * P.echo), "screen");        // destello/eco del círculo (más abajo)
    draw(1.14, S * 0.035, S * 0.045, Math.min(1, 0.5 * P.echo), "screen");         // resplandor más amplio
    g.save(); g.filter = `blur(${S * 0.012}px)`; g.fillStyle = "rgba(6,6,8,.6)";   // franja oscura entre bola y eco
    g.beginPath(); g.ellipse(cx, cy + S * 0.012, Rr * 1.02, Rr * 1.02, 0, 0, 7); g.fill(); g.restore();
    g.drawImage(B, 0, 0);                                    // la bola nítida (sin desenfoque)
    // 3) grano por todo, más fuerte en lo oscuro; viñeta general
    const o = g.getImageData(0, 0, w, h).data;
    let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4, l = (o[i] + o[i + 1] + o[i + 2]) / 765;
      const n = (rnd() + rnd() - 1) * (20 - 12 * l) * P.noise, v = 1 - 0.15 * Math.pow(Math.hypot((x - cx) / w, (y - cy) / h) * 1.4, 2);
      d[i] = (o[i] + n) * v; d[i + 1] = (o[i + 1] + n) * v; d[i + 2] = (o[i + 2] + n) * v;
    }
  }
  // ---- Filtro óptico PRISMA: como un prisma o un cristal delante del lente. Refleja las luces de la
  // escena en una esquina, desenfocado, barrido y con un borde arcoíris tenue (los mismos colores del ambiente).
  function prismFx(id, k, o = {}) {
    const P = Object.assign({ pos: "br", size: 55 }, o), { width: w, height: h, data: d } = id;
    const base = document.createElement("canvas"); base.width = w; base.height = h; base.getContext("2d").putImageData(id, 0, 0);
    const S = Math.max(w, h), soft = softBlur(base, S * 0.014);
    const right = P.pos !== "bl", top = P.pos === "t";
    // reflejo: la imagen volteada (lo de arriba cae abajo), corrida hacia el lado y barrida en diagonal
    const R = document.createElement("canvas"); R.width = w; R.height = h; const rg = R.getContext("2d", { willReadFrequently: true });
    const dir = right ? 1 : -1;
    for (let i = 0; i < 7; i++) {
      const t = i / 6; rg.globalAlpha = 0.55 * (1 - t * 0.6);
      rg.save(); rg.translate(w / 2 + dir * w * (0.1 + 0.07 * t), h / 2 + (top ? -1 : 1) * h * (0.04 + 0.05 * t));
      rg.scale(1.15 + 0.08 * t, -(1.15 + 0.08 * t)); rg.drawImage(soft, -w / 2, -h / 2); rg.restore();
    }
    const r = rg.getImageData(0, 0, w, h).data;
    // color medio de las luces de la escena: la neblina del prisma toma ese tono
    let hr = 0, hg = 0, hb = 0, hn = 0; for (let i = 0; i < d.length; i += 64) { const l = d[i] + d[i + 1] + d[i + 2]; if (l > 380) { hr += d[i]; hg += d[i + 1]; hb += d[i + 2]; hn++; } }
    const haze = hn ? [hr / hn, hg / hn, hb / hn] : [200, 180, 160];
    // máscara: fuerte en la esquina/borde elegido y se desvanece hacia el centro
    const reach = 0.35 + 0.6 * (P.size / 100), off = Math.max(1, Math.round(S * 0.006));
    for (let y = 0; y < h; y++) {
      const vy = top ? 1 - y / h : y / h;
      for (let x = 0; x < w; x++) {
        const vx = P.pos === "b" || top ? 0.5 + 0.5 * Math.abs(x / w - 0.5) * 2 * 0.6 : right ? x / w : 1 - x / w;
        let m = (vy - (1 - reach)) / reach; if (m <= 0) continue;
        m = Math.min(1, m) ** 1.3 * (P.pos === "b" || top ? 0.9 : 0.35 + 0.65 * vx) * k;
        const i = (y * w + x) * 4, xr = Math.min(w - 1, x + off * dir), xb = Math.max(0, Math.min(w - 1, x - off * dir));
        // borde arcoíris: rojo y azul del reflejo se separan un poco
        const R0 = r[(y * w + xr) * 4], G0 = r[i + 1], B0 = r[(y * w + xb) * 4 + 2];
        for (let j = 0; j < 3; j++) { const b = d[i + j] / 255, s2 = Math.min(1, ((j === 0 ? R0 : j === 1 ? G0 : B0) / 255 * 1.5 + haze[j] / 255 * 0.3) * m);
          d[i + j] = (1 - (1 - b) * (1 - s2)) * 255; }   // pantalla: solo aclara, con los colores de la escena
      }
    }
  }
  function apply(id, st) {
    const { width: w, height: h, data: d } = id, n = w * h;
    const on = (k) => st[k] && st[k].on, amt = (k) => st[k].amount / 100;
    if (on("prism")) prismFx(id, amt("prism"), st.prism);
    if (on("halation")) {
      const m = new Float32Array(n);
      // halación de película: las luces sangran un halo rojo‑naranja alrededor (más ancho y visible)
      for (let p = 0; p < n; p++) { const l = (d[p * 4] * .3 + d[p * 4 + 1] * .6 + d[p * 4 + 2] * .1) / 255; m[p] = Math.max(0, l - 0.62) / 0.38; }
      blur(m, w, h, Math.max(3, Math.round(Math.max(w, h) * 0.018)));
      const k = amt("halation") * 255 * 1.6;
      for (let p = 0; p < n; p++) { const v = m[p] * k; d[p * 4] = 255 - (255 - d[p * 4]) * (1 - Math.min(1, v * 1.0 / 255)); d[p * 4 + 1] = 255 - (255 - d[p * 4 + 1]) * (1 - Math.min(1, v * 0.32 / 255)); d[p * 4 + 2] = 255 - (255 - d[p * 4 + 2]) * (1 - Math.min(1, v * 0.1 / 255)); }
    }
    if (on("fisheye")) fisheyeFx(id, amt("fisheye"));
    if (on("fade")) {
      const k = amt("fade");
      // mate: negros levantados, luces un poco apagadas y algo menos de color
      for (let i = 0; i < d.length; i += 4) { const l = d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11;
        for (let j = 0; j < 3; j++) { const c = l + (d[i + j] - l) * (1 - 0.25 * k); d[i + j] = 255 * k * 0.22 + c * (1 - k * 0.3); } }
    }
  }
  const chips = document.querySelector(".fx-chips");
  let msgT; const flashMsg = (t) => { const el = $("status"); el.textContent = t; clearTimeout(msgT); msgT = setTimeout(() => (el.textContent = ""), 2500); };

  // =================== TEXTURAS 4K (superpuestas) ===================
  const TEX = {
    l_cristal: { label: "Cristal", file: "textures/light-cristal.jpg", mode: "screen", amount: 80, pack: "lights" },
    l_arcoiris: { label: "Arcoíris", file: "textures/light-arcoiris.jpg", mode: "screen", amount: 80, pack: "lights" },
    l_azul: { label: "Azul", file: "textures/light-azul.jpg", mode: "screen", amount: 80, pack: "lights" },
    l_pelicula: { label: "Película", file: "textures/light-pelicula.jpg", mode: "screen", amount: 80, pack: "lights" },
    t_rayado: { label: "Rayado", file: "textures/tex-rayado.jpg", mode: "screen", amount: 70 },
    t_granoluz: { label: "Grano de luz", file: "textures/tex-grano-luz.jpg", mode: "screen", amount: 45 },
    t_papel: { label: "Papel", file: "textures/tex-papel.jpg", mode: "multiply", amount: 80 },
    // texturas del usuario (escaladas a 4K). center: se centra su tono en gris medio para no oscurecer/aclarar toda la foto
    u_grano: { label: "Grano negro", file: "textures/tex-grano-negro.jpg", mode: "soft", center: 1, amount: 70 },
    u_espiral: { label: "Espiral", file: "textures/tex-espiral.jpg", mode: "soft", center: 1, amount: 45 },
    u_placa: { label: "Placa", file: "textures/tex-placa.jpg", mode: "multiply", amount: 85 },
    u_scan: { label: "Escáner", file: "textures/tex-scan.jpg", mode: "soft", center: 0.6, amount: 70 },
    u_quemada: { label: "Quemada", file: "textures/tex-quemada.jpg", mode: "overlay", center: 0.5, amount: 70 },
    u_trazos: { label: "Trazos", file: "textures/tex-trazos.jpg", mode: "screen", amount: 85 },
    u_rollo: { label: "Rollo", file: "textures/tex-rollo.jpg", mode: "overlay", center: 0.5, amount: 70 },
    u_cortinas: { label: "Cortinas", file: "textures/tex-cortinas.jpg", mode: "soft", center: 0.5, amount: 75 },
    u_azul: { label: "Fuga azul", file: "textures/tex-azul-pelicula.jpg", mode: "screen", amount: 75 },
    u_humo: { label: "Humo", file: "textures/tex-humo.jpg", mode: "screen", amount: 80 },
  };
  const texCache = {};
  const loadTex = (k) => texCache[k] || (texCache[k] = new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = no; im.src = TEX[k].file + "?v=1"; }));
  // dibuja la textura cubriendo la foto (la gira si la foto es vertical)
  function texLayer(im, w, h, norot) {
    const c = document.createElement("canvas"); c.width = w; c.height = h; const g = c.getContext("2d", { willReadFrequently: true });
    const rot = !norot && (h > w) !== (im.height > im.width);
    const iw = rot ? im.height : im.width, ih = rot ? im.width : im.height, s = Math.max(w / iw, h / ih);
    g.translate(w / 2, h / 2); if (rot) g.rotate(Math.PI / 2);
    g.drawImage(im, -im.width * s / 2, -im.height * s / 2, im.width * s, im.height * s);
    return g.getImageData(0, 0, w, h).data;
  }
  async function applyTextures(id, st) {
    const { width: w, height: h, data: d } = id;
    for (const k of Object.keys(TEX)) {
      const t = st["tex_" + k]; if (!t || !t.on) continue;
      let im; try { im = await loadTex(k); } catch (e) { continue; }
      const L = texLayer(im, w, h, TEX[k].norot), a = t.amount / 100, mode = TEX[k].mode, cen = TEX[k].center || 0;
      const off = [0, 0, 0];
      if (cen) { const m = [0, 0, 0]; let n = 0; for (let i = 0; i < L.length; i += 64) { m[0] += L[i]; m[1] += L[i + 1]; m[2] += L[i + 2]; n++; }
        for (let j = 0; j < 3; j++) off[j] = (0.5 - m[j] / n / 255) * cen; }
      for (let i = 0; i < d.length; i += 4) for (let j = 0; j < 3; j++) {
        const b = d[i + j] / 255, s = Math.min(1, Math.max(0, L[i + j] / 255 + off[j]));
        const r = mode === "screen" ? 1 - (1 - b) * (1 - s) : mode === "multiply" ? b * s
          : mode === "soft" ? (s < 0.5 ? b - (1 - 2 * s) * b * (1 - b) : b + (2 * s - 1) * ((b < 0.25 ? ((16 * b - 12) * b + 4) * b : Math.sqrt(b)) - b))
          : (b < 0.5 ? 2 * b * s : 1 - 2 * (1 - b) * (1 - s));
        d[i + j] = (b + (r - b) * a) * 255;
      }
    }
  }
  // Submenús: Efectos | Texturas
  const fxTabs = document.createElement("div"); fxTabs.className = "tabs center fx-tabs";
  fxTabs.innerHTML = '<button type="button" class="tab active" data-v="fx">Efectos</button><button type="button" class="tab" data-v="tex">Texturas</button><button type="button" class="tab" data-v="opt">Ópticos</button>';
  // Filtros ópticos: lo que pasaría con un cristal o filtro delante del lente
  const optRow = document.createElement("div"); optRow.className = "chips fx-chips opt-chips"; optRow.hidden = true;
  const texRow = document.createElement("div"); texRow.className = "tex-grid"; texRow.hidden = true;
  const TEX_GROUPS = [["luces", "Luces"], ["ruido", "Ruido y grano"], ["desgaste", "Desgaste y papel"]];
  const groupOf = (k) => ({ l_cristal: "luces", l_arcoiris: "luces", l_azul: "luces", l_pelicula: "luces",
    t_granoluz: "ruido",
    u_trazos: "luces", u_azul: "luces", u_humo: "luces", u_grano: "ruido", u_espiral: "ruido", u_scan: "ruido" }[k] || "desgaste");
  const subTabs = document.createElement("div"); subTabs.className = "tabs center tex-sub";
  const groups = {};
  TEX_GROUPS.forEach(([g, t], n) => {
    const b = document.createElement("button"); b.type = "button"; b.className = "tab" + (n ? "" : " active"); b.textContent = t; b.dataset.g = g;
    subTabs.appendChild(b);
    const row = document.createElement("div"); row.className = "tex-row"; row.hidden = !!n; groups[g] = row;
  });
  texRow.append(subTabs, ...Object.values(groups));
  subTabs.querySelectorAll(".tab").forEach((b) => (b.onclick = () => {
    subTabs.querySelectorAll(".tab").forEach((x) => x.classList.toggle("active", x === b));
    Object.entries(groups).forEach(([g, r]) => (r.hidden = g !== b.dataset.g));
  }));
  chips.before(fxTabs); chips.after(texRow); texRow.after(optRow);
  fxTabs.querySelectorAll(".tab").forEach((t) => (t.onclick = () => {
    fxTabs.querySelectorAll(".tab").forEach((x) => x.classList.toggle("active", x === t));
    const v = t.dataset.v; texRow.hidden = v !== "tex"; chips.hidden = v !== "fx"; optRow.hidden = v !== "opt";
  }));
  Object.entries(TEX).forEach(([k, f]) => { FX["tex_" + k] = { label: f.label, amount: f.amount }; });
  Object.entries(FX).forEach(([k, f]) => {
    const b = document.createElement("button"); b.type = "button"; b.className = "chip"; b.id = "fx-" + k;
    b.innerHTML = k.startsWith("tex_") ? `<span class="tex-thumb" style="background-image:url(${TEX[k.slice(4)].file}?v=1)"></span>${f.label}` : `<span>${{ stars: "✶", eco: "⫸", fisheye: "◉", halation: "☼", fade: "▤", prism: "◭" }[k]}</span>${f.label}`;
    b.onclick = () => {
      const st = app().state; app().remember();
      st.fx2[k] = st.fx2[k] || Object.assign({ on: false, amount: f.amount }, f.extra || {});
      if (k.startsWith("tex_")) {
        // texturas: un toque la pone, otro toque la quita; máximo 2 a la vez
        if (st.fx2[k].on) { st.fx2[k].on = false; delete st.fx2[k].t; app().fxSelect(null); }
        else {
          const act = Object.keys(st.fx2).filter((x) => x.startsWith("tex_") && st.fx2[x].on).sort((a, c) => st.fx2[a].t - st.fx2[c].t);
          if (act.length >= 2) { st.fx2[act[0]].on = false; flashMsg(`Máximo 2 texturas: se quitó ${FX[act[0]].label}`); }
          st.fx2[k].on = true; st.fx2[k].t = Date.now(); app().fxSelect(k);
        }
      } else {
        const sel = document.querySelector(".fx-chips .chip.sel, .opt-chips .chip.sel");
        if (st.fx2[k].on && sel === b) { st.fx2[k].on = false; app().fxSelect(null); }
        else { st.fx2[k].on = true; app().fxSelect(k); }
      }
      app().updatePreview();
    };
    if (k.startsWith("tex_")) groups[groupOf(k.slice(4))].appendChild(b);
    else if (f.optic) optRow.appendChild(b);
    else chips.appendChild(b);
  });
  $("sfAmt").addEventListener("input", (e) => {
    const k = $("sfBody").dataset.k, st = app().state; if (!k) return;
    app().remember(); st.fx2[k].amount = +e.target.value; $("sfAmtOut").textContent = e.target.value; refresh();
  });
  [["stMin", "min"], ["stCount", "count"], ["stRot", "rot"], ["stOp", "op"], ["stBlur", "blur"], ["stHue", "hue"]].forEach(([id, key]) => $(id).addEventListener("input", (e) => {
    const o = app().state.fx2.stars; if (!o) return; app().remember(); o[key] = +e.target.value; $(id + "Out").textContent = e.target.value; refresh(); }));
  // tocar la foto para quitar estrellas
  const setErase = (on) => { window.photoTap = on ? (x, y) => { const o = app().state.fx2.stars; if (!o) return; app().remember(); o.ex = (o.ex || []).concat([[+x.toFixed(4), +y.toFixed(4)]]); MoreFx.render("stars"); refresh(); } : null;
    $("stErase").classList.toggle("on", on); $("stErase").setAttribute("aria-pressed", on); document.body.classList.toggle("erasing", on); $("eraseBar").hidden = !on; };
  $("eraseDone").onclick = () => { setErase(false); MoreFx.render("stars"); };
  $("eraseUndo").onclick = () => { const o = app().state.fx2.stars; if (!o || !(o.ex || []).length) return; app().remember(); o.ex = o.ex.slice(0, -1); MoreFx.render("stars"); refresh(); };
  $("stErase").onclick = () => setErase(!window.photoTap);
  $("stExClear").onclick = () => { const o = app().state.fx2.stars; if (!o) return; app().remember(); o.ex = []; MoreFx.render("stars"); refresh(); };
  $("stTints").querySelectorAll(".tab").forEach((t) => (t.onclick = () => { const o = app().state.fx2.stars; if (!o) return; app().remember(); o.tint = t.dataset.tint; MoreFx.render("stars"); refresh(); }));
  $("stModes").querySelectorAll(".tab").forEach((t) => (t.onclick = () => { const o = app().state.fx2.stars; if (!o) return; app().remember(); o.mode = t.dataset.mode; MoreFx.render("stars"); refresh(); }));
  // controles del Prisma
  $("prSize").addEventListener("input", (e) => { const o = app().state.fx2.prism; if (!o) return; app().remember(); o.size = +e.target.value; $("prSizeOut").textContent = e.target.value; refresh(); });
  $("prPos").querySelectorAll(".tab").forEach((t) => (t.onclick = () => { const o = app().state.fx2.prism; if (!o) return; app().remember(); o.pos = t.dataset.pos; MoreFx.render("prism"); refresh(); }));
  // controles del Eco
  [["ecN", "n"], ["ecDist", "dist"], ["ecAng", "ang"], ["ecFade", "fade"], ["ecBlur", "blur"]].forEach(([id, key]) => $(id).addEventListener("input", (e) => {
    const o = app().state.fx2.eco; if (!o) return; app().remember(); o[key] = +e.target.value; $(id + "Out").textContent = e.target.value; refresh(); }));
  $("ecModes").querySelectorAll(".tab").forEach((t) => (t.onclick = () => { const o = app().state.fx2.eco; if (!o) return; app().remember(); o.mode = t.dataset.mode; MoreFx.render("eco"); refresh(); }));
  // sub-menús desplegables de Estrellas: tocar abre; tocar el abierto lo cierra
  let stOpen = null;
  const stShow = () => { document.querySelectorAll("#stTabs .tab").forEach((t) => t.classList.toggle("active", t.dataset.g === stOpen));
    document.querySelectorAll(".st-grp").forEach((g) => (g.hidden = g.dataset.g !== stOpen)); };
  document.querySelectorAll("#stTabs .tab").forEach((t) => (t.onclick = () => { stOpen = stOpen === t.dataset.g ? null : t.dataset.g; stShow(); const pane = t.closest(".pane"); if (pane) setTimeout(() => pane.scrollTo({ top: pane.scrollHeight, behavior: "smooth" }), 30); document.querySelectorAll(".st-grp input[type=range]").forEach((r) => window.fillSlider(r)); }));
  stShow();
  window.MoreFx = {
    apply, applyTextures, fisheye: fisheyeFx,
    stars(id, st) { if (st && st.eco && st.eco.on) echoFx(id, st.eco.amount / 100, st.eco); if (st && st.stars && st.stars.on) starFx(id, st.stars.amount / 100, st.stars); },
    render(sel) {   // devuelve true si muestra su panel
      const st = app() ? app().state.fx2 : {};
      Object.keys(FX).forEach((k) => { const b = $("fx-" + k); if (!b) return;
        b.classList.toggle("on", !!(st[k] && st[k].on)); b.classList.toggle("sel", sel === k); });
      const show = !!(FX[sel] && st[sel] && st[sel].on);
      $("sfBody").hidden = !show;
      if (show) { $("sfBody").dataset.k = sel; $("sfName").textContent = FX[sel].label + " · cantidad";
        $("sfAmt").value = st[sel].amount; $("sfAmtOut").textContent = st[sel].amount; window.fillSlider($("sfAmt")); }
      $("stBody").hidden = !(show && sel === "stars");
      $("ecBody").hidden = !(show && sel === "eco");
      $("prBody").hidden = !(show && sel === "prism");
      if (show && sel === "prism") { const o = st.prism; $("prSize").value = o.size ?? 55; $("prSizeOut").textContent = $("prSize").value; window.fillSlider($("prSize"));
        $("prPos").querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t.dataset.pos === (o.pos || "br"))); }
      if (show && sel === "eco") { const o = st.eco;
        [["ecN", "n", 3], ["ecDist", "dist", 30], ["ecAng", "ang", 0], ["ecFade", "fade", 40], ["ecBlur", "blur", 20]].forEach(([id, key, def]) => { $(id).value = o[key] ?? def; $(id + "Out").textContent = $(id).value; window.fillSlider($(id)); });
        $("ecModes").querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t.dataset.mode === (o.mode || "aclarar"))); }
      if (!(show && sel === "stars") && window.photoTap) { window.photoTap = null; $("stErase").classList.remove("on"); document.body.classList.remove("erasing"); $("eraseBar").hidden = true; }
      if (st.stars) { const n = (st.stars.ex || []).length; $("stExClear").hidden = !n; $("stExClear").innerHTML = `<span>↺</span>Restaurar (${n})`; }
      if (show && sel === "stars") { const o = st.stars;
        [["stMin", "min", 75], ["stCount", "count", 12], ["stRot", "rot", 0], ["stOp", "op", 100], ["stBlur", "blur", 0], ["stHue", "hue", 120]].forEach(([id, key, def]) => { $(id).value = o[key] ?? def; $(id + "Out").textContent = $(id).value; window.fillSlider($(id)); });
        $("stTints").querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t.dataset.tint === (o.tint || "arcoiris"))); $("stHueBox").hidden = o.tint !== "elegir";
        const m = o.mode || (o.dbl ? "doble" : "simple"); $("stModes").querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t.dataset.mode === m)); }
      return show;
    },
  };

  // =================== INICIO: GALERÍA ===================
  const gal = [];
  const grid = $("galGrid");
  $("linkGallery").onclick = () => { $("galleryInput").value = ""; $("galleryInput").click(); };
  $("galleryInput").onchange = () => {
    [...$("galleryInput").files].forEach((f) => {
      gal.unshift(f);
      const b = document.createElement("button"); b.type = "button"; b.className = "gal-item";
      if (/^image\/(jpeg|png|webp)$/.test(f.type)) { const im = new Image(); im.src = URL.createObjectURL(f); im.loading = "lazy"; im.alt = ""; b.appendChild(im); }
      else { b.classList.add("raw"); b.innerHTML = `<span>RAW</span><small>${f.name}</small>`; }
      b.onclick = () => app().openFromRoll(gal, gal.indexOf(f));
      grid.prepend(b);
    });
    $("galEmpty").hidden = gal.length > 0;
    if (gal.length) $("galGrid").hidden = false;
    $("galCount").textContent = gal.length ? `${gal.length} foto${gal.length > 1 ? "s" : ""}` : "";
  };
  document.querySelectorAll(".home-tabs button").forEach((t) => (t.onclick = () => showView(t.dataset.h)));
  // link para compartir (…/editor-presets/camara/ → ?cam=1): solo la cámara, sin el resto de la app
  const CAM_ONLY = new URLSearchParams(location.search).has("cam");
  if (CAM_ONLY) { document.body.classList.add("cam-only"); document.title = "Cámara JayP"; setTimeout(() => showView("camara"), 0); }
  function showView(v) {
    if (CAM_ONLY) v = "camara";
    document.querySelectorAll(".home-tabs button").forEach((t) => t.classList.toggle("active", t.dataset.h === v));
    // Inicio y Galería usan la misma vista; Galería muestra solo las fotos
    document.body.classList.toggle("gal-only", v === "galeria");
    const view = v === "inicio" ? "galeria" : v;
    document.querySelectorAll(".home-view").forEach((s) => (s.hidden = s.dataset.view !== view));
    $("creatorPage").hidden = true;
    $("dropzone").scrollTop = 0;
    if (v !== "camara") camStop(); else if (!camStream && $("camResult").hidden) { camSample(); camStart(); }   // la cámara se abre sola
    camOrient(false);   // la app queda siempre en vertical
  }

  // Guardar foto/video. En la app de iPhone la descarga va directo a Fotos. En el navegador (link compartido)
  // se abre la hoja de compartir del teléfono, que tiene «Guardar imagen / Guardar video».
  const IN_APP = !!(window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.jayp);
  function saveMedia(blob, name, isVideo) {
    const dl = () => { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 20000); };
    if (IN_APP) { dl(); return true; }
    const file = new File([blob], name, { type: blob.type }), box = $("webSave");
    const canShare = navigator.canShare && navigator.canShare({ files: [file] });
    $("webSaveTitle").textContent = isVideo ? "Tu video está listo" : "Tu foto está lista";
    $("webSaveBtn").textContent = canShare ? (isVideo ? "Guardar video" : "Guardar en Fotos") : "Descargar";
    $("webSaveBtn").onclick = async () => {
      if (canShare) { try { await navigator.share({ files: [file] }); } catch (e) { if (e && e.name === "AbortError") return; dl(); } }
      else dl();
      box.hidden = true;
    };
    $("webSaveX").onclick = () => (box.hidden = true);
    box.hidden = false;
    return false;
  }
  // =================== CÁMARA VINTAGE ===================
  // vista previa en vivo con el look real de la cámara elegida; al disparar: solo exposición y balance de blancos
  let camStream = null, camFacing = "environment", camKey = "polaroid", camRaf = 0, camRaw = null, camMode = "foto", rec = null, nvStyle = localStorage.getItem("jayp-nv-style") || "limpia",
    instFilm = localStorage.getItem("jayp-inst-film") || "color", celModel = localStorage.getItem("jayp-cel-model") || "clasico", camEv = 0;
  // la firma cambia un poco en cada foto (30 versiones que se turnan: 6 firmas base × 5)
  let sigVar = +localStorage.getItem("jayp-sig-var") || 0;
  const camLook = () => ({ style: nvStyle, film: instFilm, model: celModel, sigVar });
  const mkC = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
  // solo en Cámara se puede girar el teléfono a horizontal (la app nativa lo permite al recibir "orient")
  function camOrient(on) { try { window.webkit.messageHandlers.jayp.postMessage({ cmd: "orient", landscape: !!on }); } catch (e) {} }
  function camStop() { if (rec) recStop(); cancelAnimationFrame(camRaf); if (camStream) { camStream.getTracks().forEach((t) => t.stop()); camStream = null; } setZoom(1);
    $("camShutter").hidden = $("camFlip").hidden = true; $("camStart").hidden = false; $("camOpenBox").hidden = false; }
  // ---- zoom digital: pellizca con dos dedos sobre la vista (1× a 5×); se graba tal cual en el video ----
  let camZoom = 1;
  function zoomRect(v) { const w = v.videoWidth / camZoom, h = v.videoHeight / camZoom; return [(v.videoWidth - w) / 2, (v.videoHeight - h) / 2, w, h]; }
  function setZoom(z) {
    camZoom = Math.min(5, Math.max(1, z)); const b = $("camZoom"); if (!b) return;
    b.textContent = camZoom.toFixed(1).replace(".0", "") + "×"; b.hidden = !camStream;
  }
  (() => {
    const view = $("camLive").parentElement; let d0 = 0, z0 = 1;
    const dist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    view.addEventListener("touchstart", (e) => { if (e.touches.length === 2 && camStream) { d0 = dist(e.touches); z0 = camZoom; } }, { passive: true });
    view.addEventListener("touchmove", (e) => { if (e.touches.length === 2 && d0) { e.preventDefault(); setZoom(z0 * dist(e.touches) / d0); } }, { passive: false });
    view.addEventListener("touchend", (e) => { if (e.touches.length < 2 && d0) { d0 = 0; setZoom(camZoom); } });
    $("camZoom").onclick = () => setZoom(camZoom === 1 ? 2 : 1);   // tocar el indicador: 1× ↔ 2×
  })();
  // Vertical / Horizontal (botón). La app siempre está en vertical; en horizontal giramos cada cuadro para que
  // la foto, los efectos y el video salgan horizontales y derechos con el celular de lado.
  // 0 = vertical · -90 = celular girado a la izquierda · 90 = girado a la derecha
  let camLand = 0;
  function camRot(v) { return camLand && v.videoHeight > v.videoWidth ? camLand : 0; }
  function drawFrame(g, v, W, H, rot) {
    const z = zoomRect(v); g.save(); g.setTransform(1, 0, 0, 1, 0, 0);
    if (camFacing === "user") { g.translate(W, 0); g.scale(-1, 1); }
    if (rot) { g.translate(W / 2, H / 2); g.rotate(rot * Math.PI / 180 * (camFacing === "user" ? -1 : 1)); g.drawImage(v, z[0], z[1], z[2], z[3], -H / 2, -W / 2, H, W); }
    else g.drawImage(v, z[0], z[1], z[2], z[3], 0, 0, W, H);
    g.restore();
    if (camEv) {   // exposición elegida tocando la pantalla
      g.save(); g.setTransform(1, 0, 0, 1, 0, 0);
      if (camEv < 0) { g.fillStyle = `rgba(0,0,0,${1 - Math.pow(2, camEv)})`; g.fillRect(0, 0, W, H); }
      else { g.globalCompositeOperation = "lighter"; g.globalAlpha = Math.min(1, Math.pow(2, camEv) - 1); g.drawImage(g.canvas, 0, 0); }
      g.restore();
    }
  }
  function setLand(a) {
    if (rec) return; camLand = a; const out = $("camLive"), cv = out.parentElement;
    out.classList.toggle("land", !!a);
    // la vista se gira en pantalla: con el celular de lado la ves derecha y grande
    out.style.width = a ? cv.clientHeight + "px" : ""; out.style.height = a ? cv.clientWidth + "px" : "";
    out.style.transform = a ? `translate(-50%,-50%) rotate(${a < 0 ? 90 : -90}deg)` : "";
  }
  function liveLoop() {   // ~12 fps: cuadro pequeño revelado con la cámara elegida
    let last = 0; const v = $("camVideo"), out = $("camLive"), small = mkC(1, 1);
    const tick = (t) => { camRaf = requestAnimationFrame(tick); if (t - last < 1000 / camFps() - 5 || !v.videoWidth) return; last = t;
      const rot = camRot(v), vw = rot ? v.videoHeight : v.videoWidth, vh = rot ? v.videoWidth : v.videoHeight;
      const W = 360, H = Math.round(W * vh / vw); if (small.width !== W || small.height !== H) { small.width = W; small.height = H; }
      drawFrame(small.getContext("2d", { willReadFrequently: true }), v, W, H, rot);
      const dev = VintageCams.develop(small, camKey, { live: true, size: camKey === "nocturna" ? (camVideoMode() ? 640 : 480) : camVideoMode() ? 320 : 360, ...camLook() });
      if (out.width !== dev.width || out.height !== dev.height) { out.width = dev.width; out.height = dev.height; }
      out.getContext("2d").drawImage(dev, 0, 0); };
    camRaf = requestAnimationFrame(tick);
  }
  async function camStart() {
    camStop(); $("camOpenBox").hidden = true; $("camMsg").textContent = "Abriendo cámara…";
    try {
      // atrás: usar solo el lente principal (gran angular). Las cámaras "dual/triple" del iPhone saltan solas al
      // ultra gran angular en modo macro; el lente principal no.
      let video = { facingMode: camFacing, width: { ideal: 3840 }, height: { ideal: 2160 } };
      if (camFacing === "environment") try {
        const devs = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "videoinput");
        const main = devs.find((d) => /^(back camera|cámara trasera)$/i.test(d.label.trim()))
          || devs.find((d) => /back|trasera/i.test(d.label) && !/ultra|dual|triple|tele/i.test(d.label));
        if (main) video = { deviceId: { exact: main.deviceId }, width: { ideal: 3840 }, height: { ideal: 2160 } };
      } catch (e) {}
      camStream = await navigator.mediaDevices.getUserMedia({ video, audio: false });
      if (camFacing === "environment" && !camStart.retried && !(video.deviceId)) {   // la 1.ª vez aún no hay nombres de cámaras
        camStart.retried = true; camStream.getTracks().forEach((t) => t.stop()); camStream = null; return camStart();
      }
      $("camVideo").srcObject = camStream; await $("camVideo").play();
      $("camMsg").textContent = ""; $("camStart").hidden = true; $("camOpenBox").hidden = true; $("camShutter").hidden = $("camFlip").hidden = false; setZoom(1); liveLoop();
      if (camKey === "nocturna") torch(true);   // visión nocturna: luz siempre prendida
    } catch (e) { $("camMsg").textContent = "No se pudo abrir la cámara aquí. Puedes elegir una foto de tu galería."; $("camStart").hidden = false; $("camOpenBox").hidden = false; }
  }
  // aviso «Agrega tu firma» mientras la Instantánea no tenga firma; al tocarlo se abre el campo para escribirla
  function sigHint() { const h = $("camSigHint"); if (h) h.hidden = camKey !== "polaroid" || !!VintageCams.getSig().trim(); }
  const camPick = (k) => { if (camStream && (k === "nocturna") !== (camKey === "nocturna")) torch(k === "nocturna"); camKey = k; const C = VintageCams.CAMS[k]; $("camBadge").textContent = `${C.icon} ${C.name}`;
    $("camSigBox").hidden = k !== "polaroid"; $("camNvBox").hidden = k !== "nocturna"; sigHint();
    $("camFilmBox").hidden = k !== "polaroid"; $("camCelBox").hidden = k !== "cel2008";
    $("camOptBtn").hidden = false; camOptLabel();
    $("camMode").hidden = !["cel2008", "nocturna"].includes(k); if ($("camMode").hidden) setCamMode("foto");
    document.querySelectorAll("#camList .chip").forEach((b) => b.classList.toggle("active", b.dataset.k === k)); if (!camStream) camSample(); };
  // sin cámara abierta: una Polaroid sin revelar (negra) o la pantalla apagada del celular, con el botón para abrir la cámara
  function camSample() {
    const W = 480, H = Math.round(W * 4 / 3), c = mkC(W, H); c.getContext("2d").fillStyle = "#000"; c.getContext("2d").fillRect(0, 0, W, H);
    const dev = VintageCams.develop(c, camKey, { blank: true, ...camLook() }), out = $("camLive"); out.width = dev.width; out.height = dev.height;
    const o = out.getContext("2d"); o.drawImage(dev, 0, 0);
    if (camKey !== "polaroid") { o.fillStyle = "#050505"; o.fillRect(0, 0, dev.width, dev.height); }
    VintageCams.free(dev, c);
  }
  Object.entries(VintageCams.CAMS).forEach(([k, C]) => { const b = document.createElement("button"); b.type = "button"; b.className = "chip"; b.dataset.k = k;
    b.innerHTML = `<span>${C.icon}</span>${C.name}`; b.onclick = () => camPick(k); $("camList").appendChild(b); });
  // firma de la Polaroid: se escribe una vez y sale en todas las fotos
  $("camSig").value = VintageCams.getSig();
  $("camSig").addEventListener("input", () => { VintageCams.setSig($("camSig").value); sigHint(); if (!$("camResult").hidden) { clearTimeout(resT); resT = setTimeout(showResult, 120); } else if (!camStream) camSample(); });
  $("camStamp").checked = VintageCams.getStampOn();
  $("camStamp").onchange = () => { VintageCams.setStampOn($("camStamp").checked); if (!$("camResult").hidden) showResult(); else if (!camStream) camSample(); };
  $("camSigSize").value = VintageCams.getSigSize(); window.fillSlider && window.fillSlider($("camSigSize"));
  $("camSigSize").addEventListener("input", () => { VintageCams.setSigSize(+$("camSigSize").value); if (!$("camResult").hidden) { clearTimeout(resT); resT = setTimeout(showResult, 60); } else if (!camStream) camSample(); });
  VintageCams.fontReady.then(() => { if (!camStream && $("camResult").hidden) camSample(); else if (!$("camResult").hidden) showResult(); });
  camPick(camKey);
  // ---- resultado: solo exposición y balance de blancos ----
  function adjusted(src, maxSide) {
    const f = Math.min(1, maxSide / Math.max(src.width, src.height)), c = mkC(Math.round(src.width * f), Math.round(src.height * f)), g = c.getContext("2d", { willReadFrequently: true });
    g.drawImage(src, 0, 0, c.width, c.height);
    const e = 1, t = +$("camWb").value / 100, kr = e * (1 + 0.18 * t), kg = e * (1 + 0.03 * t), kb = e * (1 - 0.2 * t);
    if (t) { const id = g.getImageData(0, 0, c.width, c.height), d = id.data;
      for (let i = 0; i < d.length; i += 4) { d[i] = Math.min(255, d[i] * kr); d[i + 1] = Math.min(255, d[i + 1] * kg); d[i + 2] = Math.min(255, d[i + 2] * kb); }
      g.putImageData(id, 0, 0); }
    const out = VintageCams.develop(c, camKey, { amount: +$("camExp").value / 100, noise: +$("camNoise").value / 100, ...camLook() }); if (out !== c) VintageCams.free(c); return out;
  }
  let resT;
  function showResult() { const dev = adjusted(camRaw, 1200), out = $("camOut"); out.width = dev.width; out.height = dev.height; out.getContext("2d").drawImage(dev, 0, 0); VintageCams.free(dev); }
  function toResult(raw) {
    camRaw = raw; camStop(); $("camExp").value = 100; $("camWb").value = 0; $("camExpOut").textContent = "100"; $("camWbOut").textContent = "0";
    $("camNoise").value = +localStorage.getItem("jayp-cam-noise") || 0; $("camNoiseOut").textContent = $("camNoise").value;
    window.fillSlider && (window.fillSlider($("camExp")), window.fillSlider($("camWb")), window.fillSlider($("camNoise")));
    const C = VintageCams.CAMS[camKey]; $("camBadge2").textContent = `${C.icon} ${C.name}`;
    $("camShoot").hidden = true; $("camResult").hidden = false; showResult();
  }
  $("camNoise").addEventListener("input", (e) => localStorage.setItem("jayp-cam-noise", e.target.value));   // se recuerda para la próxima foto
  ["camExp", "camWb", "camNoise"].forEach((id) => $(id).addEventListener("input", (e) => { $(id + "Out").textContent = e.target.value; window.fillSlider && window.fillSlider(e.target);
    clearTimeout(resT); resT = setTimeout(showResult, 60); }));
  $("camAgain").onclick = () => { sigVar = (sigVar + 1) % VintageCams.SIG_COUNT; localStorage.setItem("jayp-sig-var", sigVar); $("camResult").hidden = true; $("camShoot").hidden = false; camRaw = null; camStart(); };
  $("camSave").onclick = async () => {
    const btn = $("camSave"); if (!camRaw) return; btn.disabled = true; btn.textContent = "Guardando…";
    try {
      const dev = await VintageCams.finalize(adjusted(camRaw, 3000), camKey);
      const b = await new Promise((r) => dev.toBlob(r, "image/jpeg", 0.95));
      if (!b) throw new Error("no se pudo crear la imagen");
      VintageCams.free(dev);
      if (saveMedia(b, `jayp-${camKey}-${Date.now()}.jpg`, false)) {
        btn.textContent = "✓ Guardada";
        const t = $("camSaved"); t.classList.add("on"); clearTimeout(t._t); t._t = setTimeout(() => t.classList.remove("on"), 2200);
      }
    } catch (e) { alert("No se pudo guardar la foto: " + e.message); btn.textContent = "Descargar"; }
    setTimeout(() => { btn.disabled = false; btn.textContent = "Descargar"; }, 1800);
  };
  $("camStart").onclick = camStart;
  // opciones dentro de la cámara: se despliegan al tocar el botón de arriba a la derecha
  function camOptLabel() {
    const b = $("camOptBtn"); if (!b) return; const open = !$("camOpts").hidden;
    const NV = { limpia: "Limpia", ruido: "Ruido", vhs: "VHS" };
    const FI = { color: "Polaroid", bn: "B/N", instax: "Instax" }, CE = { clasico: "Clásico", suave: "Suave" };
    b.textContent = (camKey === "nocturna" ? `Estilo: ${NV[nvStyle] || "Limpia"}` : camKey === "cel2008" ? `Modelo: ${CE[celModel]}` : `Película: ${FI[instFilm]}`) + (open ? " ▴" : " ▾"); b.classList.toggle("on", open);
    $("camBadge").textContent = `${VintageCams.CAMS[camKey].icon} ${VintageCams.CAMS[camKey].name}` + (camKey === "polaroid" ? ` · ${FI[instFilm]}` : "");
  }
  $("camOptBtn").onclick = () => { $("camOpts").hidden = !$("camOpts").hidden; camOptLabel(); };
  document.querySelectorAll("#camNvBox button").forEach((b) => b.addEventListener("click", () => setTimeout(() => { $("camOpts").hidden = true; camOptLabel(); }, 250)));
  $("camGalBtn").onclick = () => $("camInput").click();
  $("camSigHint").onclick = () => { $("camOpts").hidden = false; camOptLabel(); setTimeout(() => $("camSig").focus(), 50); };
  // película de la Instantánea y modelo del celular
  const setFilm = (f) => { instFilm = f; localStorage.setItem("jayp-inst-film", f); document.querySelectorAll("#camFilmBox button").forEach((b) => b.classList.toggle("active", b.dataset.f === f)); camOptLabel(); if (!camStream && camKey === "polaroid") camSample(); if (camRaw && camKey === "polaroid") showResult(); };
  const setCel = (c) => { celModel = c; localStorage.setItem("jayp-cel-model", c); document.querySelectorAll("#camCelBox button").forEach((b) => b.classList.toggle("active", b.dataset.c === c)); camOptLabel(); if (camRaw && camKey === "cel2008") showResult(); };
  document.querySelectorAll("#camFilmBox button").forEach((b) => (b.onclick = () => setFilm(b.dataset.f)));
  document.querySelectorAll("#camCelBox button").forEach((b) => (b.onclick = () => { setCel(b.dataset.c); setTimeout(() => { $("camOpts").hidden = true; camOptLabel(); }, 250); }));
  setFilm(instFilm); setCel(celModel);
  // exposición como en el iPhone: toca la vista → cuadro de enfoque con barra; desliza arriba (más luz) o abajo (menos)
  (() => {
    const live = $("camLive"), cv = live.parentElement, f = $("camFocus"), knob = $("camEvKnob"); let y0 = null, e0 = 0, t = 0;
    const paint = () => { knob.style.top = `${(1 - (camEv + 2) / 3) * 100}%`; };   // −2 abajo … +1 arriba
    const show = (x, y) => {
      if (x != null) { const r = cv.getBoundingClientRect(); f.style.left = `${Math.min(r.width - 70, Math.max(10, x - r.left - 38))}px`; f.style.top = `${Math.min(r.height - 90, Math.max(10, y - r.top - 38))}px`; }
      f.hidden = false; f.classList.remove("dim"); paint(); clearTimeout(t); t = setTimeout(() => f.classList.add("dim"), 1600);
    };
    live.addEventListener("pointerdown", (e) => { if (!camStream) return; if (!e.isPrimary) { if (y0 != null) { camEv = e0; y0 = null; paint(); } return; } y0 = e.clientY; e0 = camEv; show(e.clientX, e.clientY); });   // dos dedos = zoom
    live.addEventListener("pointermove", (e) => { if (y0 == null || !e.isPrimary) return; camEv = Math.max(-2, Math.min(1, Math.round((e0 - (e.clientY - y0) / 120) * 10) / 10)); show(); });
    const end = () => { y0 = null; };
    live.addEventListener("pointerup", end); live.addEventListener("pointercancel", end);
    live.addEventListener("dblclick", () => { camEv = 0; show(); });
  })();
  // gira solo: la app nativa avisa cómo está el celular (la interfaz sigue en vertical, como la cámara del iPhone)
  window.__jpDevOrient = (a) => { const l = -a; if (l !== camLand) setLand(l); };
  addEventListener("resize", () => camLand && setLand(camLand));
  $("camFlip").onclick = () => { camFacing = camFacing === "environment" ? "user" : "environment"; camStart(); };
  // Polaroid: flash siempre activo (linterna del teléfono si se puede + destello en pantalla)
  async function torch(on) { try { const t = camStream && camStream.getVideoTracks()[0]; if (t && t.getCapabilities && t.getCapabilities().torch) await t.applyConstraints({ advanced: [{ torch: on }] }); } catch (e) {} }
  // ---- Video del Celular 2008: 320×240 a 15 fps, sonido de celular (banda telefónica, comprimido) ----
  const VIDEO_CAMS = ["cel2008", "nocturna"];
  // Visión nocturna: Limpia (24 fps) · Ruido leve (14 fps) · VHS sutil (14 fps)
  function camFps() { return !camVideoMode() ? 12 : camKey === "nocturna" ? (nvStyle === "limpia" ? 24 : 14) : 18; }
  function setNv(st) { nvStyle = st; localStorage.setItem("jayp-nv-style", st);
    document.querySelectorAll("#camNvBox button").forEach((b) => b.classList.toggle("active", b.dataset.s === st)); camOptLabel();
    if (camRaw && camKey === "nocturna" && typeof showResult === "function") showResult(); }
  document.querySelectorAll("#camNvBox button").forEach((b) => (b.onclick = () => { if (!rec) setNv(b.dataset.s); }));
  setNv(nvStyle);
  function camVideoMode() { return VIDEO_CAMS.includes(camKey) && camMode === "video"; }
  function setCamMode(m) {
    if (rec) return; camMode = m;
    document.querySelectorAll("#camMode button").forEach((b) => b.classList.toggle("active", b.dataset.m === m));
    $("camShutter").classList.toggle("rec", m === "video"); $("camShutter").setAttribute("aria-label", m === "video" ? "Grabar video" : "Tomar foto");
  }
  document.querySelectorAll("#camMode button").forEach((b) => (b.onclick = () => setCamMode(b.dataset.m)));
  async function recStart() {
    const canvasStream = $("camLive").captureStream(camFps()), tracks = [...canvasStream.getVideoTracks()];
    let mic = null, actx = null;
    try {
      mic = await navigator.mediaDevices.getUserMedia({ audio: true });
      actx = new (window.AudioContext || window.webkitAudioContext)();
      const src = actx.createMediaStreamSource(mic), hp = actx.createBiquadFilter(), lp = actx.createBiquadFilter(), comp = actx.createDynamicsCompressor(), dst = actx.createMediaStreamDestination();
      hp.type = "highpass"; hp.frequency.value = camKey === "cel2008" ? 320 : 60; lp.type = "lowpass"; lp.frequency.value = camKey === "cel2008" ? 3300 : 12000; comp.threshold.value = -30; comp.ratio.value = 8;
      src.connect(hp); hp.connect(lp); lp.connect(comp); comp.connect(dst); tracks.push(...dst.stream.getAudioTracks());
    } catch (e) { /* sin micrófono: video sin sonido */ }
    const mime = ["video/mp4;codecs=avc1", "video/mp4", "video/webm"].find((m) => window.MediaRecorder && MediaRecorder.isTypeSupported(m)) || "";
    const mr = new MediaRecorder(new MediaStream(tracks), mime ? { mimeType: mime, videoBitsPerSecond: 600000 } : {}), chunks = [];
    mr.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    mr.onstop = () => {
      const type = mr.mimeType || mime || "video/mp4", ext = type.includes("webm") ? "webm" : "mp4";
      const b = new Blob(chunks, { type });
      if (saveMedia(b, `jayp-${camKey}-video-${Date.now()}.${ext}`, true)) { const t = $("camSavedV"); t.classList.add("on"); clearTimeout(t._t); t._t = setTimeout(() => t.classList.remove("on"), 2400); }
      mic && mic.getTracks().forEach((x) => x.stop()); actx && actx.close();
    };
    mr.start(1000);
    const t0 = Date.now(); $("camRec").hidden = false; $("camShutter").classList.add("recording");
    const tick = () => { const s = Math.floor((Date.now() - t0) / 1000); $("camRecT").textContent = `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`; };
    tick(); rec = { mr, timer: setInterval(tick, 500) };
  }
  function recStop() { const r = rec; rec = null; if (!r) return; clearInterval(r.timer); $("camRec").hidden = true; $("camShutter").classList.remove("recording"); try { r.mr.stop(); } catch (e) {} }

  $("camShutter").onclick = async () => {
    if (camVideoMode()) { rec ? recStop() : await recStart().catch((e) => alert("No se pudo grabar: " + e.message)); return; }
    if (camKey === "polaroid") { await torch(true); await new Promise((r) => setTimeout(r, 220)); }
    const v = $("camVideo"), rot = camRot(v), c = rot ? mkC(v.videoHeight, v.videoWidth) : mkC(v.videoWidth, v.videoHeight), g = c.getContext("2d");
    drawFrame(g, v, c.width, c.height, rot);
    document.body.classList.add("cam-flash"); setTimeout(() => document.body.classList.remove("cam-flash"), 180);
    if (camKey === "polaroid") torch(false);
    toResult(c);
  };
  $("camInput").onchange = (e) => { const f = e.target.files[0]; e.target.value = ""; if (!f) return;
    const im = new Image(); im.onload = () => { const c = mkC(im.naturalWidth, im.naturalHeight); c.getContext("2d").drawImage(im, 0, 0); toResult(c); }; im.src = URL.createObjectURL(f); };

  // =================== CREADORES (maqueta) ===================
  const CREATORS = [
    { id: "jayp", name: "JayP", role: "Eventos, DJs y vida nocturna", owned: true, c: ["#c6ff3d", "#1d2a00"],
      presets: () => window.PRESETS.map((p) => p.name), luts: [], fx: ["Radial Blur cortado", "Resplandor"] },
    { id: "stills", name: "Stillz", av: "creators/stillz-av.jpg", ban: "creators/stillz-banner.jpg", role: "Creador", price: 19, c: ["#ff4fd8", "#2a0a24"], isNew: true,
      presets: () => ["Próximamente"], luts: [], fx: [] },
    { id: "felipe", name: "Felipe Orvi", av: "creators/orvi-av.jpg", ban: "creators/orvi-banner.jpg", role: "Creador", price: 19, c: ["#3dd6ff", "#04202a"], isNew: true,
      presets: () => ["Próximamente"], luts: [], fx: [] },
    { id: "alemisle", name: "Alemizzle", av: "creators/alemizzle-av.jpg", ban: "creators/alemizzle-banner.jpg", role: "Influencer", price: 19, c: ["#ffb03d", "#2a1600"], isNew: true,
      presets: () => ["Próximamente"], luts: [], fx: [] },
  ];
  const initials = (n) => n.split(" ").map((w) => w[0]).slice(0, 2).join("");
  const cover = (c) => `background:radial-gradient(120% 120% at 20% 0%, ${c[0]}, ${c[1]} 70%)`;
  const list = $("creators");
  CREATORS.forEach((cr) => {
    const b = document.createElement("button"); b.type = "button"; b.className = "creator";
    const n = cr.presets().length;
    b.innerHTML = `<div class="cr-cover" style="${cr.av ? `background:url(${cr.av}) center/cover` : cr.id === "jayp" ? "background:#000 url(logo.png) center/70% no-repeat" : cover(cr.c)}">${cr.av || cr.id === "jayp" ? "" : `<span class="cr-av">${initials(cr.name)}</span>`}</div>
      <div class="cr-info"><b>${cr.name}</b><small>${cr.role}</small><small>${n} presets · ${cr.luts.length} LUTs · ${cr.fx.length} efectos</small></div>
      <span class="cr-price ${cr.owned ? "owned" : ""}">${cr.owned ? "Tuyo" : "🔒 $" + cr.price}</span>`;
    b.onclick = () => openCreator(cr);
    list.appendChild(b);
  });
  // ---- Inicio: historias de creadores + banner de novedades ----
  const st = $("stories");
  const add = document.createElement("button"); add.type = "button"; add.className = "story add"; add.innerHTML = '<i>+</i><small>Abrir</small>';
  add.onclick = () => $("linkGallery").click(); st.appendChild(add);
  CREATORS.forEach((cr) => {
    const b = document.createElement("button"); b.type = "button"; b.className = "story" + (cr.isNew || cr.owned ? " new" : "");
    const av = cr.id === "jayp" ? '<i style="background-image:url(logo.png);background-color:#000"></i>' : cr.av ? `<i style="background-image:url(${cr.av})"></i>` : `<i style="${cover(cr.c)}">${initials(cr.name)}</i>`;
    b.innerHTML = av + `<small>${cr.name}</small>`; b.onclick = () => openCreator(cr); st.appendChild(b);
  });
  const SLIDES = [
    { k: "NUEVO CREADOR", t: "Stillz se unió", s: "Mira su perfil ›", c: CREATORS.find((x) => x.id === "stills") },
    { k: "NUEVO CREADOR", t: "Felipe Orvi se unió", s: "Mira su perfil ›", c: CREATORS.find((x) => x.id === "felipe") },
    { k: "NUEVA CREADORA", t: "Alemizzle se unió", s: "Mira su perfil ›", c: CREATORS.find((x) => x.id === "alemisle") },
    { k: "NUEVO EFECTO", t: "Eco", s: "En Efectos ›", img: "cam-sample.jpg" },
    { k: "NUEVO EN AJUSTES", t: "HSL y ruedas de color", s: "Con cuentagotas ›", img: "textures/tex-azul-pelicula.jpg" },
  ];
  const hb = $("hBanner"), dots = $("hbDots");
  SLIDES.forEach((sl, i) => {
    const d = document.createElement("button"); d.type = "button"; d.className = "hb-slide";
    const bimg = sl.img || (sl.c && sl.c.ban);
    d.style.cssText = bimg ? `background-image:linear-gradient(transparent 35%,#000d),url(${bimg})` : `${cover(sl.c.c)}`;
    d.innerHTML = (sl.c && !sl.c.ban ? `<span class="hb-av" style="${cover(sl.c.c)}">${initials(sl.c.name)}</span>` : "") + `<small>${sl.k}</small><b>${sl.t}</b><span>${sl.s}</span>`;
    d.onclick = () => { if (sl.c) openCreator(sl.c); };
    hb.appendChild(d); const o = document.createElement("i"); dots.appendChild(o);
  });
  const setDot = () => { const i = Math.round(hb.scrollLeft / hb.clientWidth); [...dots.children].forEach((o, j) => o.classList.toggle("on", j === i)); };
  hb.addEventListener("scroll", setDot, { passive: true }); setDot();
  setInterval(() => { if ($("dropzone").hidden || document.hidden) return; const i = Math.round(hb.scrollLeft / hb.clientWidth), n = (i + 1) % SLIDES.length; hb.scrollTo({ left: n * hb.clientWidth, behavior: "smooth" }); }, 4500);
  // pestañas Galería / Editadas
  document.querySelectorAll(".gal-tabs button").forEach((t) => (t.onclick = () => {
    document.querySelectorAll(".gal-tabs button").forEach((x) => x.classList.toggle("active", x === t));
    const ed = t.dataset.g === "edit"; $("galGrid").hidden = ed; $("editGrid").hidden = !ed;
    $("galEmpty").hidden = ed || gal.length > 0; $("editEmpty").hidden = !ed || $("editGrid").children.length > 0;
  }));
  // el editor avisa cuando una foto queda editada (miniatura con su edición)
  window.onPhotoEdited = (f, thumb) => {
    const g = $("editGrid"); let b = [...g.children].find((x) => x._f === f);
    if (!b) { b = document.createElement("button"); b.type = "button"; b.className = "gal-item"; b._f = f; b.onclick = () => app().openFromRoll(gal.length ? gal : [f], Math.max(0, gal.indexOf(f))); }
    b.innerHTML = `<img src="${thumb}" alt="">`; g.prepend(b);
  };
  window.onLeaveEditor = (thumb, name) => { $("contBtn").hidden = false; $("contThumb").style.backgroundImage = `url(${thumb})`; $("contSub").textContent = name || "Vuelve a tu última foto"; };
  $("contBtn").onclick = () => { $("dropzone").hidden = true; $("editor").hidden = false; };

  function openCreator(cr) {
    const pg = $("creatorPage"), locked = !cr.owned;
    const tiles = (arr, kind) => arr.map((name, i) => `<div class="tile ${locked ? "locked" : ""}" style="${cover([cr.c[0] + (i % 2 ? "cc" : ""), cr.c[1]])}"><span>${name}</span>${locked ? "<i>🔒</i>" : ""}<em>${kind}</em></div>`).join("");
    pg.innerHTML = `<button class="ic cp-back" type="button" aria-label="Volver">‹</button>
      <div class="cp-banner" style="${cr.ban ? `background:url(${cr.ban}) center/cover` : cover(cr.c)}">${cr.av ? `<span class="cr-av big" style="background:url(${cr.av}) center/cover"></span>` : `<span class="cr-av big">${initials(cr.name)}</span>`}</div>
      <h2>${cr.name}</h2><p class="cp-role">${cr.role}</p>
      <button class="btn primary cp-cta" type="button">${locked ? `Desbloquear todo · $${cr.price}` : "Editar con sus presets"}</button>
      <h3>Presets</h3><div class="tiles">${tiles(cr.presets(), "Preset")}</div>
      ${cr.luts.length ? `<h3>LUTs</h3><div class="tiles">${tiles(cr.luts, "LUT")}</div>` : ""}
      <h3>Efectos</h3><div class="tiles">${tiles(cr.fx, "Efecto")}</div>`;
    pg.querySelector(".cp-back").onclick = () => showView("creadores");
    document.querySelectorAll(".home-tabs button").forEach((t) => t.classList.toggle("active", t.dataset.h === "creadores"));
    pg.querySelector(".cp-cta").onclick = () => {
      if (locked) { const m = pg.querySelector(".cp-cta"); m.textContent = "Pagos próximamente"; m.disabled = true; }
      else { showView("inicio"); if (!gal.length) $("linkGallery").click(); }
    };
    document.querySelectorAll(".home-view").forEach((s) => (s.hidden = true));
    pg.hidden = false; $("dropzone").scrollTop = 0;
  }
})();
// Mientras arrastras una barra o la curva, el panel se vuelve transparente para ver la foto
(function () {
  const sheet = document.querySelector(".sheet");
  sheet.addEventListener("pointerdown", (e) => {
    if (!e.target.matches("#curveCanvas")) return;   // las barras lo manejan solas (app.js), solo al arrastrar la perilla
    document.body.classList.add("adjusting");
    const off = () => { document.body.classList.remove("adjusting"); removeEventListener("pointerup", off); removeEventListener("pointercancel", off); };
    addEventListener("pointerup", off); addEventListener("pointercancel", off);
  }, true);
})();
