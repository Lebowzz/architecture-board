// Several windows at once. Windows that show the same board stay the same while you work, undo included, and
// components can be dragged from one window to another. Windows talk to each other directly; nothing goes to the server.
import { hooks, useDisk, windowId } from './disk'
import { graph, opened, shown, within } from './flow'
import { practising } from './practice/boundary'
import { boardText, boxAt, full, make, parseBoard, projectOf, sameFull, sorted, useBoard, type BEdge, type BNode, type Full } from './store'
import type { Decision } from './decisions'

const line = practising || typeof BroadcastChannel === 'undefined' ? undefined : new BroadcastChannel('architecture-board')
const post = (m: Message) => line?.postMessage(m)

// ---- The same board in several windows
type Step = 'push' | 'undo' | 'redo' | 'forget'
type Change = { nodes: Pick<BNode, 'id' | 'type' | 'parentId' | 'position' | 'width' | 'height' | 'data'>[]; gone: string[]; edges: Pick<BEdge, 'id' | 'source' | 'target' | 'data'>[]; cut: string[]
  /** Decisions that are new or changed, and the ids of those that went. A use that went is null. */
  said: Decision[]; unsaid: string[]; uses: Record<string, number | null> }
/** Where something dragged from another window would land. */
type Landing = { board: string; to?: string; after?: string }
type Message =
  | { t: 'change'; from: string; name: string; n: number; step?: Step; change?: Change }
  | { t: 'saved'; from: string; name: string; n: number; base: number; rev: number; sign: string }
  | { t: 'drag'; from: string; name: string; n: number; x: number; y: number; home?: string; what: string }
  | { t: 'over'; from: string; for: string; n: number; inside: boolean; focus: number; land?: Landing }
  | { t: 'end'; from: string }
  | { t: 'landed'; from: string; for: string; ids: string[]; text: string }
  | { t: 'give'; from: string; for: string; n: number; clip: string; to: string; after?: string }
  | { t: 'taken'; from: string; for: string; n: number; ok: boolean }

const key = (e: Pick<BEdge, 'source' | 'target'>) => `${e.source}>${e.target}`
const sameNode = (a: BNode, b: BNode) => a === b || (a.parentId === b.parentId && a.width === b.width && a.height === b.height && (a.position === b.position || (a.position.x === b.position.x && a.position.y === b.position.y)) && (a.data === b.data || JSON.stringify(a.data) === JSON.stringify(b.data)))
const sameEdge = (a: BEdge, b: BEdge) => a === b || a.data === b.data || JSON.stringify(a.data ?? {}) === JSON.stringify(b.data ?? {})

function difference(old: Full, now: Full): Change | undefined {
  const was = new Map(old.nodes.map((n) => [n.id, n])), is = new Set(now.nodes.map((n) => n.id)), had = new Map(old.edges.map((e) => [key(e), e])), has = new Set(now.edges.map(key))
  const c: Change = {
    nodes: now.nodes.filter((n) => { const o = was.get(n.id); return !o || !sameNode(o, n) }).map(({ id, type, parentId, position, width, height, data }) => ({ id, type, parentId, position, width, height, data })),
    gone: old.nodes.filter((n) => !is.has(n.id)).map((n) => n.id),
    edges: now.edges.filter((e) => { const o = had.get(key(e)); return !o || !sameEdge(o, e) }).map(({ id, source, target, data }) => ({ id, source, target, data })),
    cut: old.edges.filter((e) => !has.has(key(e))).map(key),
    said: [], unsaid: [], uses: {},
  }
  if (old.decisions !== now.decisions) {
    const had = new Map(old.decisions.map((d) => [d.id, d])), is = new Set(now.decisions.map((d) => d.id))
    c.said = now.decisions.filter((d) => had.get(d.id) !== d && JSON.stringify(had.get(d.id)) !== JSON.stringify(d)); c.unsaid = old.decisions.filter((d) => !is.has(d.id)).map((d) => d.id)
  }
  if (old.uses !== now.uses) for (const k of new Set([...Object.keys(old.uses), ...Object.keys(now.uses)])) if (old.uses[k] !== now.uses[k]) c.uses[k] = now.uses[k] ?? null
  return c.nodes.length || c.gone.length || c.edges.length || c.cut.length || c.said.length || c.unsaid.length || Object.keys(c.uses).length ? c : undefined
}
/** Only what changed is replaced, so two windows that change different things at the same moment both keep their work. */
function apply(b: Full, c: Change): Full {
  const next = new Map(c.nodes.map((n) => [n.id, n])), gone = new Set(c.gone), cut = new Set(c.cut), lines = new Map(c.edges.map((e) => [key(e), e]))
  let nodes = b.nodes.filter((n) => !gone.has(n.id)).map((n): BNode => { const x = next.get(n.id); if (!x) return n; next.delete(n.id); return { ...n, parentId: x.parentId, position: x.position, width: x.width, height: x.height, data: x.data } })
  nodes = [...nodes, ...[...next.values()].map((n) => make(n.type as 'part', n.data, n.position, { id: n.id, parentId: n.parentId, width: n.width, height: n.height }))]
  const ids = new Set(nodes.map((n) => n.id))
  nodes = sorted(nodes.map((n) => (n.parentId && !ids.has(n.parentId) ? { ...n, parentId: undefined } : n)))
  const edges = b.edges.filter((e) => !cut.has(key(e))).map((e) => { const x = lines.get(key(e)); if (!x) return e; lines.delete(key(e)); return { ...e, data: x.data } })
  const said = new Map(c.said.map((d) => [d.id, d])), unsaid = new Set(c.unsaid), had = new Set(b.decisions.map((d) => d.id))
  const decisions = said.size || unsaid.size ? [...b.decisions.filter((d) => !unsaid.has(d.id)).map((d) => said.get(d.id) ?? d), ...c.said.filter((d) => !had.has(d.id))] : b.decisions
  const uses = Object.keys(c.uses).length ? Object.fromEntries(Object.entries({ ...b.uses, ...c.uses }).filter((x): x is [string, number] => x[1] !== null)) : b.uses
  return { decisions, uses, nodes, edges: [...edges, ...[...lines.values()].map((e): BEdge => ({ ...e, type: 'link', zIndex: 5 }))].filter((e) => ids.has(e.source) && ids.has(e.target)) }
}
/** The same for two windows that show the same board, however they got it. */
function signature(b: Full) {
  const tidy = (v: unknown): unknown => (Array.isArray(v) ? v.map(tidy) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined && x !== '' && x !== false && !(Array.isArray(x) && !x.length)).sort(([a], [c]) => (a < c ? -1 : 1)).map(([k, x]) => [k, tidy(x)])) : v)
  const { nodes, edges, decisions, uses } = parseBoard(boardText(b)), by = (a: string, c: string) => (a < c ? -1 : 1)
  const text = JSON.stringify([nodes.map(({ id, type, parentId, position, width, height, data }) => tidy({ id, type, parentId, position, width, height, data })).sort((a: any, c: any) => by(a.id, c.id)), edges.map((e) => JSON.stringify([key(e), tidy(e.data ?? {})])).sort(by), decisions.map(tidy).sort((a: any, c: any) => by(a.id, c.id)), tidy(uses)])
  let h = 5381, g = 52711
  for (let i = 0; i < text.length; i++) { const x = text.charCodeAt(i); h = (Math.imul(h, 33) ^ x) | 0; g = (Math.imul(g, 31) + x) | 0 }
  return `${text.length}.${h}.${g}`
}

/** What the other windows know, and how many changes they were told. */
let told: Full | undefined, count = 0
const heard = new Map<string, number>()
const nameNow = () => useDisk.getState().name
const mine = (name: string) => name.toLowerCase() === nameNow()?.toLowerCase()

hooks.shown = (b) => { told = b }
hooks.changed = (s, p) => {
  const name = nameNow()
  if (!line || !name) return
  told ??= full(p)
  const step: Step | undefined = s.past === p.past && s.future === p.future ? undefined
    : s.future.length > p.future.length ? 'undo' : s.past.length < p.past.length ? 'forget' : s.future.length < p.future.length && s.future.length ? 'redo'
    : s.past.length && sameFull(s.past.at(-1)!, p) && p.future.length === 1 && sameFull(p.future[0], s) ? 'redo' : 'push'
  // Something being dragged in Boxes is told when it is let go.
  const moving = s.nodes.some((n) => n.dragging), change = moving || sameFull(s, told) ? undefined : difference(told, s)
  if (!moving) told = full(s)
  if (step || change) post({ t: 'change', from: windowId, name, n: ++count, step, change })
  if (change && within(s) !== s && (step === 'undo' || step === 'redo')) {
    // The history is shared, so say it when what changed cannot be seen here.
    const ids = [...change.nodes.map((n) => n.id), ...change.gone, ...[...change.edges.map(key), ...change.cut].flatMap((k) => k.split('>')), ...change.said.flatMap((d) => d.on ?? []), ...change.unsaid.flatMap((id) => p.decisions.find((d) => d.id === id)?.on ?? [])], at = ids.map((id) => projectOf(s.nodes, id) ?? projectOf(p.nodes, id))
    const other = at.find(Boolean), seen = within(s).nodes
    if (other && !at.some((x) => seen.some((n) => n.id === x?.id))) queueMicrotask(() => useBoard.getState().say(`${step === 'undo' ? 'Undid' : 'Redid'} a change in ${other.data.label}`))
  }
}
hooks.saved = (base, rev, b) => { if (line) post({ t: 'saved', from: windowId, name: nameNow()!, n: count, base, rev, sign: signature(b) }) }

function take(m: Extract<Message, { t: 'change' }>) {
  const D = useDisk.getState()
  heard.set(m.from, m.n)
  // An older version is on screen. The board is read again when that closes.
  if (D.looking) return
  const s = useBoard.getState(), now = full(s), next = m.change ? apply(now, m.change) : now
  const past = m.step === 'push' ? [...s.past.slice(-79), now] : m.step === 'undo' || m.step === 'forget' ? s.past.slice(0, -1) : m.step === 'redo' ? [...s.past, now] : s.past
  const future = m.step === 'push' ? [] : m.step === 'undo' ? [now, ...s.future] : m.step === 'redo' ? s.future.slice(1) : s.future
  const open = s.open && next.nodes.some((n) => n.id === s.open) ? s.open : undefined
  hooks.quietly(() => useBoard.setState({ ...next, past, future, open }))
  // What is not told yet from here stays to be told.
  if (told) told = m.change ? apply(told, m.change) : told
}
function wasSaved(m: Extract<Message, { t: 'saved' }>) {
  const D = useDisk.getState()
  if (D.looking || m.rev <= D.rev) return
  // The same as what is on disk now, or it will be once this window has saved too.
  if (m.base === D.rev && (hooks.busy() || (heard.get(m.from) ?? 0) > m.n || signature(useBoard.getState()) === m.sign)) useDisk.setState({ rev: m.rev })
  else if (!hooks.busy()) void D.open(D.name!).catch(() => {})
}

// ---- Dragging to another window
let focused = document.hasFocus() ? Date.now() : 0
addEventListener('focus', () => { focused = Date.now() })
addEventListener('pointerdown', () => { focused = Date.now() }, true)

/** From places on the computer's screen to places in this page. How thick the window's edge is, is learned from the pointer. */
let edge: { x: number; y: number } | undefined
const zoomSteps = [0.25, 0.33, 0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5]
function frameOf() {
  const w = window.parent !== window && !practising ? window.parent : window, r = w !== window ? window.frameElement?.getBoundingClientRect() : undefined
  const z = zoomSteps.reduce((a, b) => (Math.abs(b - w.outerWidth / w.innerWidth) < Math.abs(a - w.outerWidth / w.innerWidth) ? b : a))
  return { w, z, x: (r?.x ?? 0) * z, y: (r?.y ?? 0) * z }
}
addEventListener('pointermove', (e) => { if (e.isTrusted && !e.buttons) { const f = frameOf(); edge = { x: e.screenX - e.clientX * f.z - f.x - f.w.screenX, y: e.screenY - e.clientY * f.z - f.y - f.w.screenY } } }, { passive: true })
function toPage(x: number, y: number) {
  const f = frameOf(), side = Math.max(0, (f.w.outerWidth - f.w.innerWidth * f.z) / 2), e = edge ?? { x: side, y: Math.max(0, f.w.outerHeight - f.w.innerHeight * f.z - side) }
  return { x: (x - f.w.screenX - e.x - f.x) / f.z, y: (y - f.w.screenY - e.y - f.y) / f.z }
}
export const outside = (p: { clientX: number; clientY: number }) => p.clientX < 0 || p.clientY < 0 || p.clientX >= innerWidth || p.clientY >= innerHeight

/** The project, area or component at a point of this page, for something that comes from another window. */
function landing(x: number, y: number, m: { name: string; home?: string }): Landing | undefined {
  const S = useBoard.getState(), board = nameNow(), stage = document.elementFromPoint(x, y)?.closest('.stage')
  if (!board || !stage || S.readOnly || opened(S) || document.querySelector('dialog[open], .practice-frame')) return undefined
  const here = mine(m.name), projects = graph(S).nodes.filter((n) => n.type === 'project'), only = projects.length === 1 ? projects[0].id : undefined
  const pid = (id?: string) => projectOf(S.nodes, id)?.id, not = (id?: string) => here && pid(id) === m.home
  let to: string | undefined, after: string | undefined
  if (S.view === 'services') to = document.elementFromPoint(x, y)?.closest('.placeof')?.querySelector('[data-project]')?.getAttribute('data-project') ?? only
  else {
    const all = shown().nodes, p = hooks.toBoard(x, y)
    if (S.view === 'flow') {
      after = document.elementsFromPoint(x, y).map((e) => e.closest('.react-flow__node')?.getAttribute('data-id')).find((id) => id && S.nodes.find((n) => n.id === id)?.type === 'part' && !not(id)) ?? undefined
      to = after ? pid(after) : undefined
    }
    to ??= boxAt(S.view === 'flow' ? all.filter((n) => n.type === 'project') : all, p)?.id ?? only
  }
  return { board, ...(to && !not(to) ? { to, after } : {}) }
}

let asks = 0, answers = new Map<string, Extract<Message, { t: 'over' }>>(), away = false
/** Tells the other windows where the pointer is with something from here. */
export function reach(p: { screenX: number; screenY: number }, home: string | undefined, what: string) {
  const name = nameNow()
  if (!line || !name) return
  away = true
  post({ t: 'drag', from: windowId, name, n: ++asks, x: p.screenX, y: p.screenY, home, what })
}
/** The drag ended, or came back to this window. */
export function comeBack() { if (away) post({ t: 'end', from: windowId }); away = false }
/** The window in front at the last place, and where in it something would land. */
export async function landed(): Promise<(Landing & { window: string }) | undefined> {
  if (!line) return undefined
  const n = asks
  await new Promise((r) => setTimeout(r, 120))
  const top = [...answers.values()].filter((a) => a.n === n && a.inside).sort((a, b) => b.focus - a.focus)[0]
  return top?.land && { ...top.land, window: top.from }
}
export const announce = (window: string, ids: string[], text: string) => post({ t: 'landed', from: windowId, for: window, ids, text })
const waiting = new Map<number, (ok: boolean) => void>()
/** Hands a copy to a window with another board. True once it is there. */
export function hand(window: string, clip: string, to: string, after?: string) {
  const n = ++asks
  return new Promise<boolean>((done) => { waiting.set(n, done); setTimeout(() => { waiting.delete(n); done(false) }, 4000); post({ t: 'give', from: windowId, for: window, n, clip, to, after }) })
}
const clear = () => { const S = useBoard.getState(); if (S.guest) { S.setDropOn(undefined); S.setGuest() } }
addEventListener('pagehide', comeBack)
useBoard.subscribe((s, p) => { if (p.held && !s.held && !hooks.dropping) comeBack() })

line?.addEventListener('message', ({ data: m }: MessageEvent<Message>) => {
  if ('for' in m && m.for !== windowId) return
  const S = useBoard.getState()
  if (m.t === 'change') { if (mine(m.name)) take(m) }
  else if (m.t === 'saved') { if (mine(m.name)) wasSaved(m) }
  else if (m.t === 'drag') {
    // The page around boards that are side by side has no board itself.
    if (!nameNow()) return
    const { x, y } = toPage(m.x, m.y), inside = !document.hidden && x >= 0 && y >= 0 && x < innerWidth && y < innerHeight, land = inside ? landing(x, y, m) : undefined
    if (land) {
      const label = (id?: string) => S.nodes.find((n) => n.id === id)?.data.label
      S.setGuest({ x, y, what: m.what, where: land.to ? `To ${label(land.to)}${land.after ? `, after ${label(land.after)}` : ''}` : 'Drop it on another project, or on a component there' }); S.setDropOn(land.to)
    } else clear()
    post({ t: 'over', from: windowId, for: m.from, n: m.n, inside, focus: focused, land })
  }
  else if (m.t === 'over') answers.set(m.from, m)
  else if (m.t === 'end') clear()
  else if (m.t === 'landed') { S.select(m.ids.filter((id) => S.nodes.some((n) => n.id === id))); S.say(m.text, true) }
  else if (m.t === 'give') {
    const ok = !S.readOnly && S.nodes.some((n) => n.id === m.to) && S.paste(m.clip, { to: m.to, after: m.after })
    post({ t: 'taken', from: windowId, for: m.from, n: m.n, ok })
  }
  else if (m.t === 'taken') { waiting.get(m.n)?.(m.ok); waiting.delete(m.n) }
})
