import type BACnetClient from '@bacnet-js/client'
import { PropertyIdentifier } from '@bacnet-js/client'
import type { Point } from '../types/Point'
import type { PointValue } from '../types/PointValue'
import type { RequestQueue } from '../types/RequestQueue'
import { deviceKey, toBacnetAddress } from './addressing'

export interface CovOptions {
  client: Pick<BACnetClient, 'subscribeCov' | 'on' | 'off'>
  requestQueue: RequestQueue
  onValue: (pointValue: PointValue) => void
  onSubscriptionFailed: (point: Point, error: Error) => void // device refused or timed out: caller can fall back to polling
  leaseSeconds?: number // how long the device keeps a subscription
  renewEveryMs?: number // default half the lease
  retryRenewalEveryMs?: number // default a tenth of the lease
}

interface Subscription {
  point: Point
  lastAttemptAt: number
  lastSuccessAt?: number
  attemptInProgress: boolean
}

const CANCEL_TIMEOUT_MS = 3000 // Node-RED gives a node 15 s to close; a device that is down must not eat it
const LEASES_WITHOUT_SUCCESS_BEFORE_GIVING_UP = 1.5

// Unconfirmed COV: no ack needed from us. A subscription is a lease the device keeps for `leaseSeconds`.
// - Renewal: re-subscribe at half-life. Some devices (e.g. the Room Simulator) reject a renewal while the old
//   lease is alive, so a failed renewal is retried and only given up on after 1.5 leases without success.
// - stop(): cancels the leases (devices with few subscription slots need it); devices that reject cancels just expire.
export function createCov ({ client, requestQueue, onValue, onSubscriptionFailed, leaseSeconds = 300, renewEveryMs, retryRenewalEveryMs }: CovOptions) {
  const leaseMs = leaseSeconds * 1000
  const renewIntervalMs = renewEveryMs ?? leaseMs / 2
  const retryIntervalMs = retryRenewalEveryMs ?? leaseMs / 10
  const subscriptionsById = new Map<number, Subscription>()
  let nextSubscriptionId = 1
  let renewalTimer: NodeJS.Timeout | undefined

  const sendSubscribe = (subscriptionId: number, point: Point, cancel: boolean): Promise<void> => requestQueue.run(deviceKey(point.device), () =>
    client.subscribeCov(toBacnetAddress(point.device), { type: point.objectType, instance: point.objectInstance }, subscriptionId, cancel, false, cancel ? 0 : leaseSeconds))

  function attempt (subscriptionId: number, subscription: Subscription): void {
    subscription.lastAttemptAt = Date.now()
    subscription.attemptInProgress = true
    sendSubscribe(subscriptionId, subscription.point, false)
      .then(() => { subscription.lastSuccessAt = Date.now() })
      .catch(error => {
        const neverWorked = subscription.lastSuccessAt === undefined
        const leasesSinceSuccess = (Date.now() - (subscription.lastSuccessAt ?? 0)) / leaseMs
        if (neverWorked || leasesSinceSuccess > LEASES_WITHOUT_SUCCESS_BEFORE_GIVING_UP) {
          subscriptionsById.delete(subscriptionId)
          onSubscriptionFailed(subscription.point, error as Error)
        } // otherwise keep it: the next tick retries
      })
      .finally(() => { subscription.attemptInProgress = false })
  }

  function renewDueSubscriptions (): void {
    const now = Date.now()
    for (const [subscriptionId, subscription] of subscriptionsById) {
      if (subscription.attemptInProgress) continue
      const lastAttemptFailed = subscription.lastSuccessAt !== undefined && subscription.lastAttemptAt > subscription.lastSuccessAt
      if (now - subscription.lastAttemptAt >= (lastAttemptFailed ? retryIntervalMs : renewIntervalMs)) attempt(subscriptionId, subscription)
    }
  }

  const handleNotification = (notification: any): void => {
    const subscription = subscriptionsById.get(notification.payload.subscriberProcessId)
    if (!subscription) return
    const point = subscription.point
    const watchedProperty = notification.payload.values.find((entry: any) => entry.property.id === (point.propertyId ?? PropertyIdentifier.PRESENT_VALUE))
    if (!watchedProperty) return
    const applicationValues: Array<{ value: unknown }> = watchedProperty.value
    onValue({ ...point, value: applicationValues.length === 1 ? applicationValues[0].value : applicationValues.map(entry => entry.value), timestamp: Date.now() })
  }

  function listen (): void {
    client.off('covNotifyUnconfirmed', handleNotification); client.off('covNotify', handleNotification)
    client.on('covNotifyUnconfirmed', handleNotification)
    client.on('covNotify', handleNotification)
  }
  listen()

  return {
    start (points: Point[]): void {
      listen()
      for (const point of points) {
        const subscriptionId = nextSubscriptionId++
        const subscription: Subscription = { point, lastAttemptAt: 0, attemptInProgress: false }
        subscriptionsById.set(subscriptionId, subscription)
        attempt(subscriptionId, subscription)
      }
      renewalTimer = setInterval(renewDueSubscriptions, Math.min(renewIntervalMs, retryIntervalMs))
    },
    async stop (): Promise<void> {
      if (renewalTimer) clearInterval(renewalTimer)
      renewalTimer = undefined
      client.off('covNotifyUnconfirmed', handleNotification)
      client.off('covNotify', handleNotification)
      const active = [...subscriptionsById]
      subscriptionsById.clear()
      const allCancelled = Promise.allSettled(active.map(([subscriptionId, subscription]) => sendSubscribe(subscriptionId, subscription.point, true)))
      let giveUpTimer: NodeJS.Timeout | undefined
      const giveUp = new Promise(resolve => { giveUpTimer = setTimeout(resolve, CANCEL_TIMEOUT_MS) })
      try { await Promise.race([allCancelled, giveUp]) } finally { clearTimeout(giveUpTimer) } // not unref'd: stop() must keep the process alive while it waits
    }
  }
}
