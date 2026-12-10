// =================== EN VIVO ===================
// Sesión de concierto: las fotos que la cámara pasa al celular (Creators' App con transferencia
// automática, o un lector USB‑C de la tarjeta) se traen a una galería de sesión, las nuevas primero.
// Tocar una abre el editor directo en Presets; con ★ se marca para la carpeta "Marcadas".
(() => {
  const $ = (id) => document.getElementById(id);
  const KEY = "jayp-live-marks";
  const list = [];                         // { f, key, url, mark, edited }
  let filter = "all";
  const marks = new Set(JSON.parse(localStorage.getItem(KEY) || "[]"));
  const saveMarks = () => localStorage.setItem(KEY, JSON.stringify([...marks]));
  const keyOf = (f) => `${f.name}|${f.size}|${f.lastModified}`;
  const view = () => (filter === "mark" ? list.filter((x) => x.mark) : list);

  async function thumb(f) {
    try {
      if (window.RawLoader && RawLoader.isRaw(f)) {
        const { canvas } = await RawLoader.load(f, () => {}, { previewOnly: true });
        const t = document.createElement("canvas"), k = 360 / Math.max(canvas.width, canvas.height);
        t.width = canvas.width * k; t.height = canvas.height * k; t.getContext("2d").drawImage(canvas, 0, 0, t.width, t.height);
        return t.toDataURL("image/jpeg", 0.8);
      }
    } catch (e) {}
    return URL.createObjectURL(f);
  }

  async function add(files) {
    let nuevas = 0;
    const fresh = [...files].filter((f) => { const k = keyOf(f); if (list.some((x) => x.key === k)) return false; nuevas++; return true; })
      .sort((a, b) => b.lastModified - a.lastModified);
    for (const f of fresh.reverse()) list.unshift({ f, key: keyOf(f), url: "", mark: marks.has(keyOf(f)) });
    render(); status(nuevas ? `${nuevas} foto${nuevas > 1 ? "s" : ""} nueva${nuevas > 1 ? "s" : ""}` : "No hay fotos nuevas");
    for (const x of list) if (!x.url) { x.url = await thumb(x.f); render(); }
  }

  function status(t) { const s = $("liveStatus"); s.textContent = t; s.classList.add("on"); clearTimeout(status.t); status.t = setTimeout(() => s.classList.remove("on"), 2200); }

  function render() {
    const g = $("liveGrid"), v = view();
    $("liveCount").textContent = `${list.length} en la sesión · ${list.filter((x) => x.mark).length} marcadas`;
    $("liveEmpty").hidden = list.length > 0;
    g.innerHTML = "";
    v.forEach((x, i) => {
      const d = document.createElement("div"); d.className = "live-cell" + (x.mark ? " marked" : "") + (x.edited ? " edited" : "");
      d.innerHTML = `<img alt="" ${x.url ? `src="${x.url}"` : ""}><button type="button" class="live-star" aria-label="Marcar">★</button>${i === 0 && filter === "all" ? '<span class="live-new">Nueva</span>' : ""}`;
      d.querySelector("img").onclick = () => open(v, i);
      d.querySelector(".live-star").onclick = (e) => { e.stopPropagation(); toggle(x); };
      g.appendChild(d);
    });
  }
  function toggle(x) { x.mark = !x.mark; x.mark ? marks.add(x.key) : marks.delete(x.key); saveMarks(); render(); syncStar(); }

  let current = null;
  async function open(v, i) {
    current = v; document.body.classList.add("live-session");
    await EditorApp.openFromRoll(v.map((x) => x.f), i);
    EditorApp.openTool("presets");
    syncStar();
  }
  const curItem = () => { if (!current || !document.body.classList.contains("live-session")) return null; const n = EditorApp.state.fileName; return current.find((x) => x.f.name.replace(/\.[^.]+$/, "") === n); };
  function syncStar() { const x = curItem(), b = $("liveMark"); if (b) b.classList.toggle("on", !!(x && x.mark)); }

  // marcar desde el editor
  $("liveMark").onclick = () => { const x = curItem(); if (!x) return; toggle(x); status(x.mark ? "Marcada ★" : "Desmarcada"); };
  // al cambiar de foto deslizando, actualizar la estrella
  new MutationObserver(syncStar).observe($("rollPos"), { childList: true, characterData: true, subtree: true });
  // al salir del editor: marcar como editada y quitar el modo sesión
  const prevLeave = window.onLeaveEditor;
  window.onLeaveEditor = (t, name) => {
    prevLeave && prevLeave(t, name);
    if (document.body.classList.contains("live-session")) {
      const x = list.find((y) => y.f.name.replace(/\.[^.]+$/, "") === name); if (x) { x.edited = true; x.url = t; }
      document.body.classList.remove("live-session"); render();
    }
  };

  $("liveIn").onchange = (e) => { add(e.target.files); e.target.value = ""; };
  $("livePull").onclick = () => $("liveIn").click();
  document.querySelectorAll(".live-tabs button").forEach((b) => (b.onclick = () => {
    filter = b.dataset.f; document.querySelectorAll(".live-tabs button").forEach((c) => c.classList.toggle("active", c === b)); render(); }));
  $("liveDlv").onclick = () => { const m = list.filter((x) => x.mark).map((x) => x.f); if (!m.length) { status("Marca con ★ las fotos del cliente"); return; } window.openDelivery(m); };
  $("liveHelpBtn").onclick = () => ($("liveHelp").hidden = !$("liveHelp").hidden);
  // al volver a la app (después de disparar), recordar traer las nuevas
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && list.length && !$("liveView").hidden && $("editor").hidden) status("¿Tomaste más? Toca “Traer nuevas”");
  });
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
