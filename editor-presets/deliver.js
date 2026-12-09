// =================== ENTREGA A CLIENTE ===================
// El fotógrafo elige las fotos y 2 ediciones; la app revela cada foto con las dos, las sube a GitHub
// (un solo commit) y da un link a cliente.html, que se abre sin la app: el cliente compara, elige y descarga.
(() => {
  const $ = (id) => document.getElementById(id);
  const GH = { owner: "juanjpsr23", repo: "Javascript", branch: "claude/photo-editor-presets-platform-jgx7vs", dir: "editor-presets/galerias" };
  const TOKEN_KEY = "editor-presets-gh-token";
  const MAX = 2400;
  let files = [];

  function fillSelect(sel, def) {
    const looks = EditorApp.allLooks(); sel.innerHTML = "";
    looks.forEach((l) => { const o = document.createElement("option"); o.value = l.id; o.textContent = l.name; sel.appendChild(o); });
    sel.value = looks.some((l) => l.id === def) ? def : looks[Math.min(2, looks.length - 1)].id;
  }
  function open(pre) {
    files = pre ? [...pre] : [];
    fillSelect($("dlvA"), localStorage.getItem("jayp-dlv-a") || ""); fillSelect($("dlvB"), localStorage.getItem("jayp-dlv-b") || "bn");
    $("dlvTitle").value = ""; $("dlvOut").hidden = true; $("dlvGo").disabled = false; $("dlvGo").textContent = "Crear link";
    $("dlvNoKey").hidden = !!localStorage.getItem(TOKEN_KEY);
    renderFiles(); $("dlvSheet").hidden = false;
  }
  function renderFiles() {
    const g = $("dlvFiles"); g.innerHTML = "";
    files.forEach((f, i) => { const d = document.createElement("div"); d.className = "dlv-f"; d.textContent = f.name; const x = document.createElement("button"); x.type = "button"; x.textContent = "×"; x.onclick = () => { files.splice(i, 1); renderFiles(); }; d.appendChild(x); g.appendChild(d); });
    $("dlvCount").textContent = files.length ? `${files.length} foto${files.length > 1 ? "s" : ""}` : "Ninguna foto aún";
  }
  const b64 = (buf) => { const u = new Uint8Array(buf); let s = ""; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
  async function gh(token, path, method = "GET", body) {
    const r = await fetch(`https://api.github.com/repos/${GH.owner}/${GH.repo}/${path}`, { method, headers: { Authorization: "Bearer " + token, Accept: "application/vnd.github+json" }, body: body && JSON.stringify(body), cache: "no-store" });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).message || r.statusText);
    return r.json();
  }
  const toBlob = (c) => new Promise((r) => c.toBlob(r, "image/jpeg", 0.9));
  const slug = (t) => t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30);

  async function go() {
    const token = localStorage.getItem(TOKEN_KEY);
    if (!token) { $("dlvNoKey").hidden = false; return; }
    if (!files.length) { alert("Elige las fotos del cliente"); return; }
    const looks = EditorApp.allLooks(), A = looks.find((l) => l.id === $("dlvA").value), B = looks.find((l) => l.id === $("dlvB").value);
    localStorage.setItem("jayp-dlv-a", A.id); localStorage.setItem("jayp-dlv-b", B.id);
    const title = $("dlvTitle").value.trim() || "Tus fotos";
    const id = (slug(title) || "galeria") + "-" + Math.random().toString(36).slice(2, 8);
    const btn = $("dlvGo"); btn.disabled = true;
    const say = (t) => (btn.textContent = t);
    try {
      const tree = [], photos = [];
      for (let i = 0; i < files.length; i++) {
        say(`Revelando ${i + 1} de ${files.length}…`);
        const img = await EditorApp.decodeAny(files[i]), n = String(i + 1).padStart(2, "0"), ph = { name: files[i].name.replace(/\.[^.]+$/, "") };
        for (const [k, L] of [["a", A], ["b", B]]) {
          const c = await EditorApp.renderLook(img, L.look, MAX), blob = await toBlob(c);
          say(`Subiendo ${i + 1} de ${files.length}…`);
          const bl = await gh(token, "git/blobs", "POST", { content: b64(await blob.arrayBuffer()), encoding: "base64" });
          tree.push({ path: `${GH.dir}/${id}/${n}-${k}.jpg`, mode: "100644", type: "blob", sha: bl.sha }); ph[k] = `${n}-${k}.jpg`;
          if (k === "a") { ph.w = c.width; ph.h = c.height; }
        }
        photos.push(ph);
      }
      const meta = { title, created: new Date().toISOString(), options: [A.name, B.name], photos };
      const mb = await gh(token, "git/blobs", "POST", { content: b64(new TextEncoder().encode(JSON.stringify(meta, null, 1))), encoding: "base64" });
      tree.push({ path: `${GH.dir}/${id}/galeria.json`, mode: "100644", type: "blob", sha: mb.sha });
      say("Publicando…");
      const ref = await gh(token, `git/ref/heads/${GH.branch}`), head = await gh(token, `git/commits/${ref.object.sha}`);
      const t = await gh(token, "git/trees", "POST", { base_tree: head.tree.sha, tree });
      const cm = await gh(token, "git/commits", "POST", { message: `Entrega a cliente: ${title}`, tree: t.sha, parents: [ref.object.sha] });
      await gh(token, `git/refs/heads/${GH.branch}`, "PATCH", { sha: cm.sha });
      const link = new URL(`cliente.html?g=${id}`, location.href).href.replace(/#.*$/, "");
      $("dlvLink").value = link; $("dlvOut").hidden = false; say("¡Listo!");
      const list = JSON.parse(localStorage.getItem("jayp-deliveries") || "[]"); list.unshift({ id, title, link, n: files.length, at: Date.now() }); localStorage.setItem("jayp-deliveries", JSON.stringify(list.slice(0, 30)));
    } catch (e) { alert("No se pudo crear la entrega: " + e.message); btn.disabled = false; say("Crear link"); }
  }

  $("dlvPick").onclick = () => $("dlvIn").click();
  $("dlvIn").onchange = (e) => { files.push(...e.target.files); e.target.value = ""; renderFiles(); };
  $("dlvGo").onclick = go;
  $("dlvClose").onclick = () => ($("dlvSheet").hidden = true);
  $("dlvCopy").onclick = async () => { try { await navigator.clipboard.writeText($("dlvLink").value); $("dlvCopy").textContent = "Copiado ✓"; } catch (e) { $("dlvLink").select(); } };
  $("dlvShare").onclick = () => { const url = $("dlvLink").value; if (navigator.share) navigator.share({ title: "Tus fotos", text: "Mira tus fotos y elige tu edición favorita:", url }).catch(() => {}); else window.open("https://wa.me/?text=" + encodeURIComponent("Mira tus fotos y elige tu edición favorita: " + url)); };
  window.openDelivery = open;
  $("dlvHome").onclick = () => open();
})();
