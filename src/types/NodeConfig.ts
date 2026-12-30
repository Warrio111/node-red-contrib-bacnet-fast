import type { NodeDef } from 'node-red'

// Node-RED hands every editor field to the node as a string.
export type NodeConfig = NodeDef & Record<string, string>
