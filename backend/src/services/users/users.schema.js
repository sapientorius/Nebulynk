import { SUPPORTED_LOCALES } from '../../lib/locales.js'
import { badRequest } from '../../lib/errors.js'
import { USER_THEME_PREFERENCE_VALUES } from '../../lib/theme-settings.js'

// Only columns exposed in directory responses may be used in client queries.
const queryColumns = new Set([
  'id', 'email', 'display_name', 'avatar_url', 'status', 'custom_status',
  'custom_status_emoji', 'status_expires_at', 'is_admin', 'is_primary_admin',
  'is_verified', 'created_at', 'updated_at', 'preferred_locale', 'theme_preference',
  'account_type', 'guest_expires_at', 'disabled_at', 'registration_status',
  'email_verified_at', 'registration_pending_reason'
])
const comparisonOperators = new Set(['$ne', '$lt', '$lte', '$gt', '$gte', '$like', '$notlike', '$ilike'])

const isString = (value) => typeof value === 'string'
const isQueryColumn = (value) => isString(value) && queryColumns.has(value.replace(/^users\./, ''))
const isQueryObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const isScalar = (value) => value === null || ['string', 'number', 'boolean'].includes(typeof value)

function isAllowedColumnFilter(value) {
  if (isScalar(value)) return true
  return isQueryObject(value) && Object.entries(value).every(([operator, operand]) => {
    if (operator === '$in' || operator === '$nin') {
      return Array.isArray(operand) && operand.every(isScalar)
    }
    return comparisonOperators.has(operator) && isScalar(operand)
  })
}

function isAllowedQuery(query, method) {
  return isQueryObject(query) && Object.entries(query).every(([field, value]) => {
    if (field === '$and' || field === '$or') {
      return Array.isArray(value) && value.every((condition) => isAllowedQuery(condition))
    }
    if (method) {
      switch (field) {
        case '$select':
          return Array.isArray(value) && value.every(isQueryColumn)
        case '$sort':
          return isQueryObject(value) && Object.entries(value).every(([column, order]) =>
            isQueryColumn(column) && [1, -1, '1', '-1'].includes(order))
        case '$limit':
        case '$skip':
          return isString(value) || typeof value === 'number'
        case 'q':
        case 'channel_id':
          return method === 'find' && isString(value)
        case 'ids':
        case 'ids[]':
          return method === 'find' && (isString(value) || (Array.isArray(value) && value.every(isString)))
      }
    }
    return isQueryColumn(field) && isAllowedColumnFilter(value)
  })
}

export function validateExternalUsersQuery(context) {
  const { provider, query } = context.params
  if (provider && query !== undefined && !isAllowedQuery(query, context.method)) {
    throw badRequest('api.users.invalid_query', {}, 'Invalid users query')
  }
  return context
}

const meetingVideoPreferencesSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    background_mode: { type: 'string', enum: ['none', 'blur', 'image'] },
    preferred_camera_device_id: { type: ['string', 'null'], minLength: 1, maxLength: 255 },
    background_image_id: { type: ['string', 'null'], minLength: 1, maxLength: 100 },
    video_mirror: { type: 'boolean' }
  }
}

export const createSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['email', 'password', 'display_name'],
  properties: {
    email: { type: 'string', format: 'email', minLength: 1 },
    password: { type: 'string', minLength: 8 },
    display_name: { type: 'string', minLength: 1, maxLength: 100 },
    preferred_locale: { type: 'string', enum: SUPPORTED_LOCALES },
    theme_preference: { type: 'string', enum: USER_THEME_PREFERENCE_VALUES },
    account_type: { type: 'string', enum: ['member', 'guest'] },
    guest_expires_at: { type: ['string', 'null'], format: 'date-time' },
    disabled_at: { type: ['string', 'null'], format: 'date-time' },
    is_primary_admin: { type: 'boolean' }
  }
}

export const patchSchema = {
  type: 'object',
  additionalProperties: false,
  minProperties: 1,
  properties: {
    email: { type: 'string', format: 'email', minLength: 1 },
    password: { type: 'string', minLength: 8 },
    display_name: { type: 'string', minLength: 1, maxLength: 100 },
    avatar_url: { type: ['string', 'null'] },
    avatar_storage_key: { type: ['string', 'null'] },
    meeting_video_preferences: meetingVideoPreferencesSchema,
    preferred_locale: { type: 'string', enum: SUPPORTED_LOCALES },
    theme_preference: { type: 'string', enum: USER_THEME_PREFERENCE_VALUES },
    status: { type: 'string', enum: ['online', 'away', 'dnd', 'offline'] },
    custom_status: { type: ['string', 'null'], maxLength: 200 },
    custom_status_emoji: { type: ['string', 'null'], maxLength: 50 },
    status_expires_at: { type: ['string', 'null'], format: 'date-time' },
    disabled_at: { type: ['string', 'null'], format: 'date-time' }
  }
}
