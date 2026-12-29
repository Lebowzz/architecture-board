import { layout } from './layout'
import type { Stage } from './steps'
import { techOf } from './tech'

const tags: Record<string, string> = { s7: 'scheduled', n3: 'gateway', n4: 'facade' }
const builtWith: Record<string, string> = { s2: 'JavaScript', s4: 'PHP 7.4, Laravel', s5: 'PHP 7.4, Laravel', s6: 'PHP 7.4', s7: 'PHP 7.4', s9: 'MySQL 8', n4: 'Python 3.12, FastMCP', n5: 'Python 3.12, FastAPI, SQLAlchemy', n6: 'RabbitMQ', n7: 'Claude', n8: 'pgvector', n9: 'PostgreSQL 17' }
const inside: Record<string, Stage[]> = {
  n4: [
    { name: 'Understand the request', steps: [{ id: 'call', name: 'The assistant calls a tool', kind: 'trigger', detail: '“Find me a warm jacket”' }, { id: 'which', name: 'Search or order?', kind: 'decision', next: [{ to: 'find', label: 'search' }, { to: 'order', label: 'order' }] }] },
    { name: 'Do it', steps: [{ id: 'find', name: 'Find products', kind: 'data', detail: 'By meaning', uses: [{ id: 'n8', label: 'searches' }], next: [{ to: 'answer' }] }, { id: 'order', name: 'Place the order', kind: 'action', uses: [{ id: 'n5', label: 'places the order' }], next: [{ to: 'answer' }] }] },
    { name: 'Answer', steps: [{ id: 'answer', name: 'Answer the assistant', kind: 'end', detail: 'Products or an order number' }] },
  ],
}
const tagged = (b: ReturnType<typeof layout>) => ({ ...b, nodes: b.nodes.map((n) => (tags[n.id] || inside[n.id] || builtWith[n.id] ? { ...n, data: { ...n.data, pattern: tags[n.id], stages: inside[n.id], tech: techOf(builtWith[n.id]) } } : n)) })

/** A made-up online shop, to show what a board looks like. */
export const example = () => tagged(layout([
  {
    id: 'shop', label: 'Shop today', color: '#2456d6',
    bands: [
      { id: 'shop-in', kind: 'zone', label: 'Customers', rows: [[['s1', 'person', 'Customer', 'Buys online'], ['s2', 'webapp', 'Web shop', 'Pages and basket'], ['s3', 'identity', 'Customer login']]] },
      { id: 'shop-run', kind: 'host', label: 'One big application', rows: [
        [['s4', 'function', 'Orders'], ['s5', 'function', 'Stock'], ['s6', 'function', 'Search', 'By exact word', 'drop']],
        [['s7', 'timer', 'Nightly report'], ['s8', 'email', 'Order emails'], null],
      ] },
      { id: 'shop-data', kind: 'cloud', label: 'Storage', rows: [[['s9', 'db', 'Shop database', 'Orders, stock, people'], ['s10', 'blob', 'Product photos'], ['s11', 'external', 'Card payments', 'Outside provider']]] },
    ],
    links: [['s1', 's2', 'visits'], ['s2', 's3', 'signs in', 'dashed'], ['s2', 's4'], ['s2', 's6'], ['s4', 's5', 'reserves'], ['s4', 's9'], ['s5', 's9'], ['s6', 's9'], ['s4', 's8'], ['s4', 's11', 'charges'], ['s2', 's10'], ['s7', 's9']],
  },
  {
    id: 'next', label: 'Shop next', color: '#0b7a53',
    bands: [
      { id: 'next-in', kind: 'zone', label: 'Customers', rows: [[['n1', 'person', 'Customer', 'Asks or browses'], ['n2', 'agent', 'Shop assistant', 'Finds and orders', 'new'], ['n3', 'gateway', 'Gateway', 'One front door', 'new']]] },
      { id: 'next-run', kind: 'cloud', label: 'Cloud services', rows: [
        [['n4', 'mcp', 'Tool server', 'For the assistant', 'new'], ['n5', 'container', 'Order service', undefined, 'rework'], ['n6', 'queue', 'Order queue', undefined, 'new']],
        [['n7', 'model', 'Language model', undefined, 'new'], null, null],
      ] },
      { id: 'next-data', kind: 'cloud', label: 'Storage', rows: [[['n8', 'vector', 'Product search', 'By meaning', 'new'], ['n9', 'db', 'Orders', undefined, 'keep'], null]] },
    ],
    links: [['n1', 'n2', 'asks'], ['n2', 'n3'], ['n3', 'n4'], ['n2', 'n7', 'thinks with'], ['n4', 'n8'], ['n4', 'n5'], ['n5', 'n6'], ['n5', 'n9']],
  },
], 3))
