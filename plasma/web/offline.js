const prefix = 'plasma:' + self.registration.scope + ':'
const cacheName = prefix + version
const shell = new URL('index.html', self.registration.scope).href
const urls = new Map(Object.entries(assets).map(([name, integrity]) => [new URL(name, self.registration.scope).href, integrity]))
const asset = url => new Request(url, { cache: 'reload', integrity: urls.get(url) })

self.oninstall = event => event.waitUntil((async () => {
  const cache = await caches.open(cacheName)
  await cache.addAll([...urls.keys()].map(asset))
})())

self.onactivate = event => event.waitUntil((async () => {
  for (const key of await caches.keys()) {
    if (key.startsWith(prefix) && key !== cacheName) await caches.delete(key)
  }
  await self.clients.claim()
})())

self.onfetch = event => {
  if (event.request.method !== 'GET') return
  const url = new URL(event.request.url)
  url.search = ''
  const key = url.href === self.registration.scope ? shell : url.href
  if (!urls.has(key)) return
  event.respondWith(caches.open(cacheName).then(async cache => await cache.match(key) ?? fetch(asset(key))))
}
