// Puts one project back to how it was in an older version. The other projects stay, or give back what came from it.
import { remap } from './carry'
import { keepOrder } from './gap'
import { isBox, projectOf, settle, size, uid, withInside, type BEdge, type BNode, type Board } from './store'

export type Difference = {
  /** In the project then, and not now. `now` is the project it is in today, if it moved */
  missing: { node: BNode; now?: BNode }[]
  /** In the project now, and not then */
  extra: BNode[]
  /** How many other things are different: components and connections */
  changed: number
}
export type PutBack = {
  /** Bring back only what is missing, and keep what changed since; or everything as it was */
  scope: 'missing' | 'all'
  /** The other project keeps its own copy of what moved there, or loses it */
  copies: boolean
  /** Bring back only these, and nothing else that is missing */
  only?: string[]
}

const plain = (v: unknown): unknown => (Array.isArray(v) ? v.map(plain) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined && x !== '' && x !== false).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => [k, plain(x)])) : v)
const text = (n: BNode) => JSON.stringify([n.parentId, plain({ ...n.data, after: undefined, order: undefined, from: undefined, fromColor: undefined })])
const line = (e: BEdge) => JSON.stringify([e.source, e.target, plain(e.data ?? {})])

export function compare(now: Board, old: Board, id: string): Difference | undefined {
  if (!old.nodes.some((n) => n.id === id && n.type === 'project')) return undefined
  const was = withInside(old.nodes, [id]), is = withInside(now.nodes, [id]), today = new Map(now.nodes.map((n) => [n.id, n]))
  const missing = old.nodes.filter((n) => was.has(n.id) && !is.has(n.id)).map((node) => ({ node, now: today.has(node.id) ? projectOf(now.nodes, node.id) : undefined })), extra = now.nodes.filter((n) => is.has(n.id) && !was.has(n.id))
  const both = (x: string) => was.has(x) && is.has(x), lines = (b: Board) => new Set(b.edges.filter((e) => both(e.source) && both(e.target)).map(line)), a = lines(old), b = lines(now)
  const changed = old.nodes.filter((n) => both(n.id) && n.id !== id && text(n) !== text(today.get(n.id)!)).length + [...a].filter((x) => !b.has(x)).length + [...b].filter((x) => !a.has(x)).length
  return { missing, extra, changed }
}

export function putBack(now: Board, old: Board, id: string, { scope, copies, only }: PutBack): Board & { ids: string[] } {
  const was = withInside(old.nodes, [id]), is = withInside(now.nodes, [id]), then = new Map(old.nodes.map((n) => [n.id, n])), here = new Set(now.nodes.map((n) => n.id))
  const back = old.nodes.filter((n) => was.has(n.id) && !is.has(n.id) && (!only || only.includes(n.id))), away = back.filter((n) => here.has(n.id))
  let { nodes, edges } = now
  // What moved away either leaves the other project again, or stays there as something of its own.
  const leaves = new Set(copies ? [] : away.filter((n) => [...withInside(now.nodes, [n.id])].every((x) => was.has(x))).map((n) => n.id)), own = new Map(away.filter((n) => !leaves.has(n.id)).map((n) => [n.id, uid()]))
  if (leaves.size) ({ nodes, edges } = keepOrder({ nodes, edges }, leaves, new Set()))
  // The copy keeps its connections on its own side, not those back into this project.
  edges = edges.filter((e) => !(own.has(e.source) && is.has(e.target)) && !(own.has(e.target) && is.has(e.source))).map((e) => (own.has(e.source) || own.has(e.target) ? { ...e, source: own.get(e.source) ?? e.source, target: own.get(e.target) ?? e.target } : e))
  nodes = nodes.map((n) => (is.has(n.id) || !own.size ? n : { ...remap(n, own), id: own.get(n.id) ?? n.id, parentId: own.get(n.parentId ?? '') ?? n.parentId }))
  let fresh: BNode[]
  if (scope === 'missing') fresh = back
  else {
    const box = nodes.find((n) => n.id === id)!, before = then.get(id)!
    // What came here from a project that is still there goes back to it, so nothing is lost.
    const others = old.nodes.filter((n) => is.has(n.id) && !was.has(n.id) && nodes.some((m) => m.id === projectOf(old.nodes, n.id)?.id))
    nodes = nodes.filter((n) => !is.has(n.id)); edges = edges.filter((e) => !is.has(e.source) && !is.has(e.target))
    const wider = size(before).w - size(box).w
    if (wider > 0) nodes = nodes.map((n) => (!n.parentId && n.position.x >= box.position.x + size(box).w - 1 ? { ...n, position: { ...n.position, x: n.position.x + wider } } : n))
    fresh = [...old.nodes.filter((n) => was.has(n.id)).map((n) => (n.id === id ? { ...n, position: box.position, data: { ...n.data, label: box.data.label, color: box.data.color, order: box.data.order } } : n)), ...others]
  }
  const all = new Map([...nodes, ...fresh].map((n) => [n.id, n])), added = new Set(fresh.map((n) => n.id))
  // Into the box it was in, or else the nearest one around it that is still there.
  const parent = (n: BNode) => { let p = n.parentId; while (p && !(all.has(p) && isBox(all.get(p)!))) p = then.get(p)?.parentId; return p ?? (n.type === 'project' ? undefined : projectOf(old.nodes, n.id)?.id ?? id) }
  nodes = [...nodes.map((n) => (n.selected ? { ...n, selected: false } : n)), ...fresh.map((n) => ({ ...n, parentId: parent(n), selected: n.type === 'part' && back.includes(n) }))]
  const have = new Set(edges.map((e) => `${e.source}>${e.target}`))
  for (const e of old.edges) if ((added.has(e.source) || added.has(e.target)) && all.has(e.source) && all.has(e.target) && !have.has(`${e.source}>${e.target}`)) edges = [...edges, { ...e, id: uid(), selected: false }]
  return { nodes: settle(nodes, new Map(), undefined), edges, ids: back.map((n) => n.id) }
}
