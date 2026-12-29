// Many parts and connections at once, with names of the caller's own to refer to them. All of it, or nothing.
import { H, W } from './kinds'
import { colors, freeSpot, abs, make, settle, size, sorted, uid, type BEdge, type BNode, type Board, type Data } from './store'
import { tidy } from './tidy'

export type Plan = {
  projects: { ref?: string; data: Data }[]; areas: { ref?: string; in?: string; data: Data }[]; parts: { ref?: string; in?: string; data: Data }[]
  links: { from: string; to: string; label?: string; dashed?: boolean }[]
}
export function build(board: Board, plan: Plan, refuse: (why: string) => Error): Board & { made: { ref?: string; id: string }[]; linked: string[] } {
  const refs = new Map<string, string>(), made: { ref?: string; id: string }[] = [], fresh: string[] = []
  let nodes: BNode[] = board.nodes.map((n) => (n.selected ? { ...n, selected: false } : n)), edges: BEdge[] = board.edges.map((e) => (e.selected ? { ...e, selected: false } : e))
  const note = (ref: string | undefined, id: string) => {
    if (ref !== undefined) { if (refs.has(ref) || board.nodes.some((n) => n.id === ref)) throw refuse(`The ref “${ref}” is used twice, or is already an id on the board.`); refs.set(ref, id) }
    made.push({ ref, id })
  }
  const find = (x: string, what: string) => { const n = nodes.find((m) => m.id === (refs.get(x) ?? x)); if (!n) throw refuse(`${what} “${x}” is not a ref in this call or an id on the board.`); return n }
  const right = () => Math.max(0, ...nodes.filter((n) => !n.parentId).map((n) => n.position.x + size(n).w + 60))
  for (const p of plan.projects) {
    const used = new Set(nodes.filter((n) => n.type === 'project').map((n) => n.data.color)), n = make('project', { ...p.data, color: p.data.color ?? colors.find((c) => !used.has(c)) ?? colors[0] }, { x: right(), y: 0 })
    note(p.ref, n.id); fresh.push(n.id); nodes = [...nodes, n]
  }
  const add = (type: 'area' | 'part', p: Plan['parts'][number]) => {
    const w = type === 'area' ? 400 : W, h = type === 'area' ? 240 : H, box = p.in === undefined ? undefined : find(p.in, `“${p.data.label}” goes in something that`)
    if (box?.type === 'part') throw refuse(`“${p.data.label}” cannot go in ${box.data.label}, which is a component. Choose a project or an area.`)
    const o = box && abs(nodes, box), s = box && freeSpot(nodes, box, w, h), at = o && s ? { x: o.x + s.x, y: o.y + s.y } : { x: right(), y: 0 }, n = make(type, p.data, at)
    note(p.ref, n.id); nodes = settle([...nodes, n], new Map([[n.id, at]]), box)
  }
  for (const a of plan.areas) add('area', a)
  for (const p of plan.parts) add('part', p)
  const linked: string[] = []
  for (const l of plan.links) {
    const a = find(l.from, 'from'), b = find(l.to, 'to')
    if (a.type !== 'part' || b.type !== 'part') throw refuse(`Only components can be connected, not ${(a.type !== 'part' ? a : b).data.label}.`)
    if (a.id === b.id) throw refuse(`${a.data.label} cannot connect to itself.`)
    if (edges.some((e) => e.source === a.id && e.target === b.id)) throw refuse(`${a.data.label} and ${b.data.label} are connected twice in that direction.`)
    const id = uid(); linked.push(id)
    edges = [...edges, { id, type: 'link', source: a.id, target: b.id, zIndex: 5, data: { label: l.label, dashed: !!l.dashed } }]
  }
  const to = new Set(plan.links.map((l) => refs.get(l.to) ?? l.to))
  nodes = nodes.map((n) => (to.has(n.id) && n.data.after ? { ...n, data: { ...n.data, after: undefined } } : n))
  for (const id of fresh) nodes = tidy(nodes, id)
  return { nodes: sorted(nodes), edges, made, linked }
}
