// =================== EN VIVO ===================
// Sesión de concierto: las fotos que la cámara pasa al celular (Creators' App con transferencia
// automática, o un lector USB‑C de la tarjeta) se traen a una galería de sesión, las nuevas primero.
// Tocar una abre el editor directo en Presets; con ★ se marca para la carpeta "Marcadas".
(() => {
  const $ = (id) => document.getElementById(id);
  const KEY = "jayp-live-marks", AUTO_KEY = "jayp-live-autolook";
  const list = [];                         // fotos de la cámara: { f, key, url, mark, edited }
  const edits = [];                        // fotos editadas que descargaste: { f, url }
  const downloaded = new Set();            // nombres de las descargas (para no meterlas a la sesión)
  let filter = "all";
  const marks = new Set(JSON.parse(localStorage.getItem(KEY) || "[]"));
  const saveMarks = () => localStorage.setItem(KEY, JSON.stringify([...marks]));
  let autoLook = (() => { try { return JSON.parse(localStorage.getItem(AUTO_KEY) || "null"); } catch (e) { return null; } })();
  const keyOf = (f) => `${f.name}|${f.size}|${f.lastModified}`;
  const view = () => (filter === "mark" ? list.filter((x) => x.mark) : filter === "edit" ? edits : list);
  const editorOpen = () => !$("editor").hidden;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const lookOf = (x) => (window.EditorApp && EditorApp.editOf(x.f)) || null;

  // miniatura grande (2 por fila) con la edición aplicada, para elegir sin abrir el editor
  async function thumb(f, look) {
    try {
      let img;
      if (window.RawLoader && RawLoader.isRaw(f)) img = (await RawLoader.load(f, () => {}, { previewOnly: true })).canvas;
      else img = await createImageBitmap(f);
      if (look && window.EditorApp) {
        while (editorOpen()) await wait(500);          // no tocar el editor mientras lo usas
        return (await EditorApp.renderLook(img, look, 900)).toDataURL("image/jpeg", 0.85);
      }
      const t = document.createElement("canvas"), k = Math.min(1, 900 / Math.max(img.width, img.height));
      t.width = Math.round(img.width * k); t.height = Math.round(img.height * k); t.getContext("2d").drawImage(img, 0, 0, t.width, t.height);
      return t.toDataURL("image/jpeg", 0.85);
    } catch (e) { return URL.createObjectURL(f); }
  }
  let thumbQ = Promise.resolve();
  const rethumb = (x) => (thumbQ = thumbQ.then(async () => { x.url = await thumb(x.f, lookOf(x)); render(); }));

  const isOwnDownload = (f) => [...downloaded].some((n) => f.name === n || f.name.endsWith("-" + n) || f.name.endsWith(n));

  async function add(files) {
    let nuevas = 0;
    const fresh = [...files].filter((f) => { if (isOwnDownload(f)) return false; const k = keyOf(f); if (list.some((x) => x.key === k)) return false; nuevas++; return true; })
      .sort((a, b) => b.lastModified - a.lastModified);
    for (const f of fresh.reverse()) {
      const x = { f, key: keyOf(f), url: "", mark: marks.has(keyOf(f)) };
      if (autoLook && window.EditorApp) { EditorApp.setEdit(f, autoLook); x.edited = true; }   // edición automática a las entrantes
      list.unshift(x);
    }
    if (filter === "edit") setFilter("all");
    render(); if (nuevas) status(`${nuevas} foto${nuevas > 1 ? "s" : ""} nueva${nuevas > 1 ? "s" : ""}${autoLook ? " · con tu edición" : ""}`);
    for (const x of list) if (!x.url) rethumb(x);
  }

  function status(t) { const s = $("liveStatus"); s.textContent = t; s.classList.add("on"); clearTimeout(status.t); status.t = setTimeout(() => s.classList.remove("on"), 2400); }

  function render() {
    const g = $("liveGrid"), v = view();
    $("liveCount").textContent = `${list.length} en la sesión · ${list.filter((x) => x.mark).length} marcadas · ${edits.length} editadas`;
    $("liveEmpty").hidden = v.length > 0;
    $("liveEmpty").innerHTML = filter === "edit" ? "Aquí aparecen las fotos que editas y descargas."
      : filter === "mark" ? "Marca con ★ las fotos que te gustan."
      : "Aún no hay fotos en la sesión. Conecta la cámara por cable y dispara: aparecen aquí solas, la más reciente primero.";
    $("liveAutoBar").hidden = !autoLook;
    g.innerHTML = "";
    v.forEach((x, i) => {
      const d = document.createElement("div"); d.className = "live-cell" + (x.mark ? " marked" : "") + (x.edited && filter !== "edit" ? " edited" : "");
      d.innerHTML = `<img alt="" ${x.url ? `src="${x.url}"` : ""}>` + (filter === "edit" ? "" : `<button type="button" class="live-star" aria-label="Marcar">★</button>`)
        + (i === 0 && filter === "all" ? '<span class="live-new">Nueva</span>' : "");
      d.querySelector("img").onclick = () => open(v, i);
      const st = d.querySelector(".live-star"); if (st) st.onclick = (e) => { e.stopPropagation(); toggle(x); };
      g.appendChild(d);
    });
  }
  function toggle(x) {
    x.mark = !x.mark; x.mark ? marks.add(x.key) : marks.delete(x.key); saveMarks();
    if (x.mark && autoLook && !lookOf(x) && window.EditorApp) { EditorApp.setEdit(x.f, autoLook); x.edited = true; rethumb(x); }
    render(); syncStar();
  }
  function setFilter(f) { filter = f; document.querySelectorAll(".live-tabs button").forEach((c) => c.classList.toggle("active", c.dataset.f === f)); render(); }

  let current = null;
  async function open(v, i) {
    current = v; document.body.classList.toggle("live-session", filter !== "edit");
    await EditorApp.openFromRoll(v.map((x) => x.f), i);
    EditorApp.openTool("presets");
    syncStar();
  }
  const curItem = () => { if (!current || !document.body.classList.contains("live-session")) return null; const n = EditorApp.state.fileName; return current.find((x) => x.f.name.replace(/\.[^.]+$/, "") === n); };
  function syncStar() { const x = curItem(), b = $("liveMark"); if (b) b.classList.toggle("on", !!(x && x.mark)); }

  // marcar desde el editor
  $("liveMark").onclick = () => { const x = curItem(); if (!x) return; toggle(x); status(x.mark ? "Marcada ★" : "Desmarcada"); };
  new MutationObserver(syncStar).observe($("rollPos"), { childList: true, characterData: true, subtree: true });
  // al salir del editor: refrescar las miniaturas de las fotos que editaste
  const prevLeave = window.onLeaveEditor;
  window.onLeaveEditor = (t, name) => {
    prevLeave && prevLeave(t, name);
    if (document.body.classList.contains("live-session")) {
      list.forEach((x) => { const lk = lookOf(x); const was = x.lookSig, now = lk ? JSON.stringify(lk) : ""; if (was !== now) { x.lookSig = now; if (lk) x.edited = true; rethumb(x); } });
      document.body.classList.remove("live-session"); render();
    }
  };

  // ---- Descargas: la foto editada va a "Editadas" (no a la sesión) ----
  const prevDl = window.onDownloaded;
  window.onDownloaded = (blob, name, src) => {
    prevDl && prevDl(blob, name, src);
    downloaded.add(name);
    const f = new File([blob], name, { type: "image/jpeg", lastModified: Date.now() });
    const e = { f, url: URL.createObjectURL(blob) };
    const i = edits.findIndex((y) => y.f.name === name); i >= 0 ? edits.splice(i, 1, e) : edits.unshift(e);
    const x = list.find((y) => y.f.name.replace(/\.[^.]+$/, "") === src); if (x) x.edited = true;
    render();
  };

  // ---- "Aplicar a todas": la edición de esta foto se vuelve la edición automática ----
  const applyBtn = document.createElement("button");
  applyBtn.type = "button"; applyBtn.id = "liveApply"; applyBtn.className = "live-apply";
  applyBtn.textContent = "Aplicar a marcadas y entrantes";
  $("editor").appendChild(applyBtn);
  applyBtn.onclick = () => {
    const look = EditorApp.currentLook(); delete look.c;                 // el recorte es de cada foto
    autoLook = look; localStorage.setItem(AUTO_KEY, JSON.stringify(look));
    const d = new Date(), name = `En vivo ${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`;
    EditorApp.saveMyPreset(name, look);
    let n = 0;
    list.forEach((x) => { if (x.mark && !(current && curItem() === x)) { EditorApp.setEdit(x.f, look); x.edited = true; n++; rethumb(x); } });
    const cur = curItem(); if (cur) cur.edited = true;
    status(`Guardado como "${name}" · aplicado a ${n} marcada${n === 1 ? "" : "s"} y a las que entren`);
    applyBtn.classList.add("done"); applyBtn.textContent = "✓ Aplicado"; setTimeout(() => { applyBtn.classList.remove("done"); applyBtn.textContent = "Aplicar a marcadas y entrantes"; }, 2200);
  };
  $("liveAutoOff").onclick = () => { autoLook = null; localStorage.removeItem(AUTO_KEY); render(); status("Edición automática desactivada"); };

  // ---- Descargar todas las marcadas de un tirón (con su edición) ----
  $("liveDlAll").onclick = async () => {
    const m = list.filter((x) => x.mark); if (!m.length) { status("Marca con ★ las fotos que quieres descargar"); return; }
    const btn = $("liveDlAll"); btn.disabled = true;
    for (let k = 0; k < m.length; k++) {
      btn.textContent = `Descargando ${k + 1} de ${m.length}…`;
      const x = m[k];
      try {
        const look = lookOf(x) || autoLook || {};
        const img = await EditorApp.decodeAny(x.f);
        const c = await EditorApp.renderLook(img, look, EditorApp.EXPORT_MAX);
        const blob = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.92));
        const base = x.f.name.replace(/\.[^.]+$/, ""), name = `${base}-${look.p || "editada"}.jpg`;
        window.onDownloaded(blob, name, base);
        const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 8000);
        await wait(700);
      } catch (e) { status(`No se pudo descargar ${x.f.name}`); }
    }
    btn.disabled = false; btn.textContent = "⇩ Descargar marcadas";
    status(`${m.length} foto${m.length > 1 ? "s" : ""} guardada${m.length > 1 ? "s" : ""} en Fotos`);
  };

  // ---- Aviso rojo de la cámara (app nativa): solo en En vivo, nunca dentro del editor ----
  const UI = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.jayp;
  if (UI) {
    let last = null;
    const tell = () => { const on = !$("liveView").hidden && $("editor").hidden; if (on !== last) { last = on; UI.postMessage({ cmd: "ui", live: on }); } };
    const mo = new MutationObserver(tell);
    [$("liveView"), $("editor")].forEach((el) => mo.observe(el, { attributes: true, attributeFilter: ["hidden"] }));
    tell();
  }

  // ---- Monitor: la app nativa muestra la imagen en vivo de la cámara con LUTs ----
  if (UI) {
    const mon = document.createElement("button"); mon.type = "button"; mon.id = "liveMonitor"; mon.className = "live-monitor";
    mon.innerHTML = "<span>🎥</span><b>Monitor</b><small>Ver la cámara en vivo con LUTs</small>";
    $("livePull").before(mon);
    const lutList = () => (window.PRESETS || []).filter((p) => p.lut);
    mon.onclick = () => UI.postMessage({ cmd: "monitor", luts: lutList().map((p) => p.name) });
    window.__jpLut = async (i) => {
      const p = lutList()[i]; if (!p) return;
      try { const t = await (await fetch(p.lut)).text(); UI.postMessage({ cmd: "monitorLut", i, text: t }); }
      catch (e) { UI.postMessage({ cmd: "monitorLut", i: -1 }); }
    };
  }

  $("liveIn").onchange = (e) => { add(e.target.files); e.target.value = ""; };
  $("livePull").onclick = () => $("liveIn").click();
  document.querySelectorAll(".live-tabs button").forEach((b) => (b.onclick = () => setFilter(b.dataset.f)));
  $("liveDlv").onclick = () => { const m = list.filter((x) => x.mark).map((x) => x.f); if (!m.length) { status("Marca con ★ las fotos del cliente"); return; } window.openDelivery(m); };
  $("liveHelpBtn").onclick = () => ($("liveHelp").hidden = !$("liveHelp").hidden);
  // ---- App nativa de iPhone: las fotos nuevas de la galería llegan solas ----
  const NATIVE = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.jayp;
  if (NATIVE) {
    const box = $("liveAuto"), chk = $("liveAutoOn"); box.hidden = false;
    let queue = Promise.resolve();
    window.JayPNative = {
      newPhotos(arr) {
        arr.forEach((p) => (queue = queue.then(async () => {
          try {
            const r = await fetch("jayp-photo://asset?id=" + encodeURIComponent(p.id)); if (!r.ok) throw new Error(r.status);
            const b = await r.blob();
            await add([new File([b], p.name, { type: b.type, lastModified: Math.round(p.t) })]);
          } catch (e) { status("No se pudo leer " + p.name); }
        })));
      },
      denied() { chk.checked = false; localStorage.removeItem("jayp-live-auto"); status("Permite el acceso a Fotos en Ajustes › JayP"); },
    };
    const set = (on) => { chk.checked = on; on ? localStorage.setItem("jayp-live-auto", "1") : localStorage.removeItem("jayp-live-auto");
      NATIVE.postMessage({ cmd: on ? "watch" : "stop" }); if (on) status("Vigilando tu galería: dispara y aparecen aquí"); };
    chk.onchange = () => set(chk.checked);
    if (localStorage.getItem("jayp-live-auto")) set(true);
  }
  render();
})();
