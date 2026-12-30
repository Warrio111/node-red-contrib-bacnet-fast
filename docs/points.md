# Points

A **point** is one property of one BACnet object on one device, plus the name you give it. Poll, COV and read nodes take points as JSON; the write node takes the same fields in `msg.payload`.

```json
{
  "id": "ahu1/supply-temp",
  "device": { "address": "192.168.1.50" },
  "objectType": 0,
  "objectInstance": 1,
  "propertyId": 85,
  "intervalMs": 5000
}
```

| Field | Required | Meaning |
|---|---|---|
| `id` | yes (poll, cov) | Text name. Becomes `msg.topic`. Must be unique per node; it is also the key used to detect changes. In the read node it defaults to `<objectType>.<objectInstance>`. |
| `device.address` | yes | IP address, optionally with port: `192.168.1.50` or `192.168.1.50:47808`. |
| `device.net`, `device.adr` | no | For devices behind a router (see below). |
| `objectType` | yes | BACnet object type number (table below). Integer. |
| `objectInstance` | yes | Object instance number. Integer. |
| `propertyId` | no | Property number. Default `85` (present value). |
| `intervalMs` | no | Poll interval for this point. Defaults to the node's interval. Points of the same device and interval are read together. |

A node refuses to start if a point is invalid and says which one, for example `point 2 (ahu1/fan): device.address is required`.

## Object types
| Number | Type | Typical use |
|---|---|---|
| 0 | Analog input | Sensor reading |
| 1 | Analog output | Actuator command (valve, damper) |
| 2 | Analog value | Setpoints, calculated values |
| 3 | Binary input | Contact, status |
| 4 | Binary output | Relay, fan command |
| 5 | Binary value | Flags, modes |
| 13 | Multi-state input | Status with several states |
| 14 | Multi-state output | Mode command |
| 19 | Multi-state value | Mode, state |

Other object types exist (device 8, schedule 17, trend log 20, ...). They can be read by number, but `bacnet-discover` only lists the nine above because they are the data points.

## Properties
| Number | Property |
|---|---|
| 85 | Present value (default) |
| 77 | Object name |
| 28 | Description |
| 117 | Units |
| 76 | Object list (device object) |

The full list is in ASHRAE 135. Units are a number: for example `62` is degrees Celsius, `64` degrees Fahrenheit, `98` percent.

## Values you get back
- Analog: a JavaScript number. Binary: whatever the device reports (a number or a boolean, depending on the device). Multi-state: the state number starting at 1.
- Array or list properties arrive as an array.
- A device may answer a property with an error value instead of data. The point is then reported as failed with `property not readable` and never as a wrong value.

## Devices behind a router (MS/TP and other networks)
BACnet/IP devices are reached directly. Devices on another BACnet network (for example an MS/TP trunk behind an IP router) need the router's network number and the device's MAC on that network:

```json
{ "id": "vav3/zone-temp", "device": { "address": "10.0.0.1", "net": 6000, "adr": [3] }, "objectType": 0, "objectInstance": 1 }
```

- `address` is the **router's** IP.
- `net` is the destination network number.
- `adr` is the device's MAC address on that network, as an array of byte values (`[3]` for MS/TP MAC 3).
- In the editor of `bacnet-read` the same is `Router net` and `Router adr` (`3`, or `10,0,0,5` for several bytes).

`bacnet-discover` fills `net` and `adr` automatically when a device answered through a router.

Limit: this was written to the BACnet specification and covered by unit tests; it has not been tested against a physical router.

## Writing
The write node takes `msg.payload`:

```json
{ "device": { "address": "192.168.1.50" }, "objectType": 2, "objectInstance": 1, "value": 22, "priority": 8 }
```

- `value`: number → REAL, boolean → BOOLEAN, text → CHARACTER_STRING.
- Binary and multi-state points need the explicit tag: `"applicationTag": "ENUMERATED"` with `value: 1`.
- `priority`: 1 (highest) to 16 (lowest). Default 16.
- `value: null` **releases** your priority slot, so the device falls back to its next priority or relinquish default.
