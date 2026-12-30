import { PropertyIdentifier } from '@bacnet-js/client'
import type { Point } from '../types/Point'
import type { ReadResult } from '../types/ReadResult'
import type { RequestQueue } from '../types/RequestQueue'
import type { BatchReader } from '../types/BatchReader'
import { deviceKey, toBacnetAddress } from './addressing'
import { readableValues } from './readableValues'

// Keeps each reply under one APDU, so the (shared, fragile) segmentation code is never needed.
const MAX_POINTS_PER_REQUEST = 20
const ARRAY_INDEX_ALL = 0xFFFFFFFF

const propertyIdOf = (point: Point): number => point.propertyId ?? PropertyIdentifier.PRESENT_VALUE

// A read property comes back as a list of application values; scalar properties become a bare value.
const extractValue = (applicationValues: Array<{ value: unknown }>): unknown =>
  applicationValues.length === 1 ? applicationValues[0].value : applicationValues.map(entry => entry.value)

function groupByDevice (points: Point[]): Point[][] {
  const pointsByDevice = new Map<string, Point[]>()
  for (const point of points) {
    const key = deviceKey(point.device)
    pointsByDevice.set(key, [...(pointsByDevice.get(key) ?? []), point])
  }
  return [...pointsByDevice.values()]
}

function splitIntoRequests (pointsOfOneDevice: Point[]): Point[][] {
  const requests: Point[][] = []
  for (let start = 0; start < pointsOfOneDevice.length; start += MAX_POINTS_PER_REQUEST) {
    requests.push(pointsOfOneDevice.slice(start, start + MAX_POINTS_PER_REQUEST))
  }
  return requests
}

async function readOneRequest (client: BatchReader, requestQueue: RequestQueue, points: Point[]): Promise<ReadResult[]> {
  const device = points[0].device
  const readAccessSpecifications = points.map(point => ({
    objectId: { type: point.objectType, instance: point.objectInstance },
    properties: [{ id: propertyIdOf(point), index: ARRAY_INDEX_ALL }]
  }))
  try {
    const response = await requestQueue.run(deviceKey(device), () => client.readPropertyMultiple(toBacnetAddress(device), readAccessSpecifications as any))
    return points.map((point): ReadResult => {
      const objectResult = response.values.find(result => result.objectId.type === point.objectType && result.objectId.instance === point.objectInstance)
      const propertyResult = objectResult?.values.find((entry: any) => entry.id === propertyIdOf(point)) as any
      const values = readableValues(propertyResult?.value)
      return values
        ? { ...point, value: extractValue(values), timestamp: Date.now() }
        : { ...point, errorMessage: 'property not readable' }
    })
  } catch (error) {
    return points.map(point => ({ ...point, errorMessage: (error as Error).message }))
  }
}

// One ReadPropertyMultiple per chunk of points of the same device. A failing chunk does not lose the
// others: its points come back as FailedPoint.
export async function readPoints (client: BatchReader, requestQueue: RequestQueue, points: Point[]): Promise<ReadResult[]> {
  const requests = groupByDevice(points).flatMap(splitIntoRequests)
  const results = await Promise.all(requests.map(request => readOneRequest(client, requestQueue, request)))
  return results.flat()
}
