import type { Node } from 'node-red'
import type BACnetClient from '@bacnet-js/client'
import type { RequestQueue } from './RequestQueue'

// The shared connection every other node of this package uses.
// Two sockets: `discoveryClient` listens on the standard port 47808, where devices broadcast their I-Am; `client` sends the
// requests from its own port so the replies reach it even when another BACnet program shares 47808 (same object when both ports match).
export interface NetworkNode extends Node {
  discoveryClient: BACnetClient
  client: BACnetClient
  requestQueue: RequestQueue
}
