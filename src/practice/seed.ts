// The made-up boards for practice: a bike rental, before and after a plan to change it. Fixed ids, so the tours can point at things.
import { layout, type Plan } from '../layout'
import type { Stage } from '../steps'
import { HOME, OLD } from './names'

const today: Plan = {
  id: 'today', label: 'Rentals today', color: '#2456d6',
  bands: [
    { id: 'today-in', kind: 'zone', label: 'Riders', rows: [[['rider', 'person', 'Rider', 'Wants a bike'], ['site', 'webapp', 'Booking site', 'Choose a bike and time'], null]] },
    { id: 'today-run', kind: 'host', label: 'Rental app', rows: [[['bookings', 'function', 'Bookings', 'Who has which bike'], ['prices', 'function', 'Prices', 'Per hour or day'], ['report', 'timer', 'Daily report']]] },
    { id: 'today-data', kind: 'cloud', label: 'Storage', rows: [[['bikes', 'db', 'Bike database', 'Bikes, riders, bookings'], ['card', 'external', 'Card payments', 'Outside provider'], null]] },
  ],
  links: [['rider', 'site', 'visits'], ['site', 'bookings', 'books'], ['bookings', 'prices', 'asks'], ['bookings', 'bikes'], ['prices', 'bikes'], ['bookings', 'card', 'charges'], ['report', 'bikes', 'reads']],
}
const next: Plan = {
  id: 'next', label: 'Rentals next', color: '#0b7a53',
  bands: [
    { id: 'next-in', kind: 'zone', label: 'Riders', rows: [[['rider2', 'person', 'Rider', 'Asks for a bike'], ['helper', 'agent', 'Booking helper', 'Finds a free bike', 'new'], null]] },
    { id: 'next-run', kind: 'cloud', label: 'Cloud services', rows: [[['service', 'container', 'Booking service', undefined, 'new'], ['model', 'model', 'Language model', undefined, 'new'], null]] },
    { id: 'next-data', kind: 'cloud', label: 'Payments', rows: [[['card2', 'external', 'Card payments', 'Outside provider', 'keep'], null, null]] },
  ],
  links: [['rider2', 'helper', 'asks'], ['helper', 'model', 'thinks with'], ['helper', 'service', 'books'], ['service', 'card2', 'charges']],
}
const helper: Stage[] = [
  { name: 'Understand', steps: [{ id: 'ask', name: 'A rider asks', kind: 'trigger', detail: '“A bike for Saturday”' }, { id: 'read', name: 'Work out the day', kind: 'ai', uses: [{ id: 'model', label: 'thinks with' }] }] },
  { name: 'Book', steps: [{ id: 'book', name: 'Book the bike', kind: 'action', uses: [{ id: 'service', label: 'books' }] }, { id: 'tell', name: 'Tell the rider', kind: 'end' }] },
]
const ago = (hours: number) => new Date(Date.now() - hours * 3600_000).toISOString()
const both = () => { const b = layout([today, next], 3); return { ...b, nodes: b.nodes.map((n) => (n.id === 'helper' ? { ...n, data: { ...n.data, stages: helper } } : n)) } }

export const boards = () => [{
  name: HOME, modified: ago(1), board: both(),
  versions: [{ label: OLD, kind: 'named' as const, time: ago(26), board: layout([today], 3) }, { label: 'Autosave', kind: 'auto' as const, time: ago(3), board: both() }],
}]
export const folder = 'Nowhere. Practice is not kept.'
export const folders = [{ folder: 'C:\\Work\\bike-rental', boards: [HOME] }]
