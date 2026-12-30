import type { NodeAPI, Node } from 'node-red'
import { scanDevices, listDeviceObjects } from '../core/discovery'
import type { DeviceInfo } from '../types/DeviceInfo'
import type { NetworkNode } from '../types/NetworkNode'
import type { NodeConfig } from '../types/NodeConfig'

const parseOptionalNumber = (value: unknown): number | undefined => value === undefined || value === '' ? undefined : Number(value)

// Any input message runs a scan. Output: msg.payload = devices[], msg.points = ready for bacnet-poll / bacnet-cov.
export = function (RED: NodeAPI): void {
  function BacnetDiscover (this: Node, config: NodeConfig) {
    RED.nodes.createNode(this, config)
    const network = RED.nodes.getNode(config.network) as NetworkNode | null
    let scanInProgress = false
    this.on('input', async (msg: any, send: (message: any) => void, done: (error?: Error) => void) => {
      if (scanInProgress) return done(new Error('scan already running'))
      scanInProgress = true
      try {
        if (!network) throw new Error('no network')
        const overrides = typeof msg.payload === 'object' && msg.payload ? msg.payload : {}
        this.status({ fill: 'blue', shape: 'dot', text: 'scanning' })
        const devices: DeviceInfo[] = await scanDevices(network.discoveryClient, {
          deviceIdFrom: parseOptionalNumber(overrides.deviceIdFrom ?? config.deviceIdFrom),
          deviceIdTo: parseOptionalNumber(overrides.deviceIdTo ?? config.deviceIdTo),
          waitMs: parseOptionalNumber(config.waitMs) ?? 3000
        })
        const points: unknown[] = []
        if (config.listObjects) {
          for (const [position, device] of devices.entries()) {
            this.status({ fill: 'blue', shape: 'dot', text: `objects ${position + 1}/${devices.length}` })
            try { device.objects = await listDeviceObjects(network.client, network.requestQueue, device) } catch (error) { this.warn(`device ${device.deviceId}: ${(error as Error).message}`); continue }
            const deviceLocation = { address: device.address, ...(device.net ? { net: device.net, adr: device.adr } : {}) }
            for (const object of device.objects) {
              points.push({ id: `${device.deviceId}/${object.name ?? object.objectType + '.' + object.objectInstance}`, device: deviceLocation, objectType: object.objectType, objectInstance: object.objectInstance })
            }
          }
        }
        this.status({ fill: 'green', shape: 'dot', text: `${devices.length} devices` })
        send({ ...msg, payload: devices, points }); done()
      } catch (error) { this.status({ fill: 'red', shape: 'ring', text: (error as Error).message }); done(error as Error) } finally { scanInProgress = false }
    })
  }
  RED.nodes.registerType('bacnet-discover', BacnetDiscover as any)
}
