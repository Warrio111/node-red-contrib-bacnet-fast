import { ApplicationTag } from '@bacnet-js/client'
import type { BACNetAppData } from '@bacnet-js/client'

// Builds the value to write. `tagName` is an ApplicationTag name ('ENUMERATED' for binary/multistate points);
// without it the tag is inferred from the JS type. null releases a command priority slot.
export function toApplicationData (value: unknown, tagName?: string): BACNetAppData[] {
  if (tagName !== undefined) {
    const tag = (ApplicationTag as any)[tagName]
    if (typeof tag !== 'number') throw new Error('Unknown application tag ' + tagName)
    return [{ type: tag, value } as BACNetAppData]
  }
  if (value === null) return [{ type: ApplicationTag.NULL, value: null }]
  if (typeof value === 'boolean') return [{ type: ApplicationTag.BOOLEAN, value }]
  if (typeof value === 'number') return [{ type: ApplicationTag.REAL, value }]
  if (typeof value === 'string') return [{ type: ApplicationTag.CHARACTER_STRING, value }]
  throw new Error('Cannot infer BACnet type for ' + typeof value + ', set applicationTag')
}
