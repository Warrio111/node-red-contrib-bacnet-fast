import type { Point } from '../types/Point'

// Reads the points JSON typed in a node editor. Fails with a message that says which entry is wrong.
export function parsePoints (pointsJson: string, defaultIntervalMs: number): Point[] {
  const parsed: unknown = JSON.parse(pointsJson || '[]')
  if (!Array.isArray(parsed)) throw new Error('points must be a JSON array')
  return parsed.map((entry: any, index: number): Point => {
    const label = `point ${index}${entry?.id ? ` (${entry.id})` : ''}`
    if (typeof entry?.id !== 'string') throw new Error(`${label}: id (text) is required`)
    if (typeof entry.device?.address !== 'string') throw new Error(`${label}: device.address is required`)
    if (!Number.isInteger(entry.objectType) || !Number.isInteger(entry.objectInstance)) throw new Error(`${label}: objectType and objectInstance must be integers`)
    return { ...entry, intervalMs: entry.intervalMs || defaultIntervalMs }
  })
}
