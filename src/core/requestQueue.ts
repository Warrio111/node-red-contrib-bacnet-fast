import type { RequestQueue } from '../types/RequestQueue'

// @bacnet-js/client shares one invoke id counter (0-255) and one segment buffer across all devices, so
// concurrent requests can collide. We cap how many requests are in flight instead of trusting it to cope.
interface PendingRequest {
  deviceKey: string
  execute: () => unknown
  resolve: (result: any) => void
  reject: (reason: unknown) => void
}

export function createRequestQueue ({ maxPerDevice = 2, maxTotal = 8 } = {}): RequestQueue {
  let activeCount = 0
  const activeCountByDevice = new Map<string, number>()
  // shortcut: linear scan on every start, fine up to a few thousand waiting requests
  const waitingRequests: PendingRequest[] = []

  function startRunnableRequests (): void {
    for (let index = 0; index < waitingRequests.length && activeCount < maxTotal; index++) {
      const request = waitingRequests[index]
      if ((activeCountByDevice.get(request.deviceKey) ?? 0) >= maxPerDevice) continue
      waitingRequests.splice(index--, 1)
      start(request)
    }
  }

  function start (request: PendingRequest): void {
    activeCount++
    activeCountByDevice.set(request.deviceKey, (activeCountByDevice.get(request.deviceKey) ?? 0) + 1)
    Promise.resolve().then(request.execute).then(request.resolve, request.reject).finally(() => {
      activeCount--
      const remaining = activeCountByDevice.get(request.deviceKey)! - 1
      if (remaining > 0) activeCountByDevice.set(request.deviceKey, remaining)
      else activeCountByDevice.delete(request.deviceKey)
      startRunnableRequests()
    })
  }

  return {
    run: (deviceKey, execute) => new Promise((resolve, reject) => {
      waitingRequests.push({ deviceKey, execute, resolve, reject })
      startRunnableRequests()
    }),
    stats: () => ({ active: activeCount, waiting: waitingRequests.length })
  }
}
