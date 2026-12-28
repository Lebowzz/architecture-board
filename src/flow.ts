// The Flow view: every project as a row of steps, from what starts things on the left to what comes last on the right.
// It is worked out from the connections. The places saved on the board are not touched.
import dagre from '@dagrejs/dagre'
import { H, W } from './kinds'
import { isBox, projectOf, useBoard, type BEdge, type BNode, type Board } from './store'

/** A drawn line: its path, where its label goes, and where its arrow points. */
export type Route = { d: string; x: number; y: number; tx: number; ty: number; back: boolean }
type P = { x: number; y: number }
type Lane = { w: number; h: number; at: Map<string, P>; routes: Map<string, Route> }

const SIDE = 44, TOP = 34, UNDER = 40, GAP = 190, ROW = 5

/** Links that would lead back to an earlier step, like a reply. Dashed links give way first. */
function backLinks(edges: BEdge[]): Set<string> {
  const next = new Map<string, string[]>(), back = new Set<string>()
  const reaches = (from: string, to: string) => {
    const seen = new Set([from]), todo = [from]
    while (todo.length) { const n = todo.pop()!; if (n === to) return true; for (const m of next.get(n) ?? []) if (!seen.has(m)) { seen.add(m); todo.push(m) } }
    return false
  }
  for (const e of [...edges.filter((x) => !x.data?.dashed), ...edges.filter((x) => x.data?.dashed)]) {
    if (reaches(e.target, e.source)) back.add(e.id)
    else next.set(e.source, [...(next.get(e.source) ?? []), e.target])
  }
  return back
}

function lane(parts: BNode[], edges: BEdge[]): Lane {
  const at = new Map<string, P>(), routes = new Map<string, Route>(), back = backLinks(edges)
  const linked = new Set(edges.flatMap((e) => [e.source, e.target]))
  let w = 0, h = 0
  if (linked.size) {
    const g = new dagre.graphlib.Graph({ multigraph: true })
    g.setGraph({ rankdir: 'LR', nodesep: 18, edgesep: 16, ranksep: 74, marginx: SIDE, marginy: TOP })
    g.setDefaultEdgeLabel(() => ({}))
    for (const n of parts) if (linked.has(n.id)) g.setNode(n.id, { width: W, height: H + UNDER })
    for (const e of edges) {
      const label = e.data?.label, [a, b] = back.has(e.id) ? [e.target, e.source] : [e.source, e.target]
      g.setEdge(a, b, { width: label ? label.length * 6.5 + 14 : 0, height: label ? 18 : 0, labelpos: 'c', weight: e.data?.dashed ? 1 : 2 }, e.id)
    }
    dagre.layout(g)
    const size = g.graph() as { width?: number; height?: number }
    w = size.width ?? 0; h = size.height ?? 0
    const columns = new Set<number>()
    for (const id of g.nodes()) { const n = g.node(id) as P; at.set(id, { x: n.x - W / 2, y: n.y - H / 2 }); columns.add(Math.round(n.x)) }
    for (const e of edges) {
      const isBack = back.has(e.id), [a, b] = isBack ? [e.target, e.source] : [e.source, e.target]
      const r = g.edge({ v: a, w: b, name: e.id }) as { points: P[]; x?: number; y?: number }
      const from = at.get(a)!, to = at.get(b)!, label = e.data?.label && r.x !== undefined ? { x: r.x, y: r.y! } : undefined
      const start = { x: from.x + W, y: from.y + H / 2 }, end = { x: to.x, y: to.y + H / 2 }
      // Keep level while passing a column, so a long line does not cut through the parts in it.
      const via = r.points.slice(1, -1).flatMap((p) => columns.has(Math.round(p.x)) ? [{ x: p.x - W / 2, y: p.y }, { x: p.x + W / 2, y: p.y }] : [])
      if (label) { const i = via.findIndex((p) => p.x > label.x); if (i % 2 !== 1) via.splice(i < 0 ? via.length : i, 0, label) }
      let line = [start, ...via, end]
      if (isBack) line = line.reverse()
      const d = line.map((p, i) => { if (!i) return `M${p.x} ${p.y}`; const q = line[i - 1], m = (p.x + q.x) / 2; return `C${m} ${q.y} ${m} ${p.y} ${p.x} ${p.y}` }).join('')
      const last = line.at(-1)!, spot = label ?? { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 }
      routes.set(e.id, { d, ...spot, tx: last.x, ty: last.y, back: isBack })
    }
  }
  // Parts without connections have no place in the order, so they wait underneath.
  const loose = parts.filter((n) => !linked.has(n.id)), y0 = linked.size ? h + 12 : TOP + 20
  loose.forEach((n, i) => at.set(n.id, { x: SIDE + (i % ROW) * (W + 28), y: y0 + Math.floor(i / ROW) * (H + UNDER) }))
  if (loose.length) { w = Math.max(w, SIDE * 2 + Math.min(loose.length, ROW) * (W + 28) - 28); h = y0 + Math.ceil(loose.length / ROW) * (H + UNDER) + 8 }
  return { w, h, at, routes }
}

function arrange({ nodes, edges }: Board) {
  const home = new Map(nodes.map((n) => [n.id, projectOf(nodes, n.id)?.id]))
  const at = new Map<string, P>(), boxes = new Map<string, P & { w: number; h: number }>(), routes = new Map<string, Route>()
  const rows = [...nodes.filter((n) => n.type === 'project').sort((a, b) => a.position.x - b.position.x || a.position.y - b.position.y).map((n) => n.id), undefined]
  const lanes = rows.map((id) => lane(nodes.filter((n) => n.type === 'part' && home.get(n.id) === id), edges.filter((e) => e.source !== e.target && home.get(e.source) === id && home.get(e.target) === id && [e.source, e.target].every((x) => nodes.some((n) => n.id === x && !isBox(n))))))
  const wide = Math.max(900, ...lanes.map((l) => l.w))
  let y = 0
  lanes.forEach((l, i) => {
    const id = rows[i], h = id ? Math.max(200, l.h) : l.h
    if (id) boxes.set(id, { x: 0, y, w: wide, h })
    for (const [k, p] of l.at) at.set(k, id ? p : { x: p.x, y: p.y + y })
    for (const [k, r] of l.routes) routes.set(k, { ...r, y: r.y + y, ty: r.ty + y, d: r.d.replace(/(-?[\d.e-]+) (-?[\d.e-]+)/g, (_, a, b) => `${a} ${+b + y}`) })
    y += h + GAP
  })
  return { at, boxes, routes }
}

let key = '', placed: ReturnType<typeof arrange> | undefined
let seen: { nodes?: BNode[]; edges?: BEdge[]; out?: Board } = {}
function flowBoard(b: Board): Board {
  if (seen.out && seen.nodes === b.nodes && seen.edges === b.edges) return seen.out
  // Selecting or renaming something must not work the whole order out again.
  const k = JSON.stringify([b.nodes.map((n) => [n.id, n.type, n.parentId, n.type === 'project' && n.position]), b.edges.map((e) => [e.id, e.source, e.target, e.data?.label, e.data?.dashed])])
  if (k !== key || !placed) { placed = arrange(b); key = k }
  const { at, boxes, routes } = placed, into = new Set(b.edges.filter((e) => !routes.get(e.id)?.back).map((e) => e.target)), out = new Set(b.edges.map((e) => e.source))
  const nodes = b.nodes.flatMap((n): BNode[] => {
    if (n.type === 'area') return []
    const r = boxes.get(n.id)
    if (r) return [{ ...n, position: { x: r.x, y: r.y }, width: r.w, height: r.h, measured: { width: r.w, height: r.h } }]
    const area = b.nodes.find((m) => m.id === n.parentId && m.type === 'area')
    return [{ ...n, parentId: projectOf(b.nodes, n.id)?.id, position: at.get(n.id) ?? { x: 0, y: 0 }, data: { ...n.data, place: area?.data.label, first: out.has(n.id) && !into.has(n.id) } }]
  })
  const result = { nodes, edges: b.edges.map((e) => ({ ...e, data: { ...e.data, route: routes.get(e.id) } })) }
  seen = { nodes: b.nodes, edges: b.edges, out: result }
  return result
}

/** The board as it is on screen, in the view the person chose. */
export const shown = (s: Board & { view: 'flow' | 'boxes' } = useBoard.getState()): Board => (s.view === 'flow' ? flowBoard(s) : s)

let trailOf: { edges?: BEdge[]; id?: string; nodes: Set<string>; links: Set<string> } = { nodes: new Set(), links: new Set() }
/** Everything that leads to a part, and everything that follows from it. */
export function trail(edges: BEdge[], id: string) {
  if (trailOf.edges === edges && trailOf.id === id) return trailOf
  const nodes = new Set([id]), links = new Set<string>()
  for (const [near, far] of [['target', 'source'], ['source', 'target']] as const) {
    const done = new Set([id]), todo = [id]
    while (todo.length) { const n = todo.pop()!; for (const e of edges) if (e[near] === n) { links.add(e.id); nodes.add(e[far]); if (!done.has(e[far])) { done.add(e[far]); todo.push(e[far]) } } }
  }
  return (trailOf = { edges, id, nodes, links })
}
