// Projects that are choices of a decision: which was chosen, and which are out of sight because they were not.
// It all follows from the decisions on the board, so every window shows the same, and undo takes it back.
import { isOpen, pickOf, suggestionOf, type Decision } from './decisions'
import type { BNode } from './store'

/** The most options next to each other. */
export const COLUMNS = 4
export type Mark = 'chosen' | 'suggested' | 'not'
export const markName: Record<Mark, string> = { chosen: 'Chosen', suggested: 'Suggested', not: 'Not chosen' }
/** The decisions a project is a choice of. */
export const about = (list: Decision[], project: string) => list.filter((d) => !d.status && d.choices.some((c) => c.project === project))

type Marks = { marks: Map<string, Mark>; away: Set<string> }
const kept = new WeakMap<Decision[], Marks>()
/** In several decisions at once, chosen in one of them comes first, and what is still being chosen stays in sight. */
export function marksOf(list: Decision[]): Marks {
  const was = kept.get(list)
  if (was) return was
  const marks = new Map<string, Mark>(), chosen = new Set<string>(), hinted = new Set<string>(), asked = new Set<string>(), not = new Set<string>(), away = new Set<string>()
  for (const d of list) if (!d.status) for (const c of d.choices) if (c.project) {
    if (isOpen(d)) { asked.add(c.project); if (suggestionOf(d) === c) hinted.add(c.project) }
    else if (pickOf(d) === c) chosen.add(c.project)
    else { not.add(c.project); if (!c.shown) away.add(c.project) }
  }
  for (const id of not) if (!asked.has(id)) marks.set(id, 'not')
  for (const id of hinted) marks.set(id, 'suggested')
  for (const id of chosen) marks.set(id, 'chosen')
  const out = { marks, away: new Set([...away].filter((id) => marks.get(id) === 'not')) }
  kept.set(list, out)
  return out
}
/** The decision that a mark comes from, for opening its table. */
export function markedBy(list: Decision[], project: string): Decision | undefined {
  const all = about(list, project), mark = marksOf(list).marks.get(project), is = (d: Decision) => (mark === 'chosen' ? pickOf(d)?.project === project : mark === 'suggested' ? suggestionOf(d)?.project === project : true)
  return all.find(is) ?? all[0]
}

type Sight = { nodes: BNode[]; decisions: Decision[]; hidden?: string[]; peek?: string[] }
/** Projects that are out of sight only because another one was chosen. Never so many that nothing is left to see. */
export function setAside({ nodes, decisions, hidden = [], peek = [] }: Sight): string[] {
  const { away } = marksOf(decisions)
  if (!away.size) return []
  const all = nodes.filter((n) => n.type === 'project'), out = all.filter((n) => away.has(n.id) && !peek.includes(n.id)).map((n) => n.id)
  return all.some((n) => !hidden.includes(n.id) && !out.includes(n.id)) ? out : []
}
/** Everything out of sight: what the person hid in this window, and what was not chosen. */
export const hiddenOf = (s: Sight): string[] => { const aside = setAside(s); return aside.length ? [...new Set([...(s.hidden ?? []), ...aside])] : s.hidden ?? [] }
/** Shows projects that were not chosen, or puts them out of sight again. */
export const withShown = (list: Decision[], ids: string[], shown: boolean): Decision[] => list.map((d) => (d.status || !pickOf(d) || !d.choices.some((c) => c.project && ids.includes(c.project) && c.id !== d.picked && !!c.shown !== shown) ? d
  : { ...d, choices: d.choices.map((c) => { if (!c.project || !ids.includes(c.project) || c.id === d.picked) return c; const { shown: _, ...rest } = c; return shown ? { ...rest, shown: true } : rest }) }))
/** Was not chosen, and is only in sight because someone wanted to see it. */
export const shownAnyway = (nodes: BNode[], decisions: Decision[], id: string) => setAside({ nodes, decisions: withShown(decisions, [id], false) }).includes(id)
