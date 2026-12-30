import type BACnetClient from '@bacnet-js/client'

export type BatchReader = Pick<BACnetClient, 'readPropertyMultiple'>
