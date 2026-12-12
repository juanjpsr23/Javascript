(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const PREVIEW_MAX = 1400, THUMB = 220, EXPORT_MAX = 8000;

  const state = { adj: {}, crop: null, glow: { on: false, amount: 80, mode: "normal", warmth: -25 }, radial: { on: false, mode: "echo", amount: 60, size: 40 }, fx2: {}, curve: null, img: null, preset: null, intensity: 1, lutCache: new Map(), previewBase: null };

  // ---------- Carga de LUT .cube ----------
  async function loadLUT(url) {
    if (state.lutCache.has(url)) return state.lutCache.get(url);
    const p = fetch(url).then((r) => {
      if (!r.ok) throw new Error("No se pudo cargar " + url);
      return r.text();
    }).then(parseCube);
    state.lutCache.set(url, p);
    return p;
  }
  function parseCube(text) {
    let size = 0, min = [0, 0, 0], max = [1, 1, 1];
    const data = [];
    for (const raw of text.split(/\r?\n/)) {
      const line = raw.trim();
      if (!line || line[0] === "#") continue;
      if (line.startsWith("LUT_3D_SIZE")) { size = parseInt(line.split(/\s+/)[1], 10); continue; }
      if (line.startsWith("DOMAIN_MIN")) { min = line.split(/\s+/).slice(1).map(Number); continue; }
      if (line.startsWith("DOMAIN_MAX")) { max = line.split(/\s+/).slice(1).map(Number); continue; }
      if (/^[A-Z_]/.test(line)) continue;
      const v = line.split(/\s+/).map(Number);
      if (v.length >= 3) data.push(v[0], v[1], v[2]);
    }
    if (!size || data.length !== size * size * size * 3) throw new Error("Archivo .cube inválido");
    return { size, data: new Float32Array(data), min, max };
  }
  function sampleLUT(lut, r, g, b, out) {
    const n = lut.size - 1, d = lut.data, s = lut.size;
    const fr = clamp01((r - lut.min[0]) / (lut.max[0] - lut.min[0])) * n;
    const fg = clamp01((g - lut.min[1]) / (lut.max[1] - lut.min[1])) * n;
    const fb = clamp01((b - lut.min[2]) / (lut.max[2] - lut.min[2])) * n;
    const r0 = Math.floor(fr), g0 = Math.floor(fg), b0 = Math.floor(fb);
    const r1 = Math.min(r0 + 1, n), g1 = Math.min(g0 + 1, n), b1 = Math.min(b0 + 1, n);
    const dr = fr - r0, dg = fg - g0, db = fb - b0;
    for (let c = 0; c < 3; c++) {
      const at = (ri, gi, bi) => d[(ri + gi * s + bi * s * s) * 3 + c];
      const c00 = at(r0, g0, b0) * (1 - dr) + at(r1, g0, b0) * dr;
      const c10 = at(r0, g1, b0) * (1 - dr) + at(r1, g1, b0) * dr;
      const c01 = at(r0, g0, b1) * (1 - dr) + at(r1, g0, b1) * dr;
      const c11 = at(r0, g1, b1) * (1 - dr) + at(r1, g1, b1) * dr;
      out[c] = (c00 * (1 - dg) + c10 * dg) * (1 - db) + (c01 * (1 - dg) + c11 * dg) * db;
    }
  }

  // ---------- Motor de ajustes ----------
  const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);

  async function applyPreset(imageData, preset, intensity) {
    if (!preset) return imageData;
    if (preset.lr && window.Lightroom) {
      Lightroom.process(imageData, preset.lr, intensity);
      if (preset.glow) Lightroom.glowLights(imageData, { amount: preset.glow * intensity });   // luces brillantes del preset
      return imageData;
    }
    const lut = preset.lut ? await loadLUT(preset.lut) : null;
    const p = Object.assign({ exposure: 0, contrast: 0, highlights: 0, shadows: 0, temperature: 0,
      tint: 0, saturation: 0, fade: 0, shadowTintAmount: 0, highlightTintAmount: 0, vignette: 0, grain: 0 }, preset);
    const st = (p.shadowTint || [128, 128, 128]).map((v) => v / 255);
    const ht = (p.highlightTint || [128, 128, 128]).map((v) => v / 255);
    const expo = Math.pow(2, p.exposure), con = 1 + p.contrast, sat = 1 + p.saturation;
    const { width: w, height: h, data } = imageData;
    const cx = w / 2, cy = h / 2, maxD = Math.sqrt(cx * cx + cy * cy);
    const grainAmt = p.grain * 0.12, k = intensity, tmp = [0, 0, 0];
    let seed = 1234567;
    const rand = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);

    for (let y = 0, i = 0; y < h; y++) {
      for (let x = 0; x < w; x++, i += 4) {
        const r0 = data[i] / 255, g0 = data[i + 1] / 255, b0 = data[i + 2] / 255;
        let r = r0 * expo, g = g0 * expo, b = b0 * expo;
        // balance de blancos
        r += p.temperature * 0.1; b -= p.temperature * 0.1;
        g -= p.tint * 0.08; r += p.tint * 0.03; b += p.tint * 0.03;
        // contraste
        r = (r - 0.5) * con + 0.5; g = (g - 0.5) * con + 0.5; b = (b - 0.5) * con + 0.5;
        // luces y sombras
        let l = clamp01(0.2126 * r + 0.7152 * g + 0.0722 * b);
        const sh = p.shadows * 0.35 * (1 - l) * (1 - l);
        const hi = p.highlights * 0.35 * l * l;
        r += sh + hi; g += sh + hi; b += sh + hi;
        // saturación
        l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        r = l + (r - l) * sat; g = l + (g - l) * sat; b = l + (b - l) * sat;
        // split toning
        const lw = clamp01(l), sw = (1 - lw) * (1 - lw) * p.shadowTintAmount, hw = lw * lw * p.highlightTintAmount;
        r += (st[0] - 0.5) * sw + (ht[0] - 0.5) * hw;
        g += (st[1] - 0.5) * sw + (ht[1] - 0.5) * hw;
        b += (st[2] - 0.5) * sw + (ht[2] - 0.5) * hw;
        // fade (negros mate)
        if (p.fade) { r = p.fade + r * (1 - p.fade); g = p.fade + g * (1 - p.fade); b = p.fade + b * (1 - p.fade); }
        r = clamp01(r); g = clamp01(g); b = clamp01(b);
        // LUT
        if (lut) { sampleLUT(lut, r, g, b, tmp); r = tmp[0]; g = tmp[1]; b = tmp[2]; }
        // viñeta
        if (p.vignette) {
          const dx = x - cx, dy = y - cy, dist = Math.sqrt(dx * dx + dy * dy) / maxD;
          const v = 1 - p.vignette * Math.pow(Math.max(0, dist - 0.35) / 0.65, 2) * 0.85;
          r *= v; g *= v; b *= v;
        }
        // grano
        if (grainAmt) { const n = (rand() - 0.5) * grainAmt; r += n; g += n; b += n; }
        // intensidad (mezcla con original)
        data[i]     = clamp01(r0 + (r - r0) * k) * 255;
        data[i + 1] = clamp01(g0 + (g - g0) * k) * 255;
        data[i + 2] = clamp01(b0 + (b - b0) * k) * 255;
      }
    }
    return imageData;
  }

  // ---------- Utilidades de canvas ----------
  function drawScaled(img, maxSide, canvas = document.createElement("canvas"), crop = null) {
    const c = crop || { x: 0, y: 0, w: 1, h: 1 };
    const sx = c.x * W(img), sy = c.y * H(img), sw = c.w * W(img), sh = c.h * H(img);
    const s = Math.min(1, maxSide / Math.max(sw, sh));
    canvas.width = Math.max(1, Math.round(sw * s));
    canvas.height = Math.max(1, Math.round(sh * s));
    canvas.getContext("2d").drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
    return canvas;
  }
  function drawSquare(img, size, canvas) {
    const side = Math.min(W(img), H(img));
    canvas.width = canvas.height = size;
    canvas.getContext("2d").drawImage(img, (W(img) - side) / 2, (H(img) - side) / 2, side, side, 0, 0, size, size);
    return canvas;
  }
  async function renderInto(canvas, preset, intensity, withFx = false) {
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    const id = ctx.getImageData(0, 0, canvas.width, canvas.height);
    // las estrellas van DEBAJO de todo: se pintan sobre la foto original y después entran preset/LUT, ajustes, grano y texturas
    if (withFx && window.MoreFx && MoreFx.stars) MoreFx.stars(id, state.fx2);
    await applyPreset(id, preset, intensity);
    if (withFx && window.Lightroom) { const lr = adjToLR(); if (lr) Lightroom.adjust(id, lr); }
    if (withFx && state.glow.on && window.Lightroom) Lightroom.glowLights(id, { amount: state.glow.amount, mode: state.glow.mode || "normal", warmth: state.glow.tint ? (state.glow.warmth ?? -25) : -25 });
    const rb = state.radial;
    if (withFx && rb.on && window.Lightroom) {
      Lightroom.radialBlur(id, {
        EdgeBlurAmount: rb.amount, EdgeBlurSpin: rb.mode === "zoom" ? 0 : 100,
        EdgeBlurSteps: rb.mode === "echo" ? 12 : 0,
        EdgeBlurSize: rb.size, EdgeBlurFeather: rb.mode === "echo" ? 45 : 60, EdgeBlurCenterY: 0,
      });
    }
    if (withFx && window.MoreFx) MoreFx.apply(id, state.fx2);
    if (withFx && window.MoreFx) await MoreFx.applyTextures(id, state.fx2);
    ctx.putImageData(id, 0, 0);
  }
  const nextFrame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  const setStatus = (t) => ($("status").textContent = t);

  // ---------- UI ----------
  const fileInput = $("fileInput"), dz = $("dropzone");
  const W = (img) => img.naturalWidth || img.width, H = (img) => img.naturalHeight || img.height;
  const fill = (input) => {   // relleno verde de los sliders (desde el centro si hay negativos)
    const min = +input.min || 0, max = input.max === "" ? 100 : +input.max;
    const pos = (v) => ((v - min) / (max - min)) * 100;
    const p = pos(+input.value), z = min < 0 ? pos(0) : 0;
    input.style.setProperty("--a", Math.min(p, z) + "%");
    input.style.setProperty("--p", Math.max(p, z) + "%");
  };
  document.addEventListener("input", (e) => { if (e.target.type === "range") fill(e.target); });
  window.fillSlider = fill;
  // Barras del editor: SOLO se mueven arrastrando la perilla. Tocar o deslizar en cualquier otra parte
  // (también encima de la barra) desplaza el panel hacia arriba/abajo. Doble toque = valor inicial.
  // Las barras tienen pointer-events:none (CSS); este control decide qué hacer con cada toque.
  (() => {
    const THUMB = 22, GRAB = 30;               // tamaño de la perilla y zona para agarrarla (px)
    const ranges = () => document.querySelectorAll("#editor input[type=range]");
    const lim = (r) => [+r.min || 0, r.max === "" ? 100 : +r.max, +r.step || 1];
    const thumbX = (r) => { const b = r.getBoundingClientRect(), [min, max] = lim(r);
      return b.left + THUMB / 2 + ((+r.value - min) / (max - min)) * (b.width - THUMB); };
    const rangeAt = (x, y) => [...ranges()].find((r) => { if (!r.offsetParent) return false;
      const b = r.getBoundingClientRect(); return y >= b.top - 8 && y <= b.bottom + 8 && x >= b.left - 6 && x <= b.right + 6; });
    let drag = null, lastTap = { r: null, t: 0 };
    document.addEventListener("pointerdown", (e) => {
      if (!e.target.closest || !e.target.closest("#editor")) return;
      const r = rangeAt(e.clientX, e.clientY); if (!r) return;
      const now = Date.now();
      if (lastTap.r === r && now - lastTap.t < 320) {          // doble toque: volver al valor inicial
        lastTap = { r: null, t: 0 }; e.preventDefault();
        if (r._reset) r._reset(); else { r.value = r.defaultValue; r.dispatchEvent(new Event("input", { bubbles: true })); r.dispatchEvent(new Event("change", { bubbles: true })); }
        return;
      }
      lastTap = { r, t: now };
      const off = e.clientX - thumbX(r);
      if (Math.abs(off) > GRAB) return;                         // no es la perilla: se deja deslizar el panel
      drag = { r, off, id: e.pointerId, x0: e.clientX, moved: false };
    }, true);
    document.addEventListener("pointermove", (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      if (!drag.moved && Math.abs(e.clientX - drag.x0) < 3) return;
      drag.moved = true; document.body.classList.add("adjusting");
      const r = drag.r, b = r.getBoundingClientRect(), [min, max, step] = lim(r);
      const f = Math.max(0, Math.min(1, (e.clientX - drag.off - b.left - THUMB / 2) / (b.width - THUMB)));
      const v = Math.round((min + f * (max - min)) / step) * step;
      if (+r.value !== v) { r.value = v; r.dispatchEvent(new Event("input", { bubbles: true })); }
    }, true);
    // mientras se arrastra la perilla, el panel no se desplaza
    document.addEventListener("touchmove", (e) => { if (drag) e.preventDefault(); }, { capture: true, passive: false });
    const end = (e) => {
      if (!drag || (e.pointerId !== undefined && e.pointerId !== drag.id)) return;
      if (drag.moved) drag.r.dispatchEvent(new Event("change", { bubbles: true }));
      drag = null; document.body.classList.remove("adjusting");
    };
    ["pointerup", "pointercancel"].forEach((t) => document.addEventListener(t, end, true));
    window.addEventListener("blur", () => { drag = null; document.body.classList.remove("adjusting"); });
  })();

  $("pickBtn").onclick = (e) => { e.stopPropagation(); fileInput.click(); };

  dz.ondragover = (e) => { e.preventDefault(); dz.classList.add("over"); };
  dz.ondragleave = () => dz.classList.remove("over");
  dz.ondrop = (e) => { e.preventDefault(); dz.classList.remove("over"); if (e.dataTransfer.files[0]) loadFile(e.dataTransfer.files[0]); };
  fileInput.onchange = () => fileInput.files.length && openFromRoll([...fileInput.files], 0);
  $("newBtn").onclick = () => { reportEdited(); $("editor").hidden = true; dz.hidden = false;
    const c = $("editedCanvas"), t = document.createElement("canvas"), k = 160 / Math.max(c.width, c.height); t.width = c.width * k; t.height = c.height * k; t.getContext("2d").drawImage(c, 0, 0, t.width, t.height);
    window.onLeaveEditor && window.onLeaveEditor(t.toDataURL("image/jpeg", 0.8), state.fileName); };

  async function loadFile(file) {
    state.fileName = file.name.replace(/\.[^.]+$/, "");
    if (window.RawLoader && RawLoader.isRaw(file)) {
      if (!$("editor").hidden) setStatus("Abriendo RAW…");
      dz.classList.add("busy"); showLoading(true);
      try {
        const { canvas, full } = await RawLoader.load(file, (t) => { dz.querySelector(".dz-msg").textContent = t; setStatus(t); });
        state.img = canvas;
        await startEditor();
        flash(full ? `RAW revelado (${canvas.width}×${canvas.height})` : "RAW abierto con la vista previa de la cámara");
      } catch (err) {
        alert("No se pudo abrir el archivo RAW: " + err.message);
      } finally { dz.classList.remove("busy"); showLoading(false); }
      return;
    }
    const okType = /^image\/(jpeg|png)$/.test(file.type) || /\.(jpe?g|png)$/i.test(file.name);
    if (!okType) return alert("Solo se pueden abrir fotos JPG, PNG o RAW.");
    const img = new Image();
    await new Promise((res) => {
      img.onload = async () => { state.img = img; await startEditor(); res(); };
      img.onerror = () => { alert("No se pudo abrir la imagen."); res(); };
      img.src = URL.createObjectURL(file);
    });
  }
  function showLoading(on) { dz.querySelector(".dz-msg").textContent = on ? "Abriendo archivo…" : ""; }
  let flashT;
  function flash(t) { setStatus(t); clearTimeout(flashT); flashT = setTimeout(() => setStatus(""), 2500); }

  async function startEditor() {
    dz.hidden = true; $("editor").hidden = false;
    state.crop = null; closeCrop(); if (window.resetZoom) window.resetZoom();
    state.previewBase = drawScaled(state.img, PREVIEW_MAX, $("originalCanvas"));
    state.preset = null;   // empieza sin preset: el usuario elige
    history.length = 0; $("undoBtn").disabled = true;
    buildPresetList();
    setTimeout(() => $("hint").classList.add("gone"), 3500);
    await updatePreview();
  }

  // ---- Dock: altura disponible para la foto ----
  const dock = $("dock");
  new ResizeObserver(() => document.documentElement.style.setProperty("--dock", dock.offsetHeight + "px")).observe(dock);
  new ResizeObserver(() => document.documentElement.style.setProperty("--tools", $("tools").offsetHeight + "px")).observe($("tools"));

  // ---- Herramientas ----
  let tool = "presets";
  // ---- Panel deslizable: arrastrar la rayita hacia abajo lo esconde para ver bien la foto ----
  const gz = $("grabZone"); let gy = null, gmoved = false;
  const setMin = (on) => { document.body.classList.toggle("sheet-min", on); };
  gz.addEventListener("pointerdown", (e) => { gy = e.clientY; gmoved = false; gz.setPointerCapture(e.pointerId); });
  gz.addEventListener("pointermove", (e) => { if (gy === null) return; const d = e.clientY - gy;
    if (Math.abs(d) > 8) gmoved = true;
    if (!document.body.classList.contains("sheet-min") && d > 0) $("dock").style.transform = `translateY(${Math.min(d, 200)}px)`; });
  gz.addEventListener("pointerup", (e) => { if (gy === null) return; const d = e.clientY - gy; gy = null; $("dock").style.transform = "";
    const min = document.body.classList.contains("sheet-min");
    if (!gmoved) setMin(!min); else if (d > 40) setMin(true); else if (d < -30) setMin(false); });
  gz.addEventListener("pointercancel", () => { gy = null; $("dock").style.transform = ""; });
  function openTool(name) {
    setMin(false);
    if (tool === "recortar" && name !== "recortar") closeCrop();
    if (document.body.classList.contains("curving")) { document.body.classList.remove("curving"); $("curveBox").hidden = true; }
    tool = name;
    document.querySelectorAll(".tool").forEach((b) => b.classList.toggle("active", b.dataset.tool === name));
    document.querySelectorAll(".pane").forEach((p) => (p.hidden = p.dataset.pane !== name));
    if (name === "recortar") openCrop();
  }
  document.querySelectorAll(".tool").forEach((b) => (b.onclick = () => openTool(b.dataset.tool)));

  // ---- Presets ----
  function buildPresetList() {
    const cats = [...new Set(window.PRESETS.map((p) => p.category).filter(Boolean))];
    const tabs = $("catTabs"); tabs.innerHTML = ""; tabs.hidden = !cats.length;
    let current = "Todos";
    ["Todos", ...cats].forEach((c) => {
      const t = document.createElement("button"); t.type = "button"; t.className = "tab" + (c === current ? " active" : ""); t.textContent = c;
      t.onclick = () => { current = c; tabs.querySelectorAll(".tab").forEach((x) => x.classList.toggle("active", x === t));
        list.querySelectorAll(".preset").forEach((b) => (b.hidden = c !== "Todos" && b.dataset.cat !== c)); };
      tabs.appendChild(t);
    });
    const list = $("presetList"); list.innerHTML = "";
    [null, ...window.PRESETS].forEach((preset) => {
      const btn = document.createElement("button");
      btn.type = "button"; btn.dataset.cat = (preset && preset.category) || "";
      btn.className = "preset" + (preset === state.preset ? " active" : "");
      const c = document.createElement("canvas");
      const label = document.createElement("span"); label.textContent = preset ? preset.name : "Original";
      btn.append(c, label);
      btn.onclick = () => {
        if (preset && preset.look) { remember(); applyLook(preset.look); list.querySelectorAll(".preset").forEach((b) => b.classList.toggle("active", b === btn)); syncControls(); updatePreview(); return; }
        if (state.preset === preset) return;
        remember(); state.preset = preset;
        list.querySelectorAll(".preset").forEach((b) => b.classList.toggle("active", b === btn));
        updatePreview();
      };
      list.appendChild(btn);
      drawSquare(state.img, THUMB, c);
      const rp = preset && preset.look ? window.PRESETS.find((x) => x.id === preset.look.p) : preset;
      if (rp) renderInto(c, rp, preset.look ? preset.look.i ?? 1 : 1).catch((err) => { label.textContent += " ⚠"; console.error(err); });
    });
    // Mis presets (guardados en este teléfono)
    const mine = myPresets();
    if (mine.length && !tabs.querySelector('[data-mine]')) {
      const t = document.createElement("button"); t.type = "button"; t.className = "tab"; t.textContent = "Mis presets"; t.dataset.mine = "1"; tabs.hidden = false;
      t.onclick = () => { tabs.querySelectorAll(".tab").forEach((x) => x.classList.toggle("active", x === t)); list.querySelectorAll(".preset").forEach((b) => (b.hidden = b.dataset.cat !== "Mis presets")); };
      tabs.insertBefore(t, tabs.children[1] || null);
    }
    mine.forEach((mp) => {
      const btn = document.createElement("button"); btn.type = "button"; btn.dataset.cat = "Mis presets"; btn.className = "preset mine";
      const c = document.createElement("canvas"), label = document.createElement("span"); label.textContent = "★ " + mp.name; btn.append(c, label);
      btn.onclick = async () => { remember(); applyLook(mp.look); list.querySelectorAll(".preset").forEach((b) => b.classList.toggle("active", b === btn)); syncControls(); await updatePreview(); };
      let pt; btn.oncontextmenu = (e) => { e.preventDefault(); if (confirm(`¿Borrar el preset "${mp.name}"?`)) { localStorage.setItem(MY_KEY, JSON.stringify(myPresets().filter((x) => x.id !== mp.id))); buildPresetList(); } };
      list.appendChild(btn); drawSquare(state.img, THUMB, c);
      const base = window.PRESETS.find((p) => p.id === mp.look.p); if (base) renderInto(c, base, mp.look.i ?? 1).catch(() => {});
    });
  }

  let renderToken = 0;
  async function updatePreview() {
    const token = ++renderToken;
    await nextFrame();
    if (token !== renderToken) return;
    const out = $("editedCanvas"), base = state.previewBase;
    out.width = base.width; out.height = base.height;
    out.getContext("2d").drawImage(base, 0, 0);
    try {
      await renderInto(out, state.preset, state.intensity, true);
      // fondo fijo: la foto sin editar, no cambia al ajustar
      if (token === renderToken && state._bgBase !== base) {
        state._bgBase = base;
        const sm = document.createElement("canvas"); sm.width = 64; sm.height = Math.round(64 * base.height / base.width);
        sm.getContext("2d").drawImage(base, 0, 0, sm.width, sm.height);
        $("backdrop").style.backgroundImage = `url(${sm.toDataURL("image/jpeg", 0.7)})`;
      }
    } catch (err) { setStatus("Error: " + err.message); }
  }

  // ---- Deshacer ----
  const history = [];
  const snapshot = () => JSON.stringify({ p: state.preset && state.preset.id, i: state.intensity, a: state.adj, g: state.glow, r: state.radial, c: state.crop, x: state.fx2, k: state.curve });
  let lastSnap = null, snapT;
  function remember() {        // guarda el estado ANTES de un cambio (agrupa cambios seguidos)
    const s = snapshot();
    if (snapT) return;
    if (s !== lastSnap) { history.push(s); if (history.length > 50) history.shift(); }
    lastSnap = s; $("undoBtn").disabled = false;
    snapT = setTimeout(() => (snapT = null), 600);
  }
  $("undoBtn").onclick = async () => {
    const s = history.pop(); if (!s) return;
    const o = JSON.parse(s);
    applyLook(o);
    const cropChanged = JSON.stringify(state.crop) !== JSON.stringify(o.c);
    state.crop = o.c; lastSnap = null;
    $("undoBtn").disabled = !history.length;
    syncControls();
    if (cropChanged) state.previewBase = drawScaled(state.img, PREVIEW_MAX, $("originalCanvas"), state.crop);
    await updatePreview();
  };

  // aplica un "look" (preset + ajustes + efectos) guardado como objeto
  function applyLook(o) {
    state.preset = window.PRESETS.find((p) => p.id === o.p) || null;
    state.intensity = o.i ?? 1; state.adj = JSON.parse(JSON.stringify(o.a || {}));
    state.glow = JSON.parse(JSON.stringify(o.g || { on: false, amount: 80, mode: "normal", warmth: -25 }));
    state.radial = JSON.parse(JSON.stringify(o.r || { on: false, mode: "echo", amount: 60, size: 40 }));
    state.fx2 = JSON.parse(JSON.stringify(o.x || {})); state.curve = o.k ? JSON.parse(JSON.stringify(o.k)) : null;
  }
  const lookNow = () => { const o = JSON.parse(snapshot()); delete o.c; if (o.x && o.x.stars) delete o.x.stars.ex; return o; };

  // ---- Carrete: pasar a la foto anterior/siguiente deslizando, cada foto guarda su edición ----
  let roll = [], rollIdx = -1; const rollEdits = new Map();
  // avisa al inicio si la foto actual tiene edición (para la pestaña Editadas)
  function reportEdited() {
    const f = roll[rollIdx]; if (!f) return;
    const lk = JSON.parse(snapshot()); rollEdits.set(f, { look: lk });
    const edited = lk.p || lk.c || lk.k || Object.values(lk.a || {}).some((v) => v) || Object.values(lk.x || {}).some((v) => v && v.on) || (lk.g && lk.g.on) || (lk.r && lk.r.on);
    if (!edited || !window.onPhotoEdited) return;
    const c = $("editedCanvas"), t = document.createElement("canvas"), k = 300 / Math.max(c.width, c.height); t.width = c.width * k; t.height = c.height * k; t.getContext("2d").drawImage(c, 0, 0, t.width, t.height);
    window.onPhotoEdited(f, t.toDataURL("image/jpeg", 0.8));
  }
  async function openFromRoll(list, i) {
    if (rollIdx >= 0 && roll[rollIdx] && !$("editor").hidden) reportEdited();
    roll = list; rollIdx = i;
    await loadFile(list[i]);
    const saved = rollEdits.get(list[i]);
    if (!saved) { applyLook({}); syncControls(); await updatePreview(); }
    if (saved) { applyLook(saved.look); state.crop = saved.look.c || null; if (state.crop) state.previewBase = drawScaled(state.img, PREVIEW_MAX, $("originalCanvas"), state.crop); syncControls(); buildPresetList(); await updatePreview(); }
    $("rollPos").textContent = list.length > 1 ? `${i + 1} / ${list.length}` : "";
  }
  async function rollStep(d) {
    const j = rollIdx + d; if (!roll.length || j < 0 || j >= roll.length) { flash(roll.length > 1 ? (d > 0 ? "Es la última foto" : "Es la primera foto") : "Abre varias fotos desde Galería para pasar entre ellas"); return; }
    frame.classList.add(d > 0 ? "slide-l" : "slide-r"); await new Promise((r) => setTimeout(r, 160)); frame.classList.remove("slide-l", "slide-r");
    await openFromRoll(roll, j);
  }

  // ---- Copiar / pegar ajustes y guardar preset propio ----
  let clip = null;
  const MY_KEY = "jayp-my-presets";
  const myPresets = () => { try { return JSON.parse(localStorage.getItem(MY_KEY) || "[]"); } catch (e) { return []; } };
  function lookMenu(open) {
    const m = $("lookMenu"); m.hidden = !open; if (!open) return;
    $("lmPaste").disabled = !clip;
    $("lmPublish").hidden = !(window.canPublishPresets && window.canPublishPresets());
  }
  $("lookBtn").onclick = (e) => { e.stopPropagation(); lookMenu($("lookMenu").hidden); };
  document.addEventListener("click", (e) => { if (!$("lookMenu").hidden && !$("lookMenu").contains(e.target)) lookMenu(false); });
  $("lmCopy").onclick = () => { clip = lookNow(); lookMenu(false); flash("Ajustes copiados: abre otra foto y toca Pegar"); };
  $("lmPaste").onclick = async () => { if (!clip) return; remember(); applyLook(clip); lookMenu(false); syncControls(); buildPresetList(); await updatePreview(); flash("Ajustes pegados"); };
  $("lmPublish").onclick = async () => {
    lookMenu(false);
    if (!window.publishPresetToApp) return;
    const name = (prompt("Nombre del preset para todos los usuarios:", "") || "").trim(); if (!name) return;
    const category = (prompt("Categoría (opcional):", "") || "").trim();
    try { flash("Publicando en la app…"); await window.publishPresetToApp({ id: "app_" + Date.now(), name, ...(category ? { category } : {}), look: lookNow() });
      buildPresetList(); flash(`"${name}" publicado: todos lo verán en 1–2 minutos`); }
    catch (e) { alert("No se pudo publicar: " + e.message); }
  };
  $("lmSave").onclick = () => {
    lookMenu(false);
    const name = (prompt("Nombre de tu preset:", "Mi preset " + (myPresets().length + 1)) || "").trim(); if (!name) return;
    const list = myPresets(); list.push({ id: "my_" + Date.now(), name, look: lookNow() });
    localStorage.setItem(MY_KEY, JSON.stringify(list)); buildPresetList(); flash(`Preset "${name}" guardado en Mis presets`);
  };

  // ---- Ver original (mantener presionado) ----
  const frame = $("frame");
  const showOrig = (on) => frame.classList.toggle("show-original", on);
  const hb = $("holdBtn");
  hb.addEventListener("pointerdown", (e) => { e.preventDefault(); showOrig(true); });
  ["pointerup", "pointerleave", "pointercancel"].forEach((ev) => hb.addEventListener(ev, () => showOrig(false)));
  hb.addEventListener("contextmenu", (e) => e.preventDefault());
  frame.addEventListener("contextmenu", (e) => e.preventDefault());

  // ---- Zoom: pellizcar, arrastrar y doble toque. Mantener presionado = original ----
  const zoom = { s: 1, x: 0, y: 0 };
  const pts = new Map();
  let pinch = null, pan = null, holdT = null, lastTap = 0, moved = false, dragOn = null;
  const applyZoom = () => {
    const r = frame.getBoundingClientRect(), w = r.width / zoom.s, h = r.height / zoom.s;
    const mx = (w * (zoom.s - 1)) / 2, my = (h * (zoom.s - 1)) / 2;
    zoom.x = Math.max(-mx, Math.min(mx, zoom.x)); zoom.y = Math.max(-my, Math.min(my, zoom.y));
    frame.style.transform = zoom.s > 1.001 ? `translate(${zoom.x}px,${zoom.y}px) scale(${zoom.s})` : "";
  };
  window.resetZoom = () => { zoom.s = 1; zoom.x = zoom.y = 0; applyZoom(); };
  const dist = () => { const [a, b] = [...pts.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  frame.addEventListener("pointerdown", (e) => {
    e.preventDefault(); frame.setPointerCapture(e.pointerId);
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    clearTimeout(holdT); showOrig(false);
    if (pts.size === 2) { pinch = { d: dist(), s: zoom.s }; pan = null; moved = true; return; }
    moved = false; pan = { x: e.clientX, y: e.clientY, zx: zoom.x, zy: zoom.y };
    if (window.photoDrag && pts.size === 1) { const r = $("editedCanvas").getBoundingClientRect(); dragOn = { x: e.clientX };
      window.photoDrag.start((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height, e.clientX - frame.getBoundingClientRect().left, e.clientY - frame.getBoundingClientRect().top); return; }
    if (!window.photoTap) holdT = setTimeout(() => { if (!moved && pts.size === 1) showOrig(true); }, 350);
  });
  frame.addEventListener("pointermove", (e) => {
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (dragOn && pts.size === 1) { moved = true; window.photoDrag && window.photoDrag.move(e.clientX - dragOn.x); return; }
    if (pinch && pts.size === 2) { zoom.s = Math.max(1, Math.min(6, pinch.s * dist() / pinch.d)); applyZoom(); return; }
    if (pan) {
      const dx = e.clientX - pan.x, dy = e.clientY - pan.y;
      if (Math.abs(dx) + Math.abs(dy) > 6) { moved = true; clearTimeout(holdT); showOrig(false); }
      if (zoom.s > 1) { zoom.x = pan.zx + dx; zoom.y = pan.zy + dy; applyZoom(); }
    }
  });
  const up = (e) => {
    pts.delete(e.pointerId); clearTimeout(holdT); showOrig(false);
    if (dragOn) { dragOn = null; pan = null; window.photoDrag && window.photoDrag.end(); return; }
    if (pts.size === 0 && pan && moved && zoom.s <= 1.001 && !window.photoTap && e.type === "pointerup") {
      const dx = e.clientX - pan.x, dy = e.clientY - pan.y; pan = null;
      if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) { rollStep(dx < 0 ? 1 : -1); return; }
    }
    if (pts.size < 2) pinch = null;
    if (pts.size === 1) { const p = [...pts.values()][0]; pan = { x: p.x, y: p.y, zx: zoom.x, zy: zoom.y }; return; }
    if (pts.size === 0 && !moved && e.type === "pointerup" && window.photoTap) {   // modo "tocar la foto" (p. ej. quitar estrellas)
      const r = $("editedCanvas").getBoundingClientRect();
      window.photoTap((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height); pan = null; return;
    }
    if (pts.size === 0 && !moved && e.type === "pointerup") {
      const now = Date.now();
      if (now - lastTap < 300) { if (zoom.s > 1) window.resetZoom(); else { zoom.s = 2.5; applyZoom(); } lastTap = 0; }
      else lastTap = now;
    }
    if (pts.size === 0) pan = null;
  };
  ["pointerup", "pointercancel"].forEach((ev) => frame.addEventListener(ev, up));
  frame.addEventListener("wheel", (e) => { e.preventDefault(); zoom.s = Math.max(1, Math.min(6, zoom.s * (e.deltaY < 0 ? 1.15 : 1 / 1.15))); applyZoom(); }, { passive: false });

  // ---- Intensidad ----
  let intensityTimer;
  $("intensity").oninput = (e) => {
    remember();
    state.intensity = e.target.value / 100; fill(e.target);
    $("intensityOut").textContent = e.target.value;
    clearTimeout(intensityTimer); intensityTimer = setTimeout(updatePreview, 120);
  };

  // ---- Ajustes básicos (encima del preset) ----
  const ADJ = [
    ["Luz", [["exposure", "Exposición", "☀", -5, 5, 0.05], ["contrast", "Contraste", "◑", -100, 100, 1],
      ["highlights", "Luces", "◔", -100, 100, 1], ["shadows", "Sombras", "◕", -100, 100, 1],
      ["whites", "Blancos", "○", -100, 100, 1], ["blacks", "Negros", "●", -100, 100, 1]]],
    ["Color", [["temp", "Temperatura", "🌡︎", -100, 100, 1], ["tint", "Matiz", "◐", -100, 100, 1],
      ["vibrance", "Intensidad", "◍", -100, 100, 1], ["saturation", "Saturación", "◉", -100, 100, 1], ["bw", "Blanco y negro", "◑", 0, 100, 1]]],
    ["Efectos", [["texture", "Textura", "▦", -100, 100, 1], ["clarity", "Claridad", "◇", -100, 100, 1],
      ["grain", "Grano", "⁘", 0, 100, 1], ["vignette", "Viñeta", "◎", -100, 100, 1]]],
    ["HSL", []],
    ["Gradación", []],
    ["Curva", [["curve", "Curva", "∿", 0, 1, 1]]],
  ];
  const HSL_BANDS = [["Rojo", "#e5383b"], ["Naranja", "#f28c28"], ["Amarillo", "#f2d024"], ["Verde", "#3fbf4a"], ["Aguamarina", "#2ec4c4"], ["Azul", "#3a5bd9"], ["Morado", "#8e44d9"], ["Magenta", "#d93ab5"]];
  let hslBand = 0, cgZone = "s", hslPick = false, hslPickMode = "s";
  const HSL_CENTERS = [29, 53, 110, 143, -165, -96, -66, -32].map((d) => d * Math.PI / 180);
  // banda(s) de un color sRGB 0–255: [banda, vecina, peso de la vecina] (mismo reparto que el motor)
  function hslBandsOf(R, G, B) {
    const lin = [R, G, B].map((c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
    const l = Math.cbrt(0.4122214708 * lin[0] + 0.5363325363 * lin[1] + 0.0514459929 * lin[2]), m = Math.cbrt(0.2119034982 * lin[0] + 0.6806995451 * lin[1] + 0.1073969566 * lin[2]), q = Math.cbrt(0.0883024619 * lin[0] + 0.2817188376 * lin[1] + 0.6299787005 * lin[2]);
    const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * q, b = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * q, hue = Math.atan2(b, a);
    for (let j = 0; j < 8; j++) { let span = HSL_CENTERS[(j + 1) % 8] - HSL_CENTERS[j]; if (span <= 0) span += 2 * Math.PI; let d = hue - HSL_CENTERS[j]; while (d < 0) d += 2 * Math.PI;
      if (d < span) return [j, (j + 1) % 8, 0.5 - 0.5 * Math.cos(Math.PI * d / span), Math.hypot(a, b)]; }
    return [0, 1, 0, 0];
  }
  // cuentagotas / ajuste señalando: tocar la foto y deslizar a la derecha (+) o a la izquierda (−)
  function setHslPick(on) {
    hslPick = on; document.body.classList.toggle("hsl-picking", on);
    let st = null, mark = $("hslMark");
    if (!mark) { mark = document.createElement("div"); mark.id = "hslMark"; mark.className = "hsl-mark"; frame.appendChild(mark); }
    mark.hidden = true;
    window.photoDrag = on ? {
      start(nx, ny, fx, fy) {
        const c = $("editedCanvas"), x = Math.min(c.width - 1, Math.max(0, nx * c.width | 0)), y = Math.min(c.height - 1, Math.max(0, ny * c.height | 0));
        const px = c.getContext("2d").getImageData(x, y, 1, 1).data, [j, k, sw] = hslBandsOf(px[0], px[1], px[2]);
        hslBand = sw > 0.5 ? k : j; const key = "hsl_" + hslPickMode;
        st = { j, k, sw, a: state.adj[key + j] || 0, b: state.adj[key + k] || 0, key }; remember();
        mark.style.left = fx + "px"; mark.style.top = fy + "px"; mark.style.background = `rgb(${px[0]},${px[1]},${px[2]})`; mark.hidden = false;
        renderAdj();
      },
      move(dx) {
        if (!st) return; const d = dx / 2.2, cl = (v) => Math.round(Math.max(-100, Math.min(100, v)));
        state.adj[st.key + st.j] = cl(st.a + d * (1 - st.sw)); state.adj[st.key + st.k] = cl(st.b + d * st.sw);
        const inp = $("adjList").querySelectorAll("input[type=range]")[{ h: 0, s: 1, l: 2 }[hslPickMode]];
        if (inp) { inp.value = state.adj[st.key + hslBand] || 0; inp.dispatchEvent(new Event("sync")); fill(inp); const out = inp.parentElement.querySelector("b"); if (out) out.textContent = inp.value; }
        clearTimeout(adjT); adjT = setTimeout(updatePreview, 90);
      },
      end() { st = null; mark.hidden = true; renderAdj(); },
    } : null;
  }
  // ajustes del usuario → parámetros para Lightroom.adjust (fórmulas estilo LightCraft)
  function adjToLR() {
    const a = state.adj;
    const cv = state.curve && window.Curves ? Curves.toLR(state.curve) : null;
    if (!Object.values(a).some((x) => x) && !cv) return null;
    return { ...(cv || {}), ...a };
  }
  let adjGroup = 0, adjKey = "exposure";
  const ruler = $("adjRuler");
  const adjDef = () => ADJ.flatMap((g) => g[1]).find((d) => d[0] === adjKey);
  const fmt = (x, step) => (x > 0 ? "+" : "") + (step < 1 ? x.toFixed(2) : Math.round(x));
  // Ajustes al estilo de lista: categorías abajo (Luz, Color, Efectos, Curva) y todas sus barras apiladas encima
  const GICON = { Luz: "☀", Color: "🌡︎", Efectos: "▦", HSL: "◒", Gradación: "◎", Curva: "∿" };
  const groupChanged = (title, items) => title === "Curva" ? !!state.curve
    : title === "HSL" ? Object.keys(state.adj).some((k) => k.startsWith("hsl_") && state.adj[k])
    : title === "Gradación" ? Object.keys(state.adj).some((k) => /^cg_[smhg]_/.test(k) && state.adj[k])
    : items.some(([k]) => state.adj[k]);
  // fila de slider reutilizable
  function adjRow(list, key, label, min, max, step, def = 0, track) {
    const row = document.createElement("div"); row.className = "adj-row";
    const v = state.adj[key] ?? def;
    row.innerHTML = `<div class="adj-head"><span>${label}</span><b>${v ? fmt(v, step) : "0"}</b></div><input type="range" min="${min}" max="${max}" step="${step}" value="${v}" aria-label="${label}">`;
    const r = row.querySelector("input"), out = row.querySelector("b");
    r.oninput = () => { remember(); state.adj[key] = +r.value; out.textContent = +r.value ? fmt(+r.value, step) : "0"; fill(r);
      clearTimeout(adjT); adjT = setTimeout(updatePreview, 120); };
    r.ondblclick = () => { remember(); state.adj[key] = def; renderAdj(); updatePreview(); };
    r._reset = r.ondblclick;
    if (key === "temp") r.classList.add("trk-temp"); if (key === "tint") r.classList.add("trk-tint");
    row.querySelector(".adj-head").ondblclick = r.ondblclick;
    list.appendChild(row); fill(r);
    return r;
  }
  function renderHSL(list) {
    const bar = document.createElement("div"); bar.className = "hsl-pick";
    const pick = document.createElement("button"); pick.type = "button"; pick.className = "chip" + (hslPick ? " on" : ""); pick.innerHTML = "<span>⊙</span>Señalar";
    pick.title = "Toca un color de la foto y desliza: derecha = más, izquierda = menos";
    pick.onclick = () => { setHslPick(!hslPick); renderAdj(); };
    bar.appendChild(pick);
    if (hslPick) [["h", "Tono"], ["s", "Saturación"], ["l", "Luminancia"]].forEach(([m, t]) => { const b = document.createElement("button"); b.type = "button";
      b.className = "tab" + (m === hslPickMode ? " active" : ""); b.textContent = t; b.onclick = () => { hslPickMode = m; renderAdj(); }; bar.appendChild(b); });
    list.appendChild(bar);
    if (hslPick) { const tip = document.createElement("div"); tip.className = "cg-info"; tip.textContent = "Toca un color en la foto y desliza → más / ← menos"; list.appendChild(tip); }
    const dots = document.createElement("div"); dots.className = "hsl-dots";
    HSL_BANDS.forEach(([n, c], j) => { const d = document.createElement("button"); d.type = "button"; d.className = "hsl-dot" + (j === hslBand ? " active" : "");
      d.style.background = c; d.setAttribute("aria-label", n); d.title = n; d.onclick = () => { hslBand = j; renderAdj(); }; dots.appendChild(d); });
    list.appendChild(dots);
    const [n, c] = HSL_BANDS[hslBand], prev = HSL_BANDS[(hslBand + 7) % 8][1], next = HSL_BANDS[(hslBand + 1) % 8][1];
    adjRow(list, "hsl_h" + hslBand, "Tono · " + n, -100, 100, 1, 0, `linear-gradient(90deg, ${prev}, ${c}, ${next})`);
    adjRow(list, "hsl_s" + hslBand, "Saturación", -100, 100, 1, 0, `linear-gradient(90deg, #888, ${c})`);
    adjRow(list, "hsl_l" + hslBand, "Luminancia", -100, 100, 1, 0, `linear-gradient(90deg, #111, ${c}, #fff)`);
  }
  // color OkLab de la rueda (mismo espacio que el motor)
  function okToCss(L, a, b) {
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
    const lin = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
    return lin.map((v) => { v = Math.min(1, Math.max(0, v)); return Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055)); });
  }
  function renderGrading(list) {
    const tabs = document.createElement("div"); tabs.className = "tabs center";
    [["s", "Sombras"], ["m", "Medios"], ["h", "Luces"], ["g", "Global"]].forEach(([z, t]) => { const b = document.createElement("button"); b.type = "button";
      b.className = "tab" + (z === cgZone ? " active" : ""); b.textContent = t; b.onclick = () => { cgZone = z; renderAdj(); }; tabs.appendChild(b); });
    list.appendChild(tabs);
    const wrap = document.createElement("div"); wrap.className = "cg-wheel";
    const S = 300, cv = document.createElement("canvas"); cv.width = cv.height = S; wrap.appendChild(cv);
    const dot = document.createElement("div"); dot.className = "cg-dot"; wrap.appendChild(dot);
    const knob = document.createElement("div"); knob.className = "cg-knob"; wrap.appendChild(knob);   // tirador exterior: cambia solo el tono
    const g = cv.getContext("2d"), id = g.createImageData(S, S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const u = (x - S / 2) / (S / 2), v = -(y - S / 2) / (S / 2), rr = Math.hypot(u, v), i = (y * S + x) * 4;
      if (rr > 1) continue;
      const [R, G, B] = okToCss(0.72, u * 0.16, v * 0.16); id.data[i] = R; id.data[i + 1] = G; id.data[i + 2] = B; id.data[i + 3] = 255;
    }
    g.putImageData(id, 0, 0);
    const kH = "cg_" + cgZone + "_hue", kS = "cg_" + cgZone + "_sat";
    const place = () => { const hu = (state.adj[kH] || 0) * Math.PI / 180, sa = (state.adj[kS] || 0) / 100;
      dot.style.left = 72 + 56 * sa * Math.cos(hu) + "px"; dot.style.top = 72 - 56 * sa * Math.sin(hu) + "px";
      knob.style.left = 72 + 66 * Math.cos(hu) + "px"; knob.style.top = 72 - 66 * Math.sin(hu) + "px";
      const [R, G, B] = okToCss(0.72, 0.16 * Math.cos(hu), 0.16 * Math.sin(hu)); knob.style.background = `rgb(${R},${G},${B})`; };
    place();
    let hueOnly = false;
    const uv = (e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * 2 - 1, -((e.clientY - r.top) / r.height * 2 - 1)]; };
    const set = (e) => { const [u, v] = uv(e);
      state.adj[kH] = Math.round(((Math.atan2(v, u) * 180 / Math.PI) + 360) % 360);
      if (!hueOnly) { state.adj[kS] = Math.round(Math.min(1, Math.hypot(u, v)) * 100); if (state.adj[kS] < 3) state.adj[kS] = 0; } place(); info.textContent = `Tono ${state.adj[kH]}° · Saturación ${state.adj[kS]}`;
      clearTimeout(adjT); adjT = setTimeout(updatePreview, 90); };
    let drag = false;
    wrap.onpointerdown = (e) => { const [u, v] = uv(e); hueOnly = Math.hypot(u, v) > 1.02; drag = true; remember(); wrap.setPointerCapture(e.pointerId); set(e); e.preventDefault(); };
    wrap.onpointermove = (e) => drag && set(e);
    wrap.onpointerup = wrap.onpointercancel = () => { drag = false; renderAdjChipsOnly(); };
    wrap.ondblclick = () => { remember(); state.adj[kH] = 0; state.adj[kS] = 0; renderAdj(); updatePreview(); };
    list.appendChild(wrap);
    const info = document.createElement("div"); info.className = "cg-info"; info.textContent = `Tono ${state.adj[kH] || 0}° · Saturación ${state.adj[kS] || 0}`; list.appendChild(info);
    adjRow(list, "cg_" + cgZone + "_lum", "Luminancia", -100, 100, 1);
    if (cgZone !== "g") { adjRow(list, "cg_blend", "Fusión", 0, 100, 1, 50); adjRow(list, "cg_bal", "Equilibrio", -100, 100, 1); }
  }
  function renderAdjChipsOnly() { [...$("adjChips").children].forEach((c, gi) => c.classList.toggle("changed", groupChanged(ADJ[gi][0], ADJ[gi][1]))); }
  let adjT;
  function setCurveMode(on) {
    document.body.classList.toggle("curving", on); $("curveBox").hidden = !on;
    if (on) { window.Curves && requestAnimationFrame(() => Curves.draw()); }
  }
  function renderAdj() {
    const cats = $("adjChips"); cats.innerHTML = "";
    ADJ.forEach(([title, items], gi) => {
      const c = document.createElement("button"); c.type = "button";
      const changed = groupChanged(title, items);
      c.className = "chip" + (gi === adjGroup ? " active" : "") + (changed ? " changed" : "");
      c.innerHTML = `<span>${GICON[title] || "•"}</span>${title}`;
      c.onclick = () => { if (title === "Curva") { setCurveMode(true); return; } adjGroup = gi; renderAdj(); };
      cats.appendChild(c);
    });
    const list = $("adjList"); list.innerHTML = "";
    const gt = ADJ[adjGroup][0];
    if (gt !== "HSL" && hslPick) setHslPick(false);
    if (gt === "HSL") return renderHSL(list);
    if (gt === "Gradación") return renderGrading(list);
    ADJ[adjGroup][1].forEach(([key, label, , min, max, step]) => adjRow(list, key, label, min, max, step));
  }
  document.body.appendChild($("curveBox"));   // la curva se dibuja encima de la foto, fuera del panel
  $("curveDone").onclick = () => { setCurveMode(false); renderAdj(); };
  $("adjReset").onclick = () => { remember(); state.adj = {}; renderAdj(); updatePreview(); };
  renderAdj();

  // ---- Recorte ----
  let cropRatio = null, box = null;          // box en fracciones 0–1 de la imagen completa
  const cropBox = $("cropBox"), cropCanvas = $("cropCanvas");
  function openCrop() {
    if (!state.img) return;
    drawScaled(state.img, 1400, cropCanvas);
    box = state.crop ? { ...state.crop } : { x: 0, y: 0, w: 1, h: 1 };
    $("cropStage").hidden = false; frame.hidden = true;
    drawBox();
  }
  function closeCrop() { $("cropStage").hidden = true; frame.hidden = false; }
  function drawBox() {
    Object.assign(cropBox.style, { left: box.x * 100 + "%", top: box.y * 100 + "%", width: box.w * 100 + "%", height: box.h * 100 + "%" });
  }
  const fracRatio = (r) => r * H(state.img) / W(state.img);
  function fitRatio(r) {
    const fr = fracRatio(r);
    let w = 1, h = w / fr;
    if (h > 1) { h = 1; w = h * fr; }
    box = { w, h, x: (1 - w) / 2, y: (1 - h) / 2 };
  }
  $("cropRatios").querySelectorAll(".ratio").forEach((b) => b.onclick = () => {
    $("cropRatios").querySelectorAll(".ratio").forEach((x) => x.classList.toggle("active", x === b));
    const r = b.dataset.r;
    cropRatio = r === "free" ? null : r === "orig" ? W(state.img) / H(state.img) : +r;
    if (cropRatio) fitRatio(cropRatio);
    drawBox();
  });
  let drag = null;
  cropBox.addEventListener("pointerdown", (e) => {
    e.preventDefault(); cropBox.setPointerCapture(e.pointerId);
    drag = { h: e.target.dataset.h || "move", sx: e.clientX, sy: e.clientY, start: { ...box } };
  });
  cropBox.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const rect = $("cropStage").getBoundingClientRect();
    const dx = (e.clientX - drag.sx) / rect.width, dy = (e.clientY - drag.sy) / rect.height, s = drag.start, MIN = 0.05;
    if (drag.h === "move") {
      box.x = Math.min(1 - s.w, Math.max(0, s.x + dx)); box.y = Math.min(1 - s.h, Math.max(0, s.y + dy));
    } else {
      let x0 = s.x, y0 = s.y, x1 = s.x + s.w, y1 = s.y + s.h;
      if (drag.h.includes("w")) x0 = Math.min(x1 - MIN, Math.max(0, x0 + dx)); else x1 = Math.max(x0 + MIN, Math.min(1, x1 + dx));
      if (drag.h.includes("n")) y0 = Math.min(y1 - MIN, Math.max(0, y0 + dy)); else y1 = Math.max(y0 + MIN, Math.min(1, y1 + dy));
      if (cropRatio) {
        const fr = fracRatio(cropRatio); let w = x1 - x0, h = w / fr;
        if (drag.h.includes("n")) { y0 = y1 - h; if (y0 < 0) { y0 = 0; h = y1; w = h * fr; } }
        else { y1 = y0 + h; if (y1 > 1) { y1 = 1; h = 1 - y0; w = h * fr; } }
        if (drag.h.includes("w")) x0 = x1 - w; else x1 = x0 + w;
      }
      box = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    }
    drawBox();
  });
  cropBox.addEventListener("pointerup", () => (drag = null));
  cropBox.addEventListener("pointercancel", () => (drag = null));
  async function setCrop(c) {
    remember();
    state.crop = c;
    state.previewBase = drawScaled(state.img, PREVIEW_MAX, $("originalCanvas"), c);
    openTool("presets");
    await updatePreview();
  }
  $("cropApply").onclick = () => setCrop(box.w > 0.999 && box.h > 0.999 ? null : { ...box });
  $("cropReset").onclick = () => setCrop(null);

  // ---- Efectos ----
  let fxSel = null;
  function renderFx() {
    $("glOn").classList.toggle("on", state.glow.on); $("glOn").setAttribute("aria-pressed", state.glow.on);
    $("rbOn").classList.toggle("on", state.radial.on); $("rbOn").setAttribute("aria-pressed", state.radial.on);
    $("glOn").classList.toggle("sel", fxSel === "glow"); $("rbOn").classList.toggle("sel", fxSel === "radial");
    $("glBody").hidden = !(fxSel === "glow" && state.glow.on);
    $("rbBody").hidden = !(fxSel === "radial" && state.radial.on);
    const moreShown = !!(window.MoreFx && MoreFx.render(fxSel));
    $("fxEmpty").hidden = !$("glBody").hidden || !$("rbBody").hidden || moreShown;
    $("glAmt").value = state.glow.amount; $("glAmtOut").textContent = state.glow.amount; fill($("glAmt"));
    $("glTint").classList.toggle("on", !!state.glow.tint); $("glTint").setAttribute("aria-pressed", !!state.glow.tint); $("glTmpBox").hidden = !state.glow.tint;
    $("glTmp").value = state.glow.warmth ?? -25; $("glTmpOut").textContent = $("glTmp").value; fill($("glTmp"));
    $("rbAmt").value = state.radial.amount; $("rbAmtOut").textContent = state.radial.amount; fill($("rbAmt"));
    $("rbSize").value = state.radial.size; $("rbSizeOut").textContent = state.radial.size; fill($("rbSize"));
    $("rbModes").querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t.dataset.mode === state.radial.mode));
    $("glTint").onclick = () => { remember(); state.glow.tint = !state.glow.tint; renderFx(); updatePreview(); };
  $("glTmp").oninput = (e) => { remember(); state.glow.warmth = +e.target.value; $("glTmpOut").textContent = e.target.value; fxChanged(); };
  $("glModes").querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t.dataset.mode === (state.glow.mode || "normal")));
  }
  // tocar un efecto: si está apagado lo enciende; si ya está elegido, lo apaga
  function toggleFx(name, obj) {
    remember();
    if (obj.on && fxSel === name) { obj.on = false; fxSel = null; }
    else { obj.on = true; fxSel = name; }
    renderFx(); updatePreview();
  }
  $("glOn").onclick = () => toggleFx("glow", state.glow);
  $("rbOn").onclick = () => toggleFx("radial", state.radial);
  let fxT;
  const fxChanged = () => { clearTimeout(fxT); fxT = setTimeout(updatePreview, 150); };
  $("glAmt").oninput = (e) => { remember(); state.glow.amount = +e.target.value; $("glAmtOut").textContent = e.target.value; fxChanged(); };
  $("glModes").querySelectorAll(".tab").forEach((t) => (t.onclick = () => { remember(); state.glow.mode = t.dataset.mode; renderFx(); updatePreview(); }));
  $("rbModes").querySelectorAll(".tab").forEach((t) => (t.onclick = () => { remember(); state.radial.mode = t.dataset.mode; renderFx(); updatePreview(); }));
  $("rbAmt").oninput = (e) => { remember(); state.radial.amount = +e.target.value; $("rbAmtOut").textContent = e.target.value; fxChanged(); };
  $("rbSize").oninput = (e) => { remember(); state.radial.size = +e.target.value; $("rbSizeOut").textContent = e.target.value; fill(e.target); fxChanged(); };
  renderFx();

  function syncControls() {
    $("intensity").value = Math.round(state.intensity * 100); fill($("intensity"));
    $("intensityOut").textContent = Math.round(state.intensity * 100);
    $("presetList").querySelectorAll(".preset").forEach((b, i) => b.classList.toggle("active", [null, ...window.PRESETS][i] === state.preset));
    renderAdj(); renderFx();
  }
  fill($("intensity"));

  // ---- Descargar ----
  $("downloadBtn").onclick = async () => {
    const btn = $("downloadBtn"); btn.disabled = true; btn.textContent = "Procesando…";
    setStatus("Procesando a resolución completa…");
    await nextFrame();
    const done = (msg) => { btn.disabled = false; btn.textContent = "Descargar"; flash(msg); };
    try {
      const full = drawScaled(state.img, EXPORT_MAX, undefined, state.crop);
      await renderInto(full, state.preset, state.intensity, true);
      full.toBlob((blob) => {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = `${state.fileName}-${state.preset ? state.preset.id : "editada"}.jpg`;
        window.onDownloaded && window.onDownloaded(blob, a.download, state.fileName);
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 5000);
        done("¡Listo! Foto descargada.");
      }, "image/jpeg", 0.92);
    } catch (err) { done("Error: " + err.message); }
  };

  // Revelar una foto con un look (sin tocar el editor): para las entregas a clientes
  async function decodeAny(file) {
    if (window.RawLoader && RawLoader.isRaw(file)) return (await RawLoader.load(file)).canvas;
    return await createImageBitmap(file);
  }
  async function renderLook(img, look, maxSide) {
    const keep = snapshot(), kimg = state.img;
    try {
      state.img = img; applyLook(look || {});
      const c = drawScaled(img, maxSide, undefined, (look && look.c) || null);
      await renderInto(c, state.preset, state.intensity, true);
      return c;
    } finally { const o = JSON.parse(keep); applyLook(o); state.crop = o.c || null; state.img = kimg; }
  }
  const allLooks = () => [
    { id: "orig", name: "Original", look: {} },
    { id: "bn", name: "Blanco y negro", look: { a: { bw: 100, contrast: 18 } } },
    ...window.PRESETS.map((p) => ({ id: p.id, name: p.name, look: p.look || { p: p.id, i: 1 } })),
    ...myPresets().map((p) => ({ id: p.id, name: p.name + " (mío)", look: p.look })),
  ];

  // Acceso para el panel de ajustes privado (admin.js)
  window.EditorApp = { state, loadFile, openFromRoll, remember, renderAdj, renderFx: () => renderFx(), fxSelect: (n) => { fxSel = n; renderFx(); }, updatePreview, rebuildPresets: () => state.img && buildPresetList(), openTool, decodeAny, renderLook, allLooks,
    // En vivo: la edición actual (con recorte), asignar una edición a una foto, guardar como preset propio
    currentLook: () => JSON.parse(snapshot()),
    editOf: (f) => (rollEdits.get(f) || {}).look || null,
    setEdit: (f, look) => rollEdits.set(f, { look: JSON.parse(JSON.stringify(look)) }),
    saveMyPreset: (name, look) => { const l = JSON.parse(JSON.stringify(look)); delete l.c; const list = myPresets(); list.unshift({ id: "my_" + Date.now(), name, look: l });
      localStorage.setItem(MY_KEY, JSON.stringify(list)); buildPresetList(); },
    EXPORT_MAX };
  window.dispatchEvent(new Event("editor-ready"));
})();
