const prefix = 'unison:' + self.registration.scope + ':'
const name = prefix + version
const shell = new URL('index.html', self.registration.scope).href
const urls = new Map(Object.entries(assets).map(([path, integrity]) => [new URL(path, self.registration.scope).href, integrity]))
const asset = url => new Request(url, { cache: 'reload', integrity: urls.get(url) })

self.oninstall = event => event.waitUntil(caches.open(name).then(cache => cache.addAll([...urls.keys()].map(asset))))

self.onactivate = event => event.waitUntil((async () => {
  for (const key of await caches.keys()) {
    if (key.startsWith(prefix) && key !== name) await caches.delete(key)
  }
  await self.clients.claim()
})())

self.onfetch = event => {
  if (event.request.method !== 'GET') return
  const url = new URL(event.request.url)
  url.search = ''
  const key = url.href === self.registration.scope ? shell : url.href
  if (!urls.has(key)) return
  event.respondWith(caches.open(name).then(async cache => await cache.match(key) ?? fetch(asset(key))))
}
