/*
 * PANEL DE AJUSTES PRIVADO
 * Solo aparece si abres la página con  #admin  al final de la dirección:
 *     https://tu-sitio/editor-presets/#admin
 * Los visitantes normales no lo ven.
 *
 * Los cambios se guardan en TU navegador. Para publicarlos para todos:
 * "Descargar presets.js" y sube ese archivo a GitHub (reemplazando el anterior).
 */
(() => {
  "use strict";
  if (location.hash !== "#admin") return;
  const KEY = "editor-presets-admin-v1";

  const GROUPS = [
    ["Luz", [
      ["Exposure2012", "Exposición", -3, 3, 0.05],
      ["Contrast2012", "Contraste", -100, 100, 1],
      ["Highlights2012", "Altas luces", -100, 100, 1],
      ["Shadows2012", "Sombras", -100, 100, 1],
      ["Whites2012", "Blancos", -100, 100, 1],
      ["Blacks2012", "Negros", -100, 100, 1]]],
    ["Color", [
      ["Temperature", "Temperatura (K)", 2500, 9000, 50],
      ["Tint", "Matiz", -100, 100, 1],
      ["Vibrance", "Intensidad", -100, 100, 1],
      ["Saturation", "Saturación", -100, 100, 1]]],
    ["Presencia", [
      ["Texture", "Textura", -100, 100, 1],
      ["Clarity2012", "Claridad", -100, 100, 1],
      ["Dehaze", "Neblina", -100, 100, 1]]],
    ["Gradación de color", [
      ["SplitToningShadowHue", "Sombras · tono", 0, 360, 1],
      ["SplitToningShadowSaturation", "Sombras · saturación", 0, 100, 1],
      ["ColorGradeMidtoneHue", "Medios · tono", 0, 360, 1],
      ["ColorGradeMidtoneSat", "Medios · saturación", 0, 100, 1],
      ["SplitToningHighlightHue", "Luces · tono", 0, 360, 1],
      ["SplitToningHighlightSaturation", "Luces · saturación", 0, 100, 1]]],
    ["Efectos", [
      ["PostCropVignetteAmount", "Viñeta", -100, 100, 1],
      ["GrainAmount", "Grano", 0, 100, 1],
      ["Glow", "Resplandor", 0, 100, 1]]],
  ];
  const DEFAULTS = { Temperature: 5000 };

  const original = JSON.parse(JSON.stringify(window.PRESETS));
  // Aplica cambios guardados en este navegador
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || "null");
    if (Array.isArray(saved)) window.PRESETS.splice(0, window.PRESETS.length, ...saved);
  } catch (_) {}
  const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(window.PRESETS)); } catch (_) {} };

  // Convierte un preset sencillo (de ejemplo) al formato Lightroom para poder editarlo
  function ensureLR(p) {
    if (!p.lr) p.lr = toLR(p);
    return p.lr;
  }
  function toLR(p) {
    if (p.lr) return p.lr;
    return {
      Exposure2012: p.exposure || 0, Contrast2012: Math.round((p.contrast || 0) * 100),
      Highlights2012: Math.round((p.highlights || 0) * 100), Shadows2012: Math.round((p.shadows || 0) * 100),
      Saturation: Math.round((p.saturation || 0) * 100),
      Temperature: p.temperature ? Math.round(5000 + p.temperature * 5000) : undefined,
      Tint: Math.round((p.tint || 0) * 100), PostCropVignetteAmount: -Math.round((p.vignette || 0) * 100),
      GrainAmount: Math.round((p.grain || 0) * 100),
    };
  }

  function init() {
    const app = window.EditorApp;
    const aside = document.querySelector(".panel");
    const box = document.createElement("section");
    box.className = "admin";
    box.innerHTML = `
      <div class="admin-head"><strong>Ajustes del preset</strong><span class="admin-badge">Solo tú</span></div>
      <label class="admin-name">Nombre <input type="text" id="adName" /></label>
      <div id="adGroups"></div>
      <div class="admin-actions">
        <button class="btn" id="adReset">Restaurar este preset</button>
        <button class="btn primary" id="adExport">Descargar presets.js</button>
        <button class="btn ghost" id="adCopy">Copiar ajustes de este preset</button>
      </div>
      <p class="admin-note">Los cambios se guardan en este navegador. Para que todos los vean, descarga
      <code>presets.js</code> y súbelo a GitHub en <code>editor-presets/</code>, o pásamelo a mí.</p>`;
    aside.appendChild(box);
    document.body.classList.add("is-admin");

    const groups = box.querySelector("#adGroups");
    const inputs = {};
    GROUPS.forEach(([title, items], gi) => {
      const d = document.createElement("details");
      if (gi < 2) d.open = true;
      d.innerHTML = `<summary>${title}</summary>`;
      items.forEach(([key, label, min, max, step]) => {
        const row = document.createElement("label");
        row.className = "admin-row";
        row.innerHTML = `<span>${label}<output></output></span><input type="range" min="${min}" max="${max}" step="${step}" />`;
        const input = row.querySelector("input"), out = row.querySelector("output");
        input.addEventListener("input", () => {
          const lr = ensureLR(app.state.preset);
          lr[key] = parseFloat(input.value);
          out.textContent = fmt(lr[key], step);
          changed();
        });
        input.addEventListener("dblclick", () => {   // doble clic = valor neutro
          const lr = ensureLR(app.state.preset);
          if (key === "Temperature") delete lr.Temperature; else lr[key] = 0;
          fill(); changed();
        });
        inputs[key] = { input, out, step };
        d.appendChild(row);
      });
      groups.appendChild(d);
    });
    const fmt = (v, step) => (step < 1 ? (v > 0 ? "+" : "") + v.toFixed(2) : (v > 0 && step === 1 ? "+" : "") + Math.round(v));

    function fill() {
      const p = app.state.preset; if (!p) return;
      const lr = toLR(p);
      box.querySelector("#adName").value = p.name;
      for (const [key, { input, out, step }] of Object.entries(inputs)) {
        const v = lr[key] !== undefined ? lr[key] : DEFAULTS[key] || 0;
        input.value = v;
        out.textContent = key === "Temperature" && lr[key] === undefined ? "sin cambio" : fmt(+v, step);
      }
    }
    let t;
    function changed() {
      persist();
      clearTimeout(t);
      t = setTimeout(() => app.updatePreview(), 150);
    }

    box.querySelector("#adName").addEventListener("input", (e) => {
      app.state.preset.name = e.target.value; persist();
      const active = document.querySelector(".preset.active span"); if (active) active.textContent = e.target.value;
    });
    box.querySelector("#adReset").onclick = () => {
      const p = app.state.preset, o = original.find((x) => x.id === p.id);
      if (!o) return;
      Object.keys(p).forEach((k) => delete p[k]); Object.assign(p, JSON.parse(JSON.stringify(o)));
      persist(); fill(); app.updatePreview(); app.rebuildPresets();
    };
    box.querySelector("#adExport").onclick = () => {
      const text = "/*\n * Presets del editor. Generado con el panel de ajustes (#admin).\n" +
        " * Formatos posibles por preset: lr {...} (valores de Lightroom), lut \"luts/x.cube\" o ajustes sencillos.\n */\n" +
        "window.PRESETS = " + JSON.stringify(window.PRESETS, null, 2) + ";\n";
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([text], { type: "text/javascript" }));
      a.download = "presets.js"; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    };
    box.querySelector("#adCopy").onclick = async () => {
      const btn = box.querySelector("#adCopy");
      try {
        await navigator.clipboard.writeText(JSON.stringify(app.state.preset, null, 2));
        btn.textContent = "¡Copiado!";
      } catch (_) { btn.textContent = "No se pudo copiar"; }
      setTimeout(() => (btn.textContent = "Copiar ajustes de este preset"), 1500);
    };

    // Rellena al cambiar de preset
    document.getElementById("presetList").addEventListener("click", () => setTimeout(fill, 0));
    const obs = new MutationObserver(fill);
    obs.observe(document.getElementById("presetList"), { childList: true });
    fill();
  }

  if (window.EditorApp) init(); else window.addEventListener("editor-ready", init, { once: true });
})();
