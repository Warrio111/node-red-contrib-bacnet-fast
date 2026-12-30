import test from 'node:test'
import assert from 'node:assert'
import { createRequestQueue } from '../src/core/requestQueue'

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

test('queue respects per-device and total limits', async () => {
  const queue = createRequestQueue({ maxPerDevice: 2, maxTotal: 3 })
  let running = 0; let maxRunning = 0; let runningOnDeviceA = 0; let maxRunningOnDeviceA = 0
  const request = (deviceKey: string) => queue.run(deviceKey, async () => {
    running++; maxRunning = Math.max(maxRunning, running)
    if (deviceKey === 'a') { runningOnDeviceA++; maxRunningOnDeviceA = Math.max(maxRunningOnDeviceA, runningOnDeviceA) }
    await sleep(10)
    running--; if (deviceKey === 'a') runningOnDeviceA--
  })
  const sameDevice = [...Array(6)].map(() => request('a'))
  const otherDevices = [...Array(6)].map((_, index) => request('b' + index))
  await Promise.all([...sameDevice, ...otherDevices])
  assert.ok(maxRunning <= 3, 'total ' + maxRunning)
  assert.ok(maxRunningOnDeviceA <= 2, 'per device ' + maxRunningOnDeviceA)
})

test('queue keeps going after a failed request', async () => {
  const queue = createRequestQueue({ maxTotal: 1 })
  await assert.rejects(queue.run('device', () => { throw new Error('boom') }))
  assert.strictEqual(await queue.run('device', () => 7), 7)
})
