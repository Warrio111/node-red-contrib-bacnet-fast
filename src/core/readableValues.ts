import { ApplicationTag } from '@bacnet-js/client'

// A property the device could not read comes back in one of two shapes: an error object instead of a list
// (seen with the bacnet-js emulator), or a list holding a value tagged ERROR (seen with the Room Simulator).
// Returns the values, or undefined when the property was not readable.
export function readableValues (propertyValue: unknown): Array<{ value: unknown }> | undefined {
  if (!Array.isArray(propertyValue)) return undefined
  if (propertyValue.some(entry => entry?.type === ApplicationTag.ERROR)) return undefined
  return propertyValue
}
