// =================== COMUNIDAD ===================
// Cualquier persona arma packs con sus LUTs (.cube) y les pone precio (máximo $5 por pack).
// Por ahora es solo la estructura: los packs se guardan en este dispositivo (IndexedDB) como borrador,
// se pueden usar en tus fotos, y "Publicar" / "Comprar" quedan para cuando haya cuentas y pagos.
// El modelo de datos ya es el que se subiría al servidor (ver packToServer).
(() => {
  const $ = (id) => document.getElementById(id);
  const MAX_PRICE = 5;                 // tope por pack (el servidor también tendrá que validarlo)
  const MAX_LUTS = 30;
  const clampPrice = (v) => { const n = Math.round(Math.max(0, Math.min(MAX_PRICE, +v || 0)) * 100) / 100; return n; };
  const money = (v) => (v > 0 ? "$" + v.toFixed(2).replace(/\.00$/, "") : "Gratis");
  const esc = (s) => String(s || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  // ---------- almacenamiento local (IndexedDB) ----------
  const DB = "jayp-community", STORE = "packs";
  const db = () => new Promise((ok, ko) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: "id" });
    r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error);
  });
  const tx = async (mode, fn) => { const d = await db(); return new Promise((ok, ko) => {
    const t = d.transaction(STORE, mode), s = t.objectStore(STORE), r = fn(s);
    t.oncomplete = () => ok(r && r.result); t.onerror = () => ko(t.error); }); };
  const allPacks = () => tx("readonly", (s) => s.getAll()).then((l) => (l || []).sort((a, b) => b.updatedAt - a.updatedAt));
  const savePack = (p) => tx("readwrite", (s) => s.put(p));
  const deletePack = (id) => tx("readwrite", (s) => s.delete(id));

  // lo que se mandará al servidor cuando exista (los archivos .cube van aparte, como subida)
  const packToServer = (p) => ({ id: p.id, name: p.name, description: p.desc, price: clampPrice(p.price), currency: "USD",
    luts: p.luts.map((l) => ({ name: l.name, size: l.size })), status: p.status });
  window.JayPCommunity = { MAX_PRICE, clampPrice, allPacks, packToServer };

  // ---------- validar un .cube ----------
  async function readCube(file) {
    const text = await file.text();
    let size = 0, n = 0;
    for (const raw of text.split(/\r?\n/)) {
      const line = raw.trim(); if (!line || line[0] === "#") continue;
      if (line.startsWith("LUT_3D_SIZE")) { size = parseInt(line.split(/\s+/)[1], 10); continue; }
      if (/^[-\d.]/.test(line) && line.split(/\s+/).length >= 3) n++;
    }
    if (!size || n !== size * size * size) throw new Error("no es un LUT 3D .cube válido");
    return { name: file.name.replace(/\.cube$/i, "").replace(/[_-]+/g, " ").trim(), text, size };
  }

  // ---------- usar un pack en el editor (sus LUTs aparecen en Presets) ----------
  const urls = new Map();
  function useInEditor(p, on) {
    window.PRESETS = window.PRESETS.filter((x) => !x.id.startsWith("cm-" + p.id + "-"));
    (urls.get(p.id) || []).forEach((u) => URL.revokeObjectURL(u)); urls.delete(p.id);
    if (on) {
      const list = p.luts.map((l, i) => {
        const u = URL.createObjectURL(new Blob([l.text], { type: "text/plain" }));
        return { u, preset: { id: `cm-${p.id}-${i}`, name: l.name, category: p.name, lut: u } };
      });
      urls.set(p.id, list.map((x) => x.u));
      window.PRESETS.push(...list.map((x) => x.preset));
    }
    if (window.EditorApp && EditorApp.rebuildPresets) EditorApp.rebuildPresets();
  }

  // ---------- pantalla ----------
  const view = document.querySelector('.home-view[data-view="creadores"]');
  if (!view) return;
  // pestañas Creadores | Comunidad
  const seg = document.createElement("div"); seg.className = "cm-seg";
  seg.innerHTML = '<button type="button" class="active" data-s="creadores">Creadores</button><button type="button" data-s="comunidad">Comunidad</button><button type="button" data-s="pronto">Próximamente</button>';
  view.querySelector(".h-title").after(seg);
  const creatorsPart = [...view.children].filter((el) => el !== seg && !el.classList.contains("h-title"));
  const cm = document.createElement("div"); cm.className = "cm"; cm.hidden = true;
  cm.innerHTML = `
    <p class="dz-sub">Crea tus propios LUTs y arma packs para la comunidad. Precio máximo <b>$${MAX_PRICE}</b> por pack.</p>
    <button type="button" class="cm-new" id="cmNew"><b>+</b> Crear pack</button>
    <h3 class="cm-h">Mis packs</h3>
    <div class="cm-grid" id="cmMine"></div>
    <p class="cm-empty" id="cmMineEmpty">Aún no tienes packs. Toca <b>Crear pack</b> y sube tus archivos .cube.</p>
    <h3 class="cm-h">Explorar</h3>
    <div class="cm-soon">🌎 Aquí aparecerán los packs que publique la comunidad. <small>Publicar y comprar: próximamente.</small></div>`;
  view.appendChild(cm);
  // Próximamente: hoja de ruta (guía de lo que sigue por programar)
  const ROADMAP = [
    { ic: "📰", t: "Red social · Feed", d: "Creadores y usuarios suben sus fotos; las publicaciones de cada persona aparecen en un feed.", tag: "Por programar" },
    { ic: "🗂", t: "Perfil y portafolio", d: "Cada persona arma su portafolio fotográfico (y más adelante de video), ordenado por proyectos y estilos.", tag: "Por programar" },
    { ic: "🔗", t: "Link de portafolio", d: "Un link para compartir que abre el portafolio aparte, sin necesitar la app.", tag: "Por programar" },
    { ic: "🤝", t: "Contratación por ciudad", d: "Publica que necesitas a alguien para editar, tomar fotos o cubrir un evento. Los postulantes aparecen con su perfil y sus fotos; filtra por ciudad.", tag: "Por programar" },
    { ic: "🎥", t: "Video · Celular como monitor", d: "La cámara por cable muestra su imagen en vivo en el celular, con LUTs y ayudas de previsualización. Por USB llega con poco retraso (no es cero, como un monitor HDMI).", tag: "Por probar" },
    { ic: "🛒", t: "Venta de packs de LUTs", d: "Publicar y vender packs de la Comunidad (máx. $5), con pagos y cuentas.", tag: "Estructura lista" },
  ];
  const soon = document.createElement("div"); soon.className = "cm-roadmap"; soon.hidden = true;
  soon.innerHTML = `<p class="dz-sub">Lo que viene en JayP.</p>` + ROADMAP.map((r) =>
    `<div class="rm-box"><span class="rm-ic">${r.ic}</span><div><b>${r.t}</b><p>${r.d}</p><em>${r.tag}</em></div></div>`).join("");
  view.appendChild(soon);
  seg.querySelectorAll("button").forEach((b) => (b.onclick = () => {
    seg.querySelectorAll("button").forEach((x) => x.classList.toggle("active", x === b));
    const s = b.dataset.s;
    cm.hidden = s !== "comunidad"; soon.hidden = s !== "pronto"; creatorsPart.forEach((el) => (el.hidden = s !== "creadores"));
    if (s === "comunidad") render();
  }));

  async function render() {
    const packs = await allPacks().catch(() => []);
    const g = $("cmMine"); g.innerHTML = "";
    $("cmMineEmpty").hidden = packs.length > 0;
    packs.forEach((p) => {
      const b = document.createElement("button"); b.type = "button"; b.className = "cm-card";
      b.innerHTML = `<div class="cm-cover" style="${cover(p)}"><span>${p.luts.length} LUT${p.luts.length === 1 ? "" : "s"}</span></div>
        <div class="cm-info"><b>${esc(p.name)}</b><small>${p.status === "draft" ? "Borrador" : "Publicado"}${p.inEditor ? " · en tus presets" : ""}</small></div>
        <em class="cm-price">${money(p.price)}</em>`;
      b.onclick = () => openPack(p);
      g.appendChild(b);
    });
  }
  const cover = (p) => { let h = 0; for (const ch of p.id) h = (h * 31 + ch.charCodeAt(0)) % 360;
    return `background:linear-gradient(135deg,hsl(${h} 70% 45%),hsl(${(h + 60) % 360} 70% 25%))`; };

  // ---------- hoja para crear / editar ----------
  const sheet = document.createElement("div"); sheet.className = "cm-sheet"; sheet.hidden = true;
  sheet.innerHTML = `<div class="cm-card-sheet">
      <div class="cm-top"><button type="button" class="cm-x" id="cmClose" aria-label="Cerrar">✕</button><b id="cmTitle">Nuevo pack</b><span></span></div>
      <label class="cm-f">Nombre del pack<input id="cmName" maxlength="40" placeholder="Ej. Noches de concierto"></label>
      <label class="cm-f">Descripción<textarea id="cmDesc" maxlength="240" rows="2" placeholder="¿Para qué fotos funciona?"></textarea></label>
      <label class="cm-f">Precio (USD)
        <div class="cm-price-row"><span>$</span><input id="cmPrice" type="number" inputmode="decimal" min="0" max="${MAX_PRICE}" step="0.5" value="3"><small>Máximo $${MAX_PRICE} · 0 = gratis</small></div>
      </label>
      <div class="cm-f">LUTs del pack <small id="cmCount"></small></div>
      <div class="cm-luts" id="cmLuts"></div>
      <button type="button" class="cm-add" id="cmAdd">+ Agregar LUTs (.cube)</button>
      <input type="file" id="cmFiles" accept=".cube" multiple hidden>
      <p class="cm-err" id="cmErr"></p>
      <div class="cm-actions">
        <button type="button" class="btn ghost" id="cmSave">Guardar borrador</button>
        <button type="button" class="btn primary" id="cmPublish" disabled>Publicar · pronto</button>
      </div>
    </div>`;
  document.body.appendChild(sheet);
  let draft = null;
  const err = (t) => ($("cmErr").textContent = t || "");
  function drawLuts() {
    const box = $("cmLuts"); box.innerHTML = "";
    draft.luts.forEach((l, i) => {
      const r = document.createElement("div"); r.className = "cm-lut";
      r.innerHTML = `<i>${l.size}³</i><input value="${esc(l.name)}" maxlength="30" aria-label="Nombre del LUT"><button type="button" aria-label="Quitar">✕</button>`;
      r.querySelector("input").oninput = (e) => (l.name = e.target.value);
      r.querySelector("button").onclick = () => { draft.luts.splice(i, 1); drawLuts(); };
      box.appendChild(r);
    });
    $("cmCount").textContent = draft.luts.length ? `${draft.luts.length}/${MAX_LUTS}` : "";
  }
  function openEditor(p) {
    draft = p ? JSON.parse(JSON.stringify(p)) : { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name: "", desc: "", price: 3, luts: [], status: "draft", createdAt: Date.now() };
    $("cmTitle").textContent = p ? "Editar pack" : "Nuevo pack";
    $("cmName").value = draft.name; $("cmDesc").value = draft.desc; $("cmPrice").value = draft.price;
    err(""); drawLuts(); sheet.hidden = false;
  }
  $("cmNew").onclick = () => openEditor(null);
  $("cmClose").onclick = () => (sheet.hidden = true);
  sheet.onclick = (e) => { if (e.target === sheet) sheet.hidden = true; };
  $("cmPrice").onchange = (e) => { const v = clampPrice(e.target.value); if (+e.target.value > MAX_PRICE) err(`El precio máximo es $${MAX_PRICE}`); e.target.value = v; };
  $("cmAdd").onclick = () => { $("cmFiles").value = ""; $("cmFiles").click(); };
  $("cmFiles").onchange = async (e) => {
    const bad = [];
    for (const f of e.target.files) {
      if (draft.luts.length >= MAX_LUTS) { bad.push(`máximo ${MAX_LUTS} LUTs`); break; }
      try { draft.luts.push(await readCube(f)); } catch (x) { bad.push(`${f.name}: ${x.message}`); }
    }
    err(bad.join(" · ")); drawLuts();
  };
  $("cmSave").onclick = async () => {
    draft.name = $("cmName").value.trim(); draft.desc = $("cmDesc").value.trim(); draft.price = clampPrice($("cmPrice").value);
    if (!draft.name) return err("Ponle un nombre al pack");
    if (!draft.luts.length) return err("Agrega al menos un LUT (.cube)");
    draft.updatedAt = Date.now();
    await savePack(draft);
    if (draft.inEditor) useInEditor(draft, true);
    sheet.hidden = true; render();
  };

  // ---------- detalle del pack ----------
  const page = document.createElement("div"); page.className = "cm-sheet"; page.hidden = true;
  document.body.appendChild(page);
  function openPack(p) {
    page.innerHTML = `<div class="cm-card-sheet">
      <div class="cm-top"><button type="button" class="cm-x" aria-label="Cerrar">✕</button><b>${esc(p.name)}</b><span></span></div>
      <div class="cm-hero" style="${cover(p)}"><em>${money(p.price)}</em></div>
      ${p.desc ? `<p class="cm-desc">${esc(p.desc)}</p>` : ""}
      <div class="cm-f">${p.luts.length} LUT${p.luts.length === 1 ? "" : "s"}</div>
      <div class="cm-chips">${p.luts.map((l) => `<span>${esc(l.name)}</span>`).join("")}</div>
      <div class="cm-actions col">
        <button type="button" class="btn primary" data-a="use">${p.inEditor ? "Quitar de mis presets" : "Usar en mis fotos"}</button>
        <button type="button" class="btn ghost" data-a="edit">Editar pack</button>
        <button type="button" class="btn ghost" data-a="buy" disabled>Comprar ${money(p.price)} · pronto</button>
        <button type="button" class="link cm-del" data-a="del">Eliminar pack</button>
      </div></div>`;
    page.hidden = false;
    page.querySelector(".cm-x").onclick = () => (page.hidden = true);
    page.onclick = (e) => { if (e.target === page) page.hidden = true; };
    page.querySelector('[data-a="use"]').onclick = async () => {
      p.inEditor = !p.inEditor; await savePack(p); useInEditor(p, p.inEditor); page.hidden = true; render();
    };
    page.querySelector('[data-a="edit"]').onclick = () => { page.hidden = true; openEditor(p); };
    page.querySelector('[data-a="del"]').onclick = async () => {
      if (!confirm(`¿Eliminar el pack "${p.name}"?`)) return;
      useInEditor(p, false); await deletePack(p.id); page.hidden = true; render();
    };
  }

  // al abrir la app, los packs marcados "usar en mis fotos" vuelven a aparecer en Presets
  allPacks().then((l) => l.filter((p) => p.inEditor).forEach((p) => useInEditor(p, true))).catch(() => {});
})();
