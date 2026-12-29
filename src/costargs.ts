// Costs that Claude writes. What it found is an estimate until the person says otherwise.
import { bare, corrected, costOf, readCost, shownText, sameCost, unitOf, perOf, withCost, readFields, retyped, type Cost } from './costs'
import type { Data, Pin } from './store'

const parts = ['amount', 'to', 'unit', 'per', 'estimate'] as const
export function claudeCost(a: any, next: Pin, was: Pin | undefined, refuse: (why: string) => Error): Pin {
  const given = parts.filter((k) => a[k] !== undefined)
  if (next.kind !== 'cost') { if (given.length) throw refuse(`${given[0]} is only for a note of kind cost.`); return bare(next) }
  // Without a new text, it is the note as it stands on the board, and its text follows the cost.
  const same = !!was && next.text === was.text, now = same ? corrected(was!) : undefined
  if (now) { was = { ...was!, text: now }; next = { ...next, text: now } }
  const r = readCost(next.text), old = was && costOf(was), before = was && readCost(was.text), kept = !!old && sameCost(before!.got, r.got) && before!.why === r.why
  // An older note, or one the person left out, only counts once it is given an amount.
  if (!given.length) { if (kept || (was?.kind === 'cost' && !old)) return was?.out ? retyped(was, next.text) : next; return r.cost ? withCost(next, { ...r.cost, estimate: true }) : bare(next) }
  if (/total/.test(r.why ?? '')) throw refuse('This reads like a total. The app adds up the parts itself, so put each price on the part it is for.')
  if (a.estimate !== undefined && typeof a.estimate !== 'boolean') throw refuse('estimate must be true or false.')
  const unit = a.unit === undefined ? undefined : unitOf(String(a.unit)), per = a.per === undefined ? undefined : perOf(String(a.per))
  if (a.unit !== undefined && !unit) throw refuse('unit must be a currency code such as EUR, or days.')
  if (a.per !== undefined && !per) throw refuse('per must be month, year, once, or one thing it is paid for, such as order. Work out what a week or a quarter comes to in a month or a year first.')
  const base: Partial<Cost> = kept ? old! : r.got, c: Partial<Cost> = { ...base, ...(a.amount === undefined ? {} : { amount: a.amount, to: undefined }), ...(a.to === undefined ? {} : { to: a.to }), ...(unit && { unit }), ...(per && { per }) }
  // Another amount is again only what Claude found.
  c.estimate = a.estimate ?? (kept && sameCost(readFields({ kind: 'cost', ...c }), { ...old, estimate: c.estimate }) ? old!.estimate : true)
  for (const k of ['amount', 'unit', 'per'] as const) if (c[k] === undefined) throw refuse(`This cost also needs ${k}.`)
  const fields = readFields({ kind: 'cost', ...c })
  if (fields.amount === undefined) throw refuse('amount and to must be numbers from 0 to 1,000,000,000 with at most 6 decimals, and to must be the higher one.')
  // What people read and what is added up must be the same.
  const g = r.got, says = (k: 'amount' | 'to' | 'unit' | 'per') => g[k] !== undefined && g[k] !== fields[k]
  if (!same && (says('amount') || says('to') || says('unit') || says('per') || (g.amount !== undefined && g.to === undefined && fields.to !== undefined) || (r.either && !r.either.includes(fields.amount)))) throw refuse(`The text says “${next.text}”, which is not the same as the amount given. Change one of them.`)
  return withCost(next, fields as Cost)
}
/** The notes on something, as Claude reads them. */
export const notesOut = (d: Data) => d.pins?.map((p) => {
  const c = costOf(p), { id, kind } = p, text = shownText(p)
  if (kind !== 'cost') return { id, kind, text }
  return c ? { id, kind, text, ...c, estimate: !!c.estimate, date: p.date } : { id, kind, text, in_total: false, why: p.out ? 'The person left it out.' : readCost(p.text).why ?? 'The person has not confirmed the amount yet.' }
})
