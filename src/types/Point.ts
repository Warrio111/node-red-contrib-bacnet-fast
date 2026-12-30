import type { Device } from './Device'

// One value to read from a device. `propertyId` defaults to present-value.
export interface Point {
  id: string
  device: Device
  objectType: number
  objectInstance: number
  propertyId?: number
  intervalMs: number
}
