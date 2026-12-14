// Cámaras vintage: el look se "revela" al tomar la foto (y se ve en vivo mientras apuntas).
// Por ahora solo dos, hechas con calma:
//  • Polaroid 600: cuadrada 79×79 mm en marco 88×107 mm, flash directo siempre activo, negros levantados
//    con sombras cian, luces cremosas, poca nitidez, bordes químicos y firma a mano tipo Sharpie.
//  • Celular 2008: 2 MP en 4:3, poco rango dinámico (luces quemadas, sombras sucias), ruido de color
//    a manchas, color corrido (submuestreo de croma), sobre‑enfoque con halos, dominante amarilla.
(function () {
  const clamp = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);
  const curve = (pts) => { const t = new Float32Array(256); for (let i = 0; i < 256; i++) { const x = i / 255; let k = 0;
    while (k < pts.length - 2 && x > pts[k + 1][0]) k++; const [x0, y0] = pts[k], [x1, y1] = pts[k + 1]; const u = (x - x0) / (x1 - x0 || 1);
    t[i] = 255 * (y0 + (y1 - y0) * (u * u * (3 - 2 * u))); } return t; };
  const mk = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
  // iPhone limita la memoria total de canvas: la vista en vivo reutiliza los suyos y los temporales se liberan
  const pool = {};
  const reuse = (key, w, h) => { let c = pool[key]; if (!c) c = pool[key] = document.createElement("canvas");
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } else c.getContext("2d").clearRect(0, 0, w, h); return c; };
  const free = (...cs) => cs.forEach((c) => { if (c) { c.width = 0; c.height = 0; } });
  // ruido estable por píxel (para que la vista en vivo no "hierva" demasiado)
  let seed = 1; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

  const SIG_KEY = "jayp-cam-signature";
  const getSig = () => localStorage.getItem(SIG_KEY) ?? "";   // sin firma hasta que la persona escriba la suya
  const setSig = (t) => localStorage.setItem(SIG_KEY, t);
  const getSigSize = () => +(localStorage.getItem(SIG_KEY + "-size") || 100);   // % del tamaño normal
  const setSigSize = (v) => localStorage.setItem(SIG_KEY + "-size", String(v));
  // letra a mano, trazo de marcador: la de Google Fonts si cargó; si no, las de iPhone (Bradley Hand)
  const SIG_FONT = '"Homemade Apple", "Bradley Hand", "Snell Roundhand", "Segoe Script", cursive';
  // Letras a mano (Google Fonts): todas de trazo de marcador, entre corrida y caligráfica. k = tamaño relativo
  const SIG_FONTS = { ha: ['"Homemade Apple"', 1], la: ['"La Belle Aurore"', 1.18] };
  const fam = (f) => `${SIG_FONTS[f][0]}, ${SIG_FONT}`;
  // 6 firmas base (3 con Homemade Apple y 3 con La Belle Aurore). Cada una tiene 5 versiones: la base y 4 con
  // las letras un poco movidas o más largas → 30 en total, que se turnan foto a foto.
  const SIG_BASE = [
    { f: "ha", rot: -0.07 },                                                          // la original, tal cual
    { f: "ha", rot: -0.035, j: 1, sy: 1.38, sx: 0.92, fr: 0.07, dy: 0.1 },              // primera letra larga
    { f: "ha", rot: -0.11, j: 1, sy: 1.08, sx: 1.16, fr: -0.2, dy: -0.05 },             // primera letra inclinada y ancha
    { f: "la", rot: -0.04, j: 1, sy: 1.35, sx: 0.94, fr: 0.08, dy: 0.1 },              // la que más te gustó: J larga
    { f: "la", rot: -0.08, j: 0.5 },
    { f: "la", rot: -0.12, j: 0.9, sy: 1.15, sx: 1.1, fr: -0.12, dy: -0.03 },
  ];
  const SIG_COUNT = SIG_BASE.length * 5;

  const CAMS = {
    polaroid: { name: "Instantánea", icon: "⬜", note: "Flash siempre activo · firma abajo" },
    cel2008: { name: "Celular 2008", icon: "📱", note: "2 MP · 4:3 · como un celular de 2008" },
    nocturna: { name: "Visión nocturna", icon: "🌙", note: "Luz infrarroja al centro · verde · HD" },
  };

  // ---------------- POLAROID ----------------
  const PR = curve([[0, .13], [.18, .24], [.5, .55], [.82, .86], [1, .96]]);
  const PG = curve([[0, .14], [.18, .25], [.5, .53], [.82, .85], [1, .95]]);
  const PB = curve([[0, .2], [.18, .29], [.5, .5], [.82, .78], [1, .86]]);
  // Instantánea con tres películas:
  //  • color  = Polaroid 600: cuadrada, flash duro, negros levantados con sombras cian, luces cremosas.
  //  • bn     = Polaroid 600 B/N: cuadrada, flash, blanco y negro de tono neutro‑cálido, piel clara, negros suaves.
  //  • instax = Fujifilm Instax Mini: 46×62 mm en tarjeta 54×86 mm. Poco contraste, color equilibrado,
  //             piel natural (sin quemar ni desaturar), sombras apenas frías, flash más suave.
  const BN = curve([[0, .09], [.15, .17], [.5, .52], [.85, .88], [1, .97]]);
  const IR = curve([[0, .08], [.2, .24], [.5, .52], [.8, .8], [1, .95]]);
  const IG = curve([[0, .09], [.2, .25], [.5, .52], [.8, .81], [1, .96]]);
  const IB = curve([[0, .11], [.2, .27], [.5, .51], [.8, .79], [1, .94]]);
  function polaroid(src, opts) {
    const live = opts && opts.live, film = (opts && opts.film) || "color", ix = film === "instax";
    // 1) recorte: cuadrado (Polaroid) o vertical 46:62 (Instax Mini)
    const ar = ix ? 46 / 62 : 1;
    let cw, ch; if (src.width / src.height > ar) { ch = src.height; cw = ch * ar; } else { cw = src.width; ch = cw / ar; }
    const IH = Math.round(live ? ch : Math.min(ch, 2400)), IW = Math.round(IH * ar), S = Math.max(IW, IH);
    const img = live ? reuse("pimg", IW, IH) : mk(IW, IH), g = img.getContext("2d", { willReadFrequently: true });
    g.filter = `blur(${(S / 1000) * (ix ? 0.45 : 0.7)}px)`;   // lente plástica de poca nitidez
    g.drawImage(src, (src.width - cw) / 2, (src.height - ch) / 2, cw, ch, 0, 0, IW, IH); g.filter = "none";
    if (opts && opts.blank) {   // recién salida, sin revelar: casi negra, más clara al centro
      const gr = g.createRadialGradient(IW / 2, IH / 2, S * 0.05, IW / 2, IH / 2, S * 0.75);
      gr.addColorStop(0, ix ? "#2a2d2f" : "#25292c"); gr.addColorStop(1, "#0b0c0e"); g.fillStyle = gr; g.fillRect(0, 0, IW, IH);
    } else {
    const id = g.getImageData(0, 0, IW, IH), d = id.data, cx = IW / 2, cy = IH / 2, md = Math.hypot(cx, cy);
    seed = live ? 1 + ((Math.random() * 2147483645) | 0) : 7; const A = opts && opts.amount != null ? opts.amount : 1;
    const gs = ((film === "bn" ? 24 : ix ? 10 : 16) + 46 * ((opts && opts.noise) || 0)) * (S / 1000);   // B/N con un poco más de grano
    for (let y = 0, i = 0; y < IH; y++) for (let x = 0; x < IW; x++, i += 4) {
      const dd = Math.hypot(x - cx, y - cy * 0.92) / md;
      const or = d[i], og = d[i + 1], ob = d[i + 2];
      const sk = or > og && og > ob && or - ob > 14 ? Math.max(0, 1 - Math.abs((or - og) / (or - ob) - 0.42) / 0.33) * Math.min(1, (or - ob) / 40) : 0;
      let r, gg, b, l;
      if (film === "bn") {
        // flash directo, un poco más suave que el color; mezcla con más rojo = piel clara y limpia
        const fl = 1.3 * Math.exp(-dd * dd * 2.2) + 0.42;
        l = BN[clamp((0.42 * or + 0.46 * og + 0.12 * ob) * fl) | 0];
        r = l + 4; gg = l + 1; b = l - 4;   // tono neutro‑cálido de la película
      } else if (ix) {
        // flash suave de Instax: el sujeto se aclara sin quemarse y el fondo no cae a negro
        const fl = 1.12 * Math.exp(-dd * dd * 1.8) + 0.6;
        r = IR[clamp(or * fl) | 0]; gg = IG[clamp(og * fl) | 0]; b = IB[clamp(ob * fl) | 0];
        l = 0.3 * r + 0.59 * gg + 0.11 * b; const sat = 0.9 + 0.08 * sk;
        r = l + (r - l) * sat; gg = l + (gg - l) * sat; b = l + (b - l) * sat;
        const lo = Math.max(0, (100 - l) / 100) * (1 - 0.85 * sk); r -= 5 * lo; gg += 3 * lo; b += 5 * lo;   // sombras apenas frías
        const hi = Math.max(0, (l - 170) / 85); r += 2 * hi; gg += 2 * hi; b += 1 * hi;                     // luces limpias
        r += 4 * sk; gg += 1 * sk; b -= 2 * sk;                                                              // piel natural, cálida
      } else {
        // 2) flash directo: el centro (el sujeto) se ilumina fuerte y el fondo cae a oscuro
        const fl = 1.42 * Math.exp(-dd * dd * 2.4) + 0.36;
        r = PR[clamp(or * fl) | 0]; gg = PG[clamp(og * fl) | 0]; b = PB[clamp(ob * fl) | 0];
        // 3) color de película: menos saturación, verdes apagados, luces cálidas‑cremosas, sombras cian
        l = 0.3 * r + 0.59 * gg + 0.11 * b; const sat = 0.78 + 0.16 * sk;
        r = l + (r - l) * sat; gg = l + (gg - l) * (sat - 0.06); b = l + (b - l) * sat;
        const hi = Math.max(0, (l - 150) / 105); r += 10 * hi; gg += 6 * hi; b -= 8 * hi;
        const lo = Math.max(0, (110 - l) / 110) * (1 - 0.8 * sk); r -= 13 * lo; gg += 3 * lo; b += 10 * lo;
        r += 6 * sk; gg += 2 * sk; b -= 4 * sk;
      }
      // 4) viñeta y bordes químicos (la Instax casi no tiene)
      const edge = Math.min(x, y, IW - 1 - x, IH - 1 - y) / S;
      const chem = !ix && edge < 0.035 ? 0.8 + 0.2 * (edge / 0.035) + (rnd() - 0.5) * 0.06 : 1;
      const v = (1 - (ix ? 0.14 : 0.32) * Math.pow(dd, 2.4)) * chem;
      const n = (rnd() - 0.5) * gs * (1.3 - l / 255);
      if (film === "bn") { const q = l * v + n; r = q + (r - l); gg = q + (gg - l); b = q + (b - l);
        // intensidad: con 0 vuelve a la foto a color
        d[i] = clamp(or + (r - or) * A); d[i + 1] = clamp(og + (gg - og) * A); d[i + 2] = clamp(ob + (b - ob) * A); continue; }
      d[i] = clamp(or + (r * v + n - or) * A); d[i + 1] = clamp(og + (gg * v + n - og) * A); d[i + 2] = clamp(ob + (b * v + n - ob) * A);
    }
    g.putImageData(id, 0, 0);
    }
    // 5) marco: Polaroid 88×107 mm (imagen 79×79: lados 4.5, arriba 6, abajo 22) · Instax Mini 54×86 (imagen 46×62: lados 4, arriba 6.5, abajo 17.5)
    const mm = IW / (ix ? 46 : 79);
    const side = Math.round(mm * (ix ? 4 : 4.5)), top = Math.round(mm * (ix ? 6.5 : 6)), bot = Math.round(mm * (ix ? 17.5 : 22));
    const out = live ? reuse("pout", IW + 2 * side, IH + top + bot) : mk(IW + 2 * side, IH + top + bot), o = out.getContext("2d");
    const pg = o.createLinearGradient(0, 0, out.width, out.height);
    if (ix) { pg.addColorStop(0, "#fafaf8"); pg.addColorStop(1, "#f1f1ee"); } else { pg.addColorStop(0, "#f6f4ee"); pg.addColorStop(1, "#ecE8df"); }
    o.fillStyle = pg; o.fillRect(0, 0, out.width, out.height);
    if (!live) {   // textura de papel
      const pid = o.getImageData(0, 0, out.width, out.height), p = pid.data; seed = 3;
      for (let i = 0; i < p.length; i += 4) { const n = (rnd() - 0.5) * (ix ? 4 : 7); p[i] += n; p[i + 1] += n; p[i + 2] += n; }
      o.putImageData(pid, 0, 0);
    }
    o.fillStyle = ix ? "rgba(0,0,0,.08)" : "rgba(0,0,0,.18)"; o.fillRect(side - 1, top - 1, IW + 2, IH + 2);
    o.drawImage(img, side, top);
    // 6) firma a mano con marcador: en la parte blanca y cruzando un poco la foto
    const text = (opts && opts.signature != null ? opts.signature : getSig()).trim();
    // 6b) sello (logo) a la izquierda del blanco, como si lo hubieran dibujado con el mismo marcador
    if (getStampOn() && STAMP.ink) stamp(o, side, top, IW, IH, bot);
    if (text) sign(o, text, side, top, IW, IH, bot, out.width, live, opts && opts.sigVar);
    else if (live || (opts && opts.blank)) {   // solo en la vista previa: muestra dónde iría la firma (no sale en la foto)
      o.save(); o.font = `${Math.round(bot * 0.2)}px ${fam("ha")}`; o.fillStyle = "rgba(20,19,24,.28)"; o.textAlign = "right";
      o.translate(out.width - side - IW * 0.06, top + IH + bot * 0.5); o.rotate(-0.06); o.fillText("tu firma aquí", 0, 0); o.restore();
    }
    if (!live) free(img);
    return out;
  }

  // ---------- Sello: lo blanco del logo de Festival de Verano, pasado a tinta de marcador ----------
  const STAMP_KEY = "jayp-cam-stamp", STAMP = { ink: null };
  const getStampOn = () => localStorage.getItem(STAMP_KEY) !== "0";
  const setStampOn = (on) => localStorage.setItem(STAMP_KEY, on ? "1" : "0");
  (function loadStamp() {
    const im = new Image(); im.crossOrigin = "anonymous";
    im.onload = () => {
      const c = mk(im.width, im.height), g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(im, 0, 0);
      const id = g.getImageData(0, 0, c.width, c.height), d = id.data; let x0 = c.width, y0 = c.height, x1 = 0, y1 = 0;
      // solo lo blanco: el fondo morado tiene poco verde, el logo es casi blanco
      for (let y = 0, i = 0; y < c.height; y++) for (let x = 0; x < c.width; x++, i += 4) {
        const m = Math.min(d[i], d[i + 1], d[i + 2]), a = Math.max(0, Math.min(1, (m - 165) / 60));
        d[i] = 20; d[i + 1] = 19; d[i + 2] = 24; d[i + 3] = a * 255;
        if (a > 0.3) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      }
      g.putImageData(id, 0, 0);
      if (x1 <= x0) return;
      // recorte al logo y a 640 px de alto, con trazo de Sharpie (bordes mordidos, vetas, huecos)
      const bw = x1 - x0 + 1, bh = y1 - y0 + 1, H = 640, W = Math.round(bw * H / bh), pad = 24;
      const ink = mk(W + pad * 2, H + pad * 2), k = ink.getContext("2d", { willReadFrequently: true });
      k.imageSmoothingQuality = "high"; k.drawImage(c, x0, y0, bw, bh, pad, pad, W, H);
      sharpie(k, ink.width, ink.height, 260, 4);
      const iid = k.getImageData(0, 0, ink.width, ink.height), q = iid.data; seed = 29;
      for (let i = 3; i < q.length; i += 4) if (q[i]) { const r = rnd(); q[i] = r < 0.05 ? q[i] * 0.35 : r < 0.25 ? q[i] * 0.82 : q[i]; }
      k.putImageData(iid, 0, 0);
      STAMP.ink = ink;
    };
    im.src = new URL("stamps/festival-verano.jpg", document.currentScript ? document.currentScript.src : location.href).href;
  })();
  function stamp(o, side, top, IW, IH, bot) {
    const ink = STAMP.ink, h = bot * 0.78, w = h * ink.width / ink.height;
    o.save();
    o.translate(side + IW * 0.05 + w / 2, top + IH + bot * 0.52); o.rotate(0.06);   // un poco torcido, como hecho a mano
    o.globalCompositeOperation = "multiply"; o.globalAlpha = 0.9; o.drawImage(ink, -w / 2, -h / 2, w, h);
    o.restore();
  }
  // Trazo de Sharpie real: bordes un poco irregulares (la punta de fieltro no deja un borde limpio),
  // vetas secas a lo largo del trazo y la tinta un poco más cargada donde el trazo es grueso.
  function sharpie(k, W, H, px, sv) {
    const id = k.getImageData(0, 0, W, H), q = id.data, N = W * H, A = new Float32Array(N), B = new Float32Array(N);
    for (let i = 0; i < N; i++) A[i] = q[i * 4 + 3] / 255;
    // 1) suavizar un poco el contorno (desenfoque de caja en la transparencia) para poder "morderlo" con ruido
    const r = Math.max(1, Math.round(px * 0.014));
    for (let y = 0; y < H; y++) { let acc = 0; const o = y * W; for (let x = -r; x < W; x++) { if (x + r < W) acc += A[o + x + r]; if (x - r - 1 >= 0) acc -= A[o + x - r - 1]; if (x >= 0) B[o + x] = acc / (2 * r + 1); } }
    for (let x = 0; x < W; x++) { let acc = 0; for (let y = -r; y < H; y++) { if (y + r < H) acc += B[(y + r) * W + x]; if (y - r - 1 >= 0) acc -= B[(y - r - 1) * W + x]; if (y >= 0) A[y * W + x] = acc / (2 * r + 1); } }
    // ruido suave (valor interpolado) con semilla propia de cada variante
    const so = 13.7 * (sv + 1);
    const h = (ix, iy) => { const t = Math.sin(ix * 127.1 + iy * 311.7 + so) * 43758.5453; return t - Math.floor(t); };
    const vn = (x, y) => { const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
      const a = h(ix, iy), b = h(ix + 1, iy), c = h(ix, iy + 1), d = h(ix + 1, iy + 1); return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy; };
    const ce = px * 0.034, cf = px * 0.011, cs = px * 0.018;
    for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) {
      const a = A[i]; if (a < 0.03) { q[i * 4 + 3] = 0; continue; }
      // 2) borde mordido: el umbral cambia con dos ruidos (ondas grandes + dientecitos finos)
      const t = 0.5 + (vn(x / ce, y / ce) - 0.5) * 0.36 + (vn(x / cf, y / cf) - 0.5) * 0.24;
      let al = Math.min(1, Math.max(0, (a - t + 0.07) / 0.14));
      // 3) vetas secas: ruido estirado en el sentido del trazo (horizontal), más visibles hacia el borde
      const st = vn(x / (cs * 6), y / cs), core = Math.min(1, a * 1.25);
      al *= 1 - (1 - st) * 0.26 * (1.15 - core * 0.6);
      q[i * 4] = 20; q[i * 4 + 1] = 19; q[i * 4 + 2] = 24; q[i * 4 + 3] = al * 255;
    }
    k.putImageData(id, 0, 0);
  }
  function sign(o, text, side, top, IW, IH, bot, W, live, sv) {
    sv = ((sv | 0) % SIG_COUNT + SIG_COUNT) % SIG_COUNT;
    const bi = sv % SIG_BASE.length, sub = Math.floor(sv / SIG_BASE.length), V = SIG_BASE[bi], FONT = fam(V.f);
    let px = Math.round(bot * 0.58 * getSigSize() / 100 * SIG_FONTS[V.f][1]);
    o.save();
    o.font = `${px}px ${FONT}`;
    const maxW = IW * 0.9; let w = o.measureText(text).width;
    if (w > maxW) { px = Math.round(px * maxW / w); o.font = `${px}px ${FONT}`; w = o.measureText(text).width; }
    // abajo a la derecha, ligeramente inclinada; la línea base queda en el blanco y las letras altas suben a la foto
    const x = Math.max(side, W - side - w - IW * 0.06), y = Math.min(top + IH + bot * 0.26, top + IH + bot - px * 0.42);   // las letras grandes suben más a la foto, sin salirse del marco
    o.translate(x + w / 2, y); o.rotate(V.rot + (sub ? [0, 0.02, -0.02, 0.035, -0.03][sub] : 0)); o.translate(-w / 2, 0);
    const ink = live ? reuse("ink", Math.ceil(w + px * 2), Math.ceil(px * 2.4)) : mk(Math.ceil(w + px * 2), Math.ceil(px * 2.4)), k = ink.getContext("2d");
    k.font = `${px}px ${FONT}`; k.textBaseline = "alphabetic"; const bx = px, by = px * 1.55;
    // trazo de marcador: relleno + contorno grueso redondeado, y una segunda pasada corrida = tinta acumulada
    k.lineJoin = k.lineCap = "round"; k.fillStyle = k.strokeStyle = "#141318"; k.lineWidth = Math.max(1, px * 0.05);
    k.clearRect(0, 0, ink.width, ink.height);
    const J = (V.j || 0) + (sub ? 0.55 : 0);
    if (!J) { k.fillText(text, bx, by); k.strokeText(text, bx, by);
      k.globalAlpha = 0.35; k.fillText(text, bx + px * 0.012, by + px * 0.01); k.globalAlpha = 1; }
    else {
      // variante: letra por letra, cada una un poco distinta (altura, giro, línea base, presión);
      // la primera letra cambia más: v1 más larga y estirada hacia abajo, v2 más inclinada y ancha
      seed = 40 + bi * 17 + sub * 101; const chars = [...text]; let pre = ""; const stretchAt = Math.floor(rnd() * chars.length);
      for (let n = 0; n < chars.length; n++) {
        const ch = chars[n], cx = bx + k.measureText(pre).width; pre += ch; if (ch === " ") continue;
        const first = n === 0 && V.sy, j = (rnd() - 0.5) * J;
        // en las versiones 2–5 una letra al azar sale más larga (como cuando la mano se estira)
        const longer = sub && n === stretchAt ? 1.14 + rnd() * 0.14 : 1;
        const sy = (first ? V.sy * (sub ? 0.94 + rnd() * 0.14 : 1) : 1 + j * 0.16) * longer, sx = first ? V.sx : 1 + (rnd() - 0.5) * 0.1 * J;
        const rot = first ? V.fr : (rnd() - 0.5) * 0.16 * J, dy = first ? px * V.dy : (rnd() - 0.5) * px * 0.12 * J;
        k.save(); k.translate(cx, by + dy); k.rotate(rot); k.scale(sx, sy);
        k.lineWidth = Math.max(1, px * (0.042 + rnd() * 0.022));   // la presión del marcador cambia
        k.fillText(ch, 0, 0); k.strokeText(ch, 0, 0);
        k.globalAlpha = 0.3 + rnd() * 0.12; k.fillText(ch, px * 0.012, px * 0.01); k.globalAlpha = 1;
        k.restore();
      }
    }
    // textura: la punta deja huecos y bordes secos (se borran puntitos al azar)
    sharpie(k, ink.width, ink.height, px, sv);
    const iid = k.getImageData(0, 0, ink.width, ink.height), q = iid.data; seed = 11 + sv * 7;
    for (let i = 3; i < q.length; i += 4) if (q[i]) { const r = rnd(); q[i] = r < 0.05 ? q[i] * 0.35 : r < 0.25 ? q[i] * 0.82 : q[i]; }
    k.putImageData(iid, 0, 0);
    // la tinta se pega a la superficie: multiplicar sobre papel y foto (toma su textura), con un leve brillo
    o.globalCompositeOperation = "multiply"; o.globalAlpha = 0.93; o.drawImage(ink, -bx, -by);
    o.globalCompositeOperation = "screen"; o.globalAlpha = 0.07; o.drawImage(ink, -bx + px * 0.02, -by - px * 0.03);
    o.restore();
    if (!live) free(ink);
  }

  // ---------------- CELULAR 2008 ----------------
  const CR = curve([[0, .04], [.12, .07], [.45, .5], [.78, .93], [.86, 1], [1, 1]]);
  const CG = curve([[0, .05], [.12, .08], [.45, .52], [.78, .95], [.86, 1], [1, 1]]);
  const CB = curve([[0, .05], [.12, .07], [.45, .45], [.78, .86], [.86, .93], [1, .96]]);
  function cel2008(src, opts) {
    const live = opts && opts.live;
    // 1) 4:3 a 2 MP (1600×1200) — o la mitad para la vista en vivo
    const L = live ? (opts.size || 360) : 1600, landscape = src.width >= src.height;
    const W = landscape ? L : Math.round(L * 3 / 4), H = landscape ? Math.round(L * 3 / 4) : L;
    const k = Math.max(W / src.width, H / src.height);
    // sensor diminuto: primero se ve borroso…
    const soft = live ? reuse("csoft", W, H) : mk(W, H), sg = soft.getContext("2d", { willReadFrequently: true });
    sg.filter = `blur(${W / 1600 * 1.1}px)`;
    sg.drawImage(src, (W - src.width * k) / 2, (H - src.height * k) / 2, src.width * k, src.height * k); sg.filter = "none";
    const base = sg.getImageData(0, 0, W, H).data;
    // …y el procesador lo "arregla" con mucho enfoque (halos) — se calcula con un desenfoque fuerte
    const bl = live ? reuse("cbl", W, H) : mk(W, H), bg = bl.getContext("2d", { willReadFrequently: true });
    bg.filter = `blur(${W / 1600 * 2.4}px)`; bg.drawImage(soft, 0, 0); const blur = bg.getImageData(0, 0, W, H).data;
    const id = sg.createImageData(W, H), d = id.data;
    // ruido de color a manchas: rejilla gruesa interpolada (no grano fino)
    const GS = Math.max(3, Math.round(W / 220)), gw = Math.ceil(W / GS) + 2, gh = Math.ceil(H / GS) + 2;
    seed = live ? 1 + ((Math.random() * 2147483645) | 0) : 5; const nr = new Float32Array(gw * gh), nb = new Float32Array(gw * gh); for (let i = 0; i < nr.length; i++) { nr[i] = rnd() - .5; nb[i] = rnd() - .5; }
    const noiseAt = (arr, x, y) => { const fx = x / GS, fy = y / GS, x0 = fx | 0, y0 = fy | 0, u = fx - x0, v = fy - y0;
      return (arr[y0 * gw + x0] * (1 - u) + arr[y0 * gw + x0 + 1] * u) * (1 - v) + (arr[(y0 + 1) * gw + x0] * (1 - u) + arr[(y0 + 1) * gw + x0 + 1] * u) * v; };
    const cx = W / 2, cy = H / 2, md = Math.hypot(cx, cy);
    // modelo "suave" (un slider de 2006): menos saturado, casi neutro, negros lavados y menos enfoque
    const suave = opts && opts.model === "suave", sh = suave ? 0.7 : 1.15;
    for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i += 4) {
      let r = base[i] + sh * (base[i] - blur[i]), gg = base[i + 1] + sh * (base[i + 1] - blur[i + 1]), b = base[i + 2] + sh * (base[i + 2] - blur[i + 2]);
      r = CR[clamp(r) | 0]; gg = CG[clamp(gg) | 0]; b = CB[clamp(b) | 0];
      const l = 0.3 * r + 0.59 * gg + 0.11 * b;
      // balance automático corrido: amarillo‑verdoso de luz interior, rojos que se saturan de más
      if (suave) { r = 10 + 0.94 * (l + (r - l) * 0.72) + 1; gg = 10 + 0.94 * (l + (gg - l) * 0.74) + 2; b = 10 + 0.94 * (l + (b - l) * 0.8) - 1; }   // lavado, casi neutro
      else { r = l + (r - l) * 1.12 + 4; gg = l + (gg - l) * 0.95 + 5; b = l + (b - l) * 0.9 - 9; }
      // ruido sucio en las sombras (luminancia + manchas de color)
      const dark = Math.pow(1 - l / 255, 1.6), nl = (rnd() - 0.5) * 26 * dark;
      const ncr = noiseAt(nr, x, y) * 34 * dark, ncb = noiseAt(nb, x, y) * 34 * dark;
      // esquinas más oscuras y blandas del lente diminuto
      const dd = Math.hypot(x - cx, y - cy) / md, v = 1 - 0.22 * Math.pow(dd, 2);
      d[i] = clamp((r + nl + ncr) * v); d[i + 1] = clamp((gg + nl - (ncr + ncb) * 0.4) * v); d[i + 2] = clamp((b + nl + ncb) * v); d[i + 3] = 255;
    }
    // 2) color corrido: el color se promedia en bloques de 4×4 (JPEG de la época), la luz no
    const B = live ? 2 : 4;
    for (let by = 0; by < H; by += B) for (let bx = 0; bx < W; bx += B) {
      let sr = 0, sgc = 0, sb = 0, n = 0;
      for (let y = by; y < Math.min(H, by + B); y++) for (let x = bx; x < Math.min(W, bx + B); x++) { const i = (y * W + x) * 4; sr += d[i]; sgc += d[i + 1]; sb += d[i + 2]; n++; }
      const ar = sr / n, ag = sgc / n, ab = sb / n, al = 0.3 * ar + 0.59 * ag + 0.11 * ab;
      for (let y = by; y < Math.min(H, by + B); y++) for (let x = bx; x < Math.min(W, bx + B); x++) {
        const i = (y * W + x) * 4, l = 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2];
        d[i] = clamp(l + (ar - al)); d[i + 1] = clamp(l + (ag - al)); d[i + 2] = clamp(l + (ab - al)); }
    }
    sg.putImageData(id, 0, 0);
    const A = opts && opts.amount != null ? opts.amount : 1;
    if (A < 1) {   // intensidad del filtro: la foto sin filtro debajo, el filtro encima con transparencia
      const plain = mk(W, H), pg = plain.getContext("2d");
      pg.drawImage(src, (W - src.width * k) / 2, (H - src.height * k) / 2, src.width * k, src.height * k);
      pg.globalAlpha = A; pg.drawImage(soft, 0, 0); sg.clearRect(0, 0, W, H); sg.drawImage(plain, 0, 0); free(plain);
    }
    if (!live) free(bl);
    return soft;
  }

  // ---------------- VISIÓN NOCTURNA ----------------
  // Como un visor intensificador de luz: todo en verde fósforo, las sombras se levantan muchísimo (ganancia alta),
  // ruido de centelleo que se mueve, chispas sueltas, las luces "florecen", viñeta redonda del tubo y líneas finas.
  // Misma lógica que el celular 2008 pero en HD (1920×1440 la foto, 640×480 el video).
  function nocturna(src, opts) {
    const live = opts && opts.live, A = opts && opts.amount != null ? opts.amount : 1;
    const L = live ? (opts.size || 480) : 1920, landscape = src.width >= src.height;
    const W = landscape ? L : Math.round(L * 3 / 4), H = landscape ? Math.round(L * 3 / 4) : L;
    const k = Math.max(W / src.width, H / src.height);
    const c = live ? reuse("nv", W, H) : mk(W, H), g = c.getContext("2d", { willReadFrequently: true });
    g.filter = `blur(${W / 1920 * 0.9}px)`;
    g.drawImage(src, (W - src.width * k) / 2, (H - src.height * k) / 2, src.width * k, src.height * k); g.filter = "none";
    const id = g.getImageData(0, 0, W, H), d = id.data, st = (opts && opts.style) || "limpia";
    seed = live ? 1 + ((Math.random() * 2147483645) | 0) : 11;
    // luz infrarroja del visor (como un foco): ilumina el centro y el resto cae a negro
    const cx = W / 2, cy = H * 0.48, R = Math.min(W, H) * 0.5;
    for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i += 4) {
      const or = d[i], og = d[i + 1], ob = d[i + 2];
      const l = (0.3 * or + 0.59 * og + 0.11 * ob) / 255;
      // foco más abierto: menos viñeta, los bordes no caen a negro
      const dr = Math.hypot(x - cx, y - cy) / R, spot = 0.62 + 0.9 * Math.exp(-dr * dr * 1.3);
      // ganancia del tubo sobre lo iluminado; lo que no recibe luz se queda oscuro
      let v = Math.pow(Math.min(1, l * spot * 1.3), 0.8);
      v = 0.55 * v + 0.45 * v * v * (3 - 2 * v);   // contraste suave: negros oscuros sin aplastar la cara
      // verde menta de videocámara con NightShot: sombras gris verdoso, medios salvia y luces casi blancas
      let r = 255 * (0.46 * v + 0.48 * v * v), gg = 255 * Math.min(1, 1.06 * v - 0.08 * v * v), b = 255 * (0.4 * v + 0.48 * v * v);
      // hacia los bordes el verde se apaga: casi blanco y negro con un toque verde muy claro
      const tint = 0.18 + 0.82 * Math.exp(-dr * dr * 1.5), gray = 255 * v * 0.96;
      r = gray + (r - gray) * tint; gg = gray + (gg - gray) * tint + 6 * v * (1 - tint); b = gray + (b - gray) * tint;
      if (st === "ruido" || st === "vhs") { const n = (rnd() - 0.5) * (st === "ruido" ? 22 : 12) * (1.15 - v); r += n; gg += n; b += n; }
      d[i] = clamp(or + (r - or) * A); d[i + 1] = clamp(og + (gg - og) * A); d[i + 2] = clamp(ob + (b - ob) * A);
    }
    g.putImageData(id, 0, 0);
    // las luces florecen (bloom)
    const bl = live ? reuse("nvb", W >> 2, H >> 2) : mk(W >> 2, H >> 2), bg = bl.getContext("2d");
    bg.filter = `blur(${Math.max(1, W / 400)}px) brightness(1.2)`; bg.drawImage(c, 0, 0, bl.width, bl.height); bg.filter = "none";
    g.globalCompositeOperation = "screen"; g.globalAlpha = 0.22 * A; g.drawImage(bl, 0, 0, W, H); g.globalAlpha = 1; g.globalCompositeOperation = "source-over";
    if (!live) free(bl);
    if (st === "vhs") vhs(c, g, W, H, live, A);
    return c;
  }

  // VHS sutil: color corrido a la derecha, líneas de barrido suaves, bordes blandos en horizontal
  // y de vez en cuando una franja de tracking abajo
  function vhs(c, g, W, H, live, A) {
    const t = live ? reuse("vhs", W, H) : mk(W, H), tg = t.getContext("2d");
    tg.clearRect(0, 0, W, H); tg.drawImage(c, 0, 0);
    // suavizado horizontal (la cinta pierde detalle a lo ancho)
    g.globalAlpha = 0.35 * A; g.drawImage(t, -W * 0.0025, 0); g.drawImage(t, W * 0.0025, 0); g.globalAlpha = 1;
    // color corrido: un fantasma tenue desplazado
    g.globalCompositeOperation = "lighter"; g.globalAlpha = 0.07 * A; g.drawImage(t, W * 0.006, 0); g.globalAlpha = 1; g.globalCompositeOperation = "source-over";
    // líneas de barrido
    // líneas finas, tenues y muchas (una cada 2 px de la imagen final)
    g.fillStyle = `rgba(0,0,0,${0.055 * A})`; const lh = Math.max(1, Math.round(H / 720));
    for (let y = 0; y < H; y += lh * 2) g.fillRect(0, y, W, lh);
    // franja de tracking (ocasional en el video, siempre leve en la foto)
    if (!live || rnd() < 0.18) {
      const y0 = H * (0.82 + rnd() * 0.12), hh = H * 0.012;
      g.drawImage(t, 0, y0, W, hh, W * (0.01 + rnd() * 0.015), y0, W, hh);
      g.fillStyle = `rgba(255,255,255,${0.08 * A})`; g.fillRect(0, y0, W, hh * 0.35);
    }
    if (!live) free(t);
  }

  // ruido extra elegido por la persona (0–1): grano de luz, más visible en tonos medios y sombras
  function grain(c, amt) {
    const g = c.getContext("2d", { willReadFrequently: true }), id = g.getImageData(0, 0, c.width, c.height), d = id.data, a = 46 * amt; seed = 21;
    for (let i = 0; i < d.length; i += 4) { const l = 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2], n = (rnd() - 0.5) * a * (1.3 - l / 255); d[i] = clamp(d[i] + n); d[i + 1] = clamp(d[i + 1] + n); d[i + 2] = clamp(d[i + 2] + n); }
    g.putImageData(id, 0, 0);
  }
  function develop(canvas, key, opts) {
    if (key === "cel2008" || key === "nocturna") { const out = key === "cel2008" ? cel2008(canvas, opts) : nocturna(canvas, opts); if (opts && opts.noise) grain(out, opts.noise); return out; }
    return polaroid(canvas, opts);
  }
  // compresión JPEG de verdad (bloques), solo al guardar: dos pasadas a calidad baja
  async function finalize(canvas, key) {
    if (key !== "cel2008") return canvas;
    let c = canvas;
    for (const q of [0.45, 0.6]) {
      const b = await new Promise((r) => c.toBlob(r, "image/jpeg", q)), im = await createImageBitmap(b);
      const n = mk(im.width, im.height); n.getContext("2d").drawImage(im, 0, 0); im.close && im.close(); if (c !== canvas) free(c); c = n;
    }
    return c;
  }
  // carga la letra de firma (si hay internet); las fotos se vuelven a dibujar cuando esté lista
  const fontReady = (async () => {
    try {
      if (!document.querySelector("link[data-sigfont]")) { const l = document.createElement("link"); l.rel = "stylesheet"; l.dataset.sigfont = "1";
        l.href = "https://fonts.googleapis.com/css2?family=Homemade+Apple&family=La+Belle+Aurore&display=swap"; document.head.appendChild(l); }
      await Promise.all(Object.values(SIG_FONTS).map(([f]) => document.fonts.load(`60px ${f}`, "JayP")));
    } catch (e) {}
  })();
  window.VintageCams = { getStampOn, setStampOn, SIG_COUNT, CAMS, develop, finalize, getSig, setSig, fontReady, free, getSigSize, setSigSize };
})();
