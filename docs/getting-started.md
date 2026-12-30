# Getting started

## Requirements
- Node-RED 3 or newer, Node.js 20 or newer.
- A machine on the same IP network (or routed network) as the BACnet/IP devices. UDP port 47808 must be reachable.
- Nothing else: the BACnet stack is the [`@bacnet-js/client`](https://github.com/bacnet-js/client) library, installed as a dependency.

## Install
From the Node-RED palette manager search for `node-red-contrib-bacnet-fast`, or in your Node-RED user directory:

```
npm install node-red-contrib-bacnet-fast
```

Restart Node-RED. The **BACnet** category appears in the palette with five nodes: `bacnet-poll`, `bacnet-read`, `bacnet-write`, `bacnet-discover`, `bacnet-cov`. The `bacnet-network` configuration node is created from any of them.

## First flow in five minutes
1. **Import an example.** Menu → Import → select `examples/discover-devices.json`.
2. Open the `bacnet-network` node. Defaults work for a normal network (see [Network](nodes.md#bacnet-network)). If the machine has several network cards, set **Interface IP** to the card on the BACnet network and **Broadcast** to that subnet's broadcast address (for example `192.168.1.255`).
3. Deploy and press the **Scan** inject button. The debug sidebar shows the devices found and, for each, their points (`msg.points`).
4. **Copy points to a poll node.** Open `examples/poll-and-write.json`, edit the `bacnet-poll` node and paste the points you want (see [Points](points.md)).
5. Deploy. Values appear as `msg.topic` = point id, `msg.payload` = value.

## Choosing between poll and COV
| | `bacnet-poll` | `bacnet-cov` |
|---|---|---|
| How | Asks the device every N ms | Device pushes a value when it changes |
| Traffic | Constant | Only on change (plus a renewal every half lease) |
| Device support | Every BACnet device | Only devices that implement SubscribeCOV |
| Fallback | – | Points whose device refuses COV are polled |

Use COV for points that change rarely and matter immediately (alarms, states); poll for the rest.

## What next
- [Node reference](nodes.md): every option, input and output.
- [Points](points.md): how to address a BACnet object, including devices behind routers.
- [Troubleshooting](troubleshooting.md): timeouts, discovery that finds nothing, ports.
- [Architecture](architecture.md): why it is fast and what its limits are.
