---
layout: home
hero:
  name: BACnet for Node-RED
  text: Fast, queued, COV-ready
  tagline: Read, write and discover BACnet/IP devices from Node-RED with batched polling and a request queue that keeps devices from being flooded.
  actions:
    - theme: brand
      text: Get started
      link: /getting-started
    - theme: alt
      text: Node reference
      link: /nodes
features:
  - title: Batched polling
    details: One ReadPropertyMultiple per 20 points instead of one request per point. Only changes are emitted.
  - title: Request queue
    details: Requests in flight are capped per device and in total, so devices do not time out and replies do not cross.
  - title: COV with fallback
    details: Subscribe to changes with lease renewal; devices that refuse COV are polled automatically.
  - title: Routers and discovery
    details: Reach MS/TP devices behind an IP router with net/adr addressing. Scan the network and get ready-to-use points.
---
