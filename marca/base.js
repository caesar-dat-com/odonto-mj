// Prefijo de base para GitHub Pages en subcarpeta.
// Los trozos del CMS son binarios y no se pueden reescribir sin romper sus rangos,
// asi que las rutas que salgan de ahi se corrigen al asignarse, antes de cargarse.
(() => {
  const P = '/odonto-mj';
  if (location.pathname.indexOf(P + '/') !== 0) return;
  const uno = (v) => {
    if (typeof v !== 'string') return v;
    if (v.startsWith('/_ext/')) return P + v;
    if (v.startsWith('/./_ext/')) return P + v.slice(2);
    return v;
  };
  const lista = (v) => (typeof v === 'string')
    ? v.replace(/(^|,\s*)\/(?:\.\/)?_ext\//g, '$1' + P + '/_ext/') : v;
  const protos = [[HTMLImageElement, ['src', 'srcset']], [HTMLSourceElement, ['src', 'srcset']],
                  [HTMLScriptElement, ['src']], [HTMLLinkElement, ['href', 'imageSrcset']],
                  [HTMLVideoElement, ['src', 'poster']]];
  for (const [C, props] of protos) {
    if (!C) continue;
    for (const prop of props) {
      const d = Object.getOwnPropertyDescriptor(C.prototype, prop);
      if (!d || !d.set) continue;
      Object.defineProperty(C.prototype, prop, {
        configurable: true, enumerable: d.enumerable, get: d.get,
        set(v) { d.set.call(this, prop === 'srcset' ? lista(v) : uno(v)); }
      });
    }
  }
  const enurl = (v) => (typeof v === 'string' && v.indexOf('/_ext/') !== -1)
    ? v.replace(/url\((['"]?)\/(?:\.\/)?_ext\//g, 'url($1' + P + '/_ext/') : v;
  const sp = CSSStyleDeclaration.prototype.setProperty;
  CSSStyleDeclaration.prototype.setProperty = function (n, v, pr) { return sp.call(this, n, enurl(v), pr); };
  for (const prop of ['background', 'backgroundImage', 'cssText', 'maskImage', 'webkitMaskImage']) {
    const d = Object.getOwnPropertyDescriptor(CSSStyleDeclaration.prototype, prop);
    if (!d || !d.set) continue;
    Object.defineProperty(CSSStyleDeclaration.prototype, prop, {
      configurable: true, enumerable: d.enumerable, get: d.get,
      set(v) { d.set.call(this, enurl(v)); }
    });
  }
  for (const m of ['insertRule', 'replaceSync', 'replace']) {
    const f = CSSStyleSheet.prototype[m];
    if (!f) continue;
    CSSStyleSheet.prototype[m] = function (t, ...r) { return f.call(this, enurl(t), ...r); };
  }
  for (const [Proto, prop, Fuente] of [[HTMLStyleElement, 'textContent', Node], [HTMLStyleElement, 'innerHTML', Element]]) {
    const d = Object.getOwnPropertyDescriptor(Fuente.prototype, prop);
    if (!d || !d.set) continue;
    Object.defineProperty(Proto.prototype, prop, {
      configurable: true, enumerable: d.enumerable, get: d.get,
      set(v) { d.set.call(this, typeof v === 'string' ? enurl(v) : v); }
    });
  }
  const ap = Node.prototype.appendChild;
  Node.prototype.appendChild = function (n) {
    if (n && n.nodeType === 3 && this instanceof HTMLStyleElement && typeof n.data === 'string') n.data = enurl(n.data);
    return ap.call(this, n);
  };
  const sa = Element.prototype.setAttribute;
  Element.prototype.setAttribute = function (n, v) {
    const ln = String(n).toLowerCase();
    if (ln === 'srcset' || ln === 'imagesrcset') v = lista(v);
    else if (ln === 'src' || ln === 'href' || ln === 'poster') v = uno(v);
    else if (ln === 'style') v = enurl(v);
    return sa.call(this, n, v);
  };
  const of = window.fetch;
  window.fetch = function (r, o) { return of.call(this, typeof r === 'string' ? uno(r) : r, o); };
})();
