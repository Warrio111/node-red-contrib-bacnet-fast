# node-red-contrib-bacnet-fast

BACnet/IP for Node-RED built for installations with hundreds of points.

- **Batched polling**: one `ReadPropertyMultiple` per 20 points instead of one request per point.
- **Request queue**: capped requests in flight per device and in total. `@bacnet-js/client` shares a single invoke ID (0-255) and segment buffer across all devices, so flooding it causes timeouts and crossed replies.
- **Only changes are emitted** (optional: every poll).
- **COV** subscriptions with lease renewal; devices without COV fall back to polling.
- **Routers**: `{address, net, adr}` reaches MS/TP devices behind an IP router.
- **Priority release**: write `null` to free a command priority.

## Documentation
[Getting started](docs/getting-started.md) · [Node reference](docs/nodes.md) · [Points](docs/points.md) · [Architecture](docs/architecture.md) · [Troubleshooting](docs/troubleshooting.md) · [Development](docs/development.md). The same pages are published as a website by `.github/workflows/docs.yml`. For LLMs and agents: [`llms.txt`](llms.txt).

## Nodes
| Node | Use |
|---|---|
| `bacnet-network` | config: interface, port, broadcast, APDU timeout, request limits |
| `bacnet-poll` | list of points as JSON, emits `msg.topic=id`, `msg.payload=value` |
| `bacnet-read` | on-demand read: a point in `msg.payload` (or set in the editor), or an array of points read batched; failed points carry `errorMessage` |
| `bacnet-write` | `msg.payload = {device, objectType, objectInstance, propertyId?, value, applicationTag?, priority?}` |
| `bacnet-discover` | any message scans (Who-Is) and lists the points of each device; outputs `msg.points` ready for poll/cov |
| `bacnet-cov` | change-of-value subscriptions |

A point: `{id, device:{address, net?, adr?}, objectType, objectInstance, propertyId?=85 (present value), intervalMs?}`.
Object types are the BACnet numbers (0 analog-input, 1 analog-output, 2 analog-value, 3 binary-input, 4 binary-output, 5 binary-value, 13 multistate-input, 14 multistate-output, 19 multistate-value).

## Examples
Import from the Node-RED menu (Import → select a file). Change the example IP `192.168.1.50` and the object numbers to your device.

| File | What it does |
|---|---|
| `examples/discover-devices.json` | Who-Is scan and the points of every device found |
| `examples/poll-and-write.json` | batched polling, write a setpoint, release the priority slot |
| `examples/read-and-cov.json` | COV subscriptions and an on-demand batch read |

## Testing
`npm test` builds and runs the unit and node-flow tests (no network). Two more tests run against real BACnet devices over UDP when you opt in with an environment variable.

To also run the core against a real BACnet device over UDP, use the emulator of [bacnet-js/client](https://github.com/bacnet-js/client):
```
git clone https://github.com/bacnet-js/client && cd client && npm i && npm run emulator:start
BACNET_EMULATOR=127.0.0.1 npm test        # in this repo, other terminal
```
The tests use UDP port 47809, so both fit on one machine. The emulator has one device (1234) with static values: no COV, routing or moving values. Who-Is discovery is not covered by this emulator's tests (it is, with the Room Simulator below).

The **Room Simulator** that ships with [YABE](https://sourceforge.net/projects/yetanotherbacnetexplorer/) (`Yabe\AddOn\Bacnet.Room.Simulator.exe`, Windows) has moving values and real COV:
```
BACNET_ROOM_SIMULATOR=127.0.0.1 npm test
```

### Several BACnet programs on one machine

Devices answer a Who-Is with an I-Am **broadcast to UDP port 47808**, so the **BACnet network** node listens there (*discovery port*). Programs such as YABE can share that port, but on Windows a unicast reply then reaches only one of the sockets. So the node sends its requests from a second socket, the *request port* (default 47809), and replies always find their way back. Set both ports to the same number to use a single socket (some devices answer only port 47808). Checked with the Room Simulator open on the same machine: Who-Is finds the device and its object list is read.

## Status
v0.1, early. TypeScript (strict). Roadmap: Dashboard 2 widgets.

Not affiliated with ASHRAE. BACnet is a registered trademark of ASHRAE. MIT license.
