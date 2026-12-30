import type { NodeAPI, Node } from 'node-red'
import { createCov } from '../core/cov'
import { createPoller } from '../core/poller'
import { parsePoints } from '../core/parsePoints'
import type { Point } from '../types/Point'
import type { PointValue } from '../types/PointValue'
import type { NetworkNode } from '../types/NetworkNode'
import type { NodeConfig } from '../types/NodeConfig'

// Subscribes to COV; points whose device refuses COV fall back to polling at `fallbackPollIntervalMs`.
export = function (RED: NodeAPI): void {
  function BacnetCov (this: Node, config: NodeConfig) {
    RED.nodes.createNode(this, config)
    const network = RED.nodes.getNode(config.network) as NetworkNode | null
    if (!network) return this.status({ fill: 'red', shape: 'ring', text: 'no network' })

    let points: Point[]
    try {
      points = parsePoints(config.points, parseInt(config.fallbackPollIntervalMs) || 30000)
    } catch (error) { return this.error((error as Error).message) }

    const emit = (pointValue: PointValue): void => { this.send({ topic: pointValue.id, payload: pointValue.value, point: pointValue }) }
    const pointsToPoll: Point[] = []
    const fallbackPoller = createPoller({
      client: network.client,
      requestQueue: network.requestQueue,
      onValue: emit,
      onError: (failedPoints, error) => this.warn(`${error.message}: ${failedPoints.map(point => point.id).join(', ')}`)
    })
    const cov = createCov({
      client: network.client,
      requestQueue: network.requestQueue,
      leaseSeconds: parseInt(config.leaseSeconds) || 300,
      onValue: emit,
      onSubscriptionFailed: (point, error) => {
        this.warn(`COV failed for ${point.id} (${error.message}), polling instead`)
        pointsToPoll.push(point)
        fallbackPoller.start(pointsToPoll)
      }
    })
    cov.start(points)
    this.status({ fill: 'green', shape: 'dot', text: points.length + ' points' })
    this.on('close', (done: () => void) => { fallbackPoller.stop(); void cov.stop().finally(done) })
  }
  RED.nodes.registerType('bacnet-cov', BacnetCov as any)
}
