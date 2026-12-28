// El CMS de Framer pide trozos con ?range=a-b,c-d y su CDN devuelve solo esos bytes.
// http.server ignora la query: aqui se pide el archivo local entero y se recorta igual que el CDN.
(() => {
  const original = window.fetch;
  window.fetch = async function (recurso, opciones) {
    const u = new URL(recurso instanceof Request ? recurso.url : String(recurso), location.href);
    if (u.host !== "framerusercontent.com" || !u.pathname.startsWith("/cms/")) return original.call(this, recurso, opciones);
    const r = await original.call(this, "/odonto-mj/_ext/framerusercontent.com" + u.pathname);
    const rango = u.searchParams.get("range");
    if (!r.ok || !rango) return r;
    const todo = new Uint8Array(await r.arrayBuffer());
    const partes = rango.split(",").map((x) => x.split("-").map(Number)).map(([a, b]) => todo.subarray(a, b + 1));
    return new Response(new Blob(partes), { status: 200 });
  };
})();
