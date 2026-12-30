# Troubleshooting

## `ERR_TIMEOUT`
The device did not answer within **APDU timeout** (default 6 s).
1. Is the address right and reachable? From the Node-RED machine, ping it and check that UDP 47808 is not blocked by a firewall between you.
2. Is the device on another BACnet network (MS/TP behind a router)? Then you need `net` and `adr` ([Points](points.md#devices-behind-a-router-mstp-and-other-networks)).
3. Several machines sharing a port? See [two sockets](#discovery-finds-the-device-but-its-points-time-out).
4. A very busy or slow device: raise the APDU timeout, lower **Max requests per device** to 1, or lengthen the poll interval.

One poll node shows `ERR_TIMEOUT (n pts)` in red while other devices keep working: that is intended. Only that device's points fail.

## Discovery finds nothing
- Discovery depends on the I-Am **broadcast** reaching port 47808 on the Node-RED machine.
- Is **Discovery port** 47808? Other values never hear the answers.
- Does the broadcast leave the right card? Set **Interface IP** to the BACnet card and **Broadcast** to the subnet broadcast (for example `192.168.1.255`).
- Devices on another subnet do not receive a broadcast unless a BBMD forwards it. This package does not register as a foreign device, so address those devices directly by IP in a poll or read node.
- Widen **Wait (ms)** on big networks.
- Firewall: allow inbound UDP 47808 and 47809 to Node-RED.

## Discovery finds the device but its points time out
You probably have **another BACnet program on the same machine** sharing port 47808 and the request port is the same as the discovery port. On Windows a reply goes to only one of the programs sharing a port. Keep **Request port** different from **Discovery port** (default 47809 vs 47808). If the device only answers to 47808, stop the other program.

Also check that the **Request port** is free: two Node-RED instances on one machine need different request ports.

## `property not readable`
The device answered with an error for that property. Common cases: reading `units` (117) on binary or multi-state objects, which do not have it; a wrong object number; a property the device does not implement. `bacnet-discover` leaves such properties out.

## COV falls back to polling
`COV failed for <id> (<reason>), polling instead` means the device refused the subscription. Not every device or object supports COV. The point is polled at **Fallback poll**, so you keep the data. Some devices also refuse a new subscription while an earlier one is still alive; the node cancels its subscriptions when it closes, and retries rejected renewals. If a device stays stuck after repeated redeploys, wait for the lease to expire or restart the device's subscriptions.

## Writes
- `Cannot infer BACnet type for ...`: set `applicationTag`.
- A binary or multi-state write fails or is ignored: use `"applicationTag": "ENUMERATED"` with the state number.
- The value is written but the device ignores it: a higher command priority holds the output. Write with a higher priority (lower number) or release the other one.
- Forgetting to release: write `null` to your priority to give control back.

## The node does not start
- `points must be a JSON array`, `point 3 (x): id (text) is required`...: fix the JSON; the message names the entry.
- Status `no network`: select a `bacnet-network` node in the **Network** field.

## Counting what you send
A poll of N points of one device at one interval sends `ceil(N / 20)` requests per tick. A node with 200 points on 4 devices (50 each) at 10 s sends 12 requests every 10 s.

## Asking for help
Open an issue with: Node-RED and Node.js versions, the package version, the node's config (without private addresses), the warning text from the Node-RED log, and what the device is (vendor/model).
