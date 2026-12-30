import type { Device } from './Device'
import type { ObjectInfo } from './ObjectInfo'

export interface DeviceInfo extends Device {
  deviceId: number
  vendorId: number
  maxApdu: number
  segmentation: number
  objects?: ObjectInfo[]
}
