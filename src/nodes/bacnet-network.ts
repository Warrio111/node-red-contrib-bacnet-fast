import type { NodeAPI } from 'node-red'
import BACnet from '@bacnet-js/client'
import { createRequestQueue } from '../core/requestQueue'
import type { NetworkNode } from '../types/NetworkNode'
import type { NodeConfig } from '../types/NodeConfig'

// The client library cannot bind port 0 (it falls back to 47808), so the request socket needs a fixed port.
const DEFAULT_REQUEST_PORT = 47809

export = function (RED: NodeAPI): void {
  function BacnetNetwork (this: NetworkNode, config: NodeConfig) {
    RED.nodes.createNode(this, config)
    const toNumber = (text: string, fallback: number): number => parseInt(text) || fallback
    const interfaceAddress = config.interfaceAddress || '0.0.0.0'
    const broadcastAddress = config.broadcastAddress || '255.255.255.255'
    const apduTimeout = toNumber(config.apduTimeoutMs, 6000)
    const discoveryPort = toNumber(config.port, 47808)
    const requestPort = toNumber(config.requestPort, DEFAULT_REQUEST_PORT)
    this.discoveryClient = new BACnet({ interface: interfaceAddress, port: discoveryPort, broadcastAddress, apduTimeout })
    this.client = requestPort === discoveryPort ? this.discoveryClient : new BACnet({ interface: interfaceAddress, port: requestPort, broadcastAddress, apduTimeout })
    const clients = new Set([this.discoveryClient, this.client])
    this.requestQueue = createRequestQueue({ maxPerDevice: toNumber(config.maxRequestsPerDevice, 2), maxTotal: toNumber(config.maxRequestsTotal, 8) })
    for (const client of clients) client.on('error', (error: Error) => this.error(error))
    this.on('close', (done: () => void) => { for (const client of clients) client.close(); done() })
  }
  RED.nodes.registerType('bacnet-network', BacnetNetwork as any)
}
