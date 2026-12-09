import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const origin = 'https://chat.example.test'
const offlineResponse = new Response('Nebulynk offline')
const listeners = new Map()
const addAll = vi.fn()
const skipWaiting = vi.fn()
const claim = vi.fn()
const network = vi.fn()
const cacheStorage = {
  open: vi.fn(async () => ({ addAll })),
  match: vi.fn(async () => offlineResponse),
  keys: vi.fn(async () => ['nebulynk-offline-v0', 'nebulynk-offline-v1', 'other-app']),
  delete: vi.fn()
}

function fetchEvent(path, { mode = 'navigate', method = 'GET' } = {}) {
  const request = { url: new URL(path, origin).href, mode, method }
  const respondWith = vi.fn()
  listeners.get('fetch')({ request, respondWith })
  return { request, respondWith, response: respondWith.mock.calls[0]?.[0] }
}

beforeEach(async () => {
  vi.resetModules()
  listeners.clear()
  vi.stubGlobal('caches', cacheStorage)
  vi.stubGlobal('fetch', network)
  vi.stubGlobal('self', {
    importScripts: vi.fn(),
    location: { origin },
    addEventListener: (type, listener) => listeners.set(type, listener),
    skipWaiting,
    clients: { claim }
  })
  await import('../../public/sw.js')
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('offline PWA navigation', () => {
  it('caches the standalone page and removes only older Nebulynk offline caches', async () => {
    const waitUntil = vi.fn()
    listeners.get('install')({ waitUntil })
    await waitUntil.mock.calls[0][0]
    expect(addAll.mock.calls[0][0].map((request) => new URL(request.url).pathname)).toEqual([
      '/offline.html', '/offline.js', '/offline.css', '/pwa-icon-192.png'
    ])
    expect(skipWaiting).toHaveBeenCalledOnce()

    listeners.get('activate')({ waitUntil })
    await waitUntil.mock.calls[1][0]
    expect(cacheStorage.delete).toHaveBeenCalledExactlyOnceWith('nebulynk-offline-v0')
    expect(claim).toHaveBeenCalledOnce()
  })

  it('passes through successful navigations and serves offline HTML on a failed navigation', async () => {
    const online = new Response('Nebulynk app')
    network.mockResolvedValueOnce(online).mockRejectedValueOnce(new TypeError('Network failure'))
    const path = '/channels/channel-1?test=offline'
    const event = fetchEvent(path)
    expect(network).toHaveBeenCalledWith(event.request)
    await expect(event.response).resolves.toBe(online)
    expect(cacheStorage.match).not.toHaveBeenCalled()
    await expect(fetchEvent(path).response).resolves.toBe(offlineResponse)
    expect(cacheStorage.match).toHaveBeenCalledWith('/offline.html', { cacheName: 'nebulynk-offline-v1' })
  })

  it('falls back for a gateway error and passes through other HTTP errors', async () => {
    const notFound = new Response('', { status: 404 })
    network.mockResolvedValueOnce(new Response('', { status: 503 })).mockResolvedValueOnce(notFound)
    await expect(fetchEvent('/channels').response).resolves.toBe(offlineResponse)
    await expect(fetchEvent('/channels').response).resolves.toBe(notFound)
  })

  it('leaves API requests, cross-origin navigations, and non-navigation probes to the browser', () => {
    for (const event of [
      fetchEvent('/api/channels'),
      fetchEvent('/channels', { mode: 'same-origin' }),
      fetchEvent('/channels', { method: 'POST' }),
      fetchEvent('https://another.example.test/channels')
    ]) {
      expect(event.respondWith).not.toHaveBeenCalled()
    }
    expect(network).not.toHaveBeenCalled()
  })
})
