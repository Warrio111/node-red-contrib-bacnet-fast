import type BACnetClient from '@bacnet-js/client'
import { PropertyIdentifier, ObjectType } from '@bacnet-js/client'
import type { RequestQueue } from '../types/RequestQueue'
import type { DeviceInfo } from '../types/DeviceInfo'
import type { ObjectInfo } from '../types/ObjectInfo'
import { deviceKey, toBacnetAddress } from './addressing'
import { readableValues } from './readableValues'

const DATA_POINT_TYPES = new Set<number>([ObjectType.ANALOG_INPUT, ObjectType.ANALOG_OUTPUT, ObjectType.ANALOG_VALUE,
  ObjectType.BINARY_INPUT, ObjectType.BINARY_OUTPUT, ObjectType.BINARY_VALUE,
  ObjectType.MULTI_STATE_INPUT, ObjectType.MULTI_STATE_OUTPUT, ObjectType.MULTI_STATE_VALUE])
const OBJECTS_PER_REQUEST = 20
const ARRAY_INDEX_ALL = 0xFFFFFFFF

// Broadcasts Who-Is and collects the I-Am replies for `waitMs`. net/adr come from the reply header, so
// devices behind an MS/TP router get the address needed to talk to them.
export function scanDevices (
  client: Pick<BACnetClient, 'whoIs' | 'on' | 'off'>,
  { deviceIdFrom, deviceIdTo, waitMs = 3000 }: { deviceIdFrom?: number, deviceIdTo?: number, waitMs?: number } = {}
): Promise<DeviceInfo[]> {
  return new Promise(resolve => {
    const devicesById = new Map<number, DeviceInfo>()
    const collectIAm = (event: any): void => {
      const reply = event.payload
      const sender = event.header.sender
      devicesById.set(reply.deviceId, {
        deviceId: reply.deviceId,
        address: sender.address, // the I-Am payload carries no address: it is where the packet came from
        ...(sender?.net ? { net: sender.net, adr: sender.adr } : {}),
        vendorId: reply.vendorId,
        maxApdu: reply.maxApdu,
        segmentation: reply.segmentation
      })
    }
    client.on('iAm', collectIAm)
    client.whoIs({ ...(deviceIdFrom !== undefined && { lowLimit: deviceIdFrom }), ...(deviceIdTo !== undefined && { highLimit: deviceIdTo }) })
    setTimeout(() => { client.off('iAm', collectIAm); resolve([...devicesById.values()]) }, waitMs)
  })
}

type ObjectListReader = Pick<BACnetClient, 'readProperty' | 'readPropertyMultiple'>
interface ObjectIdentifier { type: number, instance: number }

// Spec-compliant devices answer index 0 of the object list with its length, but some (e.g. the bacnet-js
// emulator) answer it with the first element. In that case read the whole list in one go.
async function readObjectIdentifiers (client: ObjectListReader, requestQueue: RequestQueue, device: DeviceInfo): Promise<ObjectIdentifier[]> {
  const address = toBacnetAddress(device)
  const key = deviceKey(device)
  const deviceObject = { type: ObjectType.DEVICE, instance: device.deviceId }
  const objectList = PropertyIdentifier.OBJECT_LIST

  const lengthReply = await requestQueue.run(key, () => client.readProperty(address, deviceObject, objectList, { arrayIndex: 0 }))
  const length = Number(lengthReply.values[0].value)

  if (!Number.isInteger(length)) {
    const wholeList = await requestQueue.run(key, () => client.readProperty(address, deviceObject, objectList))
    return wholeList.values.map(entry => entry.value as unknown as ObjectIdentifier)
  }

  const identifiers: ObjectIdentifier[] = []
  for (let firstIndex = 1; firstIndex <= length; firstIndex += OBJECTS_PER_REQUEST) {
    const indexes = Array.from({ length: Math.min(OBJECTS_PER_REQUEST, length - firstIndex + 1) }, (_, offset) => firstIndex + offset)
    const response = await requestQueue.run(key, () => client.readPropertyMultiple(address, [{ objectId: deviceObject, properties: indexes.map(index => ({ id: objectList, index })) }]))
    for (const property of response.values[0].values as any[]) {
      const identifier = property.value?.[0]?.value
      if (identifier) identifiers.push(identifier)
    }
  }
  return identifiers
}

// Lists the data points of a device (skips trend logs, schedules, ...) with name, description and units.
export async function listDeviceObjects (client: ObjectListReader, requestQueue: RequestQueue, device: DeviceInfo): Promise<ObjectInfo[]> {
  const address = toBacnetAddress(device)
  const key = deviceKey(device)
  const objects: ObjectInfo[] = (await readObjectIdentifiers(client, requestQueue, device))
    .filter(identifier => DATA_POINT_TYPES.has(identifier.type))
    .map(identifier => ({ objectType: identifier.type, objectInstance: identifier.instance }))

  for (let start = 0; start < objects.length; start += OBJECTS_PER_REQUEST) {
    const batch = objects.slice(start, start + OBJECTS_PER_REQUEST)
    const readAccessSpecifications = batch.map(object => ({
      objectId: { type: object.objectType, instance: object.objectInstance },
      properties: [PropertyIdentifier.OBJECT_NAME, PropertyIdentifier.DESCRIPTION, PropertyIdentifier.UNITS].map(id => ({ id, index: ARRAY_INDEX_ALL }))
    }))
    const response = await requestQueue.run(key, () => client.readPropertyMultiple(address, readAccessSpecifications))
    for (const objectResult of response.values) {
      const object = batch.find(candidate => candidate.objectType === objectResult.objectId.type && candidate.objectInstance === objectResult.objectId.instance)!
      for (const property of objectResult.values as any[]) {
        const value = readableValues(property.value)?.[0]?.value
        if (value === undefined) continue
        if (property.id === PropertyIdentifier.OBJECT_NAME) object.name = value as string
        else if (property.id === PropertyIdentifier.DESCRIPTION) object.description = value as string
        else object.units = value as number
      }
    }
  }
  return objects
}
