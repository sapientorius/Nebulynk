import { expect, it } from 'vitest'
import InviteManager from '../../src/components/admin/InviteManager.vue'

it('limits invite roles to members unless the caller can manage users', () => {
  const platformRoles = ['platform:member', 'platform:moderator', 'platform:admin'].map(name => ({ name }))
  const options = canManageUsers => InviteManager.computed.roleOptions.call({
    adminStore: { platformRoles },
    canManageUsers
  }).map(option => option.value)

  expect(options(false)).toEqual(['platform:member'])
  expect(options(true)).toEqual(platformRoles.map(role => role.name))
})
