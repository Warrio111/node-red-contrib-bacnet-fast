import test, { type TestContext } from 'node:test'
import assert from 'node:assert'
import BACnet from '@bacnet-js/client'
import { createRequestQueue } from '../src/core/requestQueue'
import { listDeviceObjects, scanDevices } from '../src/core/discovery'
import { readPoints } from '../src/core/readPoints'
import { createCov } from '../src/core/cov'
import type { DeviceInfo } from '../src/types/DeviceInfo'
import type { PointValue } from '../src/types/PointValue'

// Real BACnet over UDP against the Room Simulator that ships with YABE (C:\Program Files\Yabe\AddOn).
// Skipped unless BACNET_ROOM_SIMULATOR is set to its address, e.g. BACNET_ROOM_SIMULATOR=127.0.0.1
const simulatorAddress = process.env.BACNET_ROOM_SIMULATOR
const WILDCARD_DEVICE_INSTANCE = 4194303 // any device answers a ReadProperty addressed to this instance

async function connect () {
  const client = new BACnet({ port: 47811, interface: '127.0.0.1', apduTimeout: 3000 })
  const identifier = await client.readProperty({ address: simulatorAddress! }, { type: 8, instance: WILDCARD_DEVICE_INSTANCE }, 75)
  const device: DeviceInfo = { deviceId: (identifier.values[0].value as any).instance, address: simulatorAddress!, vendorId: 0, maxApdu: 1476, segmentation: 3 }
  return { client, device, requestQueue: createRequestQueue() }
}

test('Room Simulator: object list and read', { skip: !simulatorAddress }, async () => {
  const { client, device, requestQueue } = await connect()
  try {
    const objects = await listDeviceObjects(client, requestQueue, device)
    const indoorTemperature = objects.find(object => object.name === 'Temperature.Indoor')!
    assert.ok(indoorTemperature, 'Temperature.Indoor listed')
    assert.strictEqual(indoorTemperature.units, 62)
    assert.strictEqual(objects.find(object => object.name === 'State.Heater')!.units, undefined, 'unsupported units are left out, not an error object')

    const [read] = await readPoints(client, requestQueue, [{ id: 'indoor', device, objectType: indoorTemperature.objectType, objectInstance: indoorTemperature.objectInstance, intervalMs: 0 }])
    assert.strictEqual(typeof (read as PointValue).value, 'number')
  } finally { client.close() }
})

// shortcut: the Room Simulator refuses new subscriptions on an object that earlier ones touched (observed on object 0 after a
// few runs, even long after the lease); restart it to get a clean slate. The test skips instead of failing when it is refused.
test('Room Simulator: COV pushes values', { skip: !simulatorAddress }, async (context: TestContext) => {
  const { client, device, requestQueue } = await connect()
  const notifications: PointValue[] = []
  let refusal: Error | undefined
  const cov = createCov({ client, requestQueue, leaseSeconds: 2, onValue: value => notifications.push(value), onSubscriptionFailed: (_point, error) => { refusal = error } })
  try {
    cov.start([{ id: 'indoor', device, objectType: 0, objectInstance: 0, intervalMs: 0 }])
    await new Promise(resolve => setTimeout(resolve, 1500))
    if (refusal) return context.skip(`the Room Simulator refused the subscription (${refusal.message}); restart it and rerun`)
    assert.ok(notifications.length >= 1, 'the device pushed the current value on subscription')
  } finally { await cov.stop(); client.close() }
})

// Devices answer Who-Is with an I-Am broadcast to port 47808, so discovery listens there (shared with the simulator through
// SO_REUSEADDR). Requests go out from another socket: with two sockets on one port Windows hands unicast replies to just one of them.
test('Room Simulator: Who-Is on 47808, then the object list through a separate request socket', { skip: !simulatorAddress }, async () => {
  const discoveryClient = new BACnet({ port: 47808, interface: '0.0.0.0', broadcastAddress: simulatorAddress!, apduTimeout: 3000 })
  const requestClient = new BACnet({ port: 47809, interface: '0.0.0.0', apduTimeout: 3000 })
  try {
    const devices = await scanDevices(discoveryClient, { waitMs: 1500 })
    assert.strictEqual(devices.length, 1, JSON.stringify(devices))
    const objects = await listDeviceObjects(requestClient, createRequestQueue(), devices[0])
    assert.ok(objects.some(object => object.name === 'Temperature.Indoor'), `objects: ${objects.length}`)
  } finally { discoveryClient.close(); requestClient.close() }
})
