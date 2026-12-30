import type { NodeAPI, Node } from 'node-red'
import { toApplicationData } from '../core/toApplicationData'
import { deviceKey, toBacnetAddress } from '../core/addressing'
import type { Device } from '../types/Device'
import type { NetworkNode } from '../types/NetworkNode'
import type { NodeConfig } from '../types/NodeConfig'

const PRESENT_VALUE = 85 // PropertyIdentifier.PRESENT_VALUE
const LOWEST_COMMAND_PRIORITY = 16

interface WritePayload {
  device: Device
  objectType: number
  objectInstance: number
  propertyId?: number
  value: unknown
  applicationTag?: string
  priority?: number
}

export = function (RED: NodeAPI): void {
  function BacnetWrite (this: Node, config: NodeConfig) {
    RED.nodes.createNode(this, config)
    const network = RED.nodes.getNode(config.network) as NetworkNode | null
    this.on('input', async (msg: any, send: (message: any) => void, done: (error?: Error) => void) => {
      try {
        if (!network) throw new Error('no network')
        const write = msg.payload as WritePayload
        const priority = Math.min(LOWEST_COMMAND_PRIORITY, Math.max(1, Number(write.priority) || LOWEST_COMMAND_PRIORITY))
        await network.requestQueue.run(deviceKey(write.device), () => network.client.writeProperty(
          toBacnetAddress(write.device),
          { type: write.objectType, instance: write.objectInstance },
          write.propertyId ?? PRESENT_VALUE,
          toApplicationData(write.value, write.applicationTag),
          { priority }))
        send(msg); done()
      } catch (error) { done(error as Error) }
    })
  }
  RED.nodes.registerType('bacnet-write', BacnetWrite as any)
}
