// Takes parts from one project to another: alone or with everything that follows them, copied or moved.
import { backLinks } from './flow'
import { structure } from './structure'
import { abs, freeSpot, isBox, make, projectOf, settle, size, uid, type BEdge, type BNode, type Board } from './store'

export type Carry = {
  ids: string[]; to: string; copy: boolean
  /** Also take everything that comes after them */
  follow?: boolean
  /** Connect them after this part of the other project */
  after?: string
  /** `ids` come from the structure view: take only the resources, or also the tools inside them */
  plain?: 'only' | 'tools'
}
export type Carried = Board & { ids: string[]; reused: number; left: number }

/** The parts and everything that comes after them in the same project. Replies going back do not count. */
export function following(b: Board, ids: string[]): Set<string> {
  const out = new Set(ids)
  for (const home of new Set(ids.map((id) => projectOf(b.nodes, id)?.id))) {
    const mine = new Set(b.nodes.filter((n) => n.type === 'part' && projectOf(b.nodes, n.id)?.id === home).map((n) => n.id))
    const edges = b.edges.filter((e) => mine.has(e.source) && mine.has(e.target)), back = backLinks(edges), todo = ids.filter((id) => mine.has(id))
    while (todo.length) { const id = todo.pop()!; for (const e of edges) if (e.source === id && !back.has(e.id) && !out.has(e.target)) { out.add(e.target); todo.push(e.target) } }
  }
  return out
}

/** Steps point at the parts they use, so a copy has to point at the copies. */
export const remap = (m: BNode, to: Map<string, string>): BNode => {
  const n = m.data.after ? { ...m, data: { ...m.data, after: m.data.after.map((a) => ({ ...a, id: to.get(a.id) ?? a.id })) } } : m
  return n.data.stages ? { ...n, data: { ...n.data, stages: n.data.stages.map((g) => ({ ...g, steps: g.steps.map((s) => (s.uses ? { ...s, uses: s.uses.map((u) => ({ ...u, id: to.get(u.id) ?? u.id })) } : s)) })) } } : n
}

export function carry(board: Board, o: Carry): Carried {
  const goal = board.nodes.find((n) => n.id === o.to)!, project = projectOf(board.nodes, goal.id)!, seen = o.plain ? structure(board) : board
  let wanted = o.follow ? following(seen, o.ids) : new Set(o.ids), lead = new Set(o.ids)
  // Moving takes the real thing, so then the tools always come along.
  const only = o.plain === 'only' && o.copy, src = only ? seen : board
  if (o.plain && !only) { const { stands } = structure(board), open = (ids: Set<string>) => new Set([...ids].flatMap((id) => stands.get(id) ?? [id])); wanted = open(wanted); lead = open(lead) }
  const parts = src.nodes.filter((n) => n.type === 'part' && wanted.has(n.id) && projectOf(src.nodes, n.id)?.id !== project.id), all = new Set(parts.map((n) => n.id))
  // When moving, what the parts left behind still use is copied, so nothing there breaks.
  const moved = new Set(o.copy ? [] : all)
  for (let shrank = true; shrank;) { shrank = false; for (const e of board.edges) if (moved.has(e.target) && !lead.has(e.target) && !moved.has(e.source)) { moved.delete(e.target); shrank = true } }
  // Something the other project already has is used again instead of adding it twice.
  const there = board.nodes.filter((n) => n.type === 'part' && projectOf(board.nodes, n.id)?.id === project.id), same = (n: BNode) => (lead.has(n.id) || moved.has(n.id) ? undefined : there.find((t) => t.data.kind === n.data.kind && t.data.label.toLowerCase() === n.data.label.toLowerCase()))
  const map = new Map<string, string>(), fresh: BNode[] = []
  let reused = 0
  for (const n of parts) {
    const has = same(n)
    if (has) { map.set(n.id, has.id); reused++ } else { map.set(n.id, moved.has(n.id) ? n.id : uid()); fresh.push(n) }
  }
  let nodes: BNode[] = board.nodes.map((n) => ({ ...n, selected: false }))
  const home = (n: BNode): BNode => {
    if (goal.type === 'area') return nodes.find((m) => m.id === goal.id)!
    const area = board.nodes.find((m) => m.id === board.nodes.find((x) => x.id === n.id)?.parentId && m.type === 'area')
    const match = area && nodes.find((m) => m.type === 'area' && m.data.label === area.data.label && projectOf(nodes, m.id)?.id === project.id)
    if (match) return match
    if (area && (o.plain || parts.length > 1)) {
      const box = nodes.find((m) => m.id === project.id)!, at = abs(nodes, box), spot = freeSpot(nodes, box, 400, 240), made = make('area', { kind: area.data.kind, label: area.data.label }, { x: 0, y: 0 })
      nodes = settle([...nodes, made], new Map([[made.id, { x: at.x + spot.x, y: at.y + spot.y }]]), box)
      return nodes.find((m) => m.id === made.id)!
    }
    const near = nodes.find((m) => m.id === nodes.find((x) => x.id === o.after)?.parentId)
    return near && isBox(near) && !area ? near : nodes.find((m) => m.id === project.id)!
  }
  for (const n of fresh) {
    const id = map.get(n.id)!, box = home(n), was = projectOf(board.nodes, n.id), s = size(n)
    if (id !== n.id) {
      const from = n.data.from ?? was?.data.label, own = from === project.data.label
      nodes = [...nodes, { ...make('part', { ...n.data, color: undefined, from: own ? undefined : from, fromColor: own ? undefined : n.data.fromColor ?? was?.data.color }, { x: 0, y: 0 }), id }]
    }
    const at = abs(nodes, box), spot = freeSpot(nodes.filter((m) => m.id !== id), box, s.w, s.h)
    nodes = settle(nodes, new Map([[id, { x: at.x + spot.x, y: at.y + spot.y }]]), box)
  }
  const heads = [...lead].flatMap((id) => map.get(id) ?? []), news = new Set(fresh.map((n) => map.get(n.id)!))
  nodes = nodes.map((n) => ({ ...(news.has(n.id) ? remap(n, map) : n), selected: heads.includes(n.id) }))
  // Moved parts now work with the copies on their side.
  let edges: BEdge[] = board.edges.filter((e) => !(moved.has(e.source) && map.has(e.target) && !moved.has(e.target))).map((e) => ({ ...e, selected: false }))
  const add = (source: string, target: string, data: BEdge['data'] = {}) => { if (source !== target && !edges.some((e) => e.source === source && e.target === target)) edges = [...edges, { id: uid(), type: 'link', source, target, zIndex: 5, data }] }
  for (const e of src.edges) if (all.has(e.source) && all.has(e.target) && !(moved.has(e.source) && moved.has(e.target))) add(map.get(e.source)!, map.get(e.target)!, { ...e.data })
  if (o.after) for (const id of heads) add(o.after, id)
  return { nodes, edges, ids: heads, reused, left: o.copy ? 0 : parts.length - moved.size }
}
