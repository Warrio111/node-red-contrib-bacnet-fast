import test, { afterEach } from 'node:test'
import assert from 'node:assert'
import BACnet from '@bacnet-js/client'
import bacnetNetwork = require('../src/nodes/bacnet-network')
import bacnetPoll = require('../src/nodes/bacnet-poll')
import bacnetWrite = require('../src/nodes/bacnet-write')
import bacnetDiscover = require('../src/nodes/bacnet-discover')
import bacnetCov = require('../src/nodes/bacnet-cov')
import bacnetRead = require('../src/nodes/bacnet-read')

const helper = require('node-red-node-test-helper')
helper.init(require.resolve('node-red'))

// The nodes talk to a real BACnet client object; we replace its network calls on the prototype and restore them after each test.
const clientPrototype = BACnet.prototype as any
const originalMethods: Record<string, unknown> = {}
const stubClientMethod = (name: string, replacement: unknown): void => {
  if (!(name in originalMethods)) originalMethods[name] = clientPrototype[name]
  clientPrototype[name] = replacement
}
let nextUdpPort = 47900
const networkNodeConfig = () => ({ id: 'network', type: 'bacnet-network', interfaceAddress: '127.0.0.1', port: String(nextUdpPort), requestPort: String(nextUdpPort++) })
const loadFlow = (nodes: unknown[], flow: unknown[]): Promise<void> => helper.load(nodes, flow)
const nextEvent = (node: any, eventName = 'input') => new Promise<any>(resolve => node.on(eventName, resolve))

afterEach(async () => {
  await helper.unload()
  for (const name of Object.keys(originalMethods)) clientPrototype[name] = originalMethods[name]
})

// Answers a ReadPropertyMultiple with `valueOf(instance)` for every requested object.
const answerWith = (valueOf: (instance: number) => number) => async (_address: unknown, specifications: any[]) => ({
  values: specifications.map(spec => ({ objectId: spec.objectId, values: [{ id: 85, value: [{ value: valueOf(spec.objectId.instance) }] }] }))
})
const ahuPoint = { id: 'ahu/t', device: { address: '10.0.0.9' }, objectType: 0, objectInstance: 1 }

test('poll node emits topic and payload from one batched read', async () => {
  stubClientMethod('readPropertyMultiple', answerWith(() => 21.5))
  await loadFlow([bacnetNetwork, bacnetPoll], [networkNodeConfig(),
    { id: 'poll', type: 'bacnet-poll', network: 'network', intervalMs: 1000, points: JSON.stringify([ahuPoint]), wires: [['output']] },
    { id: 'output', type: 'helper' }])
  const message = await nextEvent(helper.getNode('output'))
  assert.strictEqual(message.topic, 'ahu/t'); assert.strictEqual(message.payload, 21.5)
})

test('poll node refuses a points list with a bad entry and says which one', async () => {
  await loadFlow([bacnetNetwork, bacnetPoll], [networkNodeConfig(),
    { id: 'poll', type: 'bacnet-poll', network: 'network', points: '[{"id":"x","device":{"address":"1.1.1.1"},"type":0,"instance":1}]', wires: [] }])
  assert.ok(helper.log().args.some((entry: any[]) => /point 0 \(x\): objectType and objectInstance/.test(String(entry[0]?.msg ?? entry[0]))), 'error logged')
})

test('write node defaults to priority 16, releases with null, forwards the message', async () => {
  const writes: any[] = []
  stubClientMethod('writeProperty', async (...args: unknown[]) => { writes.push(args) })
  await loadFlow([bacnetNetwork, bacnetWrite], [networkNodeConfig(), { id: 'write', type: 'bacnet-write', network: 'network', wires: [['output']] }, { id: 'output', type: 'helper' }])
  const forwarded = nextEvent(helper.getNode('output'))
  helper.getNode('write').receive({ payload: { device: { address: '10.0.0.9', net: 6000, adr: [3] }, objectType: 2, objectInstance: 4, value: null } })
  await forwarded
  const [address, objectId, propertyId, values, options] = writes[0]
  assert.deepStrictEqual(address, { address: '10.0.0.9', net: 6000, adr: [3] })
  assert.deepStrictEqual([objectId, propertyId, values, options], [{ type: 2, instance: 4 }, 85, [{ type: 0, value: null }], { priority: 16 }])
})

test('write node reports bad payloads as errors instead of crashing', async () => {
  await loadFlow([bacnetNetwork, bacnetWrite], [networkNodeConfig(), { id: 'write', type: 'bacnet-write', network: 'network', wires: [] }])
  const write = helper.getNode('write'); const errorCall = nextEvent(write, 'call:error')
  write.receive({ payload: { device: { address: 'x' }, objectType: 0, objectInstance: 1, value: { bad: true } } })
  assert.match(String((await errorCall).firstArg), /Cannot infer/)
})

test('discover node lists devices', async () => {
  stubClientMethod('whoIs', function (this: any) { this.emit('iAm', { payload: { deviceId: 7, vendorId: 1, maxApdu: 1476, segmentation: 3 }, header: { sender: { address: '10.0.0.7' } } }) })
  await loadFlow([bacnetNetwork, bacnetDiscover], [networkNodeConfig(), { id: 'discover', type: 'bacnet-discover', network: 'network', waitMs: 10, listObjects: false, wires: [['output']] }, { id: 'output', type: 'helper' }])
  const result = nextEvent(helper.getNode('output')); helper.getNode('discover').receive({ payload: 'go' })
  const message = await result
  assert.deepStrictEqual(message.payload.map((device: any) => device.deviceId), [7]); assert.deepStrictEqual(message.points, [])
})

test('cov node falls back to polling when the device refuses COV', async () => {
  stubClientMethod('subscribeCov', async () => { throw new Error('SERVICE_REQUEST_DENIED') })
  stubClientMethod('readPropertyMultiple', answerWith(() => 1))
  const fan = { id: 'fan', device: { address: '10.0.0.9' }, objectType: 4, objectInstance: 2 }
  await loadFlow([bacnetNetwork, bacnetCov], [networkNodeConfig(), { id: 'cov', type: 'bacnet-cov', network: 'network', fallbackPollIntervalMs: 1000, points: JSON.stringify([fan]), wires: [['output']] }, { id: 'output', type: 'helper' }])
  const message = await nextEvent(helper.getNode('output'))
  assert.strictEqual(message.topic, 'fan'); assert.strictEqual(message.payload, 1)
})

test('read node: a point in the message, a point set in the editor, and a batch with partial failures', async () => {
  stubClientMethod('readPropertyMultiple', async (address: any, specifications: any[]) => {
    if (address.address === '10.9.9.9') throw new Error('ERR_TIMEOUT')
    return { values: specifications.map(spec => ({ objectId: spec.objectId, values: [{ id: 85, value: spec.objectId.instance === 99 ? { errorCode: 32 } : [{ value: spec.objectId.instance * 1.5 }] }] })) }
  })
  await loadFlow([bacnetNetwork, bacnetRead], [networkNodeConfig(),
    { id: 'readFromMessage', type: 'bacnet-read', network: 'network', wires: [['output']] },
    { id: 'readFromEditor', type: 'bacnet-read', network: 'network', address: '10.0.0.2', objectType: '0', objectInstance: '4', wires: [['output']] },
    { id: 'output', type: 'helper' }])
  const output = helper.getNode('output')

  let result = nextEvent(output)
  helper.getNode('readFromMessage').receive({ payload: { device: { address: '10.0.0.1', net: 6000, adr: [3] }, objectType: 0, objectInstance: 2, id: 'zone' } })
  let message = await result
  assert.deepStrictEqual([message.topic, message.payload], ['zone', 3])

  result = nextEvent(output); helper.getNode('readFromEditor').receive({ payload: 'go' }); message = await result
  assert.strictEqual(message.payload, 6)

  result = nextEvent(output)
  helper.getNode('readFromMessage').receive({ payload: [
    { id: 'ok', device: { address: '10.0.0.1' }, objectType: 0, objectInstance: 2 },
    { id: 'unreadable', device: { address: '10.0.0.1' }, objectType: 0, objectInstance: 99 },
    { id: 'unreachable', device: { address: '10.9.9.9' }, objectType: 0, objectInstance: 1 }] })
  message = await result
  assert.deepStrictEqual(message.payload.map((entry: any) => [entry.id, entry.value ?? entry.errorMessage]), [['ok', 3], ['unreadable', 'property not readable'], ['unreachable', 'ERR_TIMEOUT']])
})

test('read node errors on a failing single point and on empty input', async () => {
  stubClientMethod('readPropertyMultiple', async () => { throw new Error('ERR_TIMEOUT') })
  await loadFlow([bacnetNetwork, bacnetRead], [networkNodeConfig(), { id: 'read', type: 'bacnet-read', network: 'network', wires: [] }])
  const read = helper.getNode('read')
  let errorCall = nextEvent(read, 'call:error'); read.receive({ payload: 'go' })
  assert.match(String((await errorCall).firstArg), /nothing to read/)
  errorCall = nextEvent(read, 'call:error'); read.receive({ payload: { device: { address: '1.1.1.1' }, objectType: 0, objectInstance: 1 } })
  assert.match(String((await errorCall).firstArg), /ERR_TIMEOUT/)
})

test('network node: separate discovery and request sockets by default, one socket when the ports match', async () => {
  const discoveryPort = nextUdpPort++; const requestPort = nextUdpPort++
  await loadFlow([bacnetNetwork], [{ id: 'split', type: 'bacnet-network', interfaceAddress: '127.0.0.1', port: String(discoveryPort), requestPort: String(requestPort) },
    { id: 'single', type: 'bacnet-network', interfaceAddress: '127.0.0.1', port: String(nextUdpPort), requestPort: String(nextUdpPort++) }])
  const split: any = helper.getNode('split'); const single: any = helper.getNode('single')
  assert.notStrictEqual(split.discoveryClient, split.client)
  assert.strictEqual(single.discoveryClient, single.client)
})
