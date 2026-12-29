// The Flow view: every project as a row of steps, from what starts things on the left to what comes last on the right.
// It is worked out from the connections. The places saved on the board are not touched.
import dagre from '@dagrejs/dagre'
import { withLines, type Decision } from './decisions'
import { hiddenOf } from './options'
import { pinsTall } from './fit'
import { H, W } from './kinds'
import { bent, type P } from './lines'
import { make, withInside } from './store'
import { panel, type Panel } from './steps'
import { structure } from './structure'
import { inOrder, abs, isBox, projectOf, size, useBoard, type BEdge, type BNode, type Board, type Data, type Level, type View } from './store'

/** A drawn line: its path, where its label goes, and where its arrow points. Quiet lines go to supporting parts. */
export type Route = { d: string; x: number; y: number; tx: number; ty: number; turn: number; back?: boolean; quiet?: boolean }
/** What a project shows behind its parts. */
export type Guide = { columns: { x: number; w: number; name: string }[]; band?: { y: number; name: string } }
type Lane = { w: number; h: number; at: Map<string, P>; routes: Map<string, Route>; side: Set<string>; guide: Guide }

const SIDE = 44, TOP = 84, UNDER = 52, GAP = 190, SEP = 60, MOST = 5

/** How big a part is drawn. Main software stands out, supporting parts step back. */
const scale: Record<Level, number> = { main: 1.4, normal: 1, minor: 0.8 }
const quietKinds = new Set(['identity', 'vault', 'monitor', 'registry'])
export const levelOf = (d: Data): Level => d.level ?? (quietKinds.has(d.kind) ? 'minor' : 'normal')

/** Each column holds one role, in this order when several share a step. */
const roles = ['People', 'Entry points', 'Tools', 'Checks', 'AI models', 'Logic', 'Adapters and gateways', 'Notes', 'Data', 'Outside systems']
const DATA = 8, OUTSIDE = 9
function roleOf({ kind, pattern }: Data): number {
  if (pattern === 'adapter' || pattern === 'gateway') return 6
  if (pattern === 'policy' || ['rule', 'licence', 'identity', 'vault'].includes(kind)) return 3
  if (kind === 'external' || kind === 'outsideapi') return OUTSIDE
  if (['db', 'table', 'blob', 'file', 'cache', 'vector'].includes(kind)) return DATA
  if (['person', 'team'].includes(kind)) return 0
  if (['agent', 'webapp', 'email', 'gateway', 'mcp'].includes(kind)) return 1
  if (kind === 'tool') return 2
  if (['model', 'prompt'].includes(kind)) return 4
  return ['note', 'decision'].includes(kind) ? 7 : 5
}

/** “Logic” covers a lot, so a column with one sort of it says which. */
const sorts: Record<string, string> = { workflow: 'Workflows', timer: 'Timer jobs', container: 'Services', server: 'Services', function: 'Code', api: 'APIs', queue: 'Messages', topic: 'Messages', monitor: 'Operations', registry: 'Operations', dataflow: 'Pipelines' }
function columnName(role: string, parts: Data[]) {
  const all = new Set(parts.map((d) => sorts[d.kind]))
  return role === 'Logic' && all.size === 1 ? [...all][0] ?? role : role
}

export const roleName = (d: Data) => roles[roleOf(d)]

/** Links that would lead back to an earlier step, like a reply. Dashed links give way first. */
export function backLinks(edges: BEdge[]): Set<string> {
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

/** Gives every part of the main flow a column: after everything that leads to it, and never beside another role. */
function columnsOf(parts: BNode[], edges: BEdge[], gone: Map<string, number>) {
  // `gone` holds the roles of removed parts. They count as if they were still there, and take no room.
  const all = [...parts.map((n) => n.id), ...gone.keys()], from = new Map<string, string[]>(all.map((id) => [id, []])), to = new Map<string, string[]>(all.map((id) => [id, []]))
  for (const e of edges) { to.get(e.source)!.push(e.target); from.get(e.target)!.push(e.source) }
  const role = new Map([...parts.map((n): [string, number] => [n.id, roleOf(n.data)]), ...gone]), left = new Set(all), out: { name: string; ids: string[] }[] = []
  // Stores and outside systems where the flow ends belong together at the far right.
  const ends = parts.filter((n) => role.get(n.id)! >= DATA && !to.get(n.id)!.length && from.get(n.id)!.length).map((n) => n.id)
  ends.forEach((id) => left.delete(id))
  const add = (r: number, every: string[]) => {
    const ids = every.filter((id) => !gone.has(id))
    if (!ids.length) return
    // Nothing here leads to anything else here, so a tall column can be cut into several.
    const each = Math.ceil(ids.length / Math.ceil(ids.length / MOST))
    for (let i = 0; i < ids.length; i += each) out.push({ name: roles[r], ids: ids.slice(i, i + each) })
  }
  const ready = (id: string) => from.get(id)!.every((x) => !left.has(x))
  while (left.size) {
    // Take one role at a time, with everything of that role that can already come, so a role returns only when the flow does.
    const r = Math.min(...[...left].filter(ready).map((id) => role.get(id)!)), depth = new Map<string, number>()
    for (let more = true; more;) {
      more = false
      for (const id of [...left]) if (role.get(id) === r && ready(id)) { depth.set(id, Math.max(-1, ...from.get(id)!.map((x) => depth.get(x) ?? -1)) + 1); left.delete(id); more = true }
    }
    // Something that only joins in stands right before the part it joins.
    for (const [id, d] of depth) { const next = to.get(id)!.filter((x) => depth.has(x)); if (!d && !from.get(id)!.length && next.length) depth.set(id, Math.min(...next.map((x) => depth.get(x)!)) - 1) }
    for (let d = 0; d <= Math.max(...depth.values()); d++) { const ids = [...depth].filter((x) => x[1] === d).map((x) => x[0]); if (ids.length) add(r, ids) }
  }
  for (const r of [DATA, OUTSIDE]) { const ids = ends.filter((id) => role.get(id) === r); if (ids.length) add(r, ids) }
  return out
}

/** A loose note or decision that hangs on something stands right below it, and is no step of the flow. */
function docksOf(parts: BNode[], all: BEdge[]) {
  const loose = new Set(parts.filter((n) => ['note', 'decision'].includes(n.data.kind)).map((n) => n.id)), out = new Map<string, string>()
  for (const n of parts) {
    if (!loose.has(n.id) || (n.data.kind === 'decision' && all.some((e) => e.source === n.id) && all.some((e) => e.target === n.id))) continue
    const host = all.filter((e) => e.source === n.id || e.target === n.id).map((e) => (e.source === n.id ? e.target : e.source)).find((id) => !loose.has(id))
    if (host) out.set(n.id, host)
  }
  return out
}

function lane(every: BNode[], links: BEdge[]): Lane {
  const docks = docksOf(every, links), parts = every.filter((n) => !docks.has(n.id)), all = links.filter((e) => !docks.has(e.source) && !docks.has(e.target))
  const at = new Map<string, P>(), routes = new Map<string, Route>(), guide: Guide = { columns: [] }
  const k = new Map(every.map((n) => [n.id, scale[levelOf(n.data)]])), by = new Map(every.map((n) => [n.id, n.data])), wide = (id: string) => W * k.get(id)!, high = (id: string) => H * k.get(id)!
  // The room below a part: for its labels, its decisions, its short notes and the loose notes that hang on it.
  const own = (id: string) => Math.max(UNDER / 2, (pinsTall(by.get(id)!) + 6) * k.get(id)!), hangs = (id: string) => [...docks].filter((d) => d[1] === id).map((d) => d[0]), under = (id: string) => own(id) + hangs(id).reduce((t, d) => t + high(d) + own(d) + 6, 0)
  // Supporting parts, and parts without connections, stand in a strip below, unless the flow passes through them.
  const has = (id: string, end: 'source' | 'target') => all.some((e) => e[end] === id)
  const side = new Set(parts.filter((n) => { const i = has(n.id, 'target'), o = has(n.id, 'source'); return levelOf(n.data) === 'minor' ? !(i && o) : !i && !o }).map((n) => n.id))
  // One that lost its last connection because something else was removed stays in its place.
  for (let more = true; more;) { more = false; for (const n of parts) if (side.has(n.id) && levelOf(n.data) !== 'minor' && n.data.after?.some((x) => k.has(x.id) && !side.has(x.id))) { side.delete(n.id); more = true } }
  const core = parts.filter((n) => !side.has(n.id)), edges = all.filter((e) => !side.has(e.source) && !side.has(e.target))
  // Parts keep coming after what they came after before something in between was removed. These links are not drawn.
  const inside = new Set(core.map((n) => n.id)), ghosts = core.flatMap((n) => (n.data.after ?? []).map((a) => a.id).filter((a) => a !== n.id && inside.has(a) && !edges.some((e) => (e.source === a && e.target === n.id) || (e.source === n.id && e.target === a))).map((a): BEdge => ({ id: `after:${a}:${n.id}`, source: a, target: n.id, data: { dashed: true } })))
  const back = backLinks([...edges, ...ghosts]), order = [...edges, ...ghosts.filter((e) => !back.has(e.id))], lead = (e: BEdge) => (back.has(e.id) ? [e.target, e.source] : [e.source, e.target])
  const column = new Map<string, number>(), spans: { l: number; r: number; name: string }[] = []
  let w = 0, h = TOP
  if (core.length) {
    const gone = new Map<string, number>(), through = order.map((e) => { const [source, target] = lead(e); return { ...e, source, target } }), drawn = new Set(order.map((e) => e.id))
    for (const n of core) for (const a of n.data.after ?? []) {
      const r = roles.indexOf(a.via ?? '')
      if (r < 0 || !drawn.has(`after:${a.id}:${n.id}`)) continue
      const id = `gone:${r}:${a.id}`
      if (!gone.has(id)) { gone.set(id, r); through.push({ id: `${id}<`, source: a.id, target: id } as BEdge) }
      through.push({ id: `${id}>${n.id}`, source: id, target: n.id } as BEdge)
    }
    const columns = columnsOf(core, through, gone)
    columns.forEach((c, i) => c.ids.forEach((id) => column.set(id, i)))
    const g = new dagre.graphlib.Graph({ multigraph: true })
    // The library leaves a rank between columns for labels, so ours are the even ones.
    const ranker = (x: any) => { for (const id of x.nodes()) x.node(id).rank = 2 * (column.get(id) ?? 0) }
    g.setGraph({ rankdir: 'LR', nodesep: 16, edgesep: 14, ranksep: SEP, marginx: SIDE, marginy: TOP, ranker: ranker as any })
    g.setDefaultEdgeLabel(() => ({}))
    for (const n of core) g.setNode(n.id, { width: wide(n.id), height: high(n.id) + UNDER / 2 + under(n.id) })
    for (const e of order) {
      const label = e.data?.label, [a, b] = lead(e)
      g.setEdge(a, b, { width: label ? label.length * 6.5 + 14 : 0, height: label ? 18 : 0, labelpos: 'c', weight: e.data?.dashed ? 1 : 2 }, e.id)
    }
    dagre.layout(g)
    const size = g.graph() as { width?: number; height?: number }
    w = size.width ?? 0; h = (size.height ?? 0) - TOP + 24
    for (const id of g.nodes()) { const n = g.node(id) as P; at.set(id, { x: n.x - wide(id) / 2, y: n.y - (high(id) + under(id) - UNDER / 2) / 2 }) }
    for (const c of columns) { const l = Math.min(...c.ids.map((id) => at.get(id)!.x)); spans.push({ l, r: Math.max(...c.ids.map((id) => at.get(id)!.x + wide(id))), name: columnName(c.name, c.ids.map((id) => by.get(id)!)) }) }
    for (const e of edges) {
      const isBack = back.has(e.id), [a, b] = lead(e)
      const r = g.edge({ v: a, w: b, name: e.id }) as { points: P[]; x?: number; y?: number }
      const from = at.get(a)!, to = at.get(b)!, label = e.data?.label && r.x !== undefined ? { x: r.x, y: r.y! } : undefined
      const start = { x: from.x + wide(a), y: from.y + high(a) / 2 }, end = { x: to.x, y: to.y + high(b) / 2 }
      // Keep level while passing a column, so a long line does not cut through the parts in it.
      const via = r.points.slice(1, -1).flatMap((p) => { const s = spans.find((c) => p.x > c.l && p.x < c.r); return s ? [{ x: s.l, y: p.y }, { x: s.r, y: p.y }] : [] })
      if (label) { const i = via.findIndex((p) => p.x > label.x); if (i % 2 !== 1) via.splice(i < 0 ? via.length : i, 0, label) }
      let line = [start, ...via, end]
      if (isBack) line = line.reverse()
      const d = line.map((p, i) => { if (!i) return `M${p.x} ${p.y}`; const q = line[i - 1], m = (p.x + q.x) / 2; return `C${m} ${q.y} ${m} ${p.y} ${p.x} ${p.y}` }).join('')
      const last = line.at(-1)!, spot = label ?? { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 }
      routes.set(e.id, { d, ...spot, tx: last.x, ty: last.y, turn: isBack ? 180 : 0, back: isBack })
    }
    spans.forEach((s, i) => {
      const l = i ? (spans[i - 1].r + s.l) / 2 : 0, r = i < spans.length - 1 ? (s.r + spans[i + 1].l) / 2 : w, prev = guide.columns.at(-1)
      if (prev?.name === s.name) prev.w = r - prev.x
      else guide.columns.push({ x: l, w: r - l, name: s.name })
    })
  }
  if (side.size) {
    const links = all.filter((e) => side.has(e.source) || side.has(e.target)), users = (id: string) => links.filter((e) => e.source === id || e.target === id).map((e) => (e.source === id ? e.target : e.source)).filter((x) => at.has(x))
    // Each one stands below the parts that use it, as far as there is room.
    const want = [...side].map((id) => { const u = users(id); return { id, x: u.length ? u.reduce((t, x) => t + at.get(x)!.x, 0) / u.length : Infinity } }).sort((a, b) => a.x - b.x)
    const used = want.filter((x) => users(x.id).length).map((x) => x.id), bus = (id: string) => h + 12 + Math.max(0, used.indexOf(id)) * 8
    const y0 = h + 12 + used.length * 8, need = [...side].reduce((t, id) => t + wide(id) + 36, 0)
    let x = SIDE, rest = need
    for (const s of want) { x = Math.max(x, Math.min(s.x === Infinity ? 0 : s.x, Math.max(w, need + SIDE) - SIDE - rest)); at.set(s.id, { x, y: y0 + 52 }); x += wide(s.id) + 36; rest -= wide(s.id) + 36 }
    w = Math.max(w, x + SIDE - 36)
    for (const e of links) {
      const out = side.has(e.target), id = out ? e.target : e.source, other = out ? e.source : e.target, p = at.get(id)!, o = at.get(other)!, mid = p.x + wide(id) / 2, y = bus(id), n = Math.max(0, used.indexOf(id))
      let line: P[]
      if (side.has(other)) { const m = o.x + wide(other) / 2; line = [{ x: m, y: o.y }, { x: m, y }, { x: mid, y }, { x: mid, y: p.y }] }
      else {
        const s = spans[column.get(other)!], gx = out ? s.r + 12 + (n % 5) * 5 : s.l - 18 - (n % 5) * 5, oy = o.y + high(other) / 2
        line = [{ x: out ? o.x + wide(other) : o.x, y: oy }, { x: gx, y: oy }, { x: gx, y }, { x: mid, y }, { x: mid, y: p.y }]
      }
      if (!out) line = line.reverse()
      const last = line.at(-1)!, spot = side.has(other) ? line[1] : line[out ? 1 : line.length - 2]
      routes.set(e.id, { d: bent(line), x: spot.x, y: spot.y + (side.has(other) ? 0 : 30), tx: last.x, ty: last.y, turn: out ? 90 : side.has(other) ? 90 : 0, quiet: true })
    }
    const loose = [...side].some((id) => !has(id, 'source') && !has(id, 'target'))
    guide.band = { y: y0, name: used.length ? (loose ? 'Supporting, or not connected' : 'Supporting') : 'Not connected' }
    h = y0 + 52 + Math.max(...[...side].map((id) => high(id) + under(id))) + UNDER / 2 - 8
  }
  for (const host of new Set(docks.values())) {
    const p = at.get(host)!; let y = p.y + high(host) + own(host) + 6
    for (const d of hangs(host)) { at.set(d, { x: p.x + (wide(host) - wide(d)) / 2, y }); y += high(d) + own(d) + 6 }
  }
  for (const e of links) {
    const d = docks.has(e.source) ? e.source : docks.has(e.target) ? e.target : undefined
    if (!d) continue
    const other = d === e.source ? e.target : e.source, p = at.get(d)!, o = at.get(other)!, home = docks.get(d) === other
    // A short line up to what it hangs on, and a quiet curve to anything else it is about.
    const right = o.x > p.x, a = home ? { x: p.x + 16, y: p.y } : { x: right ? p.x + wide(d) : p.x, y: p.y + high(d) / 2 }, b = home ? { x: p.x + 16, y: o.y + high(other) } : { x: right ? o.x : o.x + wide(other), y: o.y + high(other) / 2 }
    const [s, t] = d === e.source ? [a, b] : [b, a], m = (s.x + t.x) / 2
    routes.set(e.id, { d: home ? `M${s.x} ${s.y}L${t.x} ${t.y}` : `M${s.x} ${s.y}C${m} ${s.y} ${m} ${t.y} ${t.x} ${t.y}`, x: m, y: (s.y + t.y) / 2, tx: t.x, ty: t.y, turn: home ? (t.y > s.y ? 90 : -90) : t.x > s.x ? 0 : 180, quiet: true })
  }
  for (const d of docks.keys()) side.add(d)
  return { w, h, at, routes, side, guide }
}

function arrange({ nodes, edges }: Board, across: boolean) {
  const home = new Map(nodes.map((n) => [n.id, projectOf(nodes, n.id)?.id]))
  const at = new Map<string, P>(), boxes = new Map<string, P & { w: number; h: number }>(), routes = new Map<string, Route>(), side = new Set<string>(), guides = new Map<string, Guide>()
  const rows = [...inOrder(nodes).map((n) => n.id), undefined]
  const lanes = rows.map((id) => lane(nodes.filter((n) => n.type === 'part' && home.get(n.id) === id), edges.filter((e) => e.source !== e.target && home.get(e.source) === id && home.get(e.target) === id && [e.source, e.target].every((x) => nodes.some((n) => n.id === x && !isBox(n))))))
  // Beside each other, projects are of the same height. Below each other, each is as wide as it needs.
  const tall = Math.max(200, ...lanes.map((l) => l.h))
  let x = 0, y = 0
  lanes.forEach((l, i) => {
    const id = rows[i], h = id ? (across ? tall : Math.max(200, l.h)) : l.h, w = Math.max(520, l.w)
    if (id) { boxes.set(id, { x, y, w, h }); guides.set(id, l.guide) }
    for (const s of l.side) side.add(s)
    for (const [k, p] of l.at) at.set(k, id ? p : { x: p.x + x, y: p.y + y })
    for (const [k, r] of l.routes) routes.set(k, { ...r, x: r.x + x, y: r.y + y, tx: r.tx + x, ty: r.ty + y, d: r.d.replace(/(-?[\d.e-]+) (-?[\d.e-]+)/g, (_, a, b) => `${+a + x} ${+b + y}`) })
    if (across) x += w + GAP; else y += h + GAP
  })
  return { at, boxes, routes, side, guides }
}

let key = '', placed: ReturnType<typeof arrange> | undefined
let seen: { nodes?: BNode[]; edges?: BEdge[]; across?: boolean; out?: Board } = {}
function flowBoard(b: Board, across: boolean): Board {
  if (seen.out && seen.across === across && seen.nodes === b.nodes && seen.edges === b.edges) return seen.out
  // Selecting or renaming something must not work the whole order out again.
  const k = JSON.stringify([across, b.nodes.map((n) => [n.id, n.type, n.parentId, n.type === 'project' && [n.position, n.data.order], n.data.kind, n.data.pattern, n.data.level, n.data.after, n.data.lines, !!n.data.from]), b.edges.map((e) => [e.id, e.source, e.target, e.data?.label, e.data?.dashed])])
  if (k !== key || !placed) { placed = arrange(b, across); key = k }
  const { at, boxes, routes, side, guides } = placed, into = new Set(b.edges.filter((e) => !routes.get(e.id)?.back).map((e) => e.target)), out = new Set(b.edges.map((e) => e.source))
  const nodes = b.nodes.flatMap((n): BNode[] => {
    if (n.type === 'area') return []
    const r = boxes.get(n.id)
    if (r) return [{ ...n, position: { x: r.x, y: r.y }, width: r.w, height: r.h, measured: { width: r.w, height: r.h }, data: { ...n.data, guide: guides.get(n.id) } }]
    const area = b.nodes.find((m) => m.id === n.parentId && m.type === 'area')
    const big = scale[levelOf(n.data)], width = W * big, height = H * big
    return [{ ...n, width, height, measured: { width, height }, handles: n.handles?.map((x) => ({ ...x, x: x.x * big, y: x.y * big })), parentId: projectOf(b.nodes, n.id)?.id, position: at.get(n.id) ?? { x: 0, y: 0 }, data: { ...n.data, place: area?.data.label, big, first: !side.has(n.id) && out.has(n.id) && !into.has(n.id) } }]
  })
  const result = { nodes, edges: b.edges.map((e) => ({ ...e, data: { ...e.data, route: routes.get(e.id) } })) }
  seen = { nodes: b.nodes, edges: b.edges, across, out: result }
  return result
}

type Seen = Board & { view: View; open?: string; plain?: boolean; across?: boolean; only?: string; hidden?: string[]; peek?: string[]; decisions: Decision[] }

let part: { nodes?: BNode[]; edges?: BEdge[]; only?: string; off?: string; out?: Board } = {}
/** Leaves out the projects that are hidden or were not chosen, or all others in a window that shows only one. */
export function within<T extends Board & { decisions: Decision[]; only?: string; hidden?: string[]; peek?: string[] }>(s: T): T {
  const one = s.only && s.nodes.some((n) => n.id === s.only) ? s.only : undefined, off = one ? [] : hiddenOf(s).filter((id) => s.nodes.some((n) => n.id === id)), key = off.join()
  if (!one && !off.length) return s
  if (!part.out || part.nodes !== s.nodes || part.edges !== s.edges || part.only !== one || part.off !== key) {
    const gone = withInside(s.nodes, off), ids = one ? withInside(s.nodes, [one]) : new Set(s.nodes.filter((n) => !gone.has(n.id)).map((n) => n.id))
    part = { nodes: s.nodes, edges: s.edges, only: one, off: key, out: { nodes: s.nodes.filter((n) => ids.has(n.id)), edges: s.edges.filter((e) => ids.has(e.source) && ids.has(e.target)) } }
  }
  return { ...s, ...part.out }
}
/** The component whose steps are on screen, if there is one. */
export const opened = (s: Seen) => (s.view === 'flow' && s.open ? s.nodes.find((n) => n.id === s.open && n.data.stages?.length) : undefined)

let inside: { from?: Board; id?: string; out?: Board } = {}
/** Replaces a component by its steps, brings what it works with beside them, and leaves the rest behind. */
function openBoard(base: Board, s: Seen, me: BNode): Board {
  if (inside.out && inside.from === base && inside.id === me.id) return inside.out
  const is = new Set(s.nodes.filter((n) => n.type === 'part' && n.id !== me.id).map((n) => n.id)), stages = me.data.stages!.map((g) => ({ ...g, steps: g.steps.map((x) => ({ ...x, uses: x.uses?.filter((u) => is.has(u.id)) })) }))
  const uses = new Set(stages.flatMap((g) => g.steps.flatMap((x) => (x.uses ?? []).map((u) => u.id))))
  const starts = [...new Set(s.edges.filter((e) => e.target === me.id && is.has(e.source) && !uses.has(e.source)).map((e) => e.source))]
  const ends = [...new Set(s.edges.filter((e) => e.source === me.id && is.has(e.target) && !uses.has(e.target) && !starts.includes(e.target)).map((e) => e.target))]
  const p: Panel = panel(stages, starts, ends), was = base.nodes.find((n) => n.id === me.id)!, c = abs(base.nodes, was), z = size(was)
  const x0 = c.x + z.w / 2 - p.w / 2, y0 = c.y + z.h / 2 - p.h / 2, near = new Set([me.id, ...p.parts.keys()])
  const nodes = base.nodes.map((n): BNode => {
    if (n.id === me.id) return { ...n, type: 'steps', draggable: false, parentId: undefined, position: { x: x0, y: y0 }, width: p.w, height: p.h, measured: { width: p.w, height: p.h }, handles: [], zIndex: 200, data: { ...me.data, panel: p } }
    const at = p.parts.get(n.id)
    return at ? { ...n, parentId: undefined, position: { x: x0 + at.x, y: y0 + at.y }, width: W, height: H, measured: { width: W, height: H }, zIndex: 210, data: { ...n.data, big: 1, near: true, first: false } } : n
  })
  const out = { nodes, edges: base.edges.filter((e) => !near.has(e.source) && !near.has(e.target)) }
  inside = { from: base, id: me.id, out }
  return out
}

/** The parts and links being looked at: all of them, or only the structure. */
export const graph = (all: Seen): Board => { const s = within(all); return s.view !== 'flow' ? s : s.plain ? structure(s) : withAreas(s) }

let areaBoard: { nodes?: BNode[]; edges?: BEdge[]; out?: Board } = {}
/** Flow has no areas. One that is itself connected to something is drawn as a component, or its connections would be lost. */
function withAreas(s: Board): Board {
  if (areaBoard.out && areaBoard.nodes === s.nodes && areaBoard.edges === s.edges) return areaBoard.out
  const ends = new Set(s.edges.flatMap((e) => [e.source, e.target])), linked = s.nodes.some((n) => n.type === 'area' && ends.has(n.id))
  const out = linked ? { edges: s.edges, nodes: s.nodes.map((n) => (n.type === 'area' && ends.has(n.id) ? make('part', { kind: n.data.kind === 'host' ? 'container' : 'server', label: n.data.label, detail: 'Area', after: n.data.after }, n.position, { id: n.id, parentId: n.parentId, selected: n.selected }) : n)) } : { nodes: s.nodes, edges: s.edges }
  areaBoard = { nodes: s.nodes, edges: s.edges, out }
  return out
}

/** The board as it is on screen, in the view the person chose. */
export function shown(s: Seen = useBoard.getState()): Board {
  s = within(s)
  if (s.view === 'boxes') return { nodes: withLines(s.nodes, s.decisions), edges: s.edges }
  const g = graph(s), base = flowBoard(s.plain ? g : { nodes: withLines(g.nodes, s.decisions), edges: g.edges }, !!s.across), me = opened(s)
  return me ? openBoard(base, s, me) : base
}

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
