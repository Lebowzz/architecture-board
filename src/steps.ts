// The steps inside a component, such as the actions of a workflow, and how the opened component is laid out.
import dagre from '@dagrejs/dagre'
import { bent, type P } from './lines'

export const stepKinds = ['trigger', 'action', 'ai', 'data', 'decision', 'message', 'end'] as const
export type StepKind = (typeof stepKinds)[number]
export type Step = {
  id: string; name: string; kind: StepKind; detail?: string
  /** Something to know about, like a known problem */
  warn?: string
  /** Where it goes next. Without this, to the step after it. */
  next?: { to: string; label?: string }[]
  /** Other components on the board this step works with */
  uses?: { id: string; label?: string }[]
}
/** Steps that belong together, drawn as one row. `loop` says what it repeats for. */
export type Stage = { name: string; loop?: string; steps: Step[] }

/** Checks stages from a file or from Claude. Throws a plain sentence when something is wrong. */
export function readStages(raw: unknown): Stage[] {
  const bad = (m: string): never => { throw new Error(m) }
  const text = (v: unknown, what: string, max: number, must = false) => { if (v === undefined && !must) return undefined; if (typeof v !== 'string' || v.length > max || (must && !v.trim())) return bad(`${what} must be text of up to ${max} characters.`); return v || undefined }
  if (!Array.isArray(raw) || raw.length > 20) return bad('stages must be a list of up to 20 stages.')
  const ids = new Set<string>()
  const out = raw.map((s: any): Stage => {
    if (!Array.isArray(s?.steps) || !s.steps.length || s.steps.length > 40) return bad('Every stage needs 1 to 40 steps.')
    return { name: text(s.name, 'A stage name', 100, true)!, loop: text(s.loop, 'loop', 100), steps: s.steps.map((x: any): Step => {
      const id = text(x?.id, 'A step id', 60, true)!
      if (ids.has(id)) bad(`Two steps have the id ${id}.`)
      ids.add(id)
      const list = (v: unknown, what: string): any[] => (v === undefined ? [] : Array.isArray(v) && v.length <= 20 ? v : bad(`${what} must be a list.`))
      return {
        id, name: text(x.name, 'A step name', 80, true)!, kind: stepKinds.includes(x.kind) ? x.kind : bad(`A step kind must be one of: ${stepKinds.join(', ')}.`), detail: text(x.detail, 'detail', 300), warn: text(x.warn, 'warn', 400),
        next: x.next === undefined ? undefined : list(x.next, 'next').map((n) => ({ to: text(n?.to, 'next.to', 60, true)!, label: text(n?.label, 'label', 40) })),
        uses: x.uses === undefined ? undefined : list(x.uses, 'uses').map((n) => ({ id: text(n?.id, 'uses.id', 200, true)!, label: text(n?.label, 'label', 60) })),
      }
    }) }
  })
  for (const s of out) for (const x of s.steps) for (const n of x.next ?? []) if (!ids.has(n.to)) bad(`Step ${x.id} goes to ${n.to}, which does not exist.`)
  return out
}

export const SW = 164, SH = 78
export type Wire = { d: string; tip: P & { turn: number }; label?: P & { text: string }; part?: string; step?: string; loop?: boolean }
export type Panel = { w: number; h: number; steps: (Step & P)[]; rows: { name: string; loop?: string; x: number; y: number; w: number; h: number }[]; wires: Wire[]; parts: Map<string, P> }
const HEAD = 62, PW = 168, PH = 92

/** Lays out an opened component: what starts it on the left, its stages as rows, and what it uses on the right. */
export function panel(stages: Stage[], starts: string[], ends: string[]): Panel {
  const parts = new Map<string, P>(), wires: Wire[] = [], rows: Panel['rows'] = [], at = new Map<string, P>(), rowOf = new Map<string, number>()
  const flat = stages.flatMap((s) => s.steps), used = [...new Set([...flat.flatMap((s) => (s.uses ?? []).map((u) => u.id)), ...ends])].filter((id) => !starts.includes(id))
  const nextOf = (s: Step) => { const i = flat.indexOf(s); return s.next ?? (s.kind !== 'end' && flat[i + 1] ? [{ to: flat[i + 1].id } as { to: string; label?: string }] : []) }
  const left = starts.length ? PW + 110 : 36
  stages.forEach((s, i) => s.steps.forEach((x) => rowOf.set(x.id, i)))
  // Each stage on its own first, to know how wide the widest one is.
  const laid = stages.map((s) => {
    const g = new dagre.graphlib.Graph({ multigraph: true })
    g.setGraph({ rankdir: 'LR', nodesep: 24, edgesep: 16, ranksep: 46 }); g.setDefaultEdgeLabel(() => ({}))
    for (const x of s.steps) g.setNode(x.id, { width: SW, height: SH })
    for (const x of s.steps) nextOf(x).forEach((n, k) => { if (rowOf.get(n.to) === rowOf.get(x.id) && s.steps.findIndex((y) => y.id === n.to) > s.steps.indexOf(x)) g.setEdge(x.id, n.to, { width: n.label ? n.label.length * 6.5 + 12 : 0, height: n.label ? 18 : 0, labelpos: 'c' }, `${k}`) })
    dagre.layout(g)
    const size = g.graph() as { width?: number; height?: number }
    return { g, w: size.width ?? SW, h: size.height ?? SH }
  })
  const inner = Math.max(...laid.map((l) => l.w)), right = left + inner + 32
  let y = HEAD
  const bottoms: number[] = [], gaps: number[] = []
  stages.forEach((s, i) => {
    const { g, w, h } = laid[i], mine = used.filter((id) => s.steps.some((x) => x.uses?.some((u) => u.id === id))), y0 = y + (s.loop ? 74 : 46)
    for (const x of s.steps) { const n = g.node(x.id) as P; at.set(x.id, { x: left + n.x - SW / 2, y: y0 + n.y - SH / 2 }) }
    for (const x of s.steps) nextOf(x).forEach((n, k) => {
      const e = g.edge({ v: x.id, w: n.to, name: `${k}` }) as { points: P[]; x?: number; y?: number } | undefined
      if (!e) return
      const a = at.get(x.id)!, b = at.get(n.to)!, p = [{ x: a.x + SW, y: a.y + SH / 2 }, ...e.points.slice(1, -1).map((q) => ({ x: left + q.x, y: y0 + q.y })), { x: b.x, y: b.y + SH / 2 }]
      const d = p.map((q, j) => { if (!j) return `M${q.x} ${q.y}`; const o = p[j - 1], m = (o.x + q.x) / 2; return `C${m} ${o.y} ${m} ${q.y} ${q.x} ${q.y}` }).join('')
      wires.push({ d, tip: { ...p.at(-1)!, turn: 0 }, label: n.label && e.x !== undefined ? { x: left + e.x, y: y0 + e.y!, text: n.label } : undefined })
    })
    if (s.loop) {
      const a = at.get(s.steps[0].id)!, z = at.get(s.steps.at(-1)!.id)!, ax = a.x + SW / 2, zx = z.x + SW / 2, top = y0 - 24
      wires.push({ d: bent([{ x: zx, y: z.y }, { x: zx, y: top }, { x: ax, y: top }, { x: ax, y: a.y }]), tip: { x: ax, y: a.y, turn: 90 }, label: { x: (ax + zx) / 2, y: top, text: s.loop }, loop: true })
    }
    const floor = y0 + h
    bottoms.push(floor)
    const rowH = floor - y + (mine.length ? 14 + mine.length * 12 : 14)
    rows.push({ name: s.name, loop: s.loop, x: left - 22, y: y + 4, w: Math.max(w, 260) + 44, h: rowH })
    gaps.push(y + rowH + 20); y += rowH + 40
  })
  // From one stage to the next: down through the gap between the rows.
  for (const s of flat) for (const n of nextOf(s)) {
    const i = rowOf.get(s.id)!, j = rowOf.get(n.to)!
    if (i === j) continue
    const a = at.get(s.id)!, b = at.get(n.to)!, gap = j > i ? gaps[j - 1] : gaps[j]
    const line = [{ x: a.x + SW, y: a.y + SH / 2 }, { x: a.x + SW + 13, y: a.y + SH / 2 }, { x: a.x + SW + 13, y: gap }, { x: b.x - 34, y: gap }, { x: b.x - 34, y: b.y + SH / 2 }, { x: b.x, y: b.y + SH / 2 }]
    wires.push({ d: bent(line), tip: { ...line.at(-1)!, turn: 0 }, label: n.label ? { x: (a.x + b.x) / 2, y: gap, text: n.label } : undefined })
  }
  let h = Math.max(y - 12, HEAD + 60)
  // What it uses, beside the stages that use it most, one under the other.
  const mean = (id: string) => { const l = flat.filter((s) => s.uses?.some((u) => u.id === id)).map((s) => at.get(s.id)!.y); return l.length ? l.reduce((a, b) => a + b, 0) / l.length : Infinity }
  const order = [...used].sort((a, b) => mean(a) - mean(b)), space = Math.max(PH + 44, (h - HEAD) / Math.max(1, order.length)), px = right + 40 + order.length * 14
  order.forEach((id, k) => parts.set(id, { x: px, y: HEAD + space * (k + 0.5) - PH / 2 }))
  h = Math.max(h, HEAD + space * order.length, HEAD + starts.length * (PH + 44))
  order.forEach((id, k) => {
    const p = parts.get(id)!, gx = right + 18 + (order.length - 1 - k) * 14, end = { x: p.x, y: p.y + PH / 2 }
    const by = flat.filter((s) => s.uses?.some((u) => u.id === id))
    for (const s of by.length ? by : [flat.at(-1)!]) {
      const a = at.get(s.id)!, i = rowOf.get(s.id)!, lane = order.filter((o) => stages[i].steps.some((x) => x.uses?.some((u) => u.id === o))).indexOf(id), bus = bottoms[i] + 14 + Math.max(0, lane) * 12
      const n = (s.uses ?? []).findIndex((u) => u.id === id), x = a.x + SW / 2 + Math.max(0, n) * 14, foot = a.y + SH
      // Step aside when another step stands below this one.
      const blocked = stages[i].steps.some((o) => { const q = at.get(o.id)!; return q.y > a.y && q.x < x && q.x + SW > x }), jog = a.x + SW + 8
      const drop = blocked ? [{ x, y: foot }, { x, y: foot + 9 }, { x: jog, y: foot + 9 }, { x: jog, y: bus }] : [{ x, y: foot }, { x, y: bus }]
      wires.push({ d: bent([...drop, { x: gx, y: bus }, { x: gx, y: end.y }, end]), tip: { ...end, turn: 0 }, part: id, step: s.id })
    }
  })
  const first = at.get(flat[0].id)!, mid = first.y + SH / 2
  starts.forEach((id, k) => {
    const p = { x: 30, y: Math.max(HEAD, mid - PH / 2) + k * (PH + 44) }, a = { x: p.x + PW, y: p.y + PH / 2 }
    parts.set(id, p)
    wires.push({ d: bent([a, { x: first.x - 48, y: a.y }, { x: first.x - 48, y: mid }, { x: first.x, y: mid }]), tip: { x: first.x, y: mid, turn: 0 }, part: id, step: flat[0].id })
  })
  return { w: (order.length ? px + PW : right) + 34, h: h + 16, steps: flat.map((s) => ({ ...s, ...at.get(s.id)! })), rows, wires, parts }
}
