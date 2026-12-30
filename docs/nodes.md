# Node reference

All nodes except `bacnet-network` are in the **BACnet** palette category. Each needs a `bacnet-network` node selected in its **Network** field.

- [bacnet-network](#bacnet-network)
- [bacnet-poll](#bacnet-poll)
- [bacnet-read](#bacnet-read)
- [bacnet-write](#bacnet-write)
- [bacnet-discover](#bacnet-discover)
- [bacnet-cov](#bacnet-cov)

---

## bacnet-network
Configuration node. Holds the UDP sockets and the request queue shared by every node that uses it. Create one per BACnet network card or network.

| Option | Default | Meaning |
|---|---|---|
| Interface IP | `0.0.0.0` | Local address to bind. Set it to the card on the BACnet network when the machine has several. |
| Discovery port | `47808` | Port where devices broadcast their I-Am answers to Who-Is. Keep the BACnet standard `47808`. |
| Request port | `47809` | Port the requests are sent from. See below. |
| Broadcast | `255.255.255.255` | Broadcast address used by Who-Is. Use the subnet broadcast (`192.168.1.255`) if the global one does not leave your card. |
| APDU timeout (ms) | `6000` | How long to wait for a device to answer one request. |
| Max requests per device | `2` | Requests in flight to one device (the rest wait in a queue). |
| Max requests in total | `8` | Requests in flight across all devices. |

### Two sockets
The node opens two UDP sockets. The **discovery** socket listens on 47808 to hear the I-Am broadcasts. All requests (reads, writes, COV) go out from the **request** socket so their replies come back to it. This matters when another BACnet program (YABE, another stack) runs on the same machine and shares 47808: on Windows a reply addressed to one machine port is delivered to only one of the programs that share it, so a single socket loses replies. Set both ports to the same number to use one socket; do that only if a device answers exclusively to port 47808.

### Why a queue
A BACnet request is identified by a one-byte invoke ID. The underlying library has a single global counter, so too many requests in flight can reuse an ID and cross replies. The queue caps requests in flight; two is a conservative default. Raise the limits only if the devices are fast and you measure timeouts are not caused by the limit.

---

## bacnet-poll
Reads a list of points on a timer and sends a message for each value that changed.

| Option | Default | Meaning |
|---|---|---|
| Interval (ms) | `10000` | Default poll interval. A point's own `intervalMs` overrides it. |
| Every poll | off | Send every value on every poll, not only changes. |
| Points (JSON) | example | JSON array of [points](points.md). The editor marks the field invalid if it is not a JSON array. |

- **Input:** none. It starts when the flow is deployed.
- **Output:** one message per changed value: `msg.topic` = point `id`, `msg.payload` = value, `msg.point` = the whole point with `value` and `timestamp` (ms since epoch).
- **First poll:** every point is "changed" the first time, so you get an initial message for each point.
- **Batching:** points of the same device and interval are read together, up to 20 points per request (ReadPropertyMultiple). 200 points on one device = 10 requests per poll, not 200.
- **Independence:** each device and interval has its own timer; a slow device does not delay the others. If a poll is still running when the next tick arrives, that tick is skipped.
- **Status:** green dot `N points`; red ring `<error> (n pts)` while some points fail, back to green `ok` when they recover.
- **Errors:** a failing point does not stop the others. The node logs a warning listing the failed ids (grouped by error message, for example `ERR_TIMEOUT` or `property not readable`).

---

## bacnet-read
Reads on demand.

| Option | Meaning |
|---|---|
| Device IP, Router net, Router adr | Device of the point configured in the editor. |
| Object type, Object instance, Property | The point configured in the editor. Object type is a list; Property is optional (`85`). |

**Input** (any message triggers a read):
1. `msg.payload` is a point `{device, objectType, objectInstance, propertyId?, id?}` → reads that one.
2. `msg.payload` is an **array** of points → reads them batched (one request per 20 points of a device).
3. Anything else → reads the point configured in the editor. If none is configured the node errors with `nothing to read`.

**Output:**
- Single point: `msg.payload` = value, `msg.topic` = id, `msg.point` = point with value. If the read fails the node throws an error (catch it with a `catch` node).
- Batch: `msg.payload` = array of results; each is the point with `value`, or with `errorMessage` instead if it failed. One failing point does not fail the batch.

---

## bacnet-write
Writes a property, usually present value.

**Input** `msg.payload`:

| Field | Required | Meaning |
|---|---|---|
| `device` | yes | `{address, net?, adr?}` |
| `objectType`, `objectInstance` | yes | The object. |
| `value` | yes | The value. `null` releases the priority slot. |
| `propertyId` | no | Default `85`. |
| `applicationTag` | no | BACnet data type name, such as `ENUMERATED`, `REAL`, `UNSIGNED_INTEGER`. Without it the type is inferred: number → REAL, boolean → BOOLEAN, text → CHARACTER_STRING. Binary and multi-state objects need `ENUMERATED`. |
| `priority` | no | 1 (highest) to 16 (lowest). Default 16. Out-of-range values are clamped. |

**Output:** the input message, unchanged, once the device confirmed the write. On failure the node raises an error (use a `catch` node).

Writes to command priorities: write to your own priority (for example 8) and release it with `null` when done, instead of leaving it written forever.

---

## bacnet-discover
Finds devices and lists their points.

| Option | Default | Meaning |
|---|---|---|
| Device ID from / to | empty | Limit the scan to a device-ID range. Empty scans everything. |
| Wait (ms) | `3000` | How long to collect I-Am answers. Raise it on slow or large networks. |
| Objects | on | After the scan, read the object list of every device found and build points. |

**Input:** any message starts a scan. `msg.payload` may be an object with `deviceIdFrom` and `deviceIdTo` to override the range. A scan already running rejects the new one.

**Output:**
- `msg.payload`: array of devices `{deviceId, address, net?, adr?, vendorId, maxApdu, segmentation, objects?}`. `objects` has `{objectType, objectInstance, name?, description?, units?}` for each data point.
- `msg.points`: the same points as ready-to-use [points](points.md) with `id` = `<deviceId>/<name>`, to copy into a poll or COV node.

A device that answers Who-Is but whose objects cannot be read is kept in the list without `objects`, and a warning names it. Discovery uses the **discovery socket** (port 47808).

---

## bacnet-cov
Subscribes to change-of-value notifications: the device sends the new value when it changes.

| Option | Default | Meaning |
|---|---|---|
| Lease (s) | `300` | How long a subscription lives on the device. The node renews it at half of that. |
| Fallback poll (ms) | `30000` | Poll interval for points whose device refuses COV. |
| Points (JSON) | example | JSON array of [points](points.md). |

- **Output:** same as `bacnet-poll`: `msg.topic` = id, `msg.payload` = value, `msg.point`. A subscription produces an initial message with the current value.
- **Fallback:** if a device refuses the subscription, the node warns `COV failed for <id> (<reason>), polling instead` and polls that point.
- **Renewal:** a failed renewal is retried every tenth of the lease, and only given up on (and the point moved to polling) after 1.5 leases without success. Some devices reject a renewal while the old lease is alive.
- **Close:** on redeploy the node cancels its subscriptions (waiting at most 3 seconds) so devices with few subscription slots are not left full.
- COV is **unconfirmed**: the device does not ask us to acknowledge each notification.
