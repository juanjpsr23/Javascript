(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const PREVIEW_MAX = 1400, THUMB = 220, EXPORT_MAX = 8000;

  const state = { adj: {}, crop: null, glow: { on: false, amount: 80 }, radial: { on: false, mode: "echo", amount: 60, size: 40 }, img: null, preset: null, intensity: 1, lutCache: new Map(), previewBase: null };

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
    if (preset.lr && window.Lightroom) return Lightroom.process(imageData, preset.lr, intensity);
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
    await applyPreset(id, preset, intensity);
    if (withFx && window.Lightroom) { const lr = adjToLR(); if (lr) Lightroom.process(id, lr, 1); }
    if (withFx && state.glow.on && window.Lightroom) Lightroom.glowLights(id, { amount: state.glow.amount });
    const rb = state.radial;
    if (withFx && rb.on && window.Lightroom) {
      Lightroom.radialBlur(id, {
        EdgeBlurAmount: rb.amount, EdgeBlurSpin: rb.mode === "zoom" ? 0 : 100,
        EdgeBlurSteps: rb.mode === "echo" ? 12 : 0,
        EdgeBlurSize: rb.size, EdgeBlurFeather: rb.mode === "echo" ? 45 : 60, EdgeBlurCenterY: 0,
      });
    }
    ctx.putImageData(id, 0, 0);
  }
  const nextFrame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  const setStatus = (t) => ($("status").textContent = t);

  // ---------- UI ----------
  const fileInput = $("fileInput"), dz = $("dropzone");
  $("pickBtn").onclick = (e) => { e.stopPropagation(); fileInput.click(); };
  dz.onclick = () => fileInput.click();
  dz.ondragover = (e) => { e.preventDefault(); dz.classList.add("over"); };
  dz.ondragleave = () => dz.classList.remove("over");
  dz.ondrop = (e) => { e.preventDefault(); dz.classList.remove("over"); if (e.dataTransfer.files[0]) loadFile(e.dataTransfer.files[0]); };
  fileInput.onchange = () => fileInput.files[0] && loadFile(fileInput.files[0]);
  $("newBtn").onclick = () => { fileInput.value = ""; fileInput.click(); };

  const W = (img) => img.naturalWidth || img.width, H = (img) => img.naturalHeight || img.height;

  async function loadFile(file) {
    state.fileName = file.name.replace(/\.[^.]+$/, "");
    if (window.RawLoader && RawLoader.isRaw(file)) {
      dz.classList.add("busy"); showLoading(true);
      try {
        const { canvas, full } = await RawLoader.load(file, (t) => (dz.querySelector(".dz-msg").textContent = t));
        state.img = canvas;
        await startEditor();
        setStatus(full ? `RAW revelado (${canvas.width}×${canvas.height})`
          : `RAW abierto con la vista previa de la cámara (${canvas.width}×${canvas.height})`);
      } catch (err) {
        alert("No se pudo abrir el archivo RAW: " + err.message);
      } finally { dz.classList.remove("busy"); showLoading(false); }
      return;
    }
    if (!file.type.startsWith("image/")) return alert("Ese archivo no es una imagen compatible.");
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { state.img = img; startEditor(); };
    img.onerror = () => alert("No se pudo abrir la imagen.");
    img.src = url;
  }
  function showLoading(on) { dz.querySelector(".dz-msg").textContent = on ? "Abriendo archivo…" : ""; }

  async function startEditor() {
    dz.hidden = true; $("editor").hidden = false;
    state.crop = null; closeCrop();
    const orig = drawScaled(state.img, PREVIEW_MAX, $("originalCanvas"));
    state.previewBase = orig;
    state.preset = state.preset || window.PRESETS[0];
    buildPresetList();
    await updatePreview();
  }

  function buildPresetList() {
    const list = $("presetList"); list.innerHTML = "";
    window.PRESETS.forEach((preset) => {
      const btn = document.createElement("button");
      btn.className = "preset" + (preset === state.preset ? " active" : "");
      const c = document.createElement("canvas");
      const label = document.createElement("span"); label.textContent = preset.name;
      btn.append(c, label);
      btn.onclick = () => {
        state.preset = preset;
        list.querySelectorAll(".preset").forEach((b) => b.classList.toggle("active", b === btn));
        updatePreview();
      };
      list.appendChild(btn);
      drawSquare(state.img, THUMB, c);
      renderInto(c, preset, 1).catch((err) => { label.textContent += " ⚠"; console.error(err); });
    });
  }

  let renderToken = 0;
  async function updatePreview() {
    const token = ++renderToken;
    setStatus("Aplicando preset…");
    await nextFrame();
    if (token !== renderToken) return;
    const out = $("editedCanvas"), base = state.previewBase;
    out.width = base.width; out.height = base.height;
    out.getContext("2d").drawImage(base, 0, 0);
    try { await renderInto(out, state.preset, state.intensity, true); setStatus(state.preset.name); }
    catch (err) { setStatus("Error: " + err.message); }
  }

  let intensityTimer;
  $("intensity").oninput = (e) => {
    state.intensity = e.target.value / 100;
    $("intensityOut").textContent = e.target.value + "%";
    clearTimeout(intensityTimer); intensityTimer = setTimeout(updatePreview, 120);
  };

  // ---- Ajustes básicos (encima del preset) ----
  const ADJ = [
    ["Luz", [["exposure", "Exposición", -2, 2, 0.05], ["contrast", "Contraste", -100, 100, 1],
      ["highlights", "Iluminaciones", -100, 100, 1], ["shadows", "Sombras", -100, 100, 1],
      ["whites", "Blancos", -100, 100, 1], ["blacks", "Negros", -100, 100, 1]]],
    ["Color", [["temp", "Temperatura", -100, 100, 1], ["tint", "Matiz", -100, 100, 1],
      ["vibrance", "Intensidad", -100, 100, 1], ["saturation", "Saturación", -100, 100, 1]]],
    ["Efectos", [["texture", "Textura", -100, 100, 1], ["clarity", "Claridad", -100, 100, 1],
      ["grain", "Grano", 0, 100, 1], ["vignette", "Viñeta", -100, 100, 1]]],
  ];
  function adjToLR() {
    const a = state.adj, v = (k) => a[k] || 0;
    if (!Object.values(a).some((x) => x)) return null;
    return {
      Exposure2012: v("exposure"), Contrast2012: v("contrast"), Highlights2012: v("highlights"),
      Shadows2012: v("shadows"), Whites2012: v("whites"), Blacks2012: v("blacks"),
      Temperature: v("temp") ? 5000 + v("temp") * 40 : undefined, Tint: v("tint"),
      Vibrance: v("vibrance"), Saturation: v("saturation"), Texture: v("texture"),
      Clarity2012: v("clarity"), GrainAmount: v("grain"), PostCropVignetteAmount: v("vignette"),
    };
  }
  const adjInputs = {};
  (function buildAdj() {
    const box = $("adjGroups"); let t;
    const fmt = (x, step) => (x > 0 ? "+" : "") + (step < 1 ? x.toFixed(2) : Math.round(x));
    ADJ.forEach(([title, items]) => {
      const h = document.createElement("h3"); h.textContent = title; box.appendChild(h);
      items.forEach(([key, label, min, max, step]) => {
        const row = document.createElement("label"); row.className = "field small";
        row.innerHTML = `<span>${label} <output>0</output></span><input type="range" min="${min}" max="${max}" step="${step}" value="0" />`;
        const input = row.querySelector("input"), out = row.querySelector("output");
        const set = (x) => { state.adj[key] = x; input.value = x; out.textContent = x ? fmt(x, step) : "0"; };
        input.oninput = () => { set(+input.value); clearTimeout(t); t = setTimeout(updatePreview, 150); };
        input.ondblclick = () => { set(0); updatePreview(); };
        adjInputs[key] = set;
        box.appendChild(row);
      });
    });
  })();
  $("adjReset").onclick = (e) => {
    e.preventDefault(); e.stopPropagation();
    Object.values(adjInputs).forEach((set) => set(0)); updatePreview();
  };

  // ---- Recorte ----
  let cropRatio = null, box = null;          // box en fracciones 0–1 de la imagen completa
  const cropUI = $("cropUI"), cropBox = $("cropBox"), cropCanvas = $("cropCanvas");
  function closeCrop() { cropUI.hidden = true; $("stage").hidden = false; $("compare").hidden = false; $("cropBtn").hidden = false; }
  $("cropBtn").onclick = () => {
    drawScaled(state.img, 1200, cropCanvas);
    box = state.crop ? { ...state.crop } : { x: 0, y: 0, w: 1, h: 1 };
    cropUI.hidden = false; $("stage").hidden = true; $("compare").hidden = true; $("cropBtn").hidden = true;
    drawBox();
  };
  function drawBox() {
    Object.assign(cropBox.style, { left: box.x * 100 + "%", top: box.y * 100 + "%", width: box.w * 100 + "%", height: box.h * 100 + "%" });
  }
  // proporción en píxeles reales (ancho/alto) → en fracciones de la imagen
  const fracRatio = (r) => r * H(state.img) / W(state.img);
  function fitRatio(r) {
    const fr = fracRatio(r);
    let w = box.w, h = w / fr;
    if (h > 1) { h = 1; w = h * fr; }
    if (w > 1) { w = 1; h = w / fr; }
    const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
    box = { w, h, x: Math.min(1 - w, Math.max(0, cx - w / 2)), y: Math.min(1 - h, Math.max(0, cy - h / 2)) };
  }
  $("cropRatios").querySelectorAll(".seg-btn").forEach((b) => b.onclick = () => {
    $("cropRatios").querySelectorAll(".seg-btn").forEach((x) => x.classList.toggle("active", x === b));
    const r = b.dataset.r;
    cropRatio = r === "free" ? null : r === "orig" ? W(state.img) / H(state.img) : +r;
    if (cropRatio) { box = { x: 0, y: 0, w: 1, h: 1 }; fitRatio(cropRatio); }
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
      if (cropRatio) {                       // mantiene la proporción a partir del ancho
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
    state.crop = c; closeCrop();
    state.previewBase = drawScaled(state.img, PREVIEW_MAX, $("originalCanvas"), c);
    await updatePreview();
  }
  $("cropApply").onclick = () => setCrop(box.w > 0.999 && box.h > 0.999 ? null : { ...box });
  $("cropCancel").onclick = closeCrop;
  $("cropReset").onclick = () => setCrop(null);

  // ---- Resplandor de luces ----
  let glTimer;
  $("glOn").onchange = (e) => { state.glow.on = e.target.checked; $("glBody").hidden = !e.target.checked; updatePreview(); };
  $("glAmt").oninput = (e) => {
    state.glow.amount = +e.target.value; $("glAmtOut").textContent = e.target.value;
    clearTimeout(glTimer); glTimer = setTimeout(updatePreview, 150);
  };

  // ---- Radial Blur ----
  let rbTimer;
  const rbChanged = () => { clearTimeout(rbTimer); rbTimer = setTimeout(updatePreview, 150); };
  $("rbOn").onchange = (e) => { state.radial.on = e.target.checked; $("rbBody").hidden = !e.target.checked; updatePreview(); };
  document.querySelectorAll("#rbBody .seg-btn").forEach((b) => b.onclick = () => {
    document.querySelectorAll("#rbBody .seg-btn").forEach((x) => x.classList.toggle("active", x === b));
    state.radial.mode = b.dataset.mode; updatePreview();
  });
  $("rbAmt").oninput = (e) => { state.radial.amount = +e.target.value; $("rbAmtOut").textContent = e.target.value; rbChanged(); };
  $("rbSize").oninput = (e) => { state.radial.size = +e.target.value; $("rbSizeOut").textContent = e.target.value; rbChanged(); };

  $("compare").oninput = (e) => {
    const v = +e.target.value;
    $("stage").classList.toggle("comparing", v > 0);
    $("originalCanvas").style.clipPath = `inset(0 ${100 - v}% 0 0)`;
    $("divider").style.left = v + "%";
  };

  $("downloadBtn").onclick = async () => {
    const btn = $("downloadBtn"); btn.disabled = true;
    setStatus("Procesando a resolución completa…");
    await nextFrame();
    try {
      const full = drawScaled(state.img, EXPORT_MAX, undefined, state.crop);
      await renderInto(full, state.preset, state.intensity, true);
      full.toBlob((blob) => {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = `${state.fileName}-${state.preset.id}.jpg`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 5000);
        setStatus("¡Listo! Foto descargada.");
        btn.disabled = false;
      }, "image/jpeg", 0.92);
    } catch (err) { setStatus("Error: " + err.message); btn.disabled = false; }
  };

  // Acceso para el panel de ajustes privado (admin.js)
  window.EditorApp = { state, updatePreview, rebuildPresets: () => state.img && buildPresetList() };
  window.dispatchEvent(new Event("editor-ready"));
})();
