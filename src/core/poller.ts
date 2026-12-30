import type { Point } from '../types/Point'
import type { PointValue } from '../types/PointValue'
import type { RequestQueue } from '../types/RequestQueue'
import type { BatchReader } from '../types/BatchReader'
import { deviceKey } from './addressing'
import { readPoints } from './readPoints'

export interface PollerOptions {
  client: BatchReader
  requestQueue: RequestQueue
  onValue: (pointValue: PointValue) => void
  onError: (failedPoints: Point[], error: Error) => void
  emitUnchanged?: boolean
}

// Polls every device on its own timer per interval, so a slow device never delays the others.
export function createPoller ({ client, requestQueue, onValue, onError, emitUnchanged = false }: PollerOptions) {
  const timers: NodeJS.Timeout[] = []
  const lastValueByPointId = new Map<string, unknown>()

  async function pollOnce (points: Point[]): Promise<void> {
    const failedPointsByMessage = new Map<string, Point[]>()
    for (const result of await readPoints(client, requestQueue, points)) {
      if ('errorMessage' in result) {
        failedPointsByMessage.set(result.errorMessage, [...(failedPointsByMessage.get(result.errorMessage) ?? []), result])
        continue
      }
      if (emitUnchanged || lastValueByPointId.get(result.id) !== result.value) {
        lastValueByPointId.set(result.id, result.value)
        onValue(result)
      }
    }
    for (const [message, failedPoints] of failedPointsByMessage) onError(failedPoints, new Error(message))
  }

  function groupByDeviceAndInterval (points: Point[]): Point[][] {
    const groups = new Map<string, Point[]>()
    for (const point of points) {
      const key = `${deviceKey(point.device)}@${point.intervalMs}`
      groups.set(key, [...(groups.get(key) ?? []), point])
    }
    return [...groups.values()]
  }

  return {
    start (points: Point[]): void {
      this.stop()
      for (const group of groupByDeviceAndInterval(points)) {
        let pollInProgress = false // a slow device must not pile up ticks
        const pollUnlessBusy = (): void => {
          if (pollInProgress) return
          pollInProgress = true
          void pollOnce(group).finally(() => { pollInProgress = false })
        }
        timers.push(setInterval(pollUnlessBusy, group[0].intervalMs))
        pollUnlessBusy()
      }
    },
    stop (): void {
      timers.splice(0).forEach(clearInterval)
      lastValueByPointId.clear()
    }
  }
}
