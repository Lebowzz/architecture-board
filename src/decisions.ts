// Decisions: a question, the choices, one pick and a few words why. They are one list on the board, next to the
// components and connections, so copying or removing a component does not copy or lose them.
import { techText } from './tech'
import { shownText } from './costs'
import type { BNode, PinKind, Status } from './store'

/** `id` is unique in its decision. `yes` and `no` are why, and why not. `project`: the project on the board that draws it. */
export type Choice = { id: string; text: string; yes?: string; no?: string; project?: string; /** Not chosen, but shown on the board anyway */ shown?: true }
export type Turned = 'right' | 'partly' | 'wrong'
/** An earlier answer, from before the question was asked again. Dates are like 2026-09-14. */
export type Before = { answer: string; why?: string; date?: string; until?: string; turned?: Turned; learned?: string }
export type Decision = {
  id: string
  /** The component, area or project it is about. Nothing: the whole board */
  on?: string
  /** What that was called, once it is gone from the board */
  was?: string
  /** Why something is marked Keep, Rework, Drop or New. The choices then have the id of the status, and `picked` follows the component. */
  status?: true
  /** Without one, the answer says enough */
  question?: string
  choices: Choice[]
  /** The id of a choice. Without `picked` it is still open. */
  picked?: string; suggested?: string
  /** The day it was asked, or decided. Not known for what was a note before. */
  date?: string
  turned?: Turned; learned?: string; look_back?: string; before?: Before[]
}
/** How many a month, by name: { orders: 3000 } */
export type Uses = Record<string, number>

/** These hold for what is written now. Longer texts from older boards are read whole. */
export const QUESTION = 60, ANSWER = 40, REASON = 60, CHOICES = 5

export const today = () => new Date().toLocaleDateString('sv')
export const pickOf = (d: Decision) => d.choices.find((c) => c.id === d.picked)
export const suggestionOf = (d: Decision) => (d.picked ? undefined : d.choices.find((c) => c.id === d.suggested))
export const notPicked = (d: Decision) => (d.picked ? d.choices.filter((c) => c.id !== d.picked) : [])
export const isOpen = (d: Decision) => !d.status && !pickOf(d)
/** A status without a reason is already on the component, and says nothing more. */
export const isDecided = (d: Decision) => (d.status ? !!pickOf(d)?.yes : !!pickOf(d))
/** What is asked, also when only the choices were written down. */
export const asks = (d: Decision) => d.question || (d.choices.length ? `${d.choices.map((c) => c.text).join(' or ')}?` : d.before?.length ? `What instead of ${d.before[0].answer}?` : '')
export const isEmpty = (d: Decision) => !d.question?.trim() && !d.choices.length && !d.before?.length

const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v : undefined), day = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) ? v : undefined)
const turned = (v: unknown) => (['right', 'partly', 'wrong'] as const).find((t) => t === v)
/** Leaves out what is not set, so a decision looks the same in every window and in the file. */
export const bare = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== '')) as T
/** Reads the list from a file. Nothing is cut: a text that is too long is only refused where it is typed. */
export function readDecisions(v: unknown): Decision[] {
  if (!Array.isArray(v)) return []
  const seen = new Set<string>()
  return v.flatMap((d: any): Decision[] => {
    if (typeof d?.id !== 'string' || !d.id || seen.has(d.id)) return []
    const ids = new Set<string>(), choices = (Array.isArray(d.choices) ? d.choices : []).flatMap((c: any): Choice[] => {
      if (typeof c?.id !== 'string' || !c.id || ids.has(c.id) || !str(c.text)) return []
      ids.add(c.id); return [bare({ id: c.id, text: c.text, yes: str(c.yes), no: str(c.no), project: str(c.project), shown: c.shown === true ? true as const : undefined })]
    })
    const one = (x: unknown) => (typeof x === 'string' && ids.has(x) ? x : undefined)
    const before = (Array.isArray(d.before) ? d.before : []).filter((b: any) => str(b?.answer)).map((b: any): Before => bare({ answer: b.answer, why: str(b.why), date: day(b.date), until: day(b.until), turned: turned(b.turned), learned: str(b.learned) }))
    const out: Decision = bare({ id: d.id, on: str(d.on), was: str(d.was), status: d.status === true ? true as const : undefined, question: str(d.question), choices, picked: one(d.picked), suggested: one(d.suggested), date: day(d.date), turned: turned(d.turned), learned: str(d.learned), look_back: day(d.look_back), before: before.length ? before : undefined })
    if (isEmpty(out)) return []
    seen.add(d.id); return [out]
  })
}
export const readUses = (v: unknown): Uses => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).filter(([k, n]) => k.trim() && typeof n === 'number' && Number.isFinite(n) && n >= 0)) : {})

/** Question and Decision notes of older boards become open and decided decisions, whole. The ids are the same every time, so each window and each older version gives the same. */
export function fromNotes(nodes: BNode[], had: Decision[] = []): { nodes: BNode[]; decisions: Decision[] } {
  const ids = new Set(had.map((d) => d.id)), made: Decision[] = []
  const next = nodes.map((n) => {
    const old = n.data.pins?.filter((p) => p.kind === 'question' || p.kind === 'decision')
    if (!old?.length) return n
    for (const p of old) {
      let id = `${n.id}.${p.id}`
      while (ids.has(id)) id += '+'
      ids.add(id)
      made.push(p.kind === 'question' ? { id, on: n.id, question: p.text, choices: [] } : { id, on: n.id, choices: [{ id: 'a', text: p.text }], picked: 'a' })
    }
    const pins = n.data.pins!.filter((p) => !old.includes(p))
    return { ...n, data: { ...n.data, pins: pins.length ? pins : undefined } }
  })
  return { nodes: made.length ? next : nodes, decisions: [...had, ...made] }
}

/** A choice that is drawn has the name of its project, also after that is renamed. The last name stays when the project goes. */
export function named(list: Decision[], nodes: BNode[]): Decision[] {
  let changed = false
  const next = list.map((d) => {
    if (!d.choices.some((c) => c.project)) return d
    let other = false
    const choices = d.choices.map((c) => { const text = c.project && nodes.find((n) => n.id === c.project)?.data.label.trim(); if (!text || text === c.text) return c; other = true; return { ...c, text } })
    if (other) changed = true
    return other ? { ...d, choices } : d
  })
  return changed ? next : list
}
const names: Partial<Record<Status, string>> = { keep: 'Keep', rework: 'Rework', drop: 'Drop', new: 'New' }
/** After components changed: what a decision was about keeps its name when it goes, and a reason belongs to the status there is now. */
export function follow(list: Decision[], old: BNode[], now: BNode[]): Decision[] {
  list = named(list, now)
  let changed = false
  const next = list.map((d) => {
    if (!d.on) return d
    const n = now.find((m) => m.id === d.on), was = old.find((m) => m.id === d.on)
    let out = d
    if (!n && was && d.was !== was.data.label) out = { ...d, was: was.data.label }
    if (n && d.was !== undefined) out = bare({ ...d, was: undefined })
    const s = n?.data.status, status = s && names[s] ? s : undefined
    if (n && d.status && d.picked !== status) out = bare({ ...out, picked: status, date: today(), choices: !status || d.choices.some((c) => c.id === status) ? d.choices : [...d.choices, { id: status, text: names[status]! }] })
    if (out !== d) changed = true
    return out
  })
  return changed ? next : list
}
export const whyOf = (list: Decision[], n: BNode) => { const d = list.find((x) => x.status && x.on === n.id); return d?.choices.find((c) => c.id === n.data.status)?.yes }
/** The list with the reason for the status a component has now. Without any reason left, the entry goes. */
export function withWhy(list: Decision[], n: BNode, why: string, id: string): Decision[] {
  const status = n.data.status, name = status && names[status]
  if (!name) return list
  const was = list.find((d) => d.status && d.on === n.id), d: Decision = was ?? { id, on: n.id, status: true, choices: [], date: today() }
  const choice = bare({ id: status, text: name, yes: why || undefined }), choices = d.choices.some((c) => c.id === status) ? d.choices.map((c) => (c.id === status ? choice : c)) : [...d.choices, choice]
  const next = { ...d, picked: status, choices }
  if (!choices.some((c) => c.yes) && !d.before?.length) return list.filter((x) => x !== was)
  return was ? list.map((x) => (x === was ? next : x)) : [...list, next]
}

// ---- Looking back
/** The same day some months on, or the last day of that month. Only whole days, so the clock and the time zone do not matter. */
export function later(from: string, months: number) {
  const [y, m, d] = from.split('-').map(Number), all = y * 12 + m - 1 + months, year = Math.floor(all / 12), month = (all % 12) + 1, last = new Date(year, month, 0).getDate()
  return `${year}-${String(month).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`
}
/** The day to look back at it has come. */
export const isDue = (d: Decision, now = today()) => !d.status && isDecided(d) && !!d.look_back && d.look_back <= now
export type Outcome = { turned?: Turned; learned?: string }
/** How it turned out. That is also what the reminder was for, once its day has come. */
export const withOutcome = (d: Decision, o: Outcome): Decision => bare({ ...d, ...o, look_back: isDue(d) && (o.turned || o.learned) ? undefined : d.look_back })
const earlier = (d: Decision): Before => { const c = pickOf(d)!; return bare({ answer: c.text, why: c.yes, date: d.date, until: today(), turned: d.turned, learned: d.learned }) }
/** Opens the question again. The answer there was goes under Before this, the latest first. */
export const again = (d: Decision): Decision => (pickOf(d) ? bare({ ...d, picked: undefined, suggested: undefined, turned: undefined, learned: undefined, look_back: undefined, before: [earlier(d), ...(d.before ?? [])] }) : d)
/** What is saved after a change. Another answer has a day of its own, and how the old one turned out stays with the old one. */
export function settled(was: Decision | undefined, d: Decision): Decision {
  if (was && pickOf(was)?.id === pickOf(d)?.id) return d
  const next = was && pickOf(was) && (d.turned || d.learned) ? { ...d, turned: undefined, learned: undefined, look_back: undefined, before: [earlier(was), ...(d.before ?? [])] } : d
  // Who chooses anew starts with a clean board, so what was shown again before goes along with the choice.
  return bare({ ...next, choices: next.choices.map((c) => (c.shown ? bare({ ...c, shown: undefined }) : c)), date: today(), look_back: pickOf(next) ? next.look_back : undefined })
}
/** One component took the place of another: the new one is the answer now, and the old one was before it. A decision that had the old one as its answer goes on, and otherwise there is a new one. */
export function replaced(list: Decision[], from: { id: string; name: string }, to: { id: string; name: string }, id: string): { list: Decision[]; id: string } {
  const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase(), was = list.find((d) => !d.status && (d.on === from.id || d.on === to.id) && same(pickOf(d)?.text ?? '', from.name)), had = was?.choices.find((c) => same(c.text, to.name))
  if (!was || (!had && was.choices.length >= CHOICES)) return { id, list: [...list, { id, on: to.id, choices: [{ id: 'a', text: to.name }], picked: 'a', date: today(), before: [{ answer: from.name, until: today() }] }] }
  const pick = had ?? { id, text: to.name }, next = bare({ ...again(was), on: to.id, was: undefined, choices: had ? was.choices : [...was.choices, pick], picked: pick.id, date: today() })
  return { id: was.id, list: list.map((d) => (d === was ? next : d)) }
}

/** For a copy that goes to another board: the decisions about what is copied, and those that choose between projects in it. A project that was not chosen stays in sight there when the one that was chosen does not come along. */
export const taken = (list: Decision[], to: Map<string, string>) => list.filter((d) => (d.on ? to.has(d.on) : d.choices.some((c) => c.project && to.has(c.project)))).map((d) => { const won = pickOf(d)?.project, alone = !!d.picked && !(won && to.has(won)); return bare({ ...d, on: d.on && to.get(d.on), was: undefined, choices: d.choices.map((c) => { const project = c.project && to.get(c.project); return bare({ ...c, project, shown: project && alone ? true as const : c.shown }) }) }) })
/** Decisions that come in with a copy. A board has each one once, so a copy in the same board brings none, and after a cut they go along to the new place. */
export function bring(list: Decision[], came: Decision[], is: (id: string) => boolean): Decision[] {
  const by = new Map(came.map((d) => [d.id, d])), had = new Set(list.map((d) => d.id))
  return [...list.map((d) => {
    const c = by.get(d.id)
    if (!c) return d
    const on = d.on && !is(d.on) && c.on ? c.on : d.on
    return bare({ ...d, on, was: on === d.on ? d.was : undefined, choices: d.choices.map((x) => { const p = c.choices.find((y) => y.id === x.id)?.project; return x.project && p && !is(x.project) ? { ...x, project: p } : x }) })
  }), ...came.filter((d) => !had.has(d.id))]
}

// ---- What the board shows
/** One thing under a component or beside a project: a note, a question, or an answer with its reason in grey. */
export type Line = { id: string; kind: PinKind | 'tech' | 'more'; text: string; why?: string }
/** The most lines under one thing. A reason is a line too. */
export const LINES = 4
export function linesOf(n: BNode, mine: Decision[]): Line[] {
  const all: Line[] = [
    ...mine.filter(isOpen).map((d) => ({ id: d.id, kind: 'question' as const, text: asks(d) })),
    // The status itself is already on the component.
    ...mine.filter(isDecided).map((d) => { const c = pickOf(d)!; return d.status ? { id: d.id, kind: 'decision' as const, text: c.yes! } : { id: d.id, kind: 'decision' as const, text: c.text, why: c.yes } }),
    ...(n.data.pins ?? []).map(({ id, kind, ...p }) => ({ id, kind, text: shownText(p) })),
  ]
  let used = 0, some = 0
  while (some < all.length && used + (all[some].why ? 2 : 1) <= LINES) used += all[some++].why ? 2 : 1
  // What it is built with is one more line, and always the first.
  const rest = all.slice(some), tech: Line[] = n.data.tech?.length ? [{ id: 'tech', kind: 'tech', text: n.data.tech.map(techText).join(' · ') }] : []
  return rest.length ? [...tech, ...all.slice(0, some), { id: 'more', kind: 'more', text: `+${rest.length}`, why: rest.map((l) => l.text).join('\n') }] : [...tech, ...all]
}
let kept: { nodes?: BNode[]; list?: Decision[]; out?: BNode[] } = {}
const made = new WeakMap<BNode, { list: Decision[]; to: BNode }>()
/** Gives the components, areas and projects their lines, only to draw them. */
export function withLines(nodes: BNode[], list: Decision[] = []): BNode[] {
  if (kept.out && kept.nodes === nodes && kept.list === list) return kept.out
  const on = new Map<string, Decision[]>()
  for (const d of list) if (d.on) on.set(d.on, [...(on.get(d.on) ?? []), d])
  const out = nodes.map((n) => {
    if (!n.data.pins?.length && !n.data.tech?.length && !on.has(n.id)) return n
    const was = made.get(n)
    if (was?.list === list) return was.to
    const lines = linesOf(n, on.get(n.id) ?? []), to = lines.length ? { ...n, data: { ...n.data, lines } } : n
    made.set(n, { list, to })
    return to
  })
  kept = { nodes, list, out }
  return out
}
