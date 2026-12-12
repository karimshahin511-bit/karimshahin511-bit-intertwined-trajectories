/*
 * Offline support for the installed app. The page itself is fetched from the network first (so a new version shows
 * up at once) and falls back to the cached copy offline; every other file of the site is served from the cache once
 * it has been loaded, because built files have content hashes in their names. Bump VERSION to drop old caches.
 */
const VERSION = 'it-v1'

self.addEventListener('install', (e) => {
  // The page's own scripts and styles load before this worker exists, so read them from index.html and store them now.
  e.waitUntil(
    caches.open(VERSION).then(async (c) => {
      const page = await fetch('./', { cache: 'no-cache' })
      const html = await page.clone().text()
      const refs = [...html.matchAll(/(?:src|href)="(\.\/(?:assets|icons)\/[^"]+)"/g)].map((m) => m[1])
      await c.put('./', page)
      await c.addAll([...new Set(['./manifest.webmanifest', ...refs])])
    }),
  )
  self.skipWaiting()
})

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (e) => {
  const req = e.request
  const url = new URL(req.url)
  // Only this site's GET requests; media range requests (audio/video seeking) go straight to the network.
  if (req.method !== 'GET' || url.origin !== location.origin || req.headers.has('range')) return

  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone()
          caches.open(VERSION).then((c) => c.put('./', copy))
          return res
        })
        .catch(() => caches.match('./', { ignoreVary: true })),
    )
    return
  }

  e.respondWith(
    caches.match(req, { ignoreVary: true }).then(
      (hit) =>
        hit ||
        fetch(req).then((res) => {
          if (res.ok && res.status === 200) {
            const copy = res.clone()
            caches.open(VERSION).then((c) => c.put(req, copy))
          }
          return res
        }),
    ),
  )
})
