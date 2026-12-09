import { isTemporaryConnectionError } from './connection-errors.js'

// Reuse the standalone page's presentation and retry interval if the app
// document loaded but the connection failed before the app was ready.
export async function waitForStartupConnection(operation) {
  try {
    return await operation()
  } catch (error) {
    if (!isTemporaryConnectionError(error)) throw error
  }

  const offlineModuleUrl = new URL('/offline.js', window.location.origin).href
  const { showOfflinePage, retryConnection } = await import(/* @vite-ignore */ offlineModuleUrl)
  const hideOfflinePage = showOfflinePage()
  try {
    const result = await retryConnection(async () => {
      try {
        return { value: await operation() }
      } catch (error) {
        if (!isTemporaryConnectionError(error)) throw error
        return null
      }
    })
    return result.value
  } finally {
    hideOfflinePage()
  }
}
