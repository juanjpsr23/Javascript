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
  const wantsAdmin = () => /^#admin$/i.test(location.hash);
  const KEY = "editor-presets-admin-v1";
  const TOKEN_KEY = "editor-presets-gh-token";

  // ---- Dónde se guardan los presets en GitHub ----
  const GITHUB = {
    owner: "juanjpsr23",
    repo: "Javascript",
    branch: "claude/photo-editor-presets-platform-jgx7vs",
    path: "editor-presets/presets.js",
  };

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
      ["GrainAmount", "Grano", 0, 100, 1]]],
  ];
  const DEFAULTS = { Temperature: 5000 };

  const original = JSON.parse(JSON.stringify(window.PRESETS));
  function loadSaved() {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) || "null");
      if (Array.isArray(saved)) window.PRESETS.splice(0, window.PRESETS.length, ...saved);
    } catch (_) {}
  }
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

  let started = false;
  function init() {
    if (started || !wantsAdmin()) return;
    started = true;
    const hint = document.querySelector(".admin-hint"); if (hint) hint.hidden = false;
    loadSaved();
    const app = window.EditorApp;
    app.rebuildPresets();
    const aside = document.querySelector(".pane.panel") || document.querySelector(".panel");
    const box = document.createElement("section");
    box.className = "admin";
    box.innerHTML = `
      <div class="admin-head"><strong>Ajustes del preset</strong><span class="admin-badge">Solo tú</span></div>
      <label class="admin-name">Nombre <input type="text" id="adName" /></label>
      <div id="adGroups"></div>
      <div class="admin-actions">
        <button class="btn primary" id="adPublish">Guardar para todos</button>
        <p class="admin-msg" id="adMsg" role="status"></p>
        <div class="admin-token" id="adTokenBox" hidden>
          <label>Clave de GitHub (token)
            <input type="password" id="adToken" autocomplete="off" placeholder="github_pat_…" />
          </label>
          <small>Se guarda solo en este navegador. Mira cómo crearla en <code>editor-presets/ADMIN.md</code>.</small>
          <button class="btn" id="adTokenSave">Usar esta clave y guardar</button>
        </div>
        <button class="btn" id="adReset">Restaurar este preset</button>
        <details class="admin-more"><summary>Más opciones</summary>
          <button class="btn ghost" id="adExport">Descargar presets.js</button>
          <button class="btn ghost" id="adCopy">Copiar ajustes de este preset</button>
          <button class="btn ghost" id="adForget">Olvidar la clave de GitHub</button>
        </details>
      </div>
      <p class="admin-note">Mientras ajustas, los cambios solo los ves tú. Al pulsar <strong>Guardar para todos</strong>
      se publican en tu GitHub y la página se actualiza para todo el mundo en 1–2 minutos.</p>`;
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
      const text = buildFile();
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

    // ---- Guardar para todos (GitHub) ----
    const msg = (t, kind = "") => { const m = box.querySelector("#adMsg"); m.textContent = t; m.dataset.kind = kind; };
    const tokenBox = box.querySelector("#adTokenBox");
    const getToken = () => { try { return localStorage.getItem(TOKEN_KEY) || ""; } catch (_) { return ""; } };

    async function publish() {
      const token = getToken();
      if (!token) { tokenBox.hidden = false; msg("Para guardar en GitHub necesito tu clave una sola vez."); return; }
      const btn = box.querySelector("#adPublish"); btn.disabled = true;
      msg("Guardando en GitHub…");
      try {
        await saveToGitHub(token, buildFile());
        try { localStorage.removeItem(KEY); } catch (_) {}
        msg("¡Guardado! Todo el mundo verá los cambios en 1–2 minutos.", "ok");
      } catch (err) {
        if (err.status === 401 || err.status === 403) {
          tokenBox.hidden = false;
          msg("GitHub rechazó la clave. Revisa que tenga permiso de escritura (Contents) en " + GITHUB.repo + ".", "err");
        } else msg("No se pudo guardar: " + err.message, "err");
      } finally { btn.disabled = false; }
    }
    box.querySelector("#adPublish").onclick = publish;
    box.querySelector("#adTokenSave").onclick = () => {
      const v = box.querySelector("#adToken").value.trim();
      if (!v) return msg("Pega tu clave primero.", "err");
      try { localStorage.setItem(TOKEN_KEY, v); } catch (_) {}
      box.querySelector("#adToken").value = ""; tokenBox.hidden = true;
      publish();
    };
    box.querySelector("#adForget").onclick = () => {
      try { localStorage.removeItem(TOKEN_KEY); } catch (_) {}
      msg("Clave olvidada en este navegador.");
    };

    // Rellena al cambiar de preset
    document.getElementById("presetList").addEventListener("click", () => setTimeout(fill, 0));
    const obs = new MutationObserver(fill);
    obs.observe(document.getElementById("presetList"), { childList: true });
    fill();
  }

  function buildFile() {
    return "/*\n * Presets del editor de fotos.\n" +
      " * Se editan desde la propia página: abre editor-presets/#admin (ver ADMIN.md).\n" +
      " * Formatos por preset: lr {...} (valores estilo Lightroom), lut \"luts/x.cube\" o ajustes sencillos.\n */\n" +
      "window.PRESETS = " + JSON.stringify(window.PRESETS, null, 2) + ";\n";
  }

  async function saveToGitHub(token, text) {
    const url = `https://api.github.com/repos/${GITHUB.owner}/${GITHUB.repo}/contents/${GITHUB.path}`;
    const headers = { Authorization: "Bearer " + token, Accept: "application/vnd.github+json" };
    const fail = async (r) => { const e = new Error((await r.json().catch(() => ({}))).message || r.statusText); e.status = r.status; throw e; };
    const cur = await fetch(url + "?ref=" + encodeURIComponent(GITHUB.branch), { headers, cache: "no-store" });
    if (!cur.ok && cur.status !== 404) await fail(cur);
    const sha = cur.ok ? (await cur.json()).sha : undefined;
    const bytes = new TextEncoder().encode(text);
    let bin = ""; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    const res = await fetch(url, {
      method: "PUT", headers,
      body: JSON.stringify({ message: "Actualizar presets desde el panel de ajustes", content: btoa(bin), sha, branch: GITHUB.branch }),
    });
    if (!res.ok) await fail(res);
  }

  // Publicar un preset creado en el editor (ajustes + efectos) para todos los usuarios
  window.publishPresetToApp = async (entry) => {
    let token = ""; try { token = localStorage.getItem(TOKEN_KEY) || ""; } catch (_) {}
    if (!token) throw new Error("Abre la app con #admin y guarda tu clave de GitHub una vez.");
    window.PRESETS.push(entry);
    try { await saveToGitHub(token, buildFile()); } catch (e) { window.PRESETS.pop(); throw e; }
  };
  window.canPublishPresets = () => { try { return !!localStorage.getItem(TOKEN_KEY); } catch (_) { return false; } };

  // Se activa al cargar con #admin, o si escribes #admin con la página ya abierta
  window.addEventListener("hashchange", () => window.EditorApp && init());
  if (window.EditorApp) init(); else window.addEventListener("editor-ready", init, { once: true });
})();
