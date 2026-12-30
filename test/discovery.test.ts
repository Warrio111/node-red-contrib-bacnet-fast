import test from 'node:test'
import assert from 'node:assert'
import { EventEmitter } from 'node:events'
import { scanDevices, listDeviceObjects } from '../src/core/discovery'
import { createRequestQueue } from '../src/core/requestQueue'
import type { DeviceInfo } from '../src/types/DeviceInfo'

const device: DeviceInfo = { deviceId: 1, address: '1.1.1.1', vendorId: 0, maxApdu: 0, segmentation: 0 }

test('scanDevices removes duplicates and keeps the router net/adr', async () => {
  const client: any = new EventEmitter()
  client.whoIs = () => {
    const iAm = (deviceId: number, address: string, sender: object) => client.emit('iAm', { payload: { deviceId, vendorId: 5, maxApdu: 1476, segmentation: 3 }, header: { sender: { address, ...sender } } })
    iAm(10, '10.0.0.10', {}); iAm(10, '10.0.0.10', {}); iAm(20, '10.0.0.1', { net: 6000, adr: [3] })
  }
  const devices = await scanDevices(client, { waitMs: 10 })
  assert.strictEqual(devices.length, 2)
  assert.deepStrictEqual(devices.find(found => found.deviceId === 20), { deviceId: 20, address: '10.0.0.1', net: 6000, adr: [3], vendorId: 5, maxApdu: 1476, segmentation: 3 })
  assert.strictEqual(client.listenerCount('iAm'), 0, 'listener removed')
})

const objectList = [{ type: 8, instance: 1 }, { type: 0, instance: 1 }, { type: 20, instance: 1 }, { type: 4, instance: 7 }] // device, AI, trend log, BO

// Answers names/units, and object-list reads by index through ReadPropertyMultiple.
const answerReadPropertyMultiple = async (_address: unknown, specifications: any[]) => ({
  values: specifications.map(spec => spec.properties[0].id === 76
    ? { objectId: spec.objectId, values: spec.properties.map((property: any) => ({ id: 76, index: property.index, value: [{ value: objectList[property.index - 1] }] })) }
    : { objectId: spec.objectId, values: [{ id: 77, value: [{ value: 'name' + spec.objectId.instance }] }, { id: 28, value: { errorCode: 32 } }, { id: 117, value: [{ value: 62 }] }] })
})

test('listDeviceObjects reads the list by index, keeps only data points and adds names', async () => {
  const client: any = {
    readProperty: async () => ({ values: [{ value: objectList.length }] }),
    readPropertyMultiple: answerReadPropertyMultiple
  }
  const objects = await listDeviceObjects(client, createRequestQueue(), device)
  assert.deepStrictEqual(objects, [{ objectType: 0, objectInstance: 1, name: 'name1', units: 62 }, { objectType: 4, objectInstance: 7, name: 'name7', units: 62 }])
})

test('listDeviceObjects reads the whole list when the device answers index 0 with an element, not the length', async () => {
  const client: any = {
    // like the bacnet-js emulator: index 0 returns the first element
    readProperty: async (_address: unknown, _object: unknown, _property: number, options?: { arrayIndex?: number }) =>
      ({ values: options?.arrayIndex === 0 ? [{ value: objectList[0] }] : objectList.map(identifier => ({ value: identifier })) }),
    readPropertyMultiple: answerReadPropertyMultiple
  }
  const objects = await listDeviceObjects(client, createRequestQueue(), device)
  assert.deepStrictEqual(objects.map(object => object.name), ['name1', 'name7'])
})

test('listDeviceObjects leaves out units that come back as an ERROR value (binary and multistate objects)', async () => {
  const unitsNotSupported = { id: 117, value: [{ type: 105, value: { errorClass: 2, errorCode: 32 } }] }
  const client: any = {
    readProperty: async () => ({ values: [{ value: 2 }] }),
    readPropertyMultiple: async (_address: unknown, specifications: any[]) => ({
      values: specifications.map(spec => spec.properties[0].id === 76
        ? { objectId: spec.objectId, values: spec.properties.map((property: any) => ({ id: 76, index: property.index, value: [{ value: [{ type: 8, instance: 1 }, { type: 5, instance: 0 }][property.index - 1] }] })) }
        : { objectId: spec.objectId, values: [{ id: 77, value: [{ value: 'Heater' }] }, unitsNotSupported] })
    })
  }
  const objects = await listDeviceObjects(client, createRequestQueue(), device)
  assert.deepStrictEqual(objects, [{ objectType: 5, objectInstance: 0, name: 'Heater' }])
})
