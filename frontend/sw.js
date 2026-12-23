// Service worker: makes the app installable and lets it open offline,
// showing the data that was loaded last time.
const VERSION = "tm-v21";
const SHELL = ["/", "/index.html", "/style.css", "/i18n.js", "/app.js", "/icon.svg", "/manifest.webmanifest"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin) return;
  if (url.pathname.startsWith("/ical/") || url.pathname.includes("/file")) return;

  if (url.pathname.startsWith("/api/")) {
    // Network first, fall back to the last copy so the app still opens without signal
    e.respondWith(
      fetch(req).then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
        return res;
      }).catch(() => caches.match(req).then((hit) => hit || new Response(
        JSON.stringify({ detail: "offline" }), { status: 503, headers: { "Content-Type": "application/json" } })))
    );
    return;
  }
  // App files: network first as well, so updates show up at once; cache when offline
  e.respondWith(
    fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req).then((hit) => hit || caches.match("/index.html")))
  );
});

// ---- phone notifications (web push): sent by the server the day a task is due
self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data ? e.data.text() : "" }; }
  e.waitUntil(self.registration.showNotification(d.title || "TotalMaint", {
    body: d.body || "", icon: "/icon-192.png", tag: d.tag || undefined, renotify: Boolean(d.tag),
    data: { url: d.url || "/" },
  }));
});

// tap on the notification: bring the app forward on that page, or open it
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || "/", self.location.origin).href;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
    const win = list.find((c) => new URL(c.url).origin === self.location.origin);
    if (win) { win.postMessage({ type: "open", url }); return win.focus(); }
    return self.clients.openWindow(url);
  }));
});
