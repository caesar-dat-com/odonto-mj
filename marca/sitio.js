/* Pre-cotización por WhatsApp, filtro de planes y lista de planes del formulario. Sin servidor: nada se envía a ningún sitio salvo al abrir WhatsApp. */
(async () => {
  const TEL = "573176980998";
  // El envío se intercepta antes de que llegue al formulario original
  document.addEventListener("submit", (ev) => {
    const f = ev.target;
    if (!f.matches("form[data-framer-form], form.framer-66btl1")) return;
    ev.preventDefault(); ev.stopImmediatePropagation();
    const [nombre, plan] = [...f.querySelectorAll('input[required]')].map((x) => x.value.trim());
    const deseo = f.querySelector("textarea").value.trim();
    const p = PLANES.get((plan || "").toLowerCase());
    const texto = `Hola Dra. María José, soy ${nombre}. Vi su página web y ` + (p ? `me interesa el plan *${p.nombre}* (${p.precio}).` : `me interesa: *${plan}*.`) + `\nQuiero mejorar: ${deseo}\n¿Me cuenta cómo agendar la valoración?`;
    window.open(`https://wa.me/${TEL}?text=${encodeURIComponent(texto)}`, "_blank", "noopener");
  }, true);
  const PLANES = new Map();
  const { B } = await import("/odonto-mj/marca/bloques.mjs");
  const caja = new DOMParser().parseFromString(B.planes, "text/html");
  const lista = document.createElement("datalist"); lista.id = "mj-planes";
  for (const li of caja.querySelectorAll(".mj-plan")) {
    const nombre = li.querySelector(".mj-nom").textContent, precio = li.querySelector(".mj-pre").textContent;
    PLANES.set(nombre.toLowerCase(), { nombre, precio });
    lista.append(new Option(precio, nombre));
  }
  document.body.append(lista);
  // La lista desplegable original usa el lema de cada tarjeta: aquí se muestra el nombre del tratamiento
  const NOMBRES = { mjDiseno1: ["diseno", "Diseño de sonrisa"], mjEsteti1: ["estetica", "Estética dental"], mjRehabi1: ["rehabilitacion", "Rehabilitación oral"], mjManten1: ["mantenimiento", "Mantenimiento"] };
  const llano = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const filtrar = () => {
    const caja = document.querySelector('[data-bloque="planes"]'); if (!caja) return;
    const visible = (s) => [...document.querySelectorAll(s)].find((x) => x.offsetParent);
    const q = llano(visible("input.framer-form-input")?.value || "").split(/\s+/).filter(Boolean), cat = NOMBRES[visible("select.framer-form-input")?.value]?.[0];
    let n = 0;
    for (const g of caja.querySelectorAll(".mj-grupo")) {
      let k = 0;
      for (const li of g.querySelectorAll(".mj-plan")) { const t = llano(li.dataset.txt), si = (!cat || li.dataset.cat === cat) && q.every((w) => t.includes(w)); li.hidden = !si; k += si; }
      g.hidden = !k; n += k;
    }
    caja.querySelector(".mj-vacio").hidden = n > 0;
  };
  document.addEventListener("input", filtrar); document.addEventListener("change", filtrar);
  const ajustar = () => {
    for (const o of document.querySelectorAll("select.framer-form-input option")) { const x = NOMBRES[o.value]; if (x && o.label !== x[1]) o.label = x[1]; }
    for (const i of document.querySelectorAll('input[name="Plan o tratamiento"]')) if (!i.hasAttribute("list")) { i.setAttribute("list", "mj-planes"); i.autocomplete = "off"; }
  };
  ajustar(); let pend = 0;
  new MutationObserver(() => { if (!pend) pend = requestAnimationFrame(() => { pend = 0; ajustar(); }); }).observe(document.getElementById("main"), { childList: true, subtree: true });
})();
