import type { NodeAPI, Node } from 'node-red'
import { createPoller } from '../core/poller'
import { parsePoints } from '../core/parsePoints'
import type { NetworkNode } from '../types/NetworkNode'
import type { NodeConfig } from '../types/NodeConfig'

export = function (RED: NodeAPI): void {
  function BacnetPoll (this: Node, config: NodeConfig) {
    RED.nodes.createNode(this, config)
    const network = RED.nodes.getNode(config.network) as NetworkNode | null
    if (!network) return this.status({ fill: 'red', shape: 'ring', text: 'no network' })

    let points
    try {
      points = parsePoints(config.points, parseInt(config.intervalMs) || 10000)
    } catch (error) { return this.error((error as Error).message) }

    let failingPointCount = 0
    const poller = createPoller({
      client: network.client,
      requestQueue: network.requestQueue,
      emitUnchanged: !!config.emitUnchanged,
      onValue: pointValue => {
        if (failingPointCount) { failingPointCount = 0; this.status({ fill: 'green', shape: 'dot', text: 'ok' }) }
        this.send({ topic: pointValue.id, payload: pointValue.value, point: pointValue })
      },
      onError: (failedPoints, error) => {
        failingPointCount = failedPoints.length
        this.status({ fill: 'red', shape: 'ring', text: `${error.message} (${failedPoints.length} pts)` })
        this.warn(`${error.message}: ${failedPoints.map(point => point.id).join(', ')}`)
      }
    })
    poller.start(points)
    this.status({ fill: 'green', shape: 'dot', text: points.length + ' points' })
    this.on('close', () => poller.stop())
  }
  RED.nodes.registerType('bacnet-poll', BacnetPoll as any)
}
