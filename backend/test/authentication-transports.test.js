import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { once } from 'node:events'
import { feathers } from '@feathersjs/feathers'
import { koa, rest, bodyParser, errorHandler } from '@feathersjs/koa'
import socketio from '@feathersjs/socketio'
import { io } from 'socket.io-client'
import bcrypt from 'bcryptjs'
import { authentication } from '../src/authentication.js'
import { configureAuthLoginRoutes } from '../src/routes/auth-login.js'
import { encryptTwoFactorSecret } from '../src/lib/two-factor-secrets.js'
import { generateTotpCode, generateTotpSecret } from '../src/lib/two-factor.js'
import { createMemoryDb } from './helpers/memory-db.js'

test('external authentication accepts JWT only and password login requires the second factor', async (t) => {
  const app = koa(feathers())
  const config = JSON.parse(readFileSync(new URL('../config/default.json', import.meta.url), 'utf8'))
  app.set('authentication', { ...config.authentication, secret: 'test-auth-secret' })
  const credentials = { email: 'member@example.com', password: 'member-password', remember: true }
  const user = { id: 'member-1', email: credentials.email, password: await bcrypt.hash(credentials.password, 4) }
  const secret = generateTotpSecret()
  app.set('postgresqlClient', createMemoryDb({
    users: [user],
    user_two_factor: [{ user_id: user.id, encrypted_secret: encryptTwoFactorSecret(app, secret) }]
  }))
  app.use(errorHandler())
  app.use(bodyParser())
  configureAuthLoginRoutes(app)
  app.configure(rest())
  app.configure(socketio())
  app.use('users', {
    id: 'id',
    async find() { return [{ ...user }] },
    async get() { return { id: user.id, email: user.email } }
  })
  app.configure(authentication)
  const server = await app.listen(0, '127.0.0.1')
  if (!server.listening) await once(server, 'listening')
  const url = `http://127.0.0.1:${server.address().port}`
  const socket = io(url, { transports: ['websocket'], reconnection: false })
  t.after(async () => {
    socket.disconnect()
    await app.teardown()
  })
  const post = (path, data) => fetch(url + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(data)
  })
  const authenticate = (data) => new Promise((resolve, reject) => {
    socket.timeout(5000).emit('create', 'authentication', data, {}, (timeoutError, error, result) => {
      if (timeoutError || error) return reject(timeoutError || error)
      resolve(result)
    })
  })

  const challenge = await (await post('/auth/login', credentials)).json()
  assert.equal(challenge.requiresTwoFactor, true)
  assert.equal(challenge.accessToken, undefined)
  const local = { strategy: 'local', ...credentials }
  const blocked = await post('/authentication', local)
  assert.equal(blocked.status, 401)
  assert.equal((await blocked.json()).accessToken, undefined)
  await assert.rejects(authenticate(local), { code: 401 })

  const { accessToken } = await (await post('/auth/login/verify-2fa', {
    challengeId: challenge.challengeId, method: 'totp', code: generateTotpCode(secret)
  })).json()
  assert.ok(accessToken)
  const jwt = { strategy: 'jwt', accessToken }
  const restJwt = await post('/authentication', jwt)
  assert.equal(restJwt.status, 201)
  assert.equal((await restJwt.json()).user.id, user.id)
  assert.equal((await authenticate(jwt)).user.id, user.id)
})
