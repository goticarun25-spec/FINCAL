/*
 * Service worker de FINCAL (E29): guarda la app para abrirla sin conexión.
 * - Al instalarse guarda todos los archivos de esta versión (la lista la escribe el build).
 * - Una versión nueva espera hasta que la persona toque «Actualizar»: nunca cambia sola la app.
 * - Solo atiende pedidos de la propia app. Supabase y otros sitios van directo a la red:
 *   los datos viven en la base local del dispositivo y se sincronizan aparte.
 */
const VERSION = "__VERSION__";
const ARCHIVOS = __ARCHIVOS__;
const CACHE = `fincal-${VERSION}`;

self.addEventListener("install", (evento) => {
  evento.waitUntil(caches.open(CACHE).then((c) => c.addAll(ARCHIVOS.map((a) => new Request(a, { cache: "reload" })))));
});

self.addEventListener("activate", (evento) => {
  evento.waitUntil((async () => {
    for (const nombre of await caches.keys()) if (nombre.startsWith("fincal-") && nombre !== CACHE) await caches.delete(nombre);
    await self.clients.claim();
  })());
});

self.addEventListener("message", (evento) => {
  if (evento.data === "fincal:actualizar") self.skipWaiting();
});

self.addEventListener("fetch", (evento) => {
  const pedido = evento.request;
  if (pedido.method !== "GET") return;
  const url = new URL(pedido.url);
  if (url.origin !== self.location.origin) return;
  if (pedido.mode === "navigate") {
    // Cualquier pantalla de la app es la misma página (la resuelve React Router). Se guarda como «/»:
    // Cloudflare redirige /index.html a /, y una respuesta redirigida no sirve para navegar.
    evento.respondWith((async () => (await caches.match("/", { cacheName: CACHE, ignoreVary: true })) ?? fetch(pedido))());
    return;
  }
  evento.respondWith((async () => {
    // ignoreVary: los scripts de módulo y las fuentes se piden con «Origin» y el servidor responde
    // «Vary: Origin»; sin esto no coincidirían con lo guardado al instalar y fallarían sin red.
    const guardado = await caches.match(pedido, { cacheName: CACHE, ignoreSearch: true, ignoreVary: true });
    if (guardado) return guardado;
    const respuesta = await fetch(pedido);
    if (respuesta.ok && respuesta.type === "basic") {
      const copia = respuesta.clone();
      caches.open(CACHE).then((c) => c.put(pedido, copia));
    }
    return respuesta;
  })());
});

// E31: avisos push. El contenido llega cifrado y sin montos; al tocarlo abre la pantalla indicada.
self.addEventListener("push", (evento) => {
  let datos = {};
  try { datos = evento.data ? evento.data.json() : {}; } catch { datos = {}; }
  evento.waitUntil(self.registration.showNotification(datos.titulo || "FINCAL", {
    body: datos.cuerpo || "",
    tag: datos.etiqueta || "fincal",
    icon: "/iconos/icono-192.png",
    badge: "/iconos/icono-192.png",
    lang: "es",
    data: { url: datos.url || "/" },
  }));
});

self.addEventListener("notificationclick", (evento) => {
  evento.notification.close();
  const destino = new URL((evento.notification.data && evento.notification.data.url) || "/", self.location.origin);
  if (destino.origin !== self.location.origin) return;
  evento.waitUntil((async () => {
    for (const ventana of await self.clients.matchAll({ type: "window", includeUncontrolled: true })) {
      if (new URL(ventana.url).origin === self.location.origin) {
        await ventana.focus();
        return ventana.navigate(destino.href);
      }
    }
    return self.clients.openWindow(destino.href);
  })());
});
