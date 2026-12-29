import { create } from 'zustand'
import { Position, type Edge, type Node, type OnEdgesChange, type OnNodesChange, type XYPosition } from '@xyflow/react'
import { H, W, areas, kindOf } from './kinds'
import { patternOf } from './patterns'
import { readTech, type Tech } from './tech'
import { readStages, type Panel, type Stage } from './steps'
import type { Guide, Route } from './flow'
import { structure } from './structure'
import { carry, remap, type Carry } from './carry'
import { clipOf, paste, readClip } from './clip'
import { libraries, libraryBoard } from './libraries'
import { joined, joins, keepOrder, takeOver } from './gap'
import { hiddenOf } from './options'
import { putBack, type PutBack } from './putback'
import { askedProject } from './panes'
import { tidy } from './tidy'
import { readFields, type Costed } from './costs'
import { follow, fromNotes, isEmpty, named, readDecisions, readUses, settled, withWhy, type Decision, type Line, type Uses } from './decisions'

export type Status = 'keep' | 'rework' | 'drop' | 'new' | 'undecided'
export const statuses: { id: Status; name: string }[] = [
  { id: 'keep', name: 'Keep' }, { id: 'rework', name: 'Rework' }, { id: 'drop', name: 'Drop' },
  { id: 'new', name: 'New' }, { id: 'undecided', name: 'Undecided' },
]
/** How much a part matters. Without one, the kind decides. */
export type Level = 'main' | 'normal' | 'minor'
export const levels: { id: Level; name: string }[] = [{ id: 'main', name: 'Main' }, { id: 'normal', name: 'Normal' }, { id: 'minor', name: 'Supporting' }]
/** A short note on something: one line, always in sight. The kinds decision and question are only in older boards, and are read as decisions. */
export type PinKind = 'cost' | 'decision' | 'risk' | 'question' | 'note'
export type Pin = { id: string; kind: PinKind; text: string } & /** Only on a cost */ Costed
export const pinKinds: { id: PinKind; name: string; many: string }[] = [
  { id: 'cost', name: 'Cost', many: 'Costs' }, { id: 'decision', name: 'Decision', many: 'Decisions' }, { id: 'risk', name: 'Risk', many: 'Risks' },
  { id: 'question', name: 'Question', many: 'Questions' }, { id: 'note', name: 'Note', many: 'Other notes' },
]
/** Notes are for a glance, so they stay short and few. */
export const PIN = 60, PINS = 4
export type Data = {
  kind: string; label: string; detail?: string; /** Background, shown only when opened */ notes?: string; status?: Status; color?: string
  pins?: Pin[]
  /** Design pattern, one of patterns.tsx */
  pattern?: string
  /** The language, framework, library or product it is built with */
  tech?: Tech[]
  level?: Level
  /** The steps inside it, for a workflow */
  stages?: Stage[]
  /** The parts it came after, before something in between was removed, and the role of what was removed. Only used to place it in Flow */
  after?: { id: string; via?: string }[]
  /** Of a project: its place among the projects in Flow and Services. Without one, Boxes decides, left to right. */
  order?: number
  /** The project a component came from, once it has left it */
  from?: string; fromColor?: string
  /** Only in the Flow view, never saved: the area it is in, and whether nothing comes before it */
  place?: string; first?: boolean; big?: number; guide?: Guide; near?: boolean; panel?: Panel
  /** Only while drawing, never saved: the decisions and notes to show on it */
  lines?: Line[]
}
export type BNode = Node<Data>
export type BEdge = Edge<{ label?: string; dashed?: boolean; /** Only in the Flow view, never saved */ route?: Route }>
/** What is drawn. */
export type Board = { nodes: BNode[]; edges: BEdge[] }
/** One component just took the place of another, and `past` is how it was before that. */
export type Place = { from: { id: string; name: string }; to: string; past: Full }
/** All that is saved: the drawing, the decisions, and how many a month there are of something. Whatever saves, undoes or copies a whole board uses this. */
export type Full = Board & { decisions: Decision[]; uses: Uses }
export const full = (b: Board & Partial<Full>): Full => ({ nodes: b.nodes, edges: b.edges, decisions: b.decisions ?? [], uses: b.uses ?? {} })
export const sameFull = (a: Full, b: Full) => a.nodes === b.nodes && a.edges === b.edges && a.decisions === b.decisions && a.uses === b.uses

export const HEADER = 44
const GAP = 16
/** Where the contents of a box may start. A project's name sits above it, an area's name inside it. */
export const top = (box: BNode) => (box.type === 'project' ? 20 : HEADER + 4)
export const colors = ['#2456d6', '#0b7a53', '#d2460c', '#7a35c9', '#b3174d', '#0a7286', '#7c5a00', '#4a5060']

export const uid = () => Math.random().toString(36).slice(2, 10)
export const isBox = (n: BNode) => n.type !== 'part'
export const size = (n: BNode) => ({ w: n.width ?? n.measured?.width ?? W, h: n.height ?? n.measured?.height ?? H })

export function abs(nodes: BNode[], n: BNode): XYPosition {
  let { x, y } = n.position
  for (let p = nodes.find((m) => m.id === n.parentId); p; p = nodes.find((m) => m.id === p!.parentId)) { x += p.position.x; y += p.position.y }
  return { x, y }
}
export function projectOf(nodes: BNode[], id?: string): BNode | undefined {
  let n = nodes.find((m) => m.id === id)
  while (n && n.type !== 'project') n = nodes.find((m) => m.id === n!.parentId)
  return n
}
export function withInside(nodes: BNode[], ids: Iterable<string>): Set<string> {
  const out = new Set(ids)
  for (let grew = true; grew;) {
    grew = false
    for (const n of nodes) if (n.parentId && out.has(n.parentId) && !out.has(n.id)) { out.add(n.id); grew = true }
  }
  return out
}
/** The projects in the order they are shown. */
export const inOrder = (nodes: BNode[]) => nodes.filter((n) => n.type === 'project').sort((a, b) => (a.data.order ?? 1e6) - (b.data.order ?? 1e6) || a.position.x - b.position.x || a.position.y - b.position.y)
/** React Flow needs a parent to come before what is inside it. */
export function sorted(nodes: BNode[]): BNode[] {
  const out: BNode[] = []
  const walk = (parent?: string) => { for (const n of nodes) if (n.parentId === parent) { out.push(n); walk(n.id) } }
  walk(undefined)
  return out
}
const z = (type?: string) => (type === 'part' ? 20 : type === 'area' ? 1 : 0)
/** Where links attach. Known up front, because a window behind others does not measure, and would draw no links. */
const handles = [[Position.Top, W / 2, 0], [Position.Right, W, H / 2], [Position.Bottom, W / 2, H], [Position.Left, 0, H / 2]].map(([p, x, y]) => ({ id: p as string, type: 'source' as const, position: p as Position, x: x as number, y: y as number, width: 1, height: 1 }))
export const make = (type: 'part' | 'area' | 'project', data: Data, position: XYPosition, extra: Partial<BNode> = {}): BNode => ({
  id: uid(), type, data, position, zIndex: z(type),
  width: type === 'part' ? W : type === 'area' ? 400 : 860, height: type === 'part' ? H : type === 'area' ? 240 : 640,
  ...(type === 'part' ? { handles } : { style: { pointerEvents: 'none' as const }, dragHandle: '.boxhead' }), ...extra,
})

/** The innermost box under a point. */
export function boxAt(nodes: BNode[], p: XYPosition, not: Set<string> = new Set()): BNode | undefined {
  return nodes.filter((n) => {
    if (!isBox(n) || not.has(n.id)) return false
    const a = abs(nodes, n), s = size(n)
    return p.x >= a.x && p.x <= a.x + s.w && p.y >= a.y && p.y <= a.y + s.h
  }).sort((a, b) => size(a).w * size(a).h - size(b).w * size(b).h)[0]
}

/** Makes a box big enough for what is in it, and pushes its neighbours along. */
function grow(nodes: BNode[], id?: string): BNode[] {
  const box = nodes.find((n) => n.id === id)
  if (!box) return nodes
  const { w, h } = size(box)
  const kids = nodes.filter((n) => n.parentId === id)
  const w2 = Math.max(w, ...kids.map((k) => k.position.x + size(k).w + GAP))
  const h2 = Math.max(h, ...kids.map((k) => k.position.y + size(k).h + GAP))
  if (w2 > w || h2 > h) {
    const { x, y } = box.position
    nodes = nodes.map((n) => {
      if (n.id === id) return { ...n, width: w2, height: h2 }
      if (n.parentId !== box.parentId) return n
      const s = size(n), p = { ...n.position }
      if (w2 > w && p.x >= x + w && p.y < y + h2 && p.y + s.h > y) p.x += w2 - w
      if (h2 > h && p.y >= y + h && p.x < x + w2 && p.x + s.w > x) p.y += h2 - h
      return { ...n, position: p }
    })
  }
  return grow(nodes, box.parentId)
}

export function freeSpot(nodes: BNode[], box: BNode, w: number, h: number): XYPosition {
  const kids = nodes.filter((n) => n.parentId === box.id), s = size(box)
  const free = (x: number, y: number) => !kids.some((k) => x < k.position.x + size(k).w + GAP && x + w + GAP > k.position.x && y < k.position.y + size(k).h + GAP && y + h + GAP > k.position.y)
  const below = (() => { for (let y = top(box); ; y += 20) for (let x = 24; x === 24 || x + w <= s.w - GAP; x += 20) if (free(x, y)) return { x, y } })()
  // When it is full, it grows to the side before it gets taller than a screen is.
  if (below.y + h + GAP <= s.h || s.w >= 1.5 * (below.y + h + GAP)) return below
  for (let x = 24; ; x += 20) for (let y = top(box); y === top(box) || y + h + GAP <= s.h; y += 20) if (free(x, y)) return { x, y }
}

/** Puts nodes into a box at given absolute positions, remembering the project they left. */
export function settle(nodes: BNode[], spots: Map<string, XYPosition>, box: BNode | undefined): BNode[] {
  const origin = box ? abs(nodes, box) : { x: 0, y: 0 }
  const target = box && projectOf(nodes, box.id)
  const moved = withInside(nodes, spots.keys())
  const was = new Map(nodes.map((n) => [n.id, projectOf(nodes, n.id)]))
  nodes = nodes.map((n) => {
    if (!moved.has(n.id)) return n
    const old = was.get(n.id)
    let data = n.data
    if (old && target && old.id !== target.id) {
      data = { ...data, from: data.from ?? old.data.label, fromColor: data.fromColor ?? old.data.color }
      if (data.from === target.data.label) data = { ...data, from: undefined, fromColor: undefined }
    }
    const spot = spots.get(n.id)
    if (!spot) return { ...n, data }
    const p = { x: spot.x - origin.x, y: spot.y - origin.y }
    return { ...n, data, parentId: box?.id, position: box ? { x: Math.max(12, p.x), y: Math.max(top(box), p.y) } : p }
  })
  return sorted(grow(nodes, box?.id))
}

function clone(board: Board, ids: Set<string>, keepFrom = true): Board & { map: Map<string, string> } {
  const all = withInside(board.nodes, ids)
  const map = new Map([...all].map((id) => [id, uid()]))
  return {
    map,
    nodes: board.nodes.filter((n) => all.has(n.id)).map((n) => remap(n, map)).map((n) => ({
      ...n, id: map.get(n.id)!, parentId: map.get(n.parentId ?? '') ?? n.parentId, selected: ids.has(n.id), dragging: false,
      data: keepFrom ? { ...n.data } : { ...n.data, from: undefined, fromColor: undefined },
    })),
    edges: board.edges.filter((e) => all.has(e.source) && all.has(e.target)).map((e) => ({ ...e, id: uid(), selected: false, source: map.get(e.source)!, target: map.get(e.target)! })),
  }
}

function readPins(v: unknown): Pin[] | undefined {
  if (!Array.isArray(v)) return undefined
  const pins = v.filter((p) => typeof p?.id === 'string' && typeof p.text === 'string' && p.text.trim()).slice(0, PINS).map((p): Pin => ({ id: p.id, kind: pinKinds.find((k) => k.id === p.kind)?.id ?? 'note', text: p.text.slice(0, p.amount === undefined ? PIN : 100), ...readFields(p) }))
  return pins.length ? pins : undefined
}

/** The newest kind of file this app can read. 2 has decisions, uses or costs that are added up. Raise it, here and in server/files.mjs, when an older app would lose something. */
export const FORMAT = 2
export const NEWER = 'This board was saved by a newer version of Architecture board. Update the app to open it. Nothing was changed.'
/** Reads a saved or imported board, and refuses anything that is not one. */
export function parseBoard(text: string): Full {
  const raw = JSON.parse(text)
  if (raw?.version > FORMAT) throw new Error(NEWER)
  if (!Array.isArray(raw?.nodes) || !Array.isArray(raw?.edges)) throw new Error('This file is not an architecture board.')
  const str = (v: unknown) => (typeof v === 'string' ? v : undefined)
  const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d)
  const ids = new Set<string>()
  let nodes: BNode[] = raw.nodes.map((n: any) => {
    if (typeof n?.id !== 'string' || ids.has(n.id) || !['part', 'area', 'project'].includes(n.type)) throw new Error('This file has a component that cannot be read.')
    ids.add(n.id)
    const d = n.data ?? {}
    const kind = n.type === 'part' ? kindOf(d.kind).id : n.type === 'area' ? (areas.some((a) => a.id === d.kind) ? d.kind : 'zone') : 'project'
    const hex = (v: unknown) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : undefined)
    const node = make(n.type, {
      after: Array.isArray(d.after) && d.after.length ? d.after.filter((a: any) => typeof a?.id === 'string').slice(0, 200).map((a: any) => ({ id: a.id, via: str(a.via) })) : undefined, kind, order: n.type === 'project' && Number.isFinite(d.order) ? d.order : undefined, label: str(d.label) ?? 'Untitled', detail: str(d.detail), notes: str(d.notes), pins: readPins(d.pins), from: str(d.from), fromColor: hex(d.fromColor),
      color: hex(d.color) ?? (n.type === 'project' ? colors[0] : undefined), status: statuses.find((s) => s.id === d.status)?.id, pattern: n.type === 'part' ? patternOf(d.pattern)?.id : undefined, tech: n.type === 'part' ? readTech(d.tech) : undefined, level: n.type === 'part' ? levels.find((l) => l.id === d.level)?.id : undefined, stages: n.type === 'part' && d.stages !== undefined ? readStages(d.stages) : undefined,
    }, { x: num(n.position?.x, 0), y: num(n.position?.y, 0) }, { id: n.id, parentId: str(n.parentId) })
    if (n.type !== 'part') { node.width = num(n.width, node.width!); node.height = num(n.height, node.height!) }
    return node
  })
  nodes = nodes.map((n) => (n.parentId && !nodes.some((m) => m.id === n.parentId && isBox(m)) ? { ...n, parentId: undefined } : n))
  const order = sorted(nodes)
  if (order.length !== nodes.length) throw new Error('This file has components nested inside each other in a loop.')
  // The same every time, so windows with the same board call a connection the same.
  const count = new Map<string, number>(), edgeId = (e: any) => { const k = `${e.source}>${e.target}`, n = (count.get(k) ?? 0) + 1; count.set(k, n); return n > 1 ? `${k}#${n}` : k }
  const edges: BEdge[] = raw.edges.filter((e: any) => ids.has(e?.source) && ids.has(e?.target)).map((e: any) => ({
    id: edgeId(e), type: 'link', source: e.source, target: e.target, zIndex: 5, data: { label: str(e.data?.label), dashed: !!e.data?.dashed },
  }))
  return { ...fromNotes(order, readDecisions(raw.decisions)), edges, uses: readUses(raw.uses) }
}
const more = (b: Full) => b.decisions.length > 0 || Object.keys(b.uses).length > 0 || b.nodes.some((n) => n.data.tech?.length || n.data.pins?.some((p) => p.amount !== undefined || p.out))
export const boardText = ({ nodes, edges, decisions, uses }: Full) => JSON.stringify({
  app: 'architecture-board', version: more({ nodes, edges, decisions, uses }) ? 2 : 1,
  nodes: nodes.map((n) => ({ id: n.id, type: n.type, parentId: n.parentId, position: n.position, width: n.width, height: n.height, data: n.data })),
  edges: edges.map((e) => ({ source: e.source, target: e.target, data: e.data })),
  ...(decisions.length ? { decisions } : {}), ...(Object.keys(uses).length ? { uses } : {}),
}, null, 1)
/** A board as a file to give away. In “content”, versions before decisions existed do not see a board and refuse it, instead of dropping them. */
export const fileText = (b: Full) => (more(b) ? JSON.stringify({ app: 'architecture-board', format: 2, content: JSON.parse(boardText(b)) }, null, 1) : boardText(b))
export function parseFile(text: string): Full {
  const raw = JSON.parse(text)
  if (raw?.format > FORMAT) throw new Error(NEWER)
  return parseBoard(JSON.stringify(raw?.content ?? raw?.board ?? raw))
}


/** Services is a list on top of the board, so the board underneath is then the Flow one. */
export const views = ['flow', 'services', 'boxes'] as const
export type View = (typeof views)[number]
const remembered = (k: string) => { try { return localStorage.getItem(k) } catch { return null } }
const keep = (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* fine */ } }
const savedView = (): View => { try { return views.find((v) => v === localStorage.getItem('view')) ?? 'flow' } catch { return 'flow' } }

type State = Full & {
  view: View
  setView(v: View): void
  /** This window shows only this project. The rest of the board is still there. */
  only?: string
  setOnly(id?: string): void
  /** Projects left out in this window, to keep the view clean. Remembered on this computer for each board, and not part of it. */
  hidden: string[]
  setHidden(ids: string[]): void
  /** Projects that were not chosen, and are looked at in this window for now */
  peek: string[]
  setPeek(ids: string[]): void
  /** Something being dragged here from another window */
  guest?: { x: number; y: number; what: string; where: string }
  setGuest(g?: State['guest']): void
  /** Puts back what a drag in Boxes moved, as if it never started */
  unmove(): void
  /** What is being pointed out: a pattern, or something components are built with. See spotted in tech.ts */
  spot?: string
  /** The component whose steps are shown, and the step being looked at */
  open?: string; step?: string
  /** The steps were opened from the Services list, so closing them goes back there */
  listed?: boolean
  setOpen(id?: string): void
  setStep(id?: string): void
  setSpot(id?: string): void
  /** Only the resources are shown, without tools, code and details */
  plain: boolean
  setPlain(on: boolean): void
  /** Flow shows the projects side by side instead of one below the other */
  across: boolean
  setAcross(on: boolean): void
  /** Puts a project before another one, or last */
  reorder(id: string, before?: string): void
  /** What dragging to another project takes: also what follows, and in the structure view also the tools inside */
  follow: boolean; tools: boolean
  setTake(t: { follow?: boolean; tools?: boolean }): void
  /** Being dragged to another project in the Flow view */
  held?: { ids: string[]; lead: string; x: number; y: number; /** The pointer is outside this window */ out?: boolean; to?: string; after?: string; /** A project being dragged to another place: beside which one */ slot?: { id: string; end: 'before' | 'after' } | null }
  setHeld(h?: State['held']): void
  carry(o: Carry): string[]
  /** Starts a new project from another one */
  begin(id: string, only: boolean, name?: string): string
  past: Full[]; future: Full[]; mode: 'move' | 'copy'; dropOn?: string; toast?: { text: string; undo?: boolean; n: number; place?: Place }; readOnly?: boolean; by: 'You' | 'Claude'
  onNodesChange: OnNodesChange<BNode>
  onEdgesChange: OnEdgesChange<BEdge>
  remember(): void
  undo(): void
  redo(): void
  setMode(m: 'move' | 'copy'): void
  setDropOn(id?: string): void
  say(text: string, undo?: boolean): void
  hush(): void
  select(ids: string[], edge?: string): void
  add(kind: string, at: XYPosition, isArea: boolean, data?: Partial<Data>): string
  addInto(boxId: string | undefined, kind: string, isArea: boolean, data?: Partial<Data>): string
  addProject(name?: string, color?: string): string
  /** Adds the ready-made architecture of a library as a new project */
  addLibrary(id: string, name?: string): string
  drop(ids: string[], copy: boolean): void
  send(ids: string[], boxId: string, copy: boolean): string[]
  patch(id: string, data: Partial<Data>): void
  /** Changes the short notes on something. While typing, it is all one undo step. */
  setPins(id: string, pins: Pin[], typing?: string): void
  /** Adds a decision, or changes the one with the same id. The date follows by itself. While typing, it is all one undo step. */
  setDecision(d: Decision, typing?: string): void
  removeDecision(id: string): void
  /** Why a component has the status it has now. Empty takes the reason away. */
  setWhy(id: string, why: string): void
  /** How many of something there are a month. Without a number it goes. */
  setUses(name: string, many?: number): void
  /** Puts what is in a project, or in all of them, neatly next to each other in Boxes */
  tidy(id?: string): void
  connect(source: string, target: string, data?: BEdge['data']): string | undefined
  patchEdge(id: string, data: Partial<NonNullable<BEdge['data']>>): void
  flip(id: string): void
  selectEdge(id: string): void
  /** Puts a project back to how it was in an older board */
  putBack(id: string, old: Board, o: PutBack): void
  /** `join` connects what was before a removed part to what came after it */
  remove(nodeIds: string[], edgeIds: string[], join?: boolean): void
  /** Puts `id` where `old` was: it takes over the connections, and `old` goes */
  takePlace(id: string, old: string): void
  duplicate(ids: string[]): void
  /** What to put on the clipboard for these. Cutting takes them off the board. */
  clip(ids: string[], cut?: boolean): { text: string; names: string[] } | undefined
  /** False when it is not something copied from a board */
  paste(text: string, o: { at?: XYPosition; to?: string; after?: string }): boolean
  nudge(ids: string[], dx: number, dy: number): void
  /** Shows a board that is already on disk. Nothing to undo. */
  show(b: Full): void
  /** Replaces the board as an edit that can be undone. */
  replace(b: Board & Partial<Full>, text: string): void
}

let lastPatch = ''
/** While a selection box is drawn: what was selected before it, which stays selected. */
export const lasso: { base?: Set<string> } = {}
export const useBoard = create<State>((set, get) => {
  const now = (): Full => full(get())
  const remember = () => { lastPatch = ''; set((s) => ({ past: [...s.past.slice(-79), full(s)], future: [] })) }
  /** One undo step per field being typed in, not per letter. */
  const rememberTyping = (key: string) => { if (lastPatch !== key) { remember(); lastPatch = key } }
  const only = (nodes: BNode[], ids: Set<string>) => nodes.map((n) => (!!n.selected === ids.has(n.id) ? n : { ...n, selected: ids.has(n.id) }))
  /** The box under a point. In a window with one project that is always something in it, never one that cannot be seen. */
  const spotBox = (nodes: BNode[], p: XYPosition, not?: Set<string>) => {
    const id = get().only, own = id && nodes.find((n) => n.id === id)
    if (!own) return boxAt(nodes, p, new Set([...withInside(nodes, hiddenOf(get())), ...(not ?? [])]))
    const inside = withInside(nodes, [own.id]), seen = new Set(nodes.filter((n) => !inside.has(n.id)).map((n) => n.id))
    return boxAt(nodes, p, new Set([...seen, ...(not ?? [])])) ?? own
  }
  return {
    peek: [], setPeek: (peek) => set({ peek }),
    hidden: [], setHidden: (hidden) => set({ hidden, open: undefined, step: undefined, spot: undefined }),
    only: askedProject(), setOnly: (id) => { if (get().only !== id) set({ only: id, open: undefined, step: undefined, spot: undefined }) }, setGuest: (guest) => set({ guest }),
    unmove: () => set((s) => (s.past.length ? { ...s.past.at(-1)!, past: s.past.slice(0, -1), dropOn: undefined } : s)),
    nodes: [], edges: [], decisions: [], uses: {}, past: [], future: [], mode: remembered('mode') === 'move' ? 'move' : 'copy', by: 'You', view: savedView(), plain: remembered('plain') === 'yes', follow: remembered('follow') === 'yes', tools: false,
    setPlain: (plain) => { keep('plain', plain ? 'yes' : 'no'); get().select([]); set({ plain, open: undefined, step: undefined, spot: undefined, listed: false }) },
    across: remembered('across') === 'yes',
    setAcross: (across) => { keep('across', across ? 'yes' : 'no'); set({ across }) },
    reorder: (id, before) => {
      const { nodes } = now(), was = inOrder(nodes).map((n) => n.id), next = was.filter((x) => x !== id), i = before ? next.indexOf(before) : next.length
      next.splice(i < 0 ? next.length : i, 0, id)
      if (next.join() === was.join()) return
      remember()
      set({ nodes: nodes.map((n) => (n.type === 'project' ? { ...n, data: { ...n.data, order: next.indexOf(n.id) } } : n)) })
    },
    setTake: (t) => { if (t.follow !== undefined) keep('follow', t.follow ? 'yes' : 'no'); set(t) },
    setHeld: (held) => set({ held }),
    setOpen: (open) => {
      const listed = get().listed || get().view === 'services'
      if (!open && get().open && get().listed) return get().setView('services')
      if (open && get().view !== 'flow') get().setView('flow')
      if (open && get().plain) get().setPlain(false)
      set({ open, step: undefined, spot: undefined, listed: !!open && listed })
    },
    setStep: (step) => set({ step }),
    setSpot: (spot) => { get().select([]); set({ spot }) },
    setView: (view) => { try { localStorage.setItem('view', view) } catch { /* fine */ } if (view === 'services') get().select([]); set({ view, dropOn: undefined, open: undefined, step: undefined, listed: false }) },
    // Only the Boxes view shows the saved places, so only there can dragging change them.
    onNodesChange: (c) => set((s) => {
      let next = c.applyTo(s.nodes)
      if (lasso.base) {
        // A selection box takes components, not the areas and projects it happens to touch.
        const base = lasso.base, parts = new Set((s.plain && s.view === 'flow' ? structure(s) : s).nodes.filter((n) => n.type === 'part').map((n) => n.id))
        next = next.map((n) => { const on = base.has(n.id) || (parts.has(n.id) && !!n.selected); return on === !!n.selected ? n : { ...n, selected: on } })
      }
      if (s.view === 'boxes') return { nodes: next }
      const was = new Map(s.nodes.map((n) => [n.id, n]))
      const nodes = next.map((n) => {
        const old = was.get(n.id); if (!old || old === n) return n
        const back = { ...n, position: old.position, dragging: old.dragging }
        return (Object.keys(back) as (keyof BNode)[]).every((k) => back[k] === old[k]) ? old : back
      })
      return nodes.length === s.nodes.length && nodes.every((n, i) => n === s.nodes[i]) ? s : { nodes }
    }),
    onEdgesChange: (c) => set((s) => { const edges = c.applyTo(s.edges); return { edges: lasso.base ? edges.map((e) => (e.selected ? { ...e, selected: false } : e)) : edges } }),
    remember,
    undo: () => { lastPatch = ''; set((s) => (s.past.length ? { ...s.past.at(-1)!, past: s.past.slice(0, -1), future: [now(), ...s.future], toast: undefined } : s)) },
    redo: () => { lastPatch = ''; set((s) => (s.future.length ? { ...s.future[0], future: s.future.slice(1), past: [...s.past, now()], toast: undefined } : s)) },
    setMode: (mode) => { keep('mode', mode); set({ mode }) },
    setDropOn: (dropOn) => { if (get().dropOn !== dropOn) set({ dropOn }) },
    say: (text, undo) => set({ toast: { text, undo, n: Date.now() } }),
    hush: () => set({ toast: undefined }),
    select: (ids, edge) => { const want = new Set(ids); set((s) => ({ nodes: only(s.nodes, want), edges: s.edges.map((e) => ({ ...e, selected: e.id === edge })) })) },
    add: (kind, at, isArea, data) => {
      remember()
      const { nodes, edges } = now()
      const name = isArea ? areas.find((a) => a.id === kind)!.name : kindOf(kind).name
      const n = make(isArea ? 'area' : 'part', { kind, label: name, ...data }, at)
      const s = size(n), p = { x: at.x - s.w / 2, y: at.y - (isArea ? 20 : s.h / 2) }
      const box = spotBox(nodes, at)
      const next = settle([...nodes, { ...n, position: p }], new Map([[n.id, p]]), box)
      set({ nodes: only(next, new Set([n.id])), edges: edges.map((e) => ({ ...e, selected: false })) })
      return n.id
    },
    addInto: (boxId, kind, isArea, data) => {
      const { nodes } = now(), box = nodes.find((n) => n.id === boxId)
      const w = isArea ? 400 : W, h = isArea ? 240 : H
      if (!box) {
        const right = Math.max(0, ...nodes.filter((n) => !n.parentId).map((n) => n.position.x + size(n).w + 60))
        return get().add(kind, { x: right + w / 2, y: isArea ? 20 : h / 2 }, isArea, data)
      }
      const spot = freeSpot(nodes, box, w, h), o = abs(nodes, box)
      remember()
      const n = make(isArea ? 'area' : 'part', { kind, label: isArea ? areas.find((a) => a.id === kind)!.name : kindOf(kind).name, ...data }, { x: 0, y: 0 })
      set({ nodes: only(settle([...nodes, n], new Map([[n.id, { x: spot.x + o.x, y: spot.y + o.y }]]), box), new Set([n.id])) })
      return n.id
    },
    addProject: (name = 'New project', color) => {
      remember()
      const { nodes } = now()
      const roots = nodes.filter((n) => n.type === 'project')
      const x = Math.max(0, ...roots.map((r) => r.position.x + size(r).w + 60))
      const used = new Set(roots.map((r) => r.data.color))
      const n = make('project', { kind: 'project', label: name, color: color ?? colors.find((c) => !used.has(c)) ?? colors[0] }, { x, y: 0 })
      set({ nodes: only([...nodes, n], new Set([n.id])) })
      return n.id
    },
    addLibrary: (id, name) => {
      const l = libraries.find((x) => x.id === id)!, done = paste(now(), { ...parseBoard(JSON.stringify(libraryBoard(l, name))), tops: [l.id] }, {})
      remember()
      set({ nodes: done.nodes, edges: done.edges, open: undefined, step: undefined, spot: undefined })
      get().say(`Added ${done.nodes.find((n) => n.id === done.ids[0])!.data.label}`, true)
      return done.ids[0]
    },
    drop: (ids, copy) => {
      // `remember` ran when the drag began, so the last past board holds where everything started.
      const { nodes, edges } = now(), before = get().past.at(-1)
      const moving = new Set(ids)
      const tops = nodes.filter((n) => moving.has(n.id) && n.type !== 'project' && !moving.has(n.parentId ?? ''))
      set({ dropOn: undefined })
      if (!tops.length || !before) return
      const inside = withInside(nodes, ids)
      const lead = tops[0], a = abs(nodes, lead), s = size(lead)
      const box = spotBox(nodes, { x: a.x + s.w / 2, y: a.y + (lead.type === 'area' ? 20 : s.h / 2) }, inside)
      const spots = new Map(tops.map((n) => [n.id, abs(nodes, n)]))
      const crossed = projectOf(nodes, lead.id)?.id !== projectOf(nodes, box?.id)?.id
      const what = tops.length === 1 ? lead.data.label : `${tops.length} components`
      const where = box ? projectOf(nodes, box.id)?.data.label ?? box.data.label : 'the open canvas'
      if (copy && crossed) {
        const c = clone(before, new Set(tops.map((n) => n.id)))
        const base = [...only(before.nodes, new Set()), ...c.nodes]
        const next = settle(base, new Map([...spots].map(([id, p]) => [c.map.get(id)!, p])), before.nodes.find((n) => n.id === box?.id))
        set({ nodes: next, edges: [...edges, ...c.edges] })
        get().say(`Copied ${what} to ${where}`, true)
      } else {
        set({ nodes: settle(nodes, spots, box) })
        if (crossed) get().say(`Moved ${what} to ${where}`, true)
      }
    },
    send: (ids, boxId, copy) => {
      remember()
      const board = now(), chosen = new Set(ids)
      let tops = board.nodes.filter((n) => chosen.has(n.id) && !withInside(board.nodes, [...chosen].filter((i) => i !== n.id)).has(n.id)).map((n) => n.id)
      let nodes = board.nodes, edges = board.edges
      if (copy) { const c = clone(board, new Set(tops)); nodes = [...only(nodes, new Set()), ...c.nodes]; edges = [...edges, ...c.edges]; tops = tops.map((t) => c.map.get(t)!) }
      const moving = new Set(tops)
      for (const id of tops) {
        const box = nodes.find((n) => n.id === boxId)!, n = nodes.find((m) => m.id === id)!
        const others = nodes.filter((m) => !moving.has(m.id)), s = size(n)
        const spot = freeSpot(others, box, s.w, s.h), o = abs(nodes, box)
        nodes = settle(nodes, new Map([[id, { x: spot.x + o.x, y: spot.y + o.y }]]), box)
        moving.delete(id)
      }
      const name = nodes.find((n) => n.id === boxId)!.data.label
      set({ nodes, edges })
      get().say(`${copy ? 'Copied' : 'Moved'} ${tops.length === 1 ? nodes.find((n) => n.id === tops[0])!.data.label : `${tops.length} components`} to ${name}`, true)
      return tops
    },
    carry: (o) => {
      const { nodes, edges } = now(), done = carry({ nodes, edges }, o), name = (id: string) => done.nodes.find((n) => n.id === id)!.data.label
      if (!done.ids.length) { get().say('There is nothing to take there.'); return [] }
      remember()
      const added = done.nodes.filter((n) => n.type === 'part' && !nodes.some((m) => m.id === n.id)).length, n = o.copy ? added : done.nodes.filter((m) => m.type === 'part' && projectOf(done.nodes, m.id)?.id !== projectOf(nodes, m.id)?.id).length
      set({ nodes: done.nodes, edges: done.edges })
      get().say(`${o.copy ? 'Copied' : 'Moved'} ${n > 1 ? `${n} components` : name(done.ids[0])} to ${projectOf(done.nodes, o.to)!.data.label}${o.after ? `, after ${name(o.after)}` : ''}${done.reused ? `. ${done.reused} ${done.reused === 1 ? 'was' : 'were'} already there` : ''}${!o.copy && done.left > done.reused ? '. What others still use was copied' : ''}`, true)
      return done.ids
    },
    begin: (id, plain, name) => {
      const board = now(), old = board.nodes.find((n) => n.id === id)!, roots = board.nodes.filter((n) => n.type === 'project'), used = new Set(roots.map((r) => r.data.color)), free = (l: string) => { let out = l; for (let i = 2; roots.some((r) => r.data.label === out); i++) out = `${l} ${i}`; return out }
      const label = name ?? free(`New ${old.data.label}`), x = Math.max(0, ...roots.map((r) => r.position.x + size(r).w + 60)), color = colors.find((c) => !used.has(c)) ?? colors[0]
      remember()
      let made: string, nodes: BNode[], edges = board.edges
      if (plain) {
        const p = make('project', { kind: 'project', label, color }, { x, y: 0 }); made = p.id
        const all = structure(board).nodes.filter((n) => n.type === 'part' && projectOf(board.nodes, n.id)?.id === id).map((n) => n.id)
        const done = carry({ nodes: [...board.nodes, p], edges }, { ids: all, to: p.id, copy: true, plain: 'only' })
        nodes = done.nodes; edges = done.edges
      } else {
        const c = clone(board, new Set([id])); made = c.map.get(id)!
        nodes = [...board.nodes, ...c.nodes.map((n) => (n.id === made ? { ...n, position: { x, y: 0 }, data: { ...n.data, order: undefined, label, color } } : n))]; edges = [...edges, ...c.edges]
      }
      const inside = withInside(nodes, [made])
      set({ nodes: only(sorted(nodes.map((n) => (inside.has(n.id) && n.data.from ? { ...n, data: { ...n.data, from: undefined, fromColor: undefined } } : n))), new Set([made])), edges })
      get().say(`Started ${label} from ${old.data.label}`, true)
      return made
    },
    patch: (id, data) => { if ('tech' in data) remember(); else rememberTyping(id + Object.keys(data)); set((s) => { const nodes = s.nodes.map((n) => (n.id === id ? { ...n, data: { ...n.data, ...data } } : n)); return 'status' in data || 'label' in data ? { nodes, decisions: follow(s.decisions, s.nodes, nodes) } : { nodes } }) },
    setDecision: (d, typing) => {
      if (typing) rememberTyping(`decision ${d.id} ${typing}`); else remember()
      set((s) => { const was = s.decisions.find((x) => x.id === d.id), next = settled(was, named([d], s.nodes)[0]); return { decisions: was ? s.decisions.map((x) => (x === was ? next : x)) : [...s.decisions, next] } })
    },
    removeDecision: (id) => { const d = get().decisions.find((x) => x.id === id); if (!d) return; remember(); set((s) => ({ decisions: s.decisions.filter((x) => x !== d) })); if (!isEmpty(d)) get().say('Removed the decision', true) },
    setWhy: (id, why) => { const n = get().nodes.find((m) => m.id === id); if (!n) return; rememberTyping(`why ${id} ${n.data.status}`); set((s) => ({ decisions: withWhy(s.decisions, n, why, uid()) })) },
    setUses: (name, many) => { rememberTyping(`uses ${name}`); set((s) => { const { [name]: _, ...uses } = s.uses; return { uses: many === undefined ? uses : { ...uses, [name]: many } } }) },
    setPins: (id, pins, typing) => { if (typing) rememberTyping(`pin ${id} ${typing}`); else remember(); set((s) => ({ nodes: s.nodes.map((n) => (n.id === id ? { ...n, data: { ...n.data, pins: pins.length ? pins : undefined } } : n)) })) },
    tidy: (id) => { remember(); set((s) => ({ nodes: tidy(s.nodes, id) })); get().say(id ? `${get().nodes.find((n) => n.id === id)!.data.label} is tidied up` : 'The boxes are tidied up', true) },
    connect: (source, target, data = {}) => {
      if (source === target || get().edges.some((e) => e.source === source && e.target === target)) return undefined
      remember()
      const id = uid()
      // A real connection says better where the target belongs than what it once came after.
      set((s) => ({ nodes: only(s.nodes, new Set()).map((n) => (n.id === target && n.data.after ? { ...n, data: { ...n.data, after: undefined } } : n)), edges: [...s.edges.map((e) => ({ ...e, selected: false })), { id, type: 'link', source, target, zIndex: 5, data, selected: true }] }))
      return id
    },
    patchEdge: (id, data) => { rememberTyping(id + Object.keys(data)); set((s) => ({ edges: s.edges.map((e) => (e.id === id ? { ...e, data: { ...e.data, ...data } } : e)) })) },
    flip: (id) => { remember(); set((s) => ({ edges: s.edges.map((e) => (e.id === id ? { ...e, source: e.target, target: e.source } : e)) })) },
    putBack: (id, old, o) => {
      const next = putBack(now(), old, id, o)
      remember()
      set((s) => ({ nodes: next.nodes, edges: next.edges, decisions: follow(s.decisions, s.nodes, next.nodes), open: undefined, step: undefined, spot: undefined }))
      const name = next.nodes.find((n) => n.id === id)!.data.label, one = o.only?.length === 1 ? next.nodes.find((n) => n.id === o.only![0])?.data.label : undefined
      get().say(o.only ? `${one ?? `${o.only.length} components`} ${one ? 'is' : 'are'} back in ${name}${o.copies ? `, and ${one ? 'a copy stays' : 'copies stay'} where ${one ? 'it was' : 'they were'}` : ''}` : `${name} is back to how it was${o.scope === 'missing' ? ', with your later changes' : ''}`, true)
    },
    selectEdge: (id) => set((s) => ({ nodes: only(s.nodes, new Set()), edges: s.edges.map((e) => (!!e.selected === (e.id === id) ? e : { ...e, selected: e.id === id })) })),
    takePlace: (id, old) => {
      const board = now(), name = (x: string) => board.nodes.find((n) => n.id === x)!.data.label
      remember()
      const next = takeOver(board, id, old)
      set({ ...next, nodes: only(next.nodes, new Set([id])), decisions: follow(board.decisions, board.nodes, next.nodes) })
      get().say(`${name(id)} took the place of ${name(old)}`, true)
      set((s) => ({ toast: { ...s.toast!, place: { from: { id: old, name: name(old) }, to: id, past: s.past.at(-1)! } } }))
    },
    remove: (nodeIds, edgeIds, join) => {
      if (!nodeIds.length && !edgeIds.length) return
      remember()
      const { nodes } = now(), gone = withInside(nodes, nodeIds), pairs = join && nodeIds.length === 1 ? joins(now(), nodeIds[0]) : [], next = keepOrder(now(), gone, new Set(edgeIds))
      set({ ...joined(next, pairs), decisions: follow(get().decisions, nodes, next.nodes) })
      const lead = nodes.find((n) => n.id === nodeIds[0]), extra = gone.size - nodeIds.length
      get().say(!lead ? (edgeIds.length > 1 ? `Removed ${edgeIds.length} connections` : 'Removed the connection') : nodeIds.length > 1 ? `Removed ${gone.size} components` : `Removed ${lead.data.label}${extra ? ` and the ${extra} inside it` : ''}`, true)
    },
    duplicate: (ids) => {
      const board = now(), chosen = board.nodes.filter((n) => ids.includes(n.id) && n.type !== 'project')
      if (!chosen.length) return
      remember()
      const c = clone(board, new Set(chosen.map((n) => n.id)))
      const heads = new Set(c.nodes.filter((n) => n.selected).map((n) => n.id))
      let nodes = [...only(board.nodes, new Set()), ...c.nodes.map((n) => (heads.has(n.id) ? { ...n, position: { x: n.position.x + 28, y: n.position.y + 28 } } : n))]
      for (const p of new Set(chosen.map((n) => n.parentId))) nodes = grow(nodes, p)
      set({ nodes: sorted(nodes), edges: [...board.edges, ...c.edges] })
    },
    clip: (ids, cut) => {
      const s = get(), done = clipOf(now(), ids, s.plain && s.view === 'flow' ? (s.tools || cut ? 'tools' : 'only') : undefined)
      if (!done) return undefined
      const what = done.names.length === 1 ? done.names[0] : `${done.names.length} components`
      if (cut) get().remove(done.ids, [])
      get().say(`${cut ? 'Cut' : 'Copied'} ${what}. Ctrl+V pastes it`, cut)
      return done
    },
    paste: (text, o) => {
      const clip = readClip(text)
      if (!clip) return false
      const done = paste(now(), clip, o), n = done.ids.length
      remember()
      // Dropped on a component: what was brought comes after it.
      const first = o.after && done.nodes.some((m) => m.id === o.after) ? done.ids.find((id) => !done.edges.some((e) => e.target === id)) : undefined
      set({ nodes: done.nodes, edges: first ? [...done.edges, { id: uid(), type: 'link', source: o.after!, target: first, zIndex: 5, data: {} }] : done.edges, decisions: done.decisions, uses: done.uses, open: undefined, step: undefined, spot: undefined })
      get().say(`Pasted ${n === 1 ? done.nodes.find((m) => m.id === done.ids[0])!.data.label : `${n} components`}${done.where ? ` into ${done.where}` : ''}`, true)
      return true
    },
    nudge: (ids, dx, dy) => {
      const { nodes } = now(), chosen = new Set(ids), tops = nodes.filter((n) => chosen.has(n.id) && !withInside(nodes, [...chosen].filter((i) => i !== n.id)).has(n.id))
      if (!tops.length) return
      rememberTyping(`nudge ${ids}`)
      const moving = new Set(tops.map((n) => n.id)), box = (n: BNode) => nodes.find((m) => m.id === n.parentId)
      // All of them stop when one reaches the edge, so they keep their arrangement.
      for (const n of tops) { const b = box(n); if (b) { dx = Math.max(dx, Math.min(0, 12 - n.position.x)); dy = Math.max(dy, Math.min(0, top(b) - n.position.y)) } }
      let next = nodes.map((n) => (moving.has(n.id) ? { ...n, position: { x: n.position.x + dx, y: n.position.y + dy } } : n))
      for (const p of new Set(tops.map((n) => n.parentId))) next = grow(next, p)
      set({ nodes: next })
    },
    show: (b) => { lastPatch = ''; set({ ...b, peek: get().peek.length ? [] : get().peek, past: [], future: [], toast: undefined, spot: undefined, open: undefined, step: undefined, held: undefined }) },
    replace: (b, text) => { remember(); set({ ...b }); get().say(text, true) },
  }
})

