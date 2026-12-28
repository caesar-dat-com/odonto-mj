/* Animaciones del sitio: cabecera, títulos con máscara, precios, recorrido 3D ligado al scroll y reloj de la valoración.
   Código propio, sin librerías. No toca el HTML servido: los nodos nuevos se crean cuando React ya terminó de hidratar. */
(() => {
  const BASE = new URL(".", document.currentScript.src), RAIZ = new URL("..", BASE);   // sirve en la raíz y bajo /odonto-mj/
  const quieto = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const raton = matchMedia("(hover: hover) and (pointer: fine)").matches;
  const lim = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const suave = (a, b, x) => { const t = lim((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  const el = (tag, clase, txt) => { const e = document.createElement(tag); if (clase) e.className = clase; if (txt != null) e.textContent = txt; return e; };
  const hidratado = (e) => Object.keys(e).some((k) => k.startsWith("__reactFiber$"));

  /* ---------- 1. MP4 all-intra -> VideoDecoder -> canvas ---------- */
  function leerMp4(buf) {   // posición y tamaño de cada fotograma; null si no es H.264 all-intra
    const d = new DataView(buf), u32 = (p) => d.getUint32(p), tipo = (p) => String.fromCharCode(d.getUint8(p), d.getUint8(p + 1), d.getUint8(p + 2), d.getUint8(p + 3));
    const caja = (ini, fin, nombre) => {
      for (let p = ini; p + 8 <= fin;) {
        let n = u32(p), cab = 8;
        if (n === 1) { n = u32(p + 8) * 2 ** 32 + u32(p + 12); cab = 16; } else if (n === 0) n = fin - p;
        if (n < cab) return null;
        if (tipo(p + 4) === nombre) return [p + cab, Math.min(fin, p + n)];
        p += n;
      }
      return null;
    };
    let c = [0, buf.byteLength];
    for (const n of ["moov", "trak", "mdia", "minf", "stbl"]) if (!(c = caja(c[0], c[1], n))) return null;
    const T = (n) => caja(c[0], c[1], n), stsd = T("stsd"), stsz = T("stsz"), stsc = T("stsc"), stco = T("stco"), co64 = T("co64"), stss = T("stss");
    const av = stsd[0] + 8;
    if (tipo(av + 4) !== "avc1") return null;
    const cfg = caja(av + 86, av + u32(av), "avcC"); if (!cfg) return null;
    const fijo = u32(stsz[0] + 4), total = u32(stsz[0] + 8);
    if (stss && u32(stss[0] + 4) !== total) return null;
    const hex = (p) => d.getUint8(p).toString(16).padStart(2, "0"), tramos = u32(stsc[0] + 4), trozos = u32((stco || co64)[0] + 4), pos = [], tam = [];
    for (let k = 0, t = 0; k < trozos && pos.length < total; k++) {
      while (t + 1 < tramos && u32(stsc[0] + 8 + (t + 1) * 12) <= k + 1) t++;
      let p = stco ? u32(stco[0] + 8 + k * 4) : u32(co64[0] + 8 + k * 8) * 2 ** 32 + u32(co64[0] + 12 + k * 8);
      for (let q = u32(stsc[0] + 12 + t * 12); q > 0 && pos.length < total; q--) { const n = fijo || u32(stsz[0] + 12 + pos.length * 4); pos.push(p); tam.push(n); p += n; }
    }
    return { pos, tam, total, ancho: d.getUint16(av + 32), alto: d.getUint16(av + 34), config: { codec: "avc1." + hex(cfg[0] + 1) + hex(cfg[0] + 2) + hex(cfg[0] + 3), description: buf.slice(cfg[0], cfg[1]), codedWidth: d.getUint16(av + 32), codedHeight: d.getUint16(av + 34), optimizeForLatency: true } };
  }
  async function pintor(buf, lienzo, pintado) {   // {ver(n), cerrar()} o null si no hay WebCodecs
    if (!window.VideoDecoder) return null;
    const m = leerMp4(buf); if (!m) return null;
    if (!(await VideoDecoder.isConfigSupported(m.config).catch(() => ({}))).supported) return null;
    const cx = lienzo.getContext("2d", { alpha: false }); if (!cx) return null;
    lienzo.width = m.ancho; lienzo.height = m.alto;
    let dec = null, pedido = -1, quiere = 0, fallos = 0, fin = false, vaciando = false, listo; const primero = new Promise((r) => { listo = r; });
    const abrir = () => {
      const yo = dec = new VideoDecoder({
        output: (f) => { if (yo === dec && !fin) { cx.drawImage(f, 0, 0, m.ancho, m.alto); fallos = 0; pintado(Math.round(f.timestamp / 33333)); listo(true); } f.close(); },
        error: () => { if (yo !== dec) return; dec = null; pedido = -1; if (++fallos > 2) { fin = true; listo(false); } }
      });
      yo.configure(m.config);
    };
    const bombea = () => {   // siempre se decodifica el último fotograma pedido; los intermedios atrasados se descartan
      if (fin || vaciando || quiere === pedido) return;
      if (!dec || dec.state !== "configured") abrir();
      const yo = dec; pedido = quiere; vaciando = true;
      yo.decode(new EncodedVideoChunk({ type: "key", timestamp: pedido * 33333, data: new Uint8Array(buf, m.pos[pedido], m.tam[pedido]) }));
      yo.flush().catch(() => {}).then(() => { vaciando = false; bombea(); });
    };
    const ver = (n) => { quiere = Math.round(lim(n, 0, m.total - 1)); bombea(); };
    ver(0); setTimeout(() => listo(false), 4000);
    if (!(await primero)) { fin = true; return null; }
    return { ver, total: m.total, cerrar() { fin = true; if (dec && dec.state !== "closed") dec.close(); } };
  }

  /* ---------- 2. títulos: cada línea sube desde detrás de su máscara ---------- */
  const CURVA = "cubic-bezier(.22,1,.36,1)";
  function subeLineas(h) {
    h.removeAttribute("data-mj-espera");
    const H = h.offsetHeight, padre = h.parentElement; if (!H || !padre) return;
    const caja = h.getBoundingClientRect(), esc = caja.height / H || 1, r = document.createRange(); r.selectNodeContents(h);
    const lineas = [];
    for (const q of r.getClientRects()) { const a = (q.top - caja.top) / esc, b = (q.bottom - caja.top) / esc, u = lineas.at(-1); if (q.width < 1) continue; if (u && a < u[1] - (u[1] - u[0]) * .5) { u[0] = Math.min(u[0], a); u[1] = Math.max(u[1], b); } else lineas.push([a, b]); }
    if (!lineas.length || lineas.length > 12) return;
    const cs = getComputedStyle(padre), estatico = cs.position === "static"; if (estatico) return simple();
    const capa = el("div", "mj-lineas"); capa.setAttribute("aria-hidden", "true"); capa.inert = true;
    Object.assign(capa.style, { left: h.offsetLeft + "px", top: h.offsetTop + "px", width: h.offsetWidth + "px", height: H + "px" });
    const espera = 90, dura = 900;
    lineas.forEach(([a, b], i) => {   // cada copia del título deja ver solo su línea: el texto queda idéntico al real
      const g = h.cloneNode(true); g.removeAttribute("id"); const ini = i ? (a + lineas[i - 1][1]) / 2 : a - H * .1, fin = i < lineas.length - 1 ? (b + lineas[i + 1][0]) / 2 : b + H * .1, d = (fin - ini) * 1.12;
      capa.append(g);
      g.animate([{ transform: `translateY(${d}px)`, clipPath: `inset(${ini}px -10% ${H - fin + d}px -10%)` }, { transform: "none", clipPath: `inset(${ini}px -10% ${H - fin}px -10%)` }], { duration: dura, delay: i * espera, easing: CURVA, fill: "both" });
    });
    padre.append(capa); const total = dura + espera * (lineas.length - 1);
    const oculta = h.animate([{ opacity: 0 }, { opacity: 0 }], { duration: total }); const quita = () => capa.remove();
    oculta.finished.then(quita, quita);
    function simple() { h.animate([{ transform: "translateY(112%)", clipPath: "inset(-10% -10% 122% -10%)" }, { transform: "none", clipPath: "inset(-10% -10% -10% -10%)" }], { duration: 900, easing: CURVA }); }
  }
  /* ---------- 3. precios: cuentan hasta el valor exacto que ya está en el HTML ---------- */
  const pesos = (n) => "$" + String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, ".");
  function cuenta(e, desde = 0) {
    const real = e.dataset.mjPrecio || (e.dataset.mjPrecio = e.textContent), hasta = Number(real.replace(/\D/g, ""));
    if (!hasta || quieto || pesos(hasta) !== real) { e.textContent = real; return; }
    const v = e.mjVez = (e.mjVez || 0) + 1, t0 = performance.now(), fin = () => { if (v === e.mjVez) { e.mjVez++; e.textContent = real; e.style.minWidth = ""; } };
    e.style.minWidth = e.offsetWidth + "px";
    const paso = (t) => { if (v !== e.mjVez) return; const x = lim((t - t0) / 380); if (x >= 1) return fin(); e.textContent = pesos(desde + (hasta - desde) * (1 - (1 - x) ** 4)); requestAnimationFrame(paso); };
    requestAnimationFrame(paso); setTimeout(fin, 600);   // si la pestaña se congela, el valor real vuelve igual
  }
  const vistos = new WeakSet();
  const ojo = quieto || !window.IntersectionObserver ? null : new IntersectionObserver((L) => {
    for (const x of L) if (x.isIntersecting) { ojo.unobserve(x.target); if (x.target.matches(".mj-pre")) cuenta(x.target); else subeLineas(x.target); }
  }, { rootMargin: "0px 0px -8% 0px", threshold: .01 });
  function vigila() {
    if (!ojo) return;
    for (const h of document.querySelectorAll("main h2, .mj-reloj h2")) {
      if (vistos.has(h) || h.closest(".mj-lineas") || !h.offsetWidth) continue; vistos.add(h);
      if (h.offsetHeight < 12 || h.querySelector('[style*="inline-block"]')) continue;   // estos ya entran letra a letra
      if (h.getBoundingClientRect().top > innerHeight) h.setAttribute("data-mj-espera", "");
      else continue;                                                                   // ya se estaba leyendo: no se esconde
      ojo.observe(h);
    }
    for (const p of document.querySelectorAll(".mj-plan .mj-pre")) if (!vistos.has(p)) { vistos.add(p); ojo.observe(p); }
  }

  /* ---------- 4. cabecera: se esconde al bajar, vuelve al subir y toma el tono de lo que tiene debajo ---------- */
  const SECC = "main section, main .mj-bloque, footer";
  const claro = (c) => { const m = c.match(/[\d.]+/g).map(Number); return m.length > 3 && m[3] < .5 ? null : (m[0] * 299 + m[1] * 587 + m[2] * 114) / 1000 > 128; };
  function tonos() {
    for (const s of document.querySelectorAll(SECC)) {
      if (s.dataset.tone) continue;
      s.dataset.tone = s.dataset.framerName === "Hero" ? "oscuro" : claro(getComputedStyle(s).backgroundColor) === false ? "oscuro" : "claro";
    }
  }
  let yAntes = scrollY, acum = 0;
  function cabecera() {
    const c = document.querySelector(".framer-1ef0sp0-container"); if (!c) return;
    const y = Math.max(0, scrollY), d = y - yAntes; yAntes = y; acum = Math.sign(d) === Math.sign(acum) ? acum + d : d;
    const cab = [...c.querySelectorAll("header")].find((h) => h.offsetParent), abierto = !!cab && /open/i.test(cab.dataset.framerName || "");
    const r = document.documentElement.dataset;
    if (y < 80 || abierto || acum < -4) r.mjCab = "ver"; else if (acum > 8) r.mjCab = "fuera";
    if (y < 10 || abierto) { delete r.mjTono; return; }
    let tono = "claro"; for (const s of document.querySelectorAll(SECC)) { const q = s.getBoundingClientRect(); if (q.height && q.top <= 47 && q.bottom > 47) tono = s.dataset.tone || tono; }
    r.mjTono = tono;
  }
  document.addEventListener("focusin", (e) => { if (e.target.closest?.(".framer-1ef0sp0-container") && e.target.matches(":focus-visible")) document.documentElement.dataset.mjCab = "ver"; });

  /* ---------- 5. recorrido 3D ---------- */
  function recorrido(A) {
    const s = el("section", "mj-rec"); s.dataset.tone = "claro"; s.setAttribute("aria-label", A.tira);
    const N = A.capitulos.length, fijo = el("div", "mj-rec-fijo"), tira = el("div", "mj-tira"), textos = el("div", "mj-rec-textos"), fig = el("div", "mj-rec-fig"), pie = el("div", "mj-rec-pie"), marcas = el("ol", "mj-rec-marcas");
    tira.append(el("span", "", A.tira), el("span", "", `01–${String(N).padStart(2, "0")}`));
    const caps = A.capitulos.map((c, i) => {
      const a = el("article", "mj-cap"), h = el("h3"), m = el("span", "", c.titulo), p = el("p", "mj-cap-plan"), pr = el("strong", "mj-pre", c.precio), v = el("a", "", "Ver planes");
      h.append(m); p.append(el("span", "", c.plan), pr); v.href = new URL(`planes/${c.slug}/`, RAIZ).href;
      a.append(el("small", "", `${String(i + 1).padStart(2, "0")} · ${c.cat}`), h, el("p", "", c.texto), p); if (c.nota) a.append(el("p", "mj-cap-nota", c.nota)); a.append(v);
      textos.append(a); marcas.append(el("li")); return a;
    });
    pie.append(marcas, el("p", "", A.aviso)); fijo.append(tira, textos, fig, pie); s.append(fijo);
    const foto = () => { const i = el("img"); i.src = new URL("3d/recorrido-final.png", BASE).href; i.alt = "Arcada dental completa, modelo 3D"; i.width = i.height = 720; fig.replaceChildren(i); };
    if (quieto) { s.classList.add("quieto"); foto(); return { nodo: s, parar() {} }; }

    const hasta = A.capitulos.map((c) => c.hasta / A.cuadros), desde = (i) => (i ? hasta[i - 1] : 0);
    const peso = hasta.map((h, i) => .3 / N + .7 * (h - desde(i)));
    const reparte = (x) => { for (let i = 0, a = 0; i < N; i++) { if (x <= a + peso[i] || i === N - 1) return desde(i) + (hasta[i] - desde(i)) * lim((x - a) / peso[i]); a += peso[i]; } };
    let mudo = null, video = null, url = "", pidio = false, vivo = true, act = -1, pos = 0, vel = 0, antes = 0, visto = -1, rq = 0, precio = 0;
    const F = A.fondo;
    const fondo = (n) => {   // el color de la sección cambia con el fotograma que ya está en pantalla, no con el pedido
      const o = suave(F.baja[0], F.baja[1], n) * (1 - suave(F.sube[0], F.sube[1], n)), tono = o > .5 ? "oscuro" : "claro";
      s.style.backgroundColor = `rgb(${F.claro.map((x, i) => Math.round(x + (F.oscuro[i] - x) * o)).join()})`; if (s.dataset.tone !== tono) { s.dataset.tone = tono; cabecera(); }
    };
    async function carga() {
      pidio = true;
      try {
        const res = await fetch(new URL("3d/recorrido.mp4", BASE), { priority: "low" }); if (!res.ok) throw 0;
        const buf = await res.arrayBuffer(); if (!vivo) return;
        if (raton) { const k = el("canvas"); k.setAttribute("role", "img"); k.setAttribute("aria-label", "Recorrido 3D: diente, nervio, corona y sonrisa"); const p = await pintor(buf, k, fondo); if (!vivo) return p?.cerrar(); if (p) { mudo = p; fig.replaceChildren(k); s.dataset.via = "canvas"; return; } }
        const v = el("video"); v.muted = v.playsInline = true; v.preload = "auto"; v.setAttribute("aria-label", "Recorrido 3D: diente, nervio, corona y sonrisa"); url = URL.createObjectURL(new Blob([buf], { type: "video/mp4" }));
        v.addEventListener("error", () => { video = null; foto(); fondo(0); }, { once: true }); v.addEventListener("seeked", () => fondo(Math.floor(v.currentTime * 30 + .01))); v.src = url; fig.replaceChildren(v); video = v; s.dataset.via = "video"; v.load();
      } catch { if (vivo) { foto(); s.dataset.via = "foto"; } }
    }
    const activa = (i) => {
      if (i === act) return; caps.forEach((c, k) => { c.classList.toggle("va", k === i); c.inert = k !== i; marcas.children[k].classList.toggle("va", k <= i); });
      const e = caps[i].querySelector(".mj-pre"); if (act >= 0) cuenta(e, precio); precio = Number(A.capitulos[i].precio.replace(/\D/g, "")); act = i;
    };
    activa(0);
    const cuadro = (t) => {
      if (!vivo) return; rq = requestAnimationFrame(cuadro);
      const dt = Math.min(.05, (t - antes) / 1000), v = innerHeight, r = s.getBoundingClientRect(); antes = t;
      if (r.top > v * 1.5 || r.bottom < -v * .5) { pos = r.top > 0 ? 0 : 1; vel = 0; return; }
      if (!pidio) carga();
      const meta = reparte(lim((v * .5 - r.top) / Math.max(1, (r.height - v) * .96 + v * .5)));
      if (raton) { vel += ((meta - pos) * 100 - vel * 20) * dt; pos = lim(pos + vel * dt); } else pos += (meta - pos) * (1 - Math.exp(-dt * 16));
      if (Math.abs(meta - pos) < 4e-4 && Math.abs(vel) < .004) { pos = meta; vel = 0; }
      let c = 0; while (c < N - 1 && pos > hasta[c] + 7e-4) c++;
      activa(c === 0 || (pos - desde(c)) / (hasta[c] - desde(c)) > .55 ? c : c - 1);
      const n = Math.round(lim(pos * A.cuadros - 1, 0, A.cuadros - 2)); if (n === visto) return;
      if (mudo) { mudo.ver(n); visto = n; } else if (video && video.readyState >= 1 && !video.seeking) { video.currentTime = (n + .5) / A.cuadros * video.duration; visto = n; }
    };
    rq = requestAnimationFrame(cuadro);
    return { nodo: s, parar() { vivo = false; cancelAnimationFrame(rq); mudo?.cerrar(); if (url) URL.revokeObjectURL(url); } };
  }

  /* ---------- 6. reloj de la valoración ---------- */
  function reloj(R) {
    const s = el("section", "mj-reloj"), ancho = el("div", "mj-ancho"), tira = el("div", "mj-tira"), dos = el("div", "mj-reloj-dos"), disco = el("div", "mj-disco"), num = el("b", "", String(R.minutos)), ol = el("ol"); s.dataset.tone = "claro";
    tira.append(el("span", "", R.tira), el("span", "", `01–${String(R.pasos.length).padStart(2, "0")}`));
    const NS = "http://www.w3.org/2000/svg", svg = document.createElementNS(NS, "svg"), L = 2 * Math.PI * 140; svg.setAttribute("viewBox", "0 0 300 300"); svg.setAttribute("aria-hidden", "true");
    const aro = ["base", "va"].map((k) => { const c = document.createElementNS(NS, "circle"); c.setAttribute("cx", 150); c.setAttribute("cy", 150); c.setAttribute("r", 140); c.setAttribute("class", k); svg.append(c); return c; })[1]; aro.style.strokeDasharray = L;
    disco.append(svg, num, el("small", "", R.unidad)); const izq = el("div", "mj-reloj-izq"); izq.append(disco);
    const pasos = R.pasos.map(([t, x], i) => { const li = el("li"); li.append(el("small", "", String(i + 1).padStart(2, "0")), el("h3", "", t), el("p", "", x)); ol.append(li); return li; });
    dos.append(izq, ol); const caja = el("div", "mj-reloj-h"); caja.append(el("h2", "mj-h2", R.titulo)); ancho.append(tira, caja, dos); s.append(ancho);
    if (quieto) { pasos.forEach((p) => p.classList.add("va")); return { nodo: s, parar() {} }; }
    let rq = 0, vivo = true, ult = -1;
    const cuadro = () => {
      if (!vivo) return; rq = requestAnimationFrame(cuadro);
      const r = ol.getBoundingClientRect(), v = innerHeight, x = lim((v * .62 - r.top) / Math.max(1, r.height)); if (x === ult) return; ult = x;
      aro.style.strokeDashoffset = L * (1 - x); num.textContent = String(Math.round(x * R.minutos)).padStart(2, "0");
      for (const p of pasos) p.classList.toggle("va", p.getBoundingClientRect().top < v * .62);
    };
    rq = requestAnimationFrame(cuadro);
    return { nodo: s, parar() { vivo = false; cancelAnimationFrame(rq); } };
  }

  /* ---------- arranque: idempotente, también tras navegar sin recargar ---------- */
  const PIEZAS = [
    { ancla: '.mj-bloque[data-bloque="valores"]', crea: (A) => recorrido(A) },
    { ancla: "main .framer-1juvczv", crea: (A) => reloj(A.reloj) }
  ];
  let A = null, pend = 0;
  function monta() {
    pend = 0;
    for (const p of PIEZAS) {
      if (p.v && !p.v.nodo.isConnected) { p.v.parar(); p.v = null; }
      const a = document.querySelector(p.ancla); if (p.v || !A || !a || !hidratado(a)) continue;
      p.v = p.crea(A); a.after(p.v.nodo); dispatchEvent(new Event("resize"));   // los efectos de scroll originales vuelven a medir
    }
    if (listo()) { tonos(); vigila(); cabecera(); }
  }
  const listo = () => { const m = document.querySelector("main"); return !!m && hidratado(m); };
  const pide = () => { if (!pend) pend = requestAnimationFrame(monta); };
  addEventListener("scroll", cabecera, { passive: true });
  new MutationObserver(pide).observe(document.getElementById("main") || document.body, { childList: true, subtree: true });
  import(new URL("bloques.mjs", BASE).href).then((m) => { A = m.A; pide(); });
  const t = setInterval(() => { pide(); if (listo() && A) { clearInterval(t); setTimeout(pide, 600); } }, 120);
})();
