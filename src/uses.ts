// How many of something there are a month, such as { orders: 3000 }, for costs that are paid per order.
// SEAM: the board does not keep these numbers yet. When it does, only this file has to change.
import type { Uses } from './costs'

const none: Uses = {}
export const canCount = false
export const usesOf = (_s: object): Uses => none
export const setUse = (_name: string, _count: number | undefined) => {}
