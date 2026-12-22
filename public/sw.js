// Service worker : notifications push + dernière liste et application disponibles hors ligne.
const CACHE = "sorties-v1";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) =>
  e.waitUntil(
    caches
      .keys()
      .then((l) => Promise.all(l.filter((n) => n !== CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  ),
);

async function reseauPuisCache(req, cle) {
  const c = await caches.open(CACHE);
  try {
    const res = await fetch(req);
    if (res.ok) await c.put(cle, res.clone());
    return res;
  } catch {
    return (await c.match(cle)) || Response.error();
  }
}

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== location.origin) return;
  if (event.request.mode === "navigate" || url.pathname === "/api/events") {
    event.respondWith(reseauPuisCache(event.request, url.pathname));
  } else if (url.pathname.startsWith("/_next/static/")) {
    // fichiers versionnés : cache d'abord, indispensable pour démarrer hors ligne
    event.respondWith(
      caches.open(CACHE).then(async (c) => {
        const vu = await c.match(event.request);
        if (vu) return vu;
        const res = await fetch(event.request);
        if (res.ok) c.put(event.request, res.clone());
        return res;
      }),
    );
  }
});

self.addEventListener("push", (event) => {
  let d = {};
  try {
    d = event.data?.json() || {};
  } catch {}
  event.waitUntil(
    self.registration.showNotification(d.title || "Ta prochaine sortie", {
      body: d.body || "Nouvelle sortie publiée",
      icon: "/icons/icon-192-v2.png",
      badge: "/icons/icon-192-v2.png",
      tag: d.tag || "sorties",
      renotify: true,
      data: { url: d.url || "/" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const cible = new URL(event.notification.data?.url || "/", location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((l) => (l[0] ? l[0].navigate(cible).then((c) => c?.focus()) : self.clients.openWindow(cible))),
  );
});
