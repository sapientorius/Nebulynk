const CONNECTION_ERROR_CODES = new Set(['ERR_NETWORK', 'ECONNABORTED', 'ETIMEDOUT', 'ERR_BAD_RESPONSE'])

export function isTemporaryConnectionError(error) {
  const status = error?.response?.status
  if (status) return status === 408 || status === 429 || (status >= 500 && status < 600)
  return CONNECTION_ERROR_CODES.has(error?.code)
}
