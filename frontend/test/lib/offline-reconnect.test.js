import { afterEach, expect, it, vi } from 'vitest'
import { retryConnection } from '../../public/offline.js'

afterEach(() => {
  vi.useRealTimers()
})

it('retries every three seconds until the connection returns', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'performance'] })
  const check = vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(true)
  const recovered = retryConnection(check)

  await vi.advanceTimersByTimeAsync(2999)
  expect(check).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(1)
  expect(check).toHaveBeenCalledTimes(1)
  await vi.advanceTimersByTimeAsync(3000)
  await expect(recovered).resolves.toBe(true)
  expect(check).toHaveBeenCalledTimes(2)
  expect(vi.getTimerCount()).toBe(0)
})

it('waits for a slow check before starting another', async () => {
  vi.useFakeTimers()
  let finishCheck
  const check = vi.fn(() => new Promise((resolve) => { finishCheck = resolve }))
  const recovered = retryConnection(check)

  await vi.advanceTimersByTimeAsync(9000)
  expect(check).toHaveBeenCalledOnce()
  finishCheck(true)
  await expect(recovered).resolves.toBe(true)
  expect(vi.getTimerCount()).toBe(0)
})
