# Architecture

## Goals
Control installations with hundreds of points from Node-RED without flooding devices or losing replies. Everything below serves that.

## Layers
```
Node-RED nodes (src/nodes)     thin: read the editor config, call core, send messages
        │
core (src/core)                logic with no Node-RED dependency, unit-tested with fake clients
        │
@bacnet-js/client              BACnet/IP stack: encoding, UDP, invoke IDs
        │
UDP 47808 / request port       devices
```
The nodes contain no BACnet logic, so the core can be tested without Node-RED and reused.

## Core modules
| Module | Role |
|---|---|
| `requestQueue` | Caps requests in flight per device (default 2) and in total (default 8). Everything that talks to a device goes through `requestQueue.run(deviceKey, fn)`. |
| `readPoints` | Groups points by device, splits them into chunks of 20, reads each chunk with one ReadPropertyMultiple through the queue. A failing chunk marks its own points failed; the rest are unaffected. |
| `poller` | One timer per device and interval. Skips a tick while the previous poll runs. Emits only changed values (unless asked otherwise). Reports failures grouped by message. |
| `cov` | SubscribeCOV with lease renewal, retry of rejected renewals, cancellation on stop. Reports subscriptions the device refuses so the caller can poll. |
| `discovery` | `scanDevices` (Who-Is, collects I-Am) and `listDeviceObjects` (object list, name, description, units). |
| `addressing` | `deviceKey` (identity of a device including router path) and `toBacnetAddress`. |
| `toApplicationData` | Converts a JavaScript value to a BACnet value for writing. |
| `parsePoints` | Validates the points JSON typed in an editor. |
| `readableValues` | Treats a property the device could not read as unreadable, whatever shape the error takes. |

Types shared by several files live one per file in `src/types`.

## Why it is fast
1. **Batching.** ReadPropertyMultiple reads up to 20 points in one request. Chunks of 20 stay below the segmentation threshold, so a request fits in one packet.
2. **Parallel across devices, serial within.** The queue allows several devices at once but only two requests to one device.
3. **Only changes are emitted**, which keeps the Node-RED flow quiet.
4. **COV** avoids polling points that rarely change.
5. **Independent timers** per device and interval: a dead device costs its own timeouts, not everyone's.

## Why a request queue
`@bacnet-js/client` keeps one invoke-ID counter (0-255) and one segment buffer for all devices. Too many requests in flight can reuse an ID and cross replies, and concurrent segmented replies share state. The queue keeps the number small. This is a mitigation in this package, not a fix of the library.

## Two sockets
Devices broadcast I-Am to port 47808. Replies to unicast requests go to the port the request came from. On a machine where another BACnet program shares 47808, unicast replies to a shared port reach only one program on Windows. So discovery listens on 47808 and requests are sent from another port (47809). With only one program using 47808 the two ports could be the same.

## Error model
- A point that fails is reported on its own; it never aborts a poll or a batch.
- A failure in the network (timeout) names the error code, for example `ERR_TIMEOUT`; a property the device cannot provide is `property not readable`.
- Nodes catch errors per message and call `done(error)`, so a `catch` node sees them.
- Invalid configuration (bad points JSON) stops the node at start with a message naming the entry.

## Known limits
- **Segmentation** of requests is avoided by chunking; big replies from a device that must segment depend on the library's single segment buffer.
- **Router/MS-TP addressing** is implemented to the specification and unit-tested; not tested with a physical router.
- **BBMD / foreign device registration** (BACnet across subnets) is not implemented.
- **Write-property-multiple, alarms/events, schedules, trend logs, files** are not covered.
- The BACnet library is a single global state; two `bacnet-network` nodes use separate library instances and do not share it.
