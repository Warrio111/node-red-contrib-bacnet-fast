import test from 'node:test'
import assert from 'node:assert'
import { createRequestQueue } from '../src/core/requestQueue'
import { createPoller } from '../src/core/poller'
import { readPoints } from '../src/core/readPoints'
import { parsePoints } from '../src/core/parsePoints'
import type { Point } from '../src/types/Point'

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
const device = { address: '10.0.0.1' }
const analogInput = (instance: number, id = 'p' + instance, intervalMs = 20): Point => ({ id, device, objectType: 0, objectInstance: instance, intervalMs })

// Answers a ReadPropertyMultiple with `valueOf(instance)` for every requested object.
const fakeClient = (valueOf: (instance: number) => unknown, requestSizes: number[] = []): any => ({
  readPropertyMultiple: async (_address: unknown, specifications: any[]) => {
    requestSizes.push(specifications.length)
    return { values: specifications.map(spec => ({ objectId: spec.objectId, values: [{ id: 85, index: 0xFFFFFFFF, value: [{ type: 4, value: valueOf(spec.objectId.instance) }] }] })) }
  }
})

test('poller batches by device and emits only changes', async () => {
  const requestSizes: number[] = []; let currentValue = 1
  const emitted: any[] = []
  const poller = createPoller({ client: fakeClient(() => currentValue, requestSizes), requestQueue: createRequestQueue(), onValue: value => emitted.push(value), onError: (_points, error) => { throw error } })
  poller.start([0, 1, 2].map(instance => analogInput(instance)))
  await sleep(70); currentValue = 2; await sleep(50); poller.stop()
  assert.strictEqual(requestSizes[0], 3, 'one request for 3 points')
  assert.strictEqual(emitted.filter(value => value.id === 'p0').length, 2, 'initial value plus one change, not every tick')
})

test('poller reports the points that failed', async () => {
  const errors: Array<[number, string]> = []
  const client: any = { readPropertyMultiple: async () => { throw new Error('ERR_TIMEOUT') } }
  const poller = createPoller({ client, requestQueue: createRequestQueue(), onValue () {}, onError: (points, error) => errors.push([points.length, error.message]) })
  poller.start([analogInput(1, 'x', 1000)])
  await sleep(30); poller.stop()
  assert.deepStrictEqual(errors[0], [1, 'ERR_TIMEOUT'])
})

test('readPoints splits big devices into requests of 20 and keeps good results when one request fails', async () => {
  const requestSizes: number[] = []
  const flaky: any = { readPropertyMultiple: async (address: any, specifications: any[]) => {
    if (address.address === '10.9.9.9') throw new Error('ERR_TIMEOUT')
    return fakeClient(instance => instance, requestSizes).readPropertyMultiple(address, specifications)
  } }
  const unreachable: Point = { id: 'ghost', device: { address: '10.9.9.9' }, objectType: 0, objectInstance: 1, intervalMs: 0 }
  const results = await readPoints(flaky, createRequestQueue(), [...Array(45)].map((_, index) => analogInput(index)).concat(unreachable))
  assert.deepStrictEqual(requestSizes.sort((a, b) => a - b), [5, 20, 20])
  assert.strictEqual(results.filter(result => 'value' in result).length, 45)
  assert.deepStrictEqual(results.find(result => result.id === 'ghost') && 'errorMessage' in results.find(result => result.id === 'ghost')!, true)
})

test('parsePoints says which point is wrong', () => {
  const valid = '[{"id":"a","device":{"address":"1.1.1.1"},"objectType":0,"objectInstance":1}]'
  assert.strictEqual(parsePoints(valid, 5000)[0].intervalMs, 5000)
  assert.throws(() => parsePoints('{}', 1), /JSON array/)
  assert.throws(() => parsePoints('[{"id":"a","device":{},"objectType":0,"objectInstance":1}]', 1), /point 0 \(a\): device.address/)
  assert.throws(() => parsePoints('[{"id":"a","device":{"address":"x"},"type":0,"instance":1}]', 1), /objectType and objectInstance/)
})

test('readPoints treats a value tagged ERROR as unreadable (Room Simulator shape)', async () => {
  const ERROR_TAG = 105
  const client: any = { readPropertyMultiple: async (_address: unknown, specifications: any[]) => ({
    values: specifications.map(spec => ({ objectId: spec.objectId, values: [{ id: 85, value: [{ type: ERROR_TAG, value: { errorClass: 2, errorCode: 32 } }] }] }))
  }) }
  const [result] = await readPoints(client, createRequestQueue(), [analogInput(1)])
  assert.deepStrictEqual('errorMessage' in result && result.errorMessage, 'property not readable')
})
