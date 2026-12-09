const RETRY_INTERVAL_MS = 3000

const messages = {
  de: {
    heading: 'Verbindung zu Nebulynk unterbrochen',
    detail: 'Nebulynk versucht automatisch, die Verbindung wiederherzustellen.'
  },
  en: {
    heading: 'Connection to Nebulynk interrupted',
    detail: 'Nebulynk is trying to reconnect automatically.'
  }
}

export async function retryConnection(check) {
  let delay = RETRY_INTERVAL_MS
  for (;;) {
    await new Promise((resolve) => setTimeout(resolve, delay))
    const startedAt = performance.now()
    const result = await check()
    if (result !== null) return result
    delay = Math.max(0, RETRY_INTERVAL_MS - (performance.now() - startedAt))
  }
}

export function showOfflinePage() {
  const document = globalThis.document
  if (!document.querySelector('link[href="/offline.css"]')) {
    const stylesheet = document.createElement('link')
    stylesheet.rel = 'stylesheet'
    stylesheet.href = '/offline.css'
    document.head.append(stylesheet)
  }

  let language = globalThis.navigator.language
  try {
    language = globalThis.localStorage.getItem('locale') || language
  } catch {
    // The browser language is available even when storage is disabled.
  }
  const locale = language?.toLowerCase().split('-')[0] === 'de' ? 'de' : 'en'
  const page = document.createElement('main')
  page.className = 'nebulynk-offline'
  page.lang = locale
  page.setAttribute('aria-labelledby', 'nebulynk-offline-title')

  const icon = document.createElement('img')
  icon.src = '/pwa-icon-192.png'
  icon.alt = ''
  const title = document.createElement('h1')
  title.id = 'nebulynk-offline-title'
  title.textContent = messages[locale].heading
  const detail = document.createElement('p')
  detail.setAttribute('role', 'status')
  detail.textContent = messages[locale].detail

  page.append(icon, title, detail)
  document.body.append(page)
  return () => page.remove()
}

async function checkAppDocument() {
  try {
    const response = await fetch(globalThis.location.href, {
      cache: 'no-store',
      mode: 'same-origin',
      headers: { Accept: 'text/html' },
      signal: AbortSignal.timeout(RETRY_INTERVAL_MS)
    })
    if (!response.ok || !response.headers.get('content-type')?.includes('text/html')) return null
    return /<title>\s*Nebulynk\s*<\/title>/i.test(await response.text()) || null
  } catch {
    return null
  }
}

if (globalThis.document?.body?.hasAttribute('data-offline-document')) {
  showOfflinePage()
  void retryConnection(checkAppDocument).then(() => globalThis.location.reload())
}
