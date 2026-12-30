import type { BACNetAddress } from '@bacnet-js/client'
import type { Device } from '../types/Device'

export const deviceKey = (device: Device): string => `${device.address}|${device.net ?? ''}|${(device.adr ?? []).join('.')}`

export const toBacnetAddress = (device: Device): BACNetAddress =>
  ({ address: device.address, ...(device.net ? { net: device.net, adr: device.adr } : {}) })
