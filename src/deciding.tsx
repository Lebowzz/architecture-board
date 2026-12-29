// One decision, open in the panel on the right: the question, the choices, and why.
import { useEffect, useRef, useState } from 'react'
import { create } from 'zustand'
import { ANSWER, CHOICES, QUESTION, REASON, again, bare, follow, isEmpty, pickOf, type Choice, type Decision } from './decisions'
import { choose, openCompare } from './compare'
import { keepOrder } from './gap'
import { LookBack } from './lookback'
import { PinIcon } from './pins'
import { full, projectOf, uid, useBoard, type BNode, type Board } from './store'

/** The decision that is open in the panel. */
export const useDeciding = create<{ id?: string }>(() => ({}))
export const openDecision = (id?: string) => {
  const was = useDeciding.getState().id
  useDeciding.setState({ id })
  if (!id && was) setTimeout(() => document.querySelector<HTMLElement>(`[data-decision="${CSS.escape(was)}"]`)?.focus())
}
/** What a decision is about, in words. */
export const aboutOf = (d: Decision, nodes: BNode[]) => { const n = nodes.find((m) => m.id === d.on); return n ? n.data.label : d.on ? `${d.was ?? 'Something'} (removed)` : undefined }
export const dayText = (iso: string) => new Date(`${iso}T12:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

/** One short line that grows when it wraps. An older text that is longer than allowed stays whole until it is changed. */
export function Field({ value, max, set, empty, ...rest }: { value: string; max: number; set(text: string): void; /** It may not stay empty: what to do then */ empty?(): void; id?: string; 'aria-label': string; placeholder?: string; className?: string; autoFocus?: boolean }) {
  const [draft, setDraft] = useState<string>(), now = draft ?? value
  const leave = () => { setDraft(undefined); if (draft === undefined) return; if (!draft.trim() && empty) empty(); else if (draft !== draft.trim()) set(draft.trim()) }
  return <><textarea {...rest} rows={1} maxLength={Math.max(max, value.length)} value={now} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur() } }} onChange={(e) => { const t = e.target.value.replace(/\n/g, ' '); setDraft(t); if (t.trim() || !empty) set(t) }} onBlur={leave} />
    {value.length > max && <small className="long">This is longer than {max} characters. It stays whole until you change it.</small>}</>
}

export function DecisionPanel({ d }: { d: Decision }) {
  const nodes = useBoard((s) => s.nodes), S = useBoard.getState(), [more, setMore] = useState(''), head = useRef<HTMLHeadingElement>(null), about = aboutOf(d, nodes), chosen = pickOf(d)
  useEffect(() => { head.current?.focus({ preventScroll: true }) }, [d.id])
  // Choosing something else on the board shows that.
  const picked = nodes.filter((n) => n.selected).map((n) => n.id).join(), was = useRef(picked)
  useEffect(() => { if (picked !== was.current && picked && picked !== d.on) useDeciding.setState({ id: undefined }); was.current = picked }, [picked])
  const save = (next: Partial<Decision>, typing?: string) => S.setDecision(bare({ ...d, ...next }), typing), decideAgain = () => { S.setDecision(again(d)); head.current?.focus() }, change = (c: Choice, to: Partial<Choice>, typing: string) => save({ choices: d.choices.map((x) => (x.id === c.id ? bare({ ...c, ...to }) : x)) }, `${c.id} ${typing}`)
  const remove = () => { S.removeDecision(d.id); openDecision() }
  const without = (c: Choice) => { const next = { choices: d.choices.filter((x) => x.id !== c.id), picked: d.picked === c.id ? undefined : d.picked, suggested: d.suggested === c.id ? undefined : d.suggested }; if (isEmpty({ ...d, ...next })) remove(); else save(next) }
  const add = () => { const text = more.trim(); if (!text) return; save({ choices: [...d.choices, { id: uid(), text }] }); setMore('') }
  return (
    <aside className="details deciding" aria-label="Decision">
      <div className="row head"><h2 ref={head} tabIndex={-1}>{d.status ? 'Why this status' : about ? <>Decision on {about}</> : 'Decision'}</h2><button data-do="close-decision" onClick={() => openDecision()}>Back</button></div>
      {d.status ? <p className="noteon">{about}</p> : <><label htmlFor="dec-question">Question</label><Field id="dec-question" className="decquestion" aria-label="Question" placeholder="What do you have to choose?" max={QUESTION} value={d.question ?? ''} set={(question) => save({ question }, 'question')} empty={d.choices.length || d.before ? undefined : remove} /></>}
      {!d.status && d.choices.length > 1 && <button className="sidebyside" data-do="side-by-side" title="A table with the reasons, costs and risks of every choice" onClick={() => openCompare(d.id)}>Compare side by side</button>}
      <h3>{d.status ? 'Status' : 'Choices'}</h3>
      <ul className="choices">{d.choices.map((c) => {
        const on = c.id === chosen?.id, why = (side: 'yes' | 'no', label: string) => <div className="why"><span aria-hidden="true">{label}</span><Field aria-label={`${label}: ${c.text}`} placeholder="A few words, or leave it empty" max={REASON} value={c[side] ?? ''} set={(t) => change(c, { [side]: t }, side)} /></div>
        return <li key={c.id} data-choice={c.text} className={on ? 'on' : ''}>
          <div className="choicehead">{chosen && <PinIcon kind={on ? 'decision' : 'not'} />}{d.status ? <b>{c.text}</b> : <>{nodes.some((n) => n.id === c.project) ? <b title="The name of its project">{c.text}</b> : <Field aria-label="Choice" max={ANSWER} value={c.text} set={(text) => change(c, { text }, 'text')} empty={() => without(c)} />}<button aria-label={`Remove the choice ${c.text}`} title="Remove" onClick={() => without(c)}>×</button></>}</div>
          {c.id === d.suggested && !chosen && <p className="suggests">Claude suggests this</p>}
          {/* After choosing, why yes is about the winner and why not about the others. */}
          {(!chosen || on || c.yes) && why('yes', 'Why yes')}{!d.status && (!chosen || !on || c.no) && why('no', 'Why not')}
          {!d.status && <button className={chosen ? '' : 'solid'} data-do="choose" aria-pressed={on} aria-label={on ? `${c.text} is chosen. Press to take that back` : `Choose ${c.text}`} onClick={() => choose(d, on ? undefined : c)}>{on ? 'Chosen' : 'Choose this'}</button>}
        </li> })}</ul>
      {!d.status && (d.choices.length < CHOICES ? <><form className="noteadd" onSubmit={(e) => { e.preventDefault(); add() }}><input id="new-choice" aria-label={d.choices.length ? 'Another choice' : 'A choice'} placeholder={d.choices.length ? 'Another choice' : 'A choice'} maxLength={ANSWER} value={more} onChange={(e) => setMore(e.target.value)} /><button data-do="add-choice" disabled={!more.trim()}>Add</button></form>
        {d.choices.length < 2 && <p className="hintline">One choice is enough, if there was nothing else to choose from.</p>}</> : <p className="hintline">Five choices is the most.</p>)}
      {d.date && <p className="hintline">{chosen ? 'Decided' : 'Asked'} on {dayText(d.date)}</p>}
      {!d.status && <LookBack d={d} put={S.setDecision} again={decideAgain} />}
      <div className="foot"><button className="danger" data-do="remove-decision" onClick={remove}>Remove this decision</button></div>
    </aside>
  )
}

/** A Branch card that is not a step of the flow says what someone has to choose, so it can become a decision. Where that would be about, if it can. */
export function turnsInto({ nodes, edges }: Board, n: BNode): { on?: BNode } | undefined {
  if (n.data.kind !== 'decision' || (edges.some((e) => e.source === n.id) && edges.some((e) => e.target === n.id))) return undefined
  const near = edges.filter((e) => e.source === n.id || e.target === n.id).map((e) => nodes.find((m) => m.id === (e.source === n.id ? e.target : e.source))).find((m) => m && !['note', 'decision'].includes(m.data.kind)), on = near ?? projectOf(nodes, n.id)
  return on || !(n.data.detail || n.data.notes || n.data.pins) ? { on } : undefined
}
/** One step to undo. Longer text on the card goes to the background of what it was about, so nothing is lost. */
export function turnInto(n: BNode) {
  const S = useBoard.getState(), b = full(S), to = turnsInto(b, n); if (!to) return
  const d: Decision = bare({ id: uid(), on: to.on?.id, question: n.data.label, choices: [] }), extra = [n.data.detail, n.data.notes, ...(n.data.pins ?? []).map((p) => p.text)].filter(Boolean).join('\n')
  const next = keepOrder(b, new Set([n.id]), new Set())
  const nodes = next.nodes.map((m) => (m.id === to.on?.id ? { ...m, selected: true, data: extra ? { ...m.data, notes: [m.data.notes, `${n.data.label}: ${extra}`].filter(Boolean).join('\n\n') } : m.data } : m))
  // What was decided about the card is now about the same thing.
  S.replace({ nodes, edges: next.edges, decisions: [...follow(b.decisions.map((x) => (x.on === n.id && to.on && !x.status ? { ...x, on: to.on.id } : x)), b.nodes, nodes), d] }, `${n.data.label} is a decision now`)
  setTimeout(() => openDecision(d.id))
}
