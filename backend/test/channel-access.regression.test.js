import test from 'node:test'
import assert from 'node:assert/strict'
import { channels } from '../src/channels.js'
import { MessagesService } from '../src/services/messages/messages.js'
import { pinnedMessages } from '../src/services/pinned-messages/pinned-messages.js'
import { reactions } from '../src/services/reactions/reactions.js'

for (const register of [pinnedMessages, reactions]) {
  test(`${register.name} create requires channel access even with platform permissions`, async () => {
    let hooks
    let member = false
    const db = table => ({
      where(key, value) {
        if (table === 'channels as read_channel') assert.equal(value, 'private')
        return this
      },
      leftJoin() { return this },
      select() { return this },
      first() {
        if (table === 'messages') return { channel_id: 'private' }
        if (table === 'channels as read_channel') return { membership_id: member ? 'membership' : null }
        assert.equal(table, 'pinned_messages')
        return null
      }
    })
    const app = {
      get: () => db,
      use() {},
      service: () => ({ hooks(config) { hooks = config.before.create } })
    }
    register(app)
    const run = async () => {
      const context = {
        app,
        params: {
          provider: 'rest', user: { id: 'user' }, query: { channel_id: 'other' },
          resolvedPermissions: new Set(['pin_messages', 'send_messages'])
        },
        data: register === reactions
          ? { message_id: 'message', emoji: 'x' }
          : { message_id: 'message', channel_id: 'private' }
      }
      for (const hook of hooks) await hook(context)
    }
    await assert.rejects(run(), { code: 403, error_code: 'api.channels.membership_required' })
    member = true
    await run()
  })
}

test('forward previews and shared events hide private source IDs, snapshot metadata and later edits', async () => {
  const service = new MessagesService({
    name: 'messages',
    Model: () => ({
      where() { return this },
      whereIn() { return this },
      select() { return [] }
    }),
    repository: {
      findMessagesByIdsWithAuthor: ids => ids.map(id => ({ id, content: 'private edit' }))
    }
  })
  const message = {
    channel_id: 'target',
    forward_source_message_id: 'private-message',
    forward_source_channel_id: 'private-channel',
    forward_source_snapshot: { source_channel_name: 'private name', source_message_snippet: 'shared' }
  }
  const checkHidden = result => {
    assert.equal(result.forward_preview.can_access_source, false)
    assert.equal(result.forward_preview.source_message_snippet, 'shared')
    assert.doesNotMatch(JSON.stringify(result), /private|forward_source_/)
  }
  const recipient = { ...message }
  await service.attachMessagePreviews([recipient], { user: { id: 'recipient' } })
  checkHidden(recipient)
  await service.attachMessagePreviews([message], { user: { is_admin: true } })
  const publishers = {}
  channels({
    on() {},
    service: name => ({ publish(event, fn) { if (name === 'messages') publishers[event] = fn } }),
    channel: () => ({ send: data => data })
  })
  for (const event of ['created', 'patched', 'removed']) checkHidden(publishers[event](message))
  assert.equal(message.forward_preview.source_channel_id, 'private-channel')
  assert.equal(message.forward_preview.source_message_snippet, 'private edit')
})
