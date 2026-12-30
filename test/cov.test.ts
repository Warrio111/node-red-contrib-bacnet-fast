import test from 'node:test'
import assert from 'node:assert'
import { EventEmitter } from 'node:events'
import { createCov } from '../src/core/cov'
import { createRequestQueue } from '../src/core/requestQueue'
import type { Point } from '../src/types/Point'

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
const device = { address: '10.0.0.5' }
const point = (id: string, objectType: number, objectInstance: number): Point => ({ id, device, objectType, objectInstance, intervalMs: 1 })

test('subscribes, maps notifications to points, renews the lease', async () => {
  const client: any = new EventEmitter(); const subscriptions: any[] = []
  client.subscribeCov = async (_address: unknown, objectId: any, subscriptionId: number, cancel: boolean, confirmed: boolean, leaseSeconds: number) => { subscriptions.push({ objectId, subscriptionId, cancel, confirmed, leaseSeconds }) }
  const received: any[] = []
  const cov = createCov({ client, requestQueue: createRequestQueue(), onValue: value => received.push(value), onSubscriptionFailed: () => assert.fail(), leaseSeconds: 60, renewEveryMs: 30 })
  cov.start([point('a', 0, 1), point('b', 3, 2)])
  await sleep(10)
  assert.strictEqual(subscriptions.length, 2); assert.strictEqual(subscriptions[0].confirmed, false); assert.strictEqual(subscriptions[0].leaseSeconds, 60)
  client.emit('covNotifyUnconfirmed', { payload: { subscriberProcessId: subscriptions[1].subscriptionId, values: [{ property: { id: 111 }, value: [{ value: 0 }] }, { property: { id: 85 }, value: [{ value: 1 }] }] } })
  client.emit('covNotifyUnconfirmed', { payload: { subscriberProcessId: 999, values: [] } }) // unknown subscription id is ignored
  assert.deepStrictEqual(received.map(value => [value.id, value.value]), [['b', 1]])
  await sleep(50)
  assert.ok(subscriptions.length >= 4, 'renewed ' + subscriptions.length)
  await cov.stop()
  const cancellations = subscriptions.filter(subscription => subscription.cancel)
  assert.deepStrictEqual(cancellations.map(subscription => subscription.subscriptionId).sort(), [1, 2], 'stop cancels every active subscription')
  const countAtStop = subscriptions.length; await sleep(50)
  assert.strictEqual(subscriptions.length, countAtStop, 'no renewals after stop'); assert.strictEqual(client.listenerCount('covNotify'), 0)
})

test('a refused subscription is reported once and not renewed', async () => {
  const client: any = new EventEmitter(); let attempts = 0
  client.subscribeCov = async () => { attempts++; throw new Error('SERVICE_REQUEST_DENIED') }
  const failures: string[] = []
  const cov = createCov({ client, requestQueue: createRequestQueue(), onValue () {}, onSubscriptionFailed: (failedPoint, error) => failures.push(failedPoint.id + ':' + error.message), renewEveryMs: 20 })
  cov.start([point('x', 0, 1)])
  await sleep(80); await cov.stop()
  assert.deepStrictEqual(failures, ['x:SERVICE_REQUEST_DENIED']); assert.strictEqual(attempts, 1)
})

test('stop does not hang when the device never answers the cancellation', async () => {
  const client: any = new EventEmitter()
  client.subscribeCov = async (_address: unknown, _objectId: unknown, _id: number, cancel: boolean) => { if (cancel) await new Promise(() => {}) }
  const cov = createCov({ client, requestQueue: createRequestQueue(), onValue () {}, onSubscriptionFailed: () => assert.fail() })
  cov.start([point('a', 0, 1)])
  await sleep(10)
  const startedAt = Date.now(); await cov.stop()
  assert.ok(Date.now() - startedAt < 4000, 'gave up after the timeout')
})

test('a rejected renewal is retried and does not count as COV unsupported; it is given up after 1.5 leases', async () => {
  const client: any = new EventEmitter(); let accepted = 0; let renewalAttempts = 0
  // like the Room Simulator: the first subscription works, anything on the same object afterwards is rejected
  client.subscribeCov = async () => { if (accepted++ > 0) { renewalAttempts++; throw new Error('BacnetError - Class:0 - Code:0') } }
  const failures: string[] = []
  const cov = createCov({ client, requestQueue: createRequestQueue(), onValue () {}, onSubscriptionFailed: failedPoint => failures.push(failedPoint.id), leaseSeconds: 0.2, renewEveryMs: 20, retryRenewalEveryMs: 20 })
  cov.start([point('a', 0, 1)])
  await sleep(150)
  assert.deepStrictEqual(failures, [], 'still within the lease: not reported')
  assert.ok(renewalAttempts >= 2, 'renewals were retried: ' + renewalAttempts)
  await sleep(250)
  assert.deepStrictEqual(failures, ['a'], 'reported once after 1.5 leases without success')
  await cov.stop()
})
