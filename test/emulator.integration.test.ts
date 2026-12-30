import test from 'node:test'
import assert from 'node:assert'
import BACnet from '@bacnet-js/client'
import { createRequestQueue } from '../src/core/requestQueue'
import { readPoints } from '../src/core/readPoints'
import { listDeviceObjects } from '../src/core/discovery'
import type { DeviceInfo } from '../src/types/DeviceInfo'

// Real BACnet over UDP against the emulator of bacnet-js/client (device 1234, see README "Testing").
// Skipped unless BACNET_EMULATOR is set to its address, e.g. BACNET_EMULATOR=127.0.0.1
const emulatorAddress = process.env.BACNET_EMULATOR

test('core against the bacnet-js emulator: read, list objects, write', { skip: !emulatorAddress }, async () => {
  // Another UDP port than the emulator's 47808, so both fit on one machine.
  const client = new BACnet({ port: 47809, interface: '127.0.0.1', apduTimeout: 2000 })
  const requestQueue = createRequestQueue()
  const device: DeviceInfo = { deviceId: 1234, address: emulatorAddress!, vendorId: 260, maxApdu: 1482, segmentation: 3 }
  const point = (id: string, objectType: number, objectInstance: number) => ({ id, device, objectType, objectInstance, intervalMs: 0 })
  try {
    const objects = await listDeviceObjects(client, requestQueue, device)
    assert.deepStrictEqual(objects.map(object => object.name), ['Analog Output 0', 'ANALOG OUTPUT 2', 'Binary Value 2'])

    const readResults = await readPoints(client, requestQueue, [point('ao0', 1, 0), point('missing', 0, 9)])
    const originalValue = (readResults[0] as any).value
    assert.strictEqual(typeof originalValue, 'number')
    assert.ok('errorMessage' in readResults[1], 'unknown object is reported, not thrown')

    const analogOutput0 = { type: 1, instance: 0 }
    const write = (value: number) => client.writeProperty({ address: emulatorAddress! }, analogOutput0, 85, [{ type: 4, value }], { priority: 16 })
    try {
      await write(originalValue + 37)
      assert.strictEqual(((await readPoints(client, requestQueue, [point('ao0', 1, 0)]))[0] as any).value, originalValue + 37)
    } finally { await write(originalValue) } // leave the emulator as we found it
  } finally { client.close() }
})
