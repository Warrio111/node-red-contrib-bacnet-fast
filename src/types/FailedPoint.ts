import type { Point } from './Point'

export interface FailedPoint extends Point {
  errorMessage: string
}
