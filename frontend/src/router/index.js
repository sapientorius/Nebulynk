import { createRouter, createWebHistory, START_LOCATION } from 'vue-router'
import { isAuthenticated, getCurrentUser, getPlatformStatus, restoreBrowserSession } from '../lib/api.js'
import { isTemporaryConnectionError } from '../lib/connection-errors.js'
import { getActiveDesktopProfile } from '../lib/desktop-runtime.js'
import { isDesktopManagerWindow, isDesktopRuntime, isLocalDesktopAppOrigin } from '../lib/runtime.js'
import { waitForStartupConnection } from '../lib/startup-connectivity.js'

const routes = [
  {
    path: '/setup',
    name: 'Setup',
    component: () => import('../views/SetupView.vue')
  },
  {
    path: '/login',
    name: 'Login',
    component: () => import('../views/AuthView.vue')
  },
  {
    path: '/register',
    name: 'Register',
    component: () => import('../views/AuthView.vue')
  },
  {
    path: '/register/confirm/:token',
    name: 'RegistrationConfirmation',
    component: () => import('../views/RegistrationConfirmationView.vue')
  },
  {
    path: '/desktop/server-manager',
    name: 'DesktopServerManager',
    component: () => import('../views/DesktopServerManagerView.vue')
  },
  {
    path: '/forgot-password',
    name: 'ForgotPassword',
    component: () => import('../views/ForgotPasswordView.vue')
  },
  {
    path: '/reset-password/:token',
    name: 'ResetPassword',
    component: () => import('../views/ResetPasswordView.vue')
  },
  {
    path: '/',
    redirect: '/channels'
  },
  {
    path: '/',
    component: () => import('../views/WorkspaceShell.vue'),
    meta: { requiresAuth: true },
    children: [
      {
        path: 'channels/:channelId?',
        name: 'App',
        component: () => import('../views/AppView.vue')
      },
      {
        path: 'meetings',
        name: 'MeetingsOverview',
        component: () => import('../views/MeetingsOverviewView.vue')
      },
      {
        path: 'meetings/:meetingId',
        name: 'Meeting',
        component: () => import('../views/MeetingView.vue')
      },
      {
        path: 'share/:shareId?',
        name: 'ShareTarget',
        component: () => import('../views/ShareTargetView.vue')
      }
    ]
  },
  {
    path: '/channels/:channelId/screen-share',
    name: 'ChannelScreenShare',
    component: () => import('../views/ScreenShareView.vue'),
    meta: { requiresAuth: true }
  },
  {
    path: '/meetings/:meetingId/screen-share',
    name: 'MeetingScreenShare',
    component: () => import('../views/ScreenShareView.vue'),
    meta: { requiresAuth: true }
  },
  {
    path: '/admin',
    name: 'Admin',
    component: () => import('../views/AdminView.vue'),
    meta: { requiresAuth: true }
  },
  {
    path: '/settings',
    name: 'Settings',
    component: () => import('../views/SettingsView.vue'),
    meta: { requiresAuth: true }
  },
  {
    path: '/invite/:token',
    name: 'InviteAccept',
    component: () => import('../views/InviteAcceptView.vue')
  },
  {
    path: '/meeting-invite/:token',
    name: 'MeetingInvite',
    component: () => import('../views/MeetingInviteView.vue')
  }
]

const router = createRouter({
  history: createWebHistory(),
  routes
})

router.beforeEach(async (to, from) => {
  if (isDesktopManagerWindow()) {
    if (to.name !== 'DesktopServerManager') {
      return { name: 'DesktopServerManager' }
    }
    return
  }

  const activeDesktopProfile = getActiveDesktopProfile()

  if (isLocalDesktopAppOrigin() && !activeDesktopProfile) {
    if (to.name !== 'Login' && to.name !== 'ForgotPassword' && to.name !== 'ResetPassword') {
      return { name: 'Login' }
    }
    return
  }

  // Check platform init status
  try {
    const status = await getPlatformStatus()
    const initialized = status.initialized === true || status.initialized === 'true'

    // Not initialized -> force setup (except invite page)
    if (!initialized && to.name !== 'Setup' && to.name !== 'InviteAccept' && to.name !== 'MeetingInvite') {
      return { name: 'Setup' }
    }

    // Already initialized -> block setup page
    if (initialized && to.name === 'Setup') {
      return { name: 'Login' }
    }
  } catch {
    // Backend not available -> let it fail naturally
  }

  // Auth check
  if (to.meta.requiresAuth && !isAuthenticated()) {
    const browser = !isDesktopRuntime()
    try {
      const restored = browser && from === START_LOCATION
        ? await waitForStartupConnection(() => restoreBrowserSession())
        : await restoreBrowserSession()
      if (!restored?.accessToken) return loginForRoute(to)
    } catch (error) {
      if (browser && isTemporaryConnectionError(error)) {
        return false
      }
      return loginForRoute(to)
    }
  }

  const currentUser = getCurrentUser()
  const isGuestUser = currentUser?.account_type === 'guest'
  if (isGuestUser) {
    if (to.name === 'Admin' || to.name === 'Settings' || to.name === 'App') {
      return { name: 'MeetingsOverview' }
    }
  }
})

function loginForRoute(to) {
  return to.name === 'ShareTarget'
    ? { name: 'Login', query: { returnTo: to.fullPath } }
    : { name: 'Login' }
}

export default router
