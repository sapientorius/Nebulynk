import { expect, test } from '@playwright/test'
import { openLoginForm } from './auth-helpers.js'
import { readSharedState } from './shared-state.js'
import { resolveBackendUrl } from './test-urls.js'

const target = '/meetings?source=pwa#reconnect'
const offlineHeading = /Connection to Nebulynk interrupted|Verbindung zu Nebulynk unterbrochen/

async function openSignedInPwa(page) {
  const { adminEmail, adminPassword } = await readSharedState()
  const email = await openLoginForm(page)
  await email.fill(adminEmail)
  await page.getByTestId('login-password').fill(adminPassword)
  await page.getByTestId('login-submit').click()
  await expect(page.getByTestId('app-view')).toBeVisible()
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true)
  await page.goto(target)
  await expect(page.getByTestId('meetings-overview-view')).toBeVisible()
  return adminEmail
}

test('offline PWA reload restores the same route and signed-in account automatically', async ({ context, page }) => {
  const adminEmail = await openSignedInPwa(page)
  const originalUrl = page.url()
  await context.setOffline(true)
  try {
    await expect(page.getByTestId('meetings-overview-view')).toBeVisible()
    await page.reload({ waitUntil: 'commit' })
    await expect(page.getByRole('heading', { name: offlineHeading })).toBeVisible()
    await expect(page).toHaveURL(originalUrl)
  } finally {
    await context.setOffline(false)
  }

  await expect(page.getByTestId('meetings-overview-view')).toBeVisible()
  await expect(page).toHaveURL(originalUrl)
  await page.getByTestId('open-user-menu').click()
  await expect(page.getByTestId('user-menu-panel')).toContainText(adminEmail)
  await page.getByTestId('user-menu-logout').click()
  await expect(page.getByTestId('login-email')).toBeVisible()
  await page.goto(target)
  await expect(page.getByTestId('login-email')).toBeVisible()
})

for (const path of ['/platform', '/auth/session/refresh']) {
  test(`offline startup recovers when ${path} is temporarily unavailable`, async ({ page }) => {
    await openSignedInPwa(page)
    const originalUrl = page.url()
    let unavailable = true
    await page.route(resolveBackendUrl(path), async (route) => {
      if (!unavailable || route.request().method() === 'OPTIONS') {
        await route.continue()
        return
      }
      await route.fulfill({
        status: 503,
        json: { message: 'Unavailable' },
        headers: {
          'Access-Control-Allow-Origin': new URL(originalUrl).origin,
          'Access-Control-Allow-Credentials': 'true'
        }
      })
    })

    await page.reload({ waitUntil: 'commit' })
    await expect(page.getByRole('heading', { name: offlineHeading })).toBeVisible()
    await expect(page.getByTestId('login-view')).toBeHidden()
    unavailable = false
    await expect(page.getByTestId('meetings-overview-view')).toBeVisible()
    await expect(page).toHaveURL(originalUrl)
  })
}
