const version = 'dd-help-v21'
const allow = ['/help', '/help.js', '/help.css', '/mark.svg']
self.addEventListener('install', (e) =>
  e.waitUntil(
    caches
      .open(version)
      .then((c) => c.addAll(allow))
      .then(() => self.skipWaiting()),
  ),
)
self.addEventListener('activate', (e) =>
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('dd-help-') && key !== version)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  ),
)
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url)
  if (
    e.request.method === 'GET' &&
    u.origin === self.location.origin &&
    !u.search &&
    allow.includes(u.pathname)
  )
    e.respondWith(fetch(e.request).catch(() => caches.open(version).then((c) => c.match(u.pathname))))
})
