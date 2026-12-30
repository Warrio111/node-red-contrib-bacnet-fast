import type { NodeAPI, Node } from 'node-red'
import { readPoints } from '../core/readPoints'
import type { Point } from '../types/Point'
import type { NetworkNode } from '../types/NetworkNode'
import type { NodeConfig } from '../types/NodeConfig'

const looksLikePoint = (candidate: any): boolean =>
  candidate && typeof candidate === 'object' && candidate.device && candidate.objectType !== undefined && candidate.objectInstance !== undefined

// On-demand read. msg.payload = a point {device, objectType, objectInstance, propertyId?, id?} or an array of points
// (batched). Anything else reads the point configured in the editor.
export = function (RED: NodeAPI): void {
  function BacnetRead (this: Node, config: NodeConfig) {
    RED.nodes.createNode(this, config)
    const network = RED.nodes.getNode(config.network) as NetworkNode | null

    const pointFromEditor = (): Point[] => {
      if (!config.address || config.objectType === '' || config.objectInstance === '') return []
      const routerLocation = config.routerNetwork ? { net: Number(config.routerNetwork), adr: config.routerMacAddress.split(',').map(Number) } : {}
      return [{
        id: config.name || `${config.objectType}.${config.objectInstance}`,
        device: { address: config.address, ...routerLocation },
        objectType: Number(config.objectType),
        objectInstance: Number(config.objectInstance),
        ...(config.propertyId ? { propertyId: Number(config.propertyId) } : {}),
        intervalMs: 0
      }]
    }

    this.on('input', async (msg: any, send: (message: any) => void, done: (error?: Error) => void) => {
      try {
        if (!network) throw new Error('no network')
        const isBatch = Array.isArray(msg.payload)
        const requested: Point[] = isBatch ? msg.payload : looksLikePoint(msg.payload) ? [msg.payload] : pointFromEditor()
        if (!requested.length || !requested.every(looksLikePoint)) throw new Error('nothing to read: send a point {device, objectType, objectInstance} or configure one')
        const points = requested.map(point => ({ ...point, id: point.id ?? `${point.objectType}.${point.objectInstance}`, intervalMs: point.intervalMs ?? 0 }))
        const results = await readPoints(network.client, network.requestQueue, points)
        if (isBatch) send({ ...msg, payload: results })
        else {
          const result = results[0]
          if ('errorMessage' in result) throw new Error(`${result.id}: ${result.errorMessage}`)
          send({ ...msg, topic: result.id, payload: result.value, point: result })
        }
        done()
      } catch (error) { done(error as Error) }
    })
  }
  RED.nodes.registerType('bacnet-read', BacnetRead as any)
}
