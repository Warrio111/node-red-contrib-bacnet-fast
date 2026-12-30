import type { Point } from './Point'

export interface PointValue extends Point {
  value: unknown
  timestamp: number
}
