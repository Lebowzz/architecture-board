// Lets Claude work on the board through the local server, with a cursor the person can follow.
import { libraries } from './libraries'
import { create } from 'zustand'
import type { ReactFlowInstance } from '@xyflow/react'
import { H, Shape, W, areas, categories, kindOf, kinds } from './kinds'
import { inOrder, abs, boxAt, freeSpot, isBox, levels, projectOf, size, statuses, useBoard, withInside, type BEdge, type BNode, type Data, type Pin, PIN, PINS, pinKinds, uid, views } from './store'
import { ANSWER, CHOICES, QUESTION, REASON, asks, bare, fromNotes, isDecided, isDue, isEmpty, isOpen, whyOf, type Choice, type Decision } from './decisions'
import { aboutOf } from './deciding'
import { closeCompare, openCompare, useCompare } from './compare'
import { hiddenOf, markName, markedBy, marksOf, setAside } from './options'
import { keepPlace, lookedBack } from './lookback'
import { build, type Plan } from './build'
import { costOf, many } from './costs'
import { claudeCost, notesOut as pinsOut } from './costargs'
import { projectNow, totalOut } from './costview'
import { patternOf, patterns } from './patterns'
import { knownTech, readTech, splitVersion, TECH, techKinds, TECHS, VERSION, type Tech } from './tech'
import { levelOf, shown, within } from './flow'
import { readStages } from './steps'
import { useDisk, windowId } from './disk'
import { example } from './example'
import { picture } from './picture'
import { meet } from './updates'
import { choices } from './putbackdialog'
import { practising } from './practice/boundary'

export const stage: { flow?: ReactFlowInstance<BNode, BEdge> } = {}
type Cursor = { on: boolean; x: number; y: number; name: string; doing: string; says?: string; press: boolean; carry?: string; stopped: boolean }
export const useCursor = create<Cursor>(() => ({ on: false, x: innerWidth / 2, y: innerHeight / 2, name: 'Claude', doing: '', press: false, stopped: false }))

/** In a window nobody can see, browsers slow timers down a lot, and there is nothing to watch, so it goes on quickly. */
const wait = (ms: number) => new Promise<void>((r) => {
  if (!document.hidden) { setTimeout(r, ms); return }
  const end = performance.now() + Math.min(ms, 80), c = new MessageChannel()
  c.port1.onmessage = () => { if (performance.now() < end) c.port2.postMessage(0); else { c.port1.close(); r() } }
  c.port2.postMessage(0)
})
class Refuse extends Error { constructor(message: string, public code = 'bad_args') { super(message) } }
/** The board the command at hand is for. */
let meant: string | undefined
const elsewhere = () => meant !== undefined && useDisk.getState().name?.toLowerCase() !== meant.toLowerCase()
const check = () => { if (elsewhere()) throw new Refuse(`The person opened another board in this window, so this stopped. Read “${meant}” again before going on.`, 'failed'); if (useCursor.getState().stopped) throw new Refuse('The person pressed Stop in the app. Ask them before going on; they can press Resume.', 'failed') }

async function glide(x: number, y: number) {
  check()
  const c = useCursor.getState(), far = Math.hypot(x - c.x, y - c.y)
  useCursor.setState({ x, y })
  await wait(Math.min(620, 180 + far * 0.6))
  check()
}
async function press() { useCursor.setState({ press: true }); await wait(130); useCursor.setState({ press: false }) }
const center = (r: DOMRect) => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 })
async function toElement(el: Element | null | undefined, click = true) {
  if (!el) return
  el.scrollIntoView({ block: 'nearest' })
  const p = center(el.getBoundingClientRect())
  await glide(p.x, p.y)
  if (click) await press()
}
const nodesNow = () => useBoard.getState().nodes
/** Where something is on screen. The Flow view has no areas, so there an area stands for its project. */
const rect = (id: string) => { const all = shown().nodes, n = all.find((m) => m.id === id) ?? all.find((m) => m.id === projectOf(nodesNow(), id)?.id) ?? all[0]; return { ...abs(all, n), ...size(n) } }
const inFlow = () => useBoard.getState().view !== 'boxes'
type R = { x: number; y: number; w: number; h: number }
/** Moves the view only when something is off screen or too small to follow. */
async function show(rs: R[], always = false) {
  const flow = stage.flow, pane = document.querySelector('.react-flow')?.getBoundingClientRect()
  if (!flow || !pane || !rs.length) return
  const x = Math.min(...rs.map((r) => r.x)), y = Math.min(...rs.map((r) => r.y)), x2 = Math.max(...rs.map((r) => r.x + r.w)), y2 = Math.max(...rs.map((r) => r.y + r.h))
  const a = flow.flowToScreenPosition({ x, y }), b = flow.flowToScreenPosition({ x: x2, y: y2 })
  const seen = a.x > pane.left + 20 && a.y > pane.top + 50 && b.x < pane.right - 20 && b.y < pane.bottom - 20
  if (seen && flow.getZoom() > 0.3 && !always) return
  const ms = document.hidden ? 0 : 450
  const zoom = Math.min(1, (pane.width - 80) / (x2 - x), (pane.height - 120) / (y2 - y))
  void flow.setCenter((x + x2) / 2, (y + y2) / 2, { zoom: Math.max(0.1, zoom), duration: ms })
  await wait(ms + 60)
}
async function toPoint(p: { x: number; y: number }) { const s = stage.flow?.flowToScreenPosition(p); if (s) await glide(s.x, s.y) }
async function toNode(id: string) { const r = rect(id); await toPoint({ x: r.x + r.w / 2, y: isBox(nodesNow().find((n) => n.id === id)!) ? r.y + 18 : r.y + r.h / 2 }) }

const text = (v: unknown, what: string, max = 4000) => { if (typeof v !== 'string' || v.length > max) throw new Refuse(`${what} must be text of up to ${max} characters.`); return v }
const need = (v: unknown, what: string) => { const t = text(v, what, 200).trim(); if (!t) throw new Refuse(`${what} is missing.`); return t }
const node = (id: unknown) => { const n = nodesNow().find((m) => m.id === id); if (!n) throw new Refuse(`There is nothing on the board with the id ${String(id)}. Call get_board for current ids.`, 'not_found'); return n }
const box = (id: unknown) => { const n = node(id); if (!isBox(n)) throw new Refuse(`${n.data.label} is a component. Choose a project or an area.`); return n }
const link = (id: unknown) => useBoard.getState().edges.find((e) => e.id === id)
const idList = (v: unknown, min = 1) => { if (!Array.isArray(v) || v.length < min || v.some((x) => typeof x !== 'string')) throw new Refuse('ids must be a list of ids.'); return [...new Set(v as string[])] }
const color = (v: unknown) => { if (typeof v !== 'string' || !/^#[0-9a-f]{6}$/i.test(v)) throw new Refuse('color must look like #2456d6.'); return v }
const kindName = (v: unknown, area: boolean) => { const all = area ? areas : kinds; if (!all.some((k) => k.id === v)) throw new Refuse(`There is no ${area ? 'area' : 'component'} kind “${String(v)}”. Use one of: ${all.map((k) => k.id).join(', ')}.`); return v as string }
/** What something is built with. What it is may be left out for well-known names. */
function techIn(v: unknown): Tech[] | undefined {
  if (!Array.isArray(v)) throw new Refuse('built_with must be a list.')
  if (v.length > TECHS) throw new Refuse(`A component can have up to ${TECHS} things it is built with, so name only the main ones.`)
  return readTech(v.map((x) => {
    const given = need(x?.name, 'name in built_with'), { name, version } = x.version === undefined ? splitVersion(given) : { name: given, version: text(x.version, 'version', 200).trim() }, known = knownTech(name), kind = x.is ?? known?.kind
    if (name.length > TECH || (version?.length ?? 0) > VERSION) throw new Refuse(`In built_with, a name has up to ${TECH} characters and a version up to ${VERSION}: “${given}” is too long.`)
    if (!techKinds.some((k) => k.id === kind)) throw new Refuse(`Say what “${name}” is: language, framework, library or product.`)
    return { kind, name: known?.name ?? name, version }
  }))
}
function details(a: any): Partial<Data> {
  const d: Partial<Data> = {}
  if (a.name !== undefined) d.label = need(a.name, 'name')
  if (a.detail !== undefined) d.detail = text(a.detail, 'detail', 300)
  if (a.notes !== undefined) d.notes = text(a.notes, 'notes')
  if (a.status !== undefined) { if (a.status !== '' && !statuses.some((s) => s.id === a.status)) throw new Refuse('status must be keep, rework, drop, new, undecided or empty.'); d.status = a.status || undefined }
  if (a.importance !== undefined) { const l = a.importance === 'supporting' ? 'minor' : a.importance; if (l !== '' && !levels.some((x) => x.id === l)) throw new Refuse('importance must be main, normal, supporting or empty.'); d.level = l || undefined }
  if (a.pattern !== undefined) { if (a.pattern !== '' && !patternOf(a.pattern)) throw new Refuse(`pattern must be empty or one of: ${patterns.map((p) => p.id).join(', ')}.`); d.pattern = a.pattern || undefined }
  if (a.built_with !== undefined) d.tech = techIn(a.built_with)
  return d
}

/** What a call made or changed, with its name, so a mix-up of ids shows at once. */
const named = (id: string) => { const n = node(id); return { id, name: n.data.label, ...(n.type === 'project' ? {} : { kind: n.data.kind }) } }
const pinText = (v: unknown) => { const t = need(v, 'text').replace(/\s+/g, ' '); if (t.length > PIN) throw new Refuse(`A note is one short line of up to ${PIN} characters, and this is ${t.length}. Say only what matters at a glance; put the rest in the component's background with update.`); return t }
const pinKind = (v: unknown) => { const k = pinKinds.find((x) => x.id === v); if (!k) throw new Refuse(`kind must be one of: ${pinKinds.map((x) => x.id).join(', ')}.`); return k.id }
/** How many a month, which only the person knows. It holds for the whole board. */
const usesIn = (a: any, next: Pin) => {
  if (a.uses_a_month === undefined) return () => {}
  const c = costOf(next), n = a.uses_a_month
  if (!c || ['month', 'year', 'once'].includes(c.per)) throw new Refuse('uses_a_month is only for a cost that is paid for each use, such as per order.')
  if (typeof n !== 'number' || !(n >= 0 && n <= 1e9) || +n.toFixed(6) !== n) throw new Refuse('uses_a_month must be a number from 0 to 1,000,000,000.')
  return () => useBoard.getState().setUses(many(c.per), n)
}
/** A note with the cost that came with it. */
const costed = (a: any, next: Pin, was?: Pin): Pin => claudeCost(a, next, was, (why) => new Refuse(why))
const withTotal = (id: string, kind: string) => { const p = kind === 'cost' ? projectOf(nodesNow(), id) : undefined; return p ? { project_total: projectNow(p.id) } : {} }
/** For edit_note: a question or a decision is not a note. */
const noteKind = (v: unknown) => { const k = pinKind(v); if (k === 'decision' || k === 'question') throw new Refuse('A decision or a question is not a note. Use decide.'); return k }
const short = (v: unknown, what: string, max: number) => { const t = text(v, what).trim().replace(/\s+/g, ' '); if (t.length > max) throw new Refuse(`${what} is one short line of up to ${max} characters, and this is ${t.length}. Say it in fewer words, or put the rest in the component's background with update.`); return t || undefined }
/** Older Claude sessions still send questions and decisions as notes. */
const asNote = (kind: string, t: string) => { if (kind === 'decision') short(t, 'An answer', ANSWER) }
const decisionOut = (d: Decision) => {
  const { choices, picked, suggested, on, was, status, ...rest } = d, n = nodesNow().find((m) => m.id === on)
  return { ...rest, on: n && on, about: n ? n.data.label : aboutOf(d, nodesNow()), ...(status ? { why_status: true } : {}), open: isOpen(d), ...(isDue(d) ? { look_back_now: true } : {}), choices: choices.map((c) => ({ ...c, ...(c.id === picked ? { chosen: true } : {}), ...(c.id === suggested ? { suggested: true } : {}) })) }
}
/** For Claude: whether a project was chosen in a decision, and whether it is out of sight because of that. */
const choiceOut = (id: string) => { const { decisions, nodes } = useBoard.getState(), mark = marksOf(decisions).marks.get(id); return mark && { is: markName[mark].toLowerCase(), decision: markedBy(decisions, id)?.id, ...(setAside({ nodes, decisions }).includes(id) ? { hidden: true } : {}) } }
const newPins = (v: unknown): Pin[] | undefined => { if (v === undefined) return undefined; if (!Array.isArray(v) || v.length > PINS) throw new Refuse(`short_notes must be a list of up to ${PINS}.`); return v.length ? v.map((p) => { const kind = pinKind(p?.kind), text = pinText(p?.text); asNote(kind, text); return costed(p, { id: uid(), kind, text }) }) : undefined }

async function add(a: any, isArea: boolean) {
  const kind = kindName(a.kind, isArea), d = { ...details(a), label: need(a.name, 'name') }, S = useBoard.getState
  const into = a.in !== undefined ? box(a.in) : undefined
  await toElement(document.querySelector(`[data-kind="${kind}"][data-area="${isArea}"]`))
  useCursor.setState({ carry: isArea ? 'area' : kind })
  const w = isArea ? 400 : W, h = isArea ? 240 : H
  if (into && inFlow()) {
    await show([rect(into.id)]); S().setDropOn(projectOf(nodesNow(), into.id)?.id)
    await toNode(into.id)
  } else if (into) {
    const spot = freeSpot(nodesNow(), into, w, h), o = abs(nodesNow(), into), r = { x: o.x + spot.x, y: o.y + spot.y, w, h }
    await show([{ ...r, x: r.x - 60, y: r.y - 60, w: w + 120, h: h + 120 }])
    S().setDropOn(into.id)
    await toPoint({ x: r.x + w / 2, y: r.y + (isArea ? 18 : h / 2) })
  }
  useCursor.setState({ carry: undefined }); S().setDropOn(undefined)
  const id = S().addInto(into?.id, kind, isArea, d)
  await press()
  if (!into || inFlow()) await show([rect(id)])
  return named(id)
}

const commands: Record<string, (a: any) => Promise<unknown>> = {
  get_board: async (a) => {
    const { nodes, edges } = useBoard.getState(), only = a.project === undefined ? undefined : node(a.project)
    if (only && only.type !== 'project') throw new Refuse('project must be the id of a project.')
    const some = nodes.filter((n) => !only || projectOf(nodes, n.id)?.id === only.id), ids = new Set(some.map((n) => n.id))
    return {
      file: useDisk.getState().name,
      projects: inOrder(some).map((n) => ({ id: n.id, name: n.data.label, color: n.data.color, short_notes: pinsOut(n.data), total: totalOut(n.id), choice: choiceOut(n.id) })),
      areas: some.filter((n) => n.type === 'area').map((n) => ({ id: n.id, name: n.data.label, kind: n.data.kind, in: n.parentId, short_notes: pinsOut(n.data) })),
      components: some.filter((n) => n.type === 'part').map((n) => ({ id: n.id, name: n.data.label, kind: n.data.kind, detail: n.data.detail, notes: n.data.notes, short_notes: pinsOut(n.data), status: n.data.status, status_why: whyOf(useBoard.getState().decisions, n), pattern: n.data.pattern, built_with: n.data.tech?.map((t) => ({ is: t.kind, name: t.name, version: t.version })), importance: levelOf(n.data) === 'minor' ? 'supporting' : levelOf(n.data), steps: n.data.stages?.reduce((t, s) => t + s.steps.length, 0), in: n.parentId, project: projectOf(nodes, n.id)?.id, from: n.data.from })),
      connections: edges.filter((e) => ids.has(e.source) || ids.has(e.target)).map((e) => ({ id: e.id, from: e.source, to: e.target, label: e.data?.label, dashed: !!e.data?.dashed })),
      decisions: useBoard.getState().decisions.filter((d) => (isOpen(d) || isDecided(d)) && (!only || ids.has(d.on ?? '') || d.choices.some((c) => c.project === only.id))).map(decisionOut),
      uses: useBoard.getState().uses,
    }
  },
  list_kinds: async () => ({
    components: kinds.map((k) => ({ kind: k.id, name: k.name, category: categories.find((c) => c.id === k.cat)!.name, hint: k.hint })),
    areas: areas.map((k) => ({ kind: k.id, name: k.name, hint: k.hint })),
    patterns: patterns.map((p) => ({ pattern: p.id, name: p.name, hint: p.hint })),
    libraries: libraries.map((l) => ({ library: l.id, name: l.name, what: l.what, docs: l.docs })),
  }),
  add_component: (a) => add(a, false),
  add_area: (a) => add(a, true),
  add_project: async (a) => {
    const name = need(a.name, 'name'), c = a.color === undefined ? undefined : color(a.color)
    await toElement(document.querySelector('[data-do="add-project"]'))
    const id = useBoard.getState().addProject(name, c)
    await show([rect(id)], true)
    return named(id)
  },
  update: async (a) => {
    const n = node(a.id), d = details(a)
    if (a.kind !== undefined) { if (n.type === 'project') throw new Refuse('A project has no kind.'); d.kind = kindName(a.kind, n.type === 'area') }
    if (a.color !== undefined) { if (n.type !== 'project') throw new Refuse('Only a project has its own color.'); d.color = color(a.color) }
    if ((d.pattern || d.level || d.tech) && n.type !== 'part') throw new Refuse('Only a component can have a pattern, an importance or things it is built with.')
    const why = a.why === undefined ? undefined : short(a.why, 'why', REASON) ?? '', status = 'status' in d ? d.status : n.data.status
    if (why !== undefined && (n.type !== 'part' || !status || status === 'undecided')) throw new Refuse('why says why a component is marked keep, rework, drop or new, so give it with one of those as status.')
    if (!Object.keys(d).length && why === undefined) throw new Refuse('Say what to change.')
    await show([rect(n.id)]); await toNode(n.id); await press()
    useBoard.getState().select([n.id])
    if (Object.keys(d).length) useBoard.getState().patch(n.id, d)
    if (why !== undefined) useBoard.getState().setWhy(n.id, why)
    return named(n.id)
  },
  add_note: async (a) => {
    const n = node(a.on), pin = costed(a, { id: uid(), kind: pinKind(a.kind), text: pinText(a.text) }), pins = n.data.pins ?? [], count = usesIn(a, pin)
    if (pin.kind === 'decision' || pin.kind === 'question') {
      asNote(pin.kind, pin.text)
      return commands.decide({ on: n.id, ...(pin.kind === 'question' ? { question: pin.text } : { choices: [{ text: pin.text }], pick: pin.text }) })
    }
    if (pins.length >= PINS) throw new Refuse(`${n.data.label} already has ${PINS} notes, which is the most. Change one with edit_note, or remove one.`)
    if (pins.some((p) => p.kind === pin.kind && p.text.toLowerCase() === pin.text.toLowerCase())) throw new Refuse(`${n.data.label} already says that.`)
    await show([rect(n.id)]); await toNode(n.id); await press()
    useBoard.getState().setPins(n.id, [...pins, pin]); count()
    return { note: pin.id, on: named(n.id), all: pinsOut(node(n.id).data), ...withTotal(n.id, pin.kind) }
  },
  edit_note: async (a) => {
    const n = node(a.on), pins = n.data.pins ?? [], was = pins.find((p) => p.id === a.note)
    if (!was) throw new Refuse(`${n.data.label} has no note with that id. get_board shows them as short_notes.`, 'not_found')
    if (['text', 'kind', 'amount', 'to', 'unit', 'per', 'estimate', 'uses_a_month'].every((k) => a[k] === undefined)) throw new Refuse('Say what to change: text, kind, or what it costs. Empty text removes the note.')
    const words = { ...was, ...(a.kind === undefined ? {} : { kind: noteKind(a.kind) }), ...(a.text ? { text: pinText(a.text) } : {}) }, next = a.text === '' ? was : costed(a, words, was), count = usesIn(a, next)
    await show([rect(n.id)]); await toNode(n.id); await press()
    useBoard.getState().setPins(n.id, a.text === '' ? pins.filter((p) => p !== was) : pins.map((p) => (p === was ? next : p))); count()
    return { on: named(n.id), all: pinsOut(node(n.id).data) ?? [], ...withTotal(n.id, was.kind === 'cost' ? 'cost' : next.kind) }
  },
  decide: async (a) => {
    const S = useBoard.getState, list = S().decisions, was = a.id === undefined ? undefined : list.find((d) => d.id === a.id)
    if (a.id !== undefined && !was) throw new Refuse('There is no decision with that id. get_board shows them as decisions.', 'not_found')
    if (was?.status) throw new Refuse('This says why a component has its status. Change it with update: status and why.')
    const n = a.on ? node(a.on) : a.on === undefined && was?.on ? nodesNow().find((m) => m.id === was.on) : undefined, on = a.on === undefined ? was?.on : n?.id
    const look = async () => { if (n) { await show([rect(n.id)]); await toNode(n.id); await press() } }
    if (a.remove) { if (!was) throw new Refuse('Give the id of the decision to remove.'); await look(); S().removeDecision(was.id); return { removed: was.id } }
    const same = (x: string, y: string) => x.trim().toLowerCase() === y.trim().toLowerCase()
    let choices: Choice[] = was?.choices ?? []
    if (a.choices !== undefined && !Array.isArray(a.choices)) throw new Refuse('choices must be a list.')
    for (const c of a.choices ?? []) {
      const old = c?.id !== undefined ? choices.find((x) => x.id === c.id) : typeof c?.text === 'string' ? choices.find((x) => same(x.text, c.text)) : c?.project ? choices.find((x) => x.project === c.project) : undefined
      if (c?.id !== undefined && !old) throw new Refuse(`There is no choice with the id ${String(c.id)} in this decision.`, 'not_found')
      if (c?.remove) { if (!old) throw new Refuse('The choice to remove is not in this decision.'); choices = choices.filter((x) => x !== old); continue }
      if (c?.project) { if (node(c.project).type !== 'project') throw new Refuse('project of a choice must be the id of a project.') }
      const drawn = nodesNow().find((n) => n.id === (c?.project ?? old?.project))?.data.label.trim()
      const t = drawn || (c?.text === undefined || (old && same(c.text, old.text)) ? old?.text : short(c.text, 'The text of a choice', ANSWER))
      if (!t) throw new Refuse('Each choice needs a text.')
      const why = (side: 'yes' | 'no') => (c[side] === undefined ? old?.[side] : short(c[side], side === 'yes' ? 'yes (why)' : 'no (why not)', REASON))
      let project = old?.project
      if (c.project !== undefined) project = c.project || undefined
      if (project && choices.some((x) => x !== old && x.project === project)) throw new Refuse(`${t} is already one of the choices.`)
      const next: Choice = bare({ ...old, id: old?.id ?? uid(), text: t, yes: why('yes'), no: why('no'), project })
      choices = old ? choices.map((x) => (x === old ? next : x)) : [...choices, next]
    }
    if (choices.length > Math.max(CHOICES, was?.choices.length ?? 0)) throw new Refuse(`A decision has at most ${CHOICES} choices. Leave out the ones nobody seriously considered.`)
    const one = (v: unknown, what: string) => { if (v === '') return undefined; const c = choices.find((x) => x.id === v) ?? choices.find((x) => typeof v === 'string' && same(x.text, v)); if (!c) throw new Refuse(`${what} must be one of the choices${choices.length ? `: ${choices.map((x) => x.text).join(', ')}` : ', so give choices too'}.`); return c.id }
    const still = (id?: string) => (choices.some((c) => c.id === id) ? id : undefined)
    const next: Decision = bare({ ...was, id: was?.id ?? uid(), on, question: a.question === undefined ? was?.question : short(a.question, 'question', QUESTION), choices, picked: a.pick === undefined ? still(was?.picked) : one(a.pick, 'pick'), suggested: a.suggest === undefined ? still(was?.suggested) : one(a.suggest, 'suggest') })
    if (was?.picked && !next.picked && a.pick === undefined) throw new Refuse('That is the choice the user picked. Ask them first, then give pick as well: another choice, or empty to open the question again.')
    if (isEmpty(next)) throw new Refuse('Give a question, or a choice.')
    const twin = was ? undefined : list.find((d) => d.on === on && !d.status && same(asks(d), asks(next)))
    if (twin) throw new Refuse(`That is already on the board, as the decision with the id ${twin.id}. Change that one instead.`)
    if (!was || useCompare.getState().id !== was.id) await look()
    if (was && S().decisions.find((d) => d.id === was.id) !== was) throw new Refuse('The user just changed this decision. Read it again with get_board first.', 'failed')
    const away = hiddenOf(S()).join()
    S().setDecision(next)
    if (hiddenOf(S()).join() !== away) { await wait(100); await fit() }
    if (!n) S().say(`${next.picked ? 'Decided' : 'Still open'}: ${next.picked ? choices.find((c) => c.id === next.picked)!.text : asks(next)}`, true)
    return decisionOut(S().decisions.find((d) => d.id === next.id)!)
  },
  look_back: async (a) => {
    const S = useBoard.getState, was = S().decisions.find((d) => d.id === a.id)
    if (!was) throw new Refuse('There is no decision with that id. get_board shows them as decisions.', 'not_found')
    const learned = a.learned === undefined ? undefined : short(a.learned, 'learned', REASON) ?? ''
    let next: Decision
    try { next = lookedBack(was, { ...a, learned }) } catch (e) { throw new Refuse((e as Error).message) }
    const n = nodesNow().find((m) => m.id === was.on)
    if (n) { await show([rect(n.id)]); await toNode(n.id); await press() }
    if (S().decisions.find((d) => d.id === was.id) !== was) throw new Refuse('The user just changed this decision. Read it again with get_board first.', 'failed')
    S().setDecision(next)
    if (!n) S().say(a.again ? `Open again: ${asks(next)}` : 'Looked back at a decision', true)
    return decisionOut(S().decisions.find((d) => d.id === next.id)!)
  },
  add_many: async (a) => {
    const list = (v: unknown, what: string): any[] => { if (v === undefined) return []; if (!Array.isArray(v) || v.length > 200) throw new Refuse(`${what} must be a list of up to 200.`); return v }
    const opt = (v: unknown, what: string) => (v === undefined ? undefined : need(v, what)), base = (x: any) => ({ ...details(x), label: need(x?.name, 'name'), pins: newPins(x.short_notes) })
    const plan: Plan = {
      projects: list(a.projects, 'projects').map((x) => ({ ref: opt(x.ref, 'ref'), data: { ...base(x), kind: 'project', color: x.color === undefined ? undefined : color(x.color) } })),
      areas: list(a.areas, 'areas').map((x) => ({ ref: opt(x.ref, 'ref'), in: opt(x.in, 'in'), data: { ...base(x), kind: kindName(x.kind, true) } })),
      parts: list(a.components, 'components').map((x) => ({ ref: opt(x.ref, 'ref'), in: opt(x.in, 'in'), data: { ...base(x), kind: kindName(x.kind, false) } })),
      links: list(a.connections, 'connections').map((x) => ({ from: need(x.from, 'from'), to: need(x.to, 'to'), label: x.label === undefined ? undefined : text(x.label, 'label', 120), dashed: !!x.dashed })),
    }
    if (!plan.projects.length && !plan.areas.length && !plan.parts.length && !plan.links.length) throw new Refuse('There is nothing to add.')
    // Everything is checked first, so a mistake in one leaves the board as it was.
    const s = useBoard.getState(), { made, linked, ...next } = build({ nodes: s.nodes, edges: s.edges }, plan, (why) => new Refuse(`${why} Nothing was added.`)), n = plan.parts.length
    check()
    const read = fromNotes(next.nodes, s.decisions)
    s.replace({ ...next, ...read }, n ? `Added ${n} component${n === 1 ? '' : 's'}` : linked.length ? `Added ${linked.length} connection${linked.length === 1 ? '' : 's'}` : `Added ${next.nodes.find((x) => x.id === made[0].id)!.data.label}`)
    await wait(80)
    const parts = made.map((m) => m.id).filter((id) => node(id).type === 'part'), look = made.length ? made.map((m) => m.id) : next.edges.filter((e) => linked.includes(e.id)).flatMap((e) => [e.source, e.target])
    await show([...new Set(look.map((id) => projectOf(nodesNow(), id)?.id ?? id))].map(rect), true)
    // A look at some of them, so the person sees where they went.
    for (const id of parts.filter((_, i) => i % Math.ceil(parts.length / 6) === 0)) { await toNode(id); await press() }
    const label = (id: string) => node(id).data.label
    return { made: made.map((m) => ({ ...(m.ref === undefined ? {} : { ref: m.ref }), ...named(m.id) })), connections: next.edges.filter((e) => linked.includes(e.id)).map((e) => ({ id: e.id, from: label(e.source), to: label(e.target) })) }
  },
  tidy: async (a) => {
    const n = a.project === undefined ? undefined : node(a.project); if (n && n.type !== 'project') throw new Refuse('project must be the id of a project.')
    if (useBoard.getState().view !== 'boxes') { await toElement(document.querySelector('[data-view="boxes"]')); useBoard.getState().setView('boxes'); await wait(150) }
    await toElement(document.querySelector('[data-do="tidy"]')); useBoard.getState().tidy(n?.id); await fit()
    return {}
  },
  move: async (a) => {
    const ids = idList(a.ids).map((i) => node(i)), to = box(a.to), S = useBoard.getState
    for (const n of ids) {
      if (n.type === 'project') throw new Refuse('A project cannot go inside something else.')
      if (withInside(nodesNow(), [n.id]).has(to.id)) throw new Refuse(`${n.data.label} cannot go inside itself.`)
    }
    const parts = ids.every((n) => n.type === 'part'), after = a.after === undefined ? undefined : node(a.after), away = ids.every((n) => projectOf(nodesNow(), n.id)?.id !== projectOf(nodesNow(), to.id)?.id)
    if ((a.follow || after) && !(parts && away)) throw new Refuse('follow and after only work for components that go to another project.')
    if (after && (after.type !== 'part' || projectOf(nodesNow(), after.id)?.id !== projectOf(nodesNow(), to.id)?.id)) throw new Refuse('after must be a component in the project they go to.')
    const f = rect(ids[0].id), t = rect(to.id), s = freeSpot(nodesNow().filter((n) => n.id !== ids[0].id), to, f.w, f.h)
    const land = inFlow() ? t : { x: t.x + s.x, y: t.y + s.y, w: f.w, h: f.h }
    await show([f, land]); await toNode(ids[0].id); await press()
    useCursor.setState({ carry: ids[0].type === 'part' ? ids[0].data.kind : 'area' }); S().setDropOn(inFlow() ? projectOf(nodesNow(), to.id)?.id : to.id)
    await toPoint({ x: land.x + land.w / 2, y: land.y + (ids[0].type === 'part' ? land.h / 2 : 18) })
    useCursor.setState({ carry: undefined }); S().setDropOn(undefined)
    const out = a.follow || after ? S().carry({ ids: ids.map((n) => n.id), to: to.id, copy: !!a.copy, follow: !!a.follow, after: after?.id }) : S().send(ids.map((n) => n.id), to.id, !!a.copy)
    await press()
    return { ids: out }
  },
  new_project_from: async (a) => {
    const n = node(a.id); if (n.type !== 'project') throw new Refuse('id must be the id of a project.')
    const name = a.name === undefined ? undefined : need(a.name, 'name')
    await show([rect(n.id)]); await toNode(n.id); await press()
    const id = useBoard.getState().begin(n.id, !!a.structure_only, name)
    await show([rect(id)], true)
    return { id }
  },
  add_library: async (a) => {
    const l = libraries.find((x) => x.id === a.library); if (!l) throw new Refuse(`library must be one of: ${libraries.map((x) => x.id).join(', ')}.`)
    const id = useBoard.getState().addLibrary(l.id, a.name === undefined ? undefined : need(a.name, 'name'))
    await show([rect(id)], true); await toNode(id); await press()
    return { id }
  },
  connect: async (a) => {
    const f = node(a.from), t = node(a.to)
    if (isBox(f) || isBox(t)) throw new Refuse('Only components can be connected, not projects or areas.')
    const label = a.label === undefined ? undefined : text(a.label, 'label', 120)
    if (f.id === t.id) throw new Refuse('A component cannot connect to itself.')
    if (useBoard.getState().edges.some((e) => e.source === f.id && e.target === t.id)) throw new Refuse('These two are already connected in that direction.')
    await show([rect(f.id), rect(t.id)]); await toNode(f.id); await press(); await toNode(t.id); await press()
    const id = useBoard.getState().connect(f.id, t.id, { label, dashed: !!a.dashed })!
    return { id, from: named(f.id), to: named(t.id) }
  },
  update_connection: async (a) => {
    const e = link(a.id); if (!e) throw new Refuse('There is no connection with that id. Call get_board for current ids.', 'not_found')
    const d: { label?: string; dashed?: boolean } = {}
    if (a.label !== undefined) d.label = text(a.label, 'label', 120)
    if (a.dashed !== undefined) d.dashed = !!a.dashed
    await show([rect(e.source), rect(e.target)]); await toNode(e.source)
    useBoard.getState().select([], e.id)
    if (Object.keys(d).length) useBoard.getState().patchEdge(e.id, d)
    if (a.flip) useBoard.getState().flip(e.id)
    return { id: e.id }
  },
  remove: async (a) => {
    const ids = idList(a.ids), edges = ids.filter((i) => link(i)), nodes = ids.filter((i) => !link(i)).map((i) => node(i).id)
    const first = nodes[0] ?? link(edges[0])!.source
    await show([rect(first)]); await toNode(first); await press()
    const before = useBoard.getState().nodes.length + useBoard.getState().edges.length
    if (a.join && (nodes.length !== 1 || edges.length || node(nodes[0]).type !== 'part')) throw new Refuse('join works for one component at a time.')
    useBoard.getState().remove(nodes, edges, !!a.join)
    return { removed: before - useBoard.getState().nodes.length - useBoard.getState().edges.length }
  },
  take_place: async (a) => {
    const n = node(a.id), old = node(a.of)
    if (n.type !== 'part' || old.type !== 'part' || n.id === old.id || projectOf(nodesNow(), n.id)?.id !== projectOf(nodesNow(), old.id)?.id) throw new Refuse('id and of must be two different components of the same project.')
    await show([rect(n.id), rect(old.id)]); await toNode(n.id); await press(); await toNode(old.id); await press()
    useBoard.getState().takePlace(n.id, old.id)
    const made = a.decision ? keepPlace(useBoard.getState().toast!.place!) : undefined
    await wait(80); await show([rect(n.id)])
    return { id: n.id, ...(made ? { decision: decisionOut(useBoard.getState().decisions.find((d) => d.id === made)!) } : {}), connections: useBoard.getState().edges.filter((e) => e.source === n.id || e.target === n.id).length }
  },
  focus: async (a) => {
    if (a.decision !== undefined) {
      if (a.ids?.length) throw new Refuse('Use ids or decision, not both.')
      const d = useBoard.getState().decisions.find((x) => x.id === a.decision)
      if (!d) throw new Refuse('There is no decision with that id. get_board shows them as decisions.', 'not_found')
      if (d.status) throw new Refuse('This says why a component has its status, and has no choices to compare. Give the id of the component instead.')
      openCompare(d.id); await wait(120); await toElement(document.querySelector('.compare h2'), false)
      return { showing: asks(d) }
    }
    const ids = idList(a.ids ?? [], 0).map((i) => node(i).id)
    await show((ids.length ? ids : within(useBoard.getState()).nodes.filter((n) => !n.parentId).map((n) => n.id)).map(rect), true)
    if (ids.length) { useBoard.getState().select(ids.filter((i) => node(i).type === 'part')); await toNode(ids[0]) }
    return {}
  },
  set_view: async (a) => {
    if (!views.includes(a.view)) throw new Refuse(`view must be one of: ${views.join(', ')}.`)
    await toElement(document.querySelector(`[data-view="${a.view}"]`)); useBoard.getState().setView(a.view)
    if (a.view === 'flow') { await wait(100); await toElement(document.querySelector(`[data-take="${a.structure_only ? 'structure' : 'everything'}"]`)); useBoard.getState().setPlain(!!a.structure_only); if (a.side_by_side !== undefined) useBoard.getState().setAcross(!!a.side_by_side) } else if (a.structure_only) throw new Refuse('structure_only works in the flow view.')
    await fit()
    return { view: a.view, structure_only: !!a.structure_only }
  },
  move_project: async (a) => {
    const n = node(a.id), before = a.before === undefined ? undefined : node(a.before)
    if (n.type !== 'project' || (before && before.type !== 'project') || before?.id === n.id) throw new Refuse('id and before must be the ids of two different projects.')
    await show([rect(n.id)]); await toNode(n.id); await press()
    useBoard.getState().reorder(n.id, before?.id); await wait(80); await show([rect(n.id)], true)
    return { order: inOrder(nodesNow()).map((m) => m.id) }
  },
  get_steps: async (a) => ({ stages: node(a.id).data.stages ?? [] }),
  set_steps: async (a) => {
    const n = node(a.id); if (n.type !== 'part') throw new Refuse('Only a component can have steps.')
    let stages; try { stages = readStages(a.stages) } catch (e) { throw new Refuse((e as Error).message) }
    for (const s of stages) for (const x of s.steps) for (const u of x.uses ?? []) if (node(u.id).type !== 'part' || u.id === n.id) throw new Refuse(`Step ${x.id} can only use other components.`)
    await show([rect(n.id)]); await toNode(n.id); await press()
    useBoard.getState().patch(n.id, { stages: stages.length ? stages : undefined })
    return { id: n.id }
  },
  show_steps: async (a) => {
    if (a.id === undefined) { useBoard.getState().setOpen(); await wait(500); return {} }
    const n = node(a.id); if (!n.data.stages?.length) throw new Refuse(`${n.data.label} has no steps yet. Add them with set_steps.`)
    useBoard.getState().setOpen(); await show([rect(n.id)]); await toNode(n.id); await press()
    useBoard.getState().setOpen(n.id); await wait(700)
    return { id: n.id }
  },
  say: async (a) => { const t = text(a.text, 'text', 400); useCursor.setState({ says: t }); await wait(Math.min(2500, 500 + t.length * 18)); return {} },
  undo: async () => { const done = useBoard.getState().past.length > 0; await toElement(document.querySelector('[data-do="undo"]')); useBoard.getState().undo(); return { done } },
  redo: async () => { const done = useBoard.getState().future.length > 0; await toElement(document.querySelector('[data-do="redo"]')); useBoard.getState().redo(); return { done } },
  screenshot: async (a) => {
    if (a.project !== undefined && node(a.project).type !== 'project') throw new Refuse('project must be the id of a project.')
    const ids = a.ids === undefined ? undefined : idList(a.ids).map((i) => node(i).id)
    if (ids && a.project !== undefined) throw new Refuse('Use project or ids, not both.')
    // In flow an area has no box of its own, so what is in it is pictured.
    const inside = ids && inFlow() ? ids.flatMap((i) => (node(i).type === 'area' ? [...withInside(nodesNow(), [i])] : [i])) : ids
    // What was not chosen is only shown for the picture.
    const S = useBoard.getState(), aside = S.only ? [] : setAside(S).filter((id) => a.project === id || inside?.some((i) => projectOf(nodesNow(), i)?.id === id))
    if (aside.length) { S.setPeek([...S.peek, ...aside]); await wait(300) }
    const p = await picture(a.project, 1800, inside).finally(() => { if (aside.length) S.setPeek(S.peek) })
    return { png: p.url.slice(p.url.indexOf(',') + 1), width: p.width, height: p.height }
  },
  list_files: async () => { await useDisk.getState().refresh(); const { files, folder, name } = useDisk.getState(); return { current: name, folder, files } },
  open_file: async (a) => { await toElement(document.querySelector('[data-do="files"]')); await useDisk.getState().open(need(a.name, 'name')); await fit(); return { name: useDisk.getState().name } },
  new_file: async (a) => { await toElement(document.querySelector('[data-do="files"]')); await useDisk.getState().make(need(a.name, 'name'), a.example ? example() : { nodes: [], edges: [] }); await fit(); return { name: useDisk.getState().name } },
  fill_example: async () => { if (nodesNow().length) throw new Refuse('This board is not empty.'); const b = example(); useBoard.setState({ nodes: b.nodes, edges: b.edges }); await fit(); return {} },
  save_version: async (a) => { const label = need(a.label, 'label'); await toElement(document.querySelector('[data-do="versions"]')); return { id: await useDisk.getState().keep(label, 'Claude') } },
  list_versions: async () => { await useDisk.getState().flush(); await useDisk.getState().loadVersions(); return { versions: useDisk.getState().versions } },
  put_back_project: async (a) => {
    const p = node(a.project); if (p.type !== 'project') throw new Refuse('project must be the id of a project.')
    const list = await choices(p.id)
    if (a.version === undefined) return { choices: list.slice(0, 20).map(({ version: v, diff }) => ({ version: v.id, time: v.time, label: v.label, missing_now: diff.missing.filter((m) => m.node.type === 'part').map((m) => ({ name: m.node.data.label, now_in: m.now?.data.label })), added_since: diff.extra.filter((n) => n.type === 'part').map((n) => n.data.label), other_changes: diff.changed })) }
    const c = list.find((x) => x.version.id === a.version); if (!c) throw new Refuse('That version does not exist, or the project was the same then.', 'not_found')
    await show([rect(p.id)]); await toNode(p.id); await press()
    await useDisk.getState().putBack(p.id, c.board, { scope: a.everything || !c.diff.missing.length ? 'all' : 'missing', copies: !a.take_out }); await wait(80); await show([rect(p.id)], true)
    return { project: p.id, brought_back: c.diff.missing.filter((m) => m.node.type === 'part').map((m) => m.node.id) }
  },
  restore_version: async (a) => { await toElement(document.querySelector('[data-do="versions"]')); return { restored: await useDisk.getState().restore(need(a.id, 'id'), 'Claude') } },
}
const onBoard = new Set(['decide', 'look_back', 'add_note', 'edit_note', 'add_many', 'add_component', 'add_area', 'add_project', 'update', 'move', 'new_project_from', 'add_library', 'move_project', 'take_place', 'put_back_project', 'connect', 'update_connection', 'remove', 'focus', 'set_steps', 'show_steps'])
const words: Record<string, string> = {
  get_board: 'Reading the board', list_kinds: 'Looking at the components', add_component: 'Adding a component', add_area: 'Adding an area', add_project: 'Adding a project', update: 'Editing', move: 'Moving', new_project_from: 'Starting a project', add_library: 'Adding a library', move_project: 'Moving a project', take_place: 'Replacing a component', connect: 'Connecting',
  update_connection: 'Editing a connection', remove: 'Removing', focus: 'Looking', set_view: 'Changing the view', get_steps: 'Reading the steps', set_steps: 'Writing the steps', show_steps: 'Opening the steps', say: 'Talking', undo: 'Undoing', redo: 'Redoing', screenshot: 'Taking a picture', list_files: 'Reading your file list', open_file: 'Opening a board', new_file: 'Making a board',
  decide: 'Writing a decision', look_back: 'Looking back', add_note: 'Writing a note', edit_note: 'Editing a note', add_many: 'Adding several things', tidy: 'Tidying up',
  save_version: 'Saving a version', list_versions: 'Reading versions', restore_version: 'Going back to a version', put_back_project: 'Putting a project back',
}
/** Fits the whole board in the window. */
export async function fit() { await wait(60); await show(shown().nodes.filter((n) => !n.parentId).map((n) => rect(n.id)), true) }

let rest: ReturnType<typeof setTimeout>
/** Is this about something that is not shown in this window? Projects that were only not chosen are named, to show just those for now. */
function beyond(cmd: string, args: any): boolean | string[] {
  const s = useBoard.getState()
  if (within(s) === s) return false
  if (s.only && ['add_project', 'add_library', 'new_project_from', 'move_project'].includes(cmd)) return true
  if (!onBoard.has(cmd)) return false
  const seen = within(s), here = new Set([...seen.nodes, ...seen.edges].map((x) => x.id)), all = new Set([...s.nodes, ...s.edges].map((x) => x.id))
  const find = (v: unknown): string[] => (typeof v === 'string' ? (all.has(v) && !here.has(v) ? [v] : []) : v && typeof v === 'object' ? Object.values(v).flatMap(find) : [])
  // The projects a decision chooses between can stay out of sight while it is written down.
  const out = find([cmd === 'decide' ? { on: args?.on } : args, (cmd === 'decide' || cmd === 'look_back') && s.decisions.find((d) => d.id === args?.id)?.on]), aside = s.only ? [] : setAside(s)
  const homes = [...new Set(out.map((id) => projectOf(s.nodes, link(id)?.source ?? id)?.id ?? id))]
  return !homes.length ? false : homes.every((id) => aside.includes(id)) ? homes : true
}
async function run(m: { id: string; cmd: string; args: any; board?: string; by: string }) {
  clearTimeout(rest)
  meant = m.board
  if (elsewhere()) return { id: m.id, ok: false, error: `No window shows the board “${meant}”.`, code: 'no_window' }
  try {
    check()
    const job = Object.hasOwn(commands, m.cmd) ? commands[m.cmd] : undefined
    if (!job) throw new Refuse(`The app does not know the command ${m.cmd}.`)
    useCursor.setState({ on: true, name: m.by || 'Claude', doing: words[m.cmd], ...(m.cmd === 'say' ? {} : {}) })
    if (useDisk.getState().looking) await useDisk.getState().look()
    useBoard.setState({ by: 'Claude' })
    // These point at things on the board, which the Services list covers.
    if (useBoard.getState().view === 'services' && onBoard.has(m.cmd)) { useBoard.getState().setView('flow'); await wait(250) }
    if (useBoard.getState().plain && onBoard.has(m.cmd)) { useBoard.getState().setPlain(false); await wait(250) }
    const off = beyond(m.cmd, m.args), S = useBoard.getState(), was = useCompare.getState().id
    if (off === true) { S.setOnly(); S.setHidden([]); const more = beyond(m.cmd, m.args); if (Array.isArray(more)) S.setPeek([...S.peek, ...more]); await wait(250); S.say('This is the whole board now, because Claude works on something that was not shown.') }
    else if (off) { S.setPeek([...S.peek, ...off]); await wait(250); S.say(`Claude works on ${off.map((id) => node(id).data.label).join(' and ')}, so ${off.length > 1 ? 'they are' : 'it is'} shown for now. ${off.length > 1 ? 'They were' : 'It was'} not chosen.`) }
    // The table covers the board, so it makes room for work on anything else.
    if (was && (m.cmd === 'set_view' || (onBoard.has(m.cmd) && !(m.cmd === 'decide' && m.args?.id === was) && !(m.cmd === 'focus' && m.args?.decision !== undefined)))) { closeCompare(); await wait(150) }
    const result = await job(m.args ?? {})
    return { id: m.id, ok: true, result }
  } catch (e) {
    const err = e as Error & { code?: string; status?: number }
    if (!(e instanceof Refuse) && err.status === undefined) console.error(e)
    return { id: m.id, ok: false, error: err.message || 'That did not work.', code: err.code ?? (err.status === 404 ? 'not_found' : err.status === 400 ? 'bad_args' : 'failed') }
  } finally {
    useCursor.setState({ carry: undefined, press: false }); useBoard.getState().setDropOn(undefined)
    // Save under Claude's name before the person's next edit is counted as theirs.
    await useDisk.getState().flush().catch(() => {})
    useBoard.setState({ by: 'You' })
    rest = setTimeout(() => useCursor.setState({ on: false, says: undefined }), 6000)
  }
}

export function listen() {
  // Claude works on real boards only.
  if (practising) return
  const ws = new WebSocket(`ws://${location.host}/ws?role=app&window=${windowId}`)
  let line = Promise.resolve()
  // A window with one project also says what is in it, so a command goes to a window that shows what it is about.
  const has = () => { const s = { ...useBoard.getState(), decisions: [] }, b = within(s); if (b === s) return undefined; return [...b.nodes.map((n) => n.id), ...b.edges.map((e) => e.id)] }
  let said = ''
  const board = () => { const text = JSON.stringify({ event: 'board', name: useDisk.getState().name, has: has() }); if (ws.readyState === 1 && text !== said) { said = text; ws.send(text) } }
  const offs = [useDisk.subscribe((s, p) => { if (s.name !== p.name) board() }), useBoard.subscribe((s, p) => { if (s.only !== p.only || s.hidden !== p.hidden || ((s.only || s.hidden.length) && (s.nodes !== p.nodes || s.edges !== p.edges))) board() })]
  ws.onopen = () => { board(); if (document.hasFocus()) ws.send('{"event":"focus"}'); void useDisk.getState().flush().catch(() => {}) }
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data)
    if (m.event === 'hello') void meet(m.build)
    else if (m.event === 'renamed') { if (m.name.toLowerCase() === useDisk.getState().name?.toLowerCase()) useDisk.getState().renamed(m.to) }
    else if (m.event === 'changed') {
      // Another window saved this same board. If nothing is waiting here, just show the new state.
      const d = useDisk.getState()
      const stale = () => { const now = useDisk.getState(); if (m.name.toLowerCase() === now.name?.toLowerCase() && now.state === 'saved' && !now.looking && !(m.rev <= now.rev)) void now.open(now.name!) }
      // Windows in the same browser tell each other what changed, which is on its way.
      if (m.name.toLowerCase() === d.name?.toLowerCase()) { if (m.rev === undefined) stale(); else setTimeout(stale, 1200) }
    } else if (m.cmd) line = line.then(async () => { const r = await run(m); if (ws.readyState === 1) ws.send(JSON.stringify(r)) })
  }
  ws.onclose = () => { offs.forEach((off) => off()); setTimeout(listen, 1500) }
  const focus = () => { if (ws.readyState === 1) ws.send('{"event":"focus"}') }
  addEventListener('focus', focus)
  ws.addEventListener('close', () => removeEventListener('focus', focus))
}

export function ClaudeCursor() {
  const c = useCursor()
  if (!c.on && !c.stopped) return null
  return (
    <>
      {c.on && <div className={`cursor ${c.press ? 'press' : ''}`} style={{ transform: `translate(${c.x}px,${c.y}px)` }} aria-hidden="true">
        <i /><svg width="26" height="30" viewBox="0 0 26 30"><path d="M2 2l20 11-9 3-4 10z" fill="#c4532d" stroke="#fff" strokeWidth="2.4" strokeLinejoin="round" /></svg>
        <span className="tag">{c.name}</span>
        {c.carry && (c.carry === 'area' ? <div className="ghost area" /> : <div className="ghost"><Shape kind={kindOf(c.carry)} /></div>)}
        {c.says && <p className="bubble">{c.says}</p>}
      </div>}
      <div className="working" role="status">
        {c.stopped ? <><span>{c.name} is stopped</span><button className="solid" onClick={() => useCursor.setState({ stopped: false })}>Resume</button></>
          : <><span>{c.name}: {c.doing}</span><button className="solid" onClick={() => useCursor.setState({ stopped: true, says: undefined })}>Stop</button></>}
      </div>
    </>
  )
}
export { boxAt }
