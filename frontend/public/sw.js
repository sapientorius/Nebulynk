self.importScripts('/share-target-storage.js')

const SHARE_TARGET_PATH = '/share-target'
const OFFLINE_CACHE_PREFIX = 'nebulynk-offline-'
const OFFLINE_CACHE = `${OFFLINE_CACHE_PREFIX}v1`
const OFFLINE_PAGE = '/offline.html'
const OFFLINE_ASSETS = [OFFLINE_PAGE, '/offline.js', '/offline.css', '/pwa-icon-192.png']
const APP_PATH = /^\/(?:channels|meetings|share|login|register|setup|forgot-password|reset-password|invite|meeting-invite|settings|admin)(?:\/|$)/i
const UNAVAILABLE_STATUSES = new Set([502, 503, 504])

async function getOfflineAsset(path) {
  return caches.match(path, { cacheName: OFFLINE_CACHE })
}

async function getAppNavigation(request) {
  let response
  try {
    response = await fetch(request)
  } catch (error) {
    const offline = await getOfflineAsset(OFFLINE_PAGE)
    if (offline) return offline
    throw error
  }

  if (UNAVAILABLE_STATUSES.has(response.status)) {
    return await getOfflineAsset(OFFLINE_PAGE) || response
  }
  return response
}

function normalizeUnreadCount(value) {
  const count = Number(value)
  if (!Number.isFinite(count)) return null
  return Math.max(0, Math.trunc(count))
}

async function syncAppBadge(unreadCount) {
  const count = normalizeUnreadCount(unreadCount)
  if (count === null) return false

  try {
    if (count > 0 && typeof self.navigator?.setAppBadge === 'function') {
      await self.navigator.setAppBadge(count)
      return true
    }
    if (count === 0 && typeof self.navigator?.clearAppBadge === 'function') {
      await self.navigator.clearAppBadge()
      return true
    }
  } catch {
    // Badging is a best-effort enhancement and must not block push delivery.
  }

  return false
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(OFFLINE_CACHE)
    const assets = OFFLINE_ASSETS.map((path) => new Request(new URL(path, self.location.origin), { cache: 'reload' }))
    await cache.addAll(assets)
    await self.skipWaiting()
  })())
})

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const cacheNames = await caches.keys()
    await Promise.all(cacheNames
      .filter((name) => name.startsWith(OFFLINE_CACHE_PREFIX) && name !== OFFLINE_CACHE)
      .map((name) => caches.delete(name)))
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', (event) => {
  const requestUrl = new URL(event.request.url)
  if (requestUrl.origin !== self.location.origin) return

  if (event.request.method === 'GET') {
    if (event.request.mode === 'navigate' && (requestUrl.pathname === '/' || APP_PATH.test(requestUrl.pathname))) {
      event.respondWith(getAppNavigation(event.request))
    } else if (OFFLINE_ASSETS.includes(requestUrl.pathname)) {
      event.respondWith(getOfflineAsset(requestUrl.pathname).then((response) => response || fetch(event.request)))
    }
    return
  }

  if (event.request.method !== 'POST' || requestUrl.pathname !== SHARE_TARGET_PATH) return

  event.respondWith((async () => {
    try {
      const formData = await event.request.formData()
      const payload = await self.NebulynkShareTargetStorage.storeFormData(formData)
      const destination = new URL(`/share/${encodeURIComponent(payload.id)}`, self.location.origin)
      return Response.redirect(destination.toString(), 303)
    } catch (error) {
      console.error('Failed to receive shared content:', error)
      const destination = new URL('/share?error=storage', self.location.origin)
      return Response.redirect(destination.toString(), 303)
    }
  })())
})

self.addEventListener('push', (event) => {
  if (!event.data) return

  let payload
  try {
    payload = event.data.json()
  } catch {
    payload = { title: 'Nebulynk', body: event.data.text(), url: '/' }
  }

  const title = payload.title || 'Nebulynk'
  const options = {
    body: payload.body || '',
    icon: '/favicon.ico',
    badge: '/favicon.ico',
    data: { url: payload.url || '/' },
    tag: payload.tag || 'nebulynk-notification'
  }

  event.waitUntil(Promise.all([
    self.registration.showNotification(title, options),
    syncAppBadge(payload.unreadCount)
  ]))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()

  const targetUrl = event.notification.data?.url || '/'

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      // Focus existing tab if open
      for (const client of clientList) {
        if (client.url.includes(self.location.origin) && 'focus' in client) {
          client.navigate(targetUrl)
          return client.focus()
        }
      }
      // Otherwise open new tab
      if (clients.openWindow) {
        return clients.openWindow(targetUrl)
      }
    })
  )
})
