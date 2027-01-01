// Service worker de ARK.
// Solo cachea recursos estáticos públicos (iconos, logos, assets de Next).
// NO cachea páginas ni /api: contienen datos del taller y una sesión cerrada
// no debe poder ver pantallas guardadas por la sesión anterior.
const CACHE = 'ark-v2'
const STATIC = [
  '/logo-ark.png',
  '/logo-ark-slogan.png',
  '/icon-192.png',
  '/icon-512.png',
]

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE).then(c => c.addAll(STATIC)).then(() => self.skipWaiting())
  )
})

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))
    ).then(() => self.clients.claim())
  )
})

function isCacheableAsset(url) {
  if (url.pathname.startsWith('/_next/static/')) return true
  return STATIC.includes(url.pathname)
}

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return
  const url = new URL(e.request.url)
  if (url.origin !== location.origin) return
  // Páginas, /api y todo lo demás va directo a la red, sin intervenir.
  if (!isCacheableAsset(url)) return

  e.respondWith(
    caches.match(e.request).then(cached => {
      if (cached) return cached
      return fetch(e.request).then(res => {
        if (res.ok) {
          const clone = res.clone()
          caches.open(CACHE).then(c => c.put(e.request, clone)).catch(() => {})
        }
        return res
      })
    }).catch(() => Response.error())
  )
})
