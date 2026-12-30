// Where a BACnet device lives. `network` and `macAddress` are only needed behind a router (e.g. MS/TP devices).
export interface Device {
  address: string
  net?: number
  adr?: number[]
}
