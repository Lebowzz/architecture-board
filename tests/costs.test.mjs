// Run with: node tests/costs.test.mjs. Reading and adding up costs, without the app.
import assert from 'node:assert/strict'
import { addUp, amountText, corrected, costOf, costText, howText, many, partsText, perOf, readAmount, readCost, readFields, readNumber, retyped, shownText, sumText, totalTexts, unitOf, withCost } from '../src/costs.ts'

const reads = {
  'about €15 to €30 a month': [15, 30, 'EUR', 'month', true], '€0.30 per order': [0.3, , 'EUR', 'order'], '$1,200 a year': [1200, , 'USD', 'year'], '8 days, once': [8, , 'days', 'once'], '1.200,50 € a month': [1200.5, , 'EUR', 'month'],
  '1.200,50 € once': [1200.5, , 'EUR', 'once'], '€40/month': [40, , 'EUR', 'month'], '40 EUR monthly': [40, , 'EUR', 'month'], 'EUR40 p.m.': [40, , 'EUR', 'month'], '£9.99 per year': [9.99, , 'GBP', 'year'], '~ 40 CHF each month': [40, , 'CHF', 'month', true],
  '€15-30 a month': [15, 30, 'EUR', 'month'], 'between €15 and €30 a month': [15, 30, 'EUR', 'month'], 'from €15 to €30 a month': [15, 30, 'EUR', 'month'], '3 to 5 days, once': [3, 5, 'days', 'once'], '2 person-days a month': [2, , 'days', 'month'], '1 day once': [1, , 'days', 'once'],
  '€2k once': [2000, , 'EUR', 'once'], '€1.2k one-off': [1200, , 'EUR', 'once'], '€480 once a year': [480, , 'EUR', 'year'], '€0.0004 per request': [0.0004, , 'EUR', 'request'], '€0,30/order': [0.3, , 'EUR', 'order'], '€2 a call': [2, , 'EUR', 'call'],
  '€12 per user per month': [12, , 'EUR', 'user'], '€12 per user a month': [12, , 'EUR', 'user'], '€0.10 per card payment': [0.1, , 'EUR', 'card payment'], '€1 per delivery on Sundays': [1, , 'EUR', 'delivery'], 'S3 storage: €20 a month': [20, , 'EUR', 'month'], '€40 a month, for mail and backup': [40, , 'EUR', 'month'],
  '€40 a month?': [40, , 'EUR', 'month', true], '€40 a month or so': [40, , 'EUR', 'month', true], '€0 a month': [0, , 'EUR', 'month'], '40 kr a month': [40, , 'kr', 'month'], 'A$5 a month': [5, , 'AUD', 'month'], '€500 a day': [500, , 'EUR', 'day'], '€1.234.567 once': [1234567, , 'EUR', 'once'],
}
for (const [text, [amount, to, unit, per, estimate]] of Object.entries(reads)) assert.deepEqual(readCost(text).cost, { amount, ...(to === undefined ? {} : { to }), unit, per, ...(estimate ? { estimate } : {}) }, text)

// Not certain, so not read. Each says why.
for (const text of ['', 'Cheap', 'Free', '€40', '40 a month', '8 days', '1.200 € a month', '€1.200 to €1.500 a month', '€79 a month + €0.30 per order', '€79 a month plus fees', 'from €15 a month', 'up to €30 a month', '€15+ a month', '€40 a week', '€40 a quarter', '€40 every 2 years', '€40 a month for 3 shops', '€2 per 1,000 calls',
  '€40 a month, billed yearly', '€5 per order a year', '€15 to $30 a month', '€30 to €15 a month', '€2 to 3k a month', '€3M a year', '-€5 a month', 'Saves €40 a month', 'Not €40 a month', '€40 each', '€40 a month, first year free', '40% a month', '€40 a month or €400 a year', '€1.2.3 a month', '€12,34,567 a month', '€1 200 a month', '€40 twice a month', '€.50 per order', '2½ days, once', 'Refund €5 a month', '€40 a month if we grow', '€300 a month in all', 'Total €300 a month']) {
  const r = readCost(text); assert.equal(r.cost, undefined, text); assert.ok(r.why?.length > 10, text)
}
assert.match(readCost('€300 a month in all').why, /twice/)

// The rule for “1.200” and “1,200”.
assert.equal(readNumber('1,200'), 1200); assert.deepEqual(readNumber('1.200'), [1200, 1.2]); assert.equal(readNumber('0.125'), 0.125); assert.equal(readNumber('0,125'), 0.125); assert.equal(readNumber('1.20'), 1.2); assert.equal(readNumber('1,20'), 1.2); assert.equal(readNumber('1.2345'), 1.2345); assert.equal(readNumber('1,200.50'), 1200.5); assert.equal(readNumber('1’200.50'), 1200.5); assert.equal(readNumber('1.200.50'), undefined); assert.equal(readNumber('1200.500'), undefined)
const two = readCost('1.200 € a month'); assert.deepEqual(two.either, [1200, 1.2]); assert.deepEqual(two.got, { unit: 'EUR', per: 'month' })

assert.deepEqual(readAmount('€15 to 30'), { amount: 15, to: 30, unit: 'EUR' }); assert.deepEqual(readAmount('45', 'EUR'), { amount: 45, unit: 'EUR' }); assert.deepEqual(readAmount('$45', 'EUR'), { amount: 45, unit: 'USD' }); for (const t of ['45', '1.200', 'about', '€4 plus']) assert.equal(readAmount(t, t === '45' ? undefined : 'EUR'), undefined, t)
for (const [a, b] of [['order', 'orders'], ['delivery', 'deliveries'], ['box', 'boxes'], ['day', 'days'], ['card payment', 'card payments']]) { assert.equal(many(a), b); assert.equal(perOf(b), a) }
assert.equal(perOf('Monthly'), 'month'); assert.equal(perOf('per order'), 'order'); assert.equal(perOf('one-off'), 'once'); assert.equal(perOf('week'), undefined); assert.equal(perOf('1000 calls'), undefined); assert.equal(unitOf('€'), 'EUR'); assert.equal(unitOf('eur'), 'EUR'); assert.equal(unitOf('all'), undefined); assert.equal(unitOf('constructor'), undefined)
assert.equal(costText({ amount: 0.3, unit: 'EUR', per: 'order' }), '€0.30 per order'); assert.equal(costText({ amount: 1200.5, unit: 'CHF', per: 'year' }), 'CHF 1,200.50 a year'); assert.equal(amountText({ amount: 3, to: 5, unit: 'days' }), '3 to 5 days'); assert.equal(costText({ amount: 1, unit: 'days', per: 'once' }), '1 day, once')

// ---- Totals
let n = 0
const pin = (text, more) => { const c = readCost(text).cost, p = { id: `n${++n}`, kind: 'cost', text }; return more ? { ...p, ...more } : c ? withCost(p, c, '2026-11-12') : p }
const part = (id, pins = [], data = {}) => ({ id, type: 'part', parentId: 'p', data: { kind: 'service', label: id, pins, ...data } }), box = (pins) => ({ id: 'p', type: 'project', data: { kind: 'project', label: 'Shop', pins } })
const total = (parts, uses, pins) => addUp([box(pins), ...parts], 'p', uses, (k) => k === 'person')
const shop = [part('Customer', [], { kind: 'person' }), part('Shop service', [pin('€79 a month'), pin('€300 once')]), part('Card payments', [pin('€0.30 per order')]), part('Order emails', [pin('About €15 to €30 a month')]), part('Stock sync', [pin('About 8 days, once')]), part('Stock list')]

let t = total(shop, { orders: 3000 })
assert.deepEqual(totalTexts(t), ['About €994 to €1,009 a month', '€300 and about 8 days, once']); assert.equal(partsText(t), '4 of 5 parts have a cost'); assert.deepEqual(t.unpriced, [{ id: 'Stock list', name: 'Stock list' }])
assert.deepEqual(t.sums.map((s) => [s.per, s.unit, s.amount, s.to, s.estimate]), [['month', 'EUR', 994, 1009, true], ['once', 'EUR', 300, undefined, false], ['once', 'days', 8, undefined, true]])
assert.deepEqual(t.sums[0].lines.map((l) => [l.name, howText(l), amountText({ ...l, unit: 'EUR' })]), [['Shop service', '€79 a month', '€79'], ['Card payments', '€0.30 per order × 3,000', '€900'], ['Order emails', '€15 to €30 a month', '€15 to €30']])
// Without the number of orders, that cost is missing, and the total says so.
t = total(shop); assert.equal(sumText(t, 'month'), 'About €94 to €109 a month'); assert.equal(partsText(t), '3 of 5 parts have a cost'); assert.deepEqual(t.missed.map((m) => [m.name, m.uses]), [['Card payments', 'orders']]); assert.equal(sumText(total(shop, { orders: 0 }), 'month'), 'About €94 to €109 a month')

t = total([part('a'), part('b')]); assert.deepEqual(totalTexts(t), [], 'not known is not €0'); assert.equal(partsText(t), '0 of 2 parts have a cost'); assert.equal(sumText(total([part('a', [pin('€0 a month')])]), 'month'), '€0 a month')
t = total([part('a', [pin('$1,200 a year')]), part('b', [pin('€100 a year')])]); assert.equal(sumText(t, 'month'), '$100 and €8.33 a month'); assert.ok(t.sums[0].yearly && !t.sums[0].rounded && t.sums[1].rounded); assert.equal(howText(t.sums[0].lines[0]), '$1,200 a year ÷ 12')
t = total([...Array(3)].map((_, i) => part(`y${i}`, [pin('€100 a year')]))); assert.equal(sumText(t, 'month'), '€25 a month', 'rounded once, at the end')
t = total([part('a', [pin('€0.10 a month')]), part('b', [pin('€0.20 a month')])]); assert.equal(t.sums[0].amount, 0.3); t = total([part('a', [pin('€0.07 per order')])], { orders: 3 }); assert.equal(t.sums[0].amount, 0.21); t = total([part('a', [pin('€0.0004 per call')])], { calls: 1 }); assert.equal(t.sums[0].amount, 0.0004, 'never shown as €0')

// Drop, inside something dropped, left out, unread, unconfirmed.
t = total([part('a', [pin('€10 a month')], { status: 'drop' }), { id: 'area', type: 'area', parentId: 'p', data: { kind: 'zone', label: 'Old', status: 'drop' } }, { ...part('b', [pin('€10 a month')]), parentId: 'area' }, part('c', [pin('€5 a month'), pin('Cheap')]), part('d', [pin('€40 a month', {})]), part('e', [pin('€7 a month', { out: true })])], {}, [pin('€300 a month in all')])
assert.equal(sumText(t, 'month'), '€5 a month'); assert.deepEqual(t.dropped.map((d) => d.name), ['a', 'b']); assert.equal(partsText(t), '1 of 3 parts have a cost'); assert.deepEqual(t.missed.map((m) => [m.name, !!m.ready, !!m.out]), [['Shop', false, false], ['c', false, false], ['d', true, false], ['e', false, true]])
assert.equal(total([part('a')], {}, [pin('€25 a month')]).sums[0].amount, 25, 'a cost of the whole project counts'); assert.equal(addUp([box(), part('a', [pin('€5 a month')])], 'other').parts, 0)

// ---- Notes
const p = pin('€40 a month'), fixed = { ...p, estimate: true }
assert.equal(costOf(retyped(fixed, '€40 a month, mail')).estimate, true, 'a correction stays while the amount is the same'); assert.equal(costOf(retyped(p, '€45 a month')).amount, 45); assert.equal(costOf(retyped(p, '€4 a mo')).amount, 4); assert.equal(costOf(retyped(p, 'Cheap')), undefined); assert.equal(costOf(retyped({ id: 'x', kind: 'cost', text: '€4 a month' }, '€45 a month')), undefined, 'an old note still waits for a yes')
const off = { ...p, out: true }; assert.equal(costOf(off), undefined); assert.deepEqual(readFields(off), { amount: 40, unit: 'EUR', per: 'month', date: '2026-11-12', out: true }); assert.equal(retyped(off, '€45 a month').amount, undefined); assert.equal(retyped(off, '€45 a month').out, true)
assert.equal(shownText(fixed), '€40 a month (estimate)'); assert.equal(shownText(pin('About €40 a month')), 'About €40 a month'); assert.equal(shownText(p), '€40 a month')
// What was corrected stands in the text, and the rest of the text stays. What counts is always the first amount one reads.
for (const [text, c, says] of [
  ['about €15 to €30 a month', { amount: 45, unit: 'EUR', per: 'month' }, '€45 a month'], ['About €40 a month for hosting', { amount: 45, unit: 'EUR', per: 'month', estimate: true }, 'About €45 a month for hosting'],
  ['Hosting €40 a month', { amount: 45, unit: 'EUR', per: 'year' }, 'Hosting €45 a year'], ['€40 a month', { amount: 40, unit: 'EUR', per: 'month', estimate: true }, '€40 a month (estimate)'], ['About €40 a month', { amount: 40, unit: 'EUR', per: 'month' }, '€40 a month'],
  ['1.200 € a year', { amount: 1200, unit: 'EUR', per: 'year' }, '€1,200 a year'], ['Setup €300', { amount: 300, unit: 'EUR', per: 'once' }, 'Setup €300, once'], ['8 days, once', { amount: 6, to: 8, unit: 'days', per: 'once' }, '6 to 8 days, once'], ['€0.30 per order', { amount: 0.25, unit: 'EUR', per: 'call' }, '€0.25 per call'],
  ['Price on request', { amount: 90, unit: 'EUR', per: 'month', estimate: true }, 'About €90 a month (Price on request)'], ['€40 and €50', { amount: 90, unit: 'EUR', per: 'month' }, '€90 a month (€40 and €50)'], ['€10 a week', { amount: 43, unit: 'EUR', per: 'month' }, '€43 a month (€10 a week)'],
]) { const s = shownText({ text, ...c }); assert.equal(s, says); assert.equal(shownText({ text: s, ...c }), s, 'saying it again changes nothing') }
assert.equal(corrected({ text: '€40 and €50', amount: 90, unit: 'EUR', per: 'month' }), undefined)
assert.deepEqual(readFields({ kind: 'cost', amount: 5, unit: 'EUR', per: 'month', date: '2026-11-12' }), { amount: 5, unit: 'EUR', per: 'month', date: '2026-11-12' })
for (const bad of [{ amount: -5 }, { amount: '5' }, { amount: 5, unit: 'xx' }, { amount: 5, to: 4 }, { amount: 5, per: '' }, { amount: NaN }, { amount: 1e12 }, { kind: 'risk' }]) assert.deepEqual(readFields({ kind: 'cost', unit: 'EUR', per: 'month', ...(bad.kind ? { amount: 5 } : {}), ...bad }), {}, JSON.stringify(bad))
console.log('ok    costs: reading, adding up, and what a total may say')
