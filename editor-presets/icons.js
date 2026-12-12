/* Iconos de línea unificados (estilo "punto debajo"). Se aplican solos a menús, herramientas y chips. */
(() => {
  const P = {
    "Inicio": '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>',
    "Galería": '<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="9" cy="9" r="2"/><path d="M21 16l-5-5-9 10"/>',
    "Cámara": '<path d="M4 7h3l2-3h6l2 3h3a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1z"/><circle cx="12" cy="13" r="4"/>',
    "En vivo": '<circle cx="12" cy="12" r="3"/><path d="M7.5 7.5a6.4 6.4 0 0 0 0 9M16.5 7.5a6.4 6.4 0 0 1 0 9M4.6 4.6a10.5 10.5 0 0 0 0 14.8M19.4 4.6a10.5 10.5 0 0 1 0 14.8"/>',
    "Creadores": '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/>',
    "Presets": '<rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="8" rx="2"/><rect x="3" y="13" width="8" height="8" rx="2"/><rect x="13" y="13" width="8" height="8" rx="2"/>',
    "Ajustes": '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
    "Recortar": '<path d="M6 2v16h16"/><path d="M2 6h16v16"/>',
    "Efectos": '<path d="M12 3l2 5 5 2-5 2-2 5-2-5-5-2 5-2z"/><path d="M19 15l1 2 2 1-2 1-1 2-1-2-2-1 2-1z"/>',
    "Admin": '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2"/>',
    "Luz": '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M5 19l1.5-1.5M17.5 6.5L19 5"/>',
    "Color": '<path d="M12 3c4 5 6 8 6 11a6 6 0 0 1-12 0c0-3 2-6 6-11z"/>',
    "HSL": '<circle cx="12" cy="12" r="9"/><path d="M12 3v18M3 12h18"/>',
    "Gradación": '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/><circle cx="15" cy="9" r="1.5"/>',
    "Curva": '<path d="M3 21C9 21 9 3 21 3"/><path d="M3 3v18h18"/>',
    "Estrellas": '<path d="M12 2v20M2 12h20M6 6l12 12M18 6L6 18" opacity=".5"/><path d="M12 7v10M7 12h10"/>',
    "Eco": '<circle cx="8" cy="12" r="5"/><circle cx="13" cy="12" r="5" opacity=".6"/><circle cx="17" cy="12" r="5" opacity=".3"/>',
    "Ojo de pez": '<circle cx="12" cy="12" r="9"/><path d="M3 12c3-3 15-3 18 0M3 12c3 3 15 3 18 0M12 3c-3 3-3 15 0 18M12 3c3 3 3 15 0 18"/>',
    "Halación": '<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="6" opacity=".55"/><circle cx="12" cy="12" r="9" opacity=".25"/>',
    "Mate": '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M3 15h18" opacity=".6"/><path d="M3 9h18" opacity=".3"/>',
    "Resplandor": '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 3v3M17.5 4.5h3"/>',
    "Radial Blur": '<circle cx="12" cy="12" r="2"/><path d="M12 6V3M12 21v-3M6 12H3M21 12h-3M7.8 7.8L5.6 5.6M18.4 18.4l-2.2-2.2M7.8 16.2l-2.2 2.2M18.4 5.6l-2.2 2.2"/>',
    "Color del brillo": '<path d="M10 14V5a2 2 0 0 1 4 0v9a4 4 0 1 1-4 0z"/>',
    "Quitar": '<path d="M5 19L19 5"/><circle cx="12" cy="12" r="9"/>',
    "Restaurar": '<path d="M4 12a8 8 0 1 0 2.5-5.8"/><path d="M4 4v5h5"/>',
    "Texturas": '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M3 9l6-6M3 15L15 3M3 21L21 3M9 21l12-12M15 21l6-6"/>',
  };
  const svg = (k) => `<svg class="ic-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[k]}</svg>`;
  window.iconSVG = (k) => (P[k] ? svg(k) : "");
  const labelOf = (b) => [...b.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join("").trim().replace(/\s*\(\d+\)$/, "");
  const SEL = ".tool, .chip, .home-nav button";
  function applyEl(b) {
    if (!b) return;
    const holder = b.querySelector(":scope > span, :scope > i"); if (!holder || holder.classList.contains("tex-thumb") || holder.dataset.ic) return;
    const k = labelOf(b); if (!P[k]) return;
    holder.innerHTML = svg(k); holder.dataset.ic = k; b.classList.add("has-ic");
  }
  function apply(root = document) { root.querySelectorAll(SEL).forEach(applyEl); }
  // Se aplica en el mismo instante en que aparece un botón nuevo (antes de pintar la pantalla):
  // antes se esperaba 30 ms y por un momento se veían los íconos viejos.
  new MutationObserver((ms) => {
    for (const m of ms) for (const n of m.addedNodes) {
      const el = n.nodeType === 1 ? n : n.parentElement; if (!el) continue;
      applyEl(el.closest(SEL));
      if (n.nodeType === 1) n.querySelectorAll(SEL).forEach(applyEl);
    }
  }).observe(document.documentElement, { childList: true, subtree: true });
  document.addEventListener("DOMContentLoaded", () => apply());
})();
