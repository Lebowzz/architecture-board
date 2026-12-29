// Looking back at a decision: how it turned out, what came before it, and when to look at it again.
import { useEffect, useState } from 'react'
import { REASON, again, bare, isDue, later, pickOf, replaced, today, withOutcome, type Before, type Decision, type Outcome, type Turned } from './decisions'
import { Field, dayText, openDecision } from './deciding'
import { uid, useBoard, type Place } from './store'
import './lookback.css'

const outcomes: { id: Turned; name: string; says: string }[] = [{ id: 'right', name: 'Right', says: 'Turned out right' }, { id: 'partly', name: 'Partly', says: 'Turned out partly right' }, { id: 'wrong', name: 'Wrong', says: 'Turned out wrong' }]
const saysOf = (t?: Turned) => outcomes.find((o) => o.id === t)?.says
const reminders = [{ months: 3, name: 'In 3 months', remind: '3 months' }, { months: 12, name: 'In a year', remind: '1 year' }]

/** The day it is here, also when the window stays open overnight. */
export function useToday() {
  const [day, setDay] = useState(today)
  useEffect(() => {
    const look = () => setDay(today()), id = setInterval(look, 30000)
    addEventListener('focus', look); document.addEventListener('visibilitychange', look)
    return () => { clearInterval(id); removeEventListener('focus', look); document.removeEventListener('visibilitychange', look) }
  }, [])
  return day
}

const Turning = ({ o, set, about }: { o: Outcome; set(o: Outcome, typing?: string): void; about: string }) => <>
  <div className="chips turned" role="group" aria-label={`How did it turn out? ${about}`}>{outcomes.map((x) => <button key={x.id} data-turned={x.id} aria-pressed={o.turned === x.id} onClick={() => set({ turned: o.turned === x.id ? undefined : x.id, learned: o.learned })}>{x.name}</button>)}</div>
  {(o.turned || o.learned) && <Field className="learned" aria-label={`What we learned: ${about}`} placeholder="What did you learn? (optional)" max={REASON} value={o.learned ?? ''} set={(learned) => set({ turned: o.turned, learned }, 'learned')} />}
</>

const month = (iso: string, year = true) => new Date(`${iso}T12:00`).toLocaleDateString('en-GB', { month: 'short', ...(year ? { year: 'numeric' } : {}) })
const span = ({ date, until }: Before) => (!until ? date && `From ${month(date)}` : !date ? `Until ${month(until)}` : month(date) === month(until) ? month(until) : `${month(date, date.slice(0, 4) !== until.slice(0, 4))} to ${month(until)}`)

/** In the panel of one decision, under the choices. */
export function LookBack({ d, put, again }: { d: Decision; put(d: Decision, typing?: string): void; again(): void }) {
  const day = useToday(), chosen = pickOf(d), before = d.before ?? [], save = (next: Partial<Decision>, typing?: string) => put(bare({ ...d, ...next }), typing)
  const change = (i: number, to?: Outcome, typing?: string) => { const next = before.flatMap((b, k) => (k !== i ? [b] : to ? [bare({ ...b, ...to })] : [])); save({ before: next.length ? next : undefined }, typing && `before ${i} ${typing}`) }
  return <>
    {chosen && <fieldset><legend>How did it turn out?</legend><Turning o={d} about={chosen.text} set={(o, typing) => put(withOutcome(d, o), typing)} /></fieldset>}
    {before.length > 0 && <section className="before"><h3>Before this</h3><ul>{before.map((b, i) => <li key={`${i} ${b.answer}`} data-before={b.answer}>
      <div className="beforehead"><b>{b.answer}</b><button aria-label={`Remove ${b.answer} from before this`} title="Remove" onClick={() => change(i)}>×</button></div>
      {b.turned && <p className={`t-${b.turned}`}>{saysOf(b.turned)}</p>}
      {b.learned && <p>{b.learned}</p>}
      {(b.why || span(b)) && <small>{[span(b), b.why && `Why: ${b.why}`].filter(Boolean).join('. ')}</small>}
      <details><summary>{b.turned || b.learned ? 'Change how it turned out' : 'How did it turn out?'}</summary><Turning o={b} about={b.answer} set={(o, typing) => change(i, o, typing)} /></details>
    </li>)}</ul></section>}
    {chosen && <><fieldset><legend>Look back at it</legend><div className="chips" role="group" aria-label="Look back at it">
      <button data-remind="never" aria-pressed={!d.look_back} onClick={() => save({ look_back: undefined })}>Never</button>
      {reminders.map((r) => { const on = later(day, r.months); return <button key={r.months} data-remind={r.months} aria-pressed={d.look_back === on} onClick={() => save({ look_back: on })}>{r.name}</button> })}</div>
      {d.look_back && <p className="hintline">{isDue(d, day) ? 'It is in the list under Look back' : 'It moves to Look back in the list'}{isDue(d, day) ? ' since ' : ' on '}{dayText(d.look_back)}.</p>}</fieldset>
      <button data-do="decide-again" title="Opens the question again. This answer stays under Before this" onClick={again}>Decide again</button></>}
  </>
}

/** In the list: one grey line about how it turned out, or what was there before. */
export function OutcomeLine({ d }: { d: Decision }) {
  const b = d.before?.[0], now = [saysOf(d.turned), d.learned].filter(Boolean).join('. ')
  return <>{now && <small className="outcome">{now}</small>}{b && <small className="outcome">Before this: {b.answer}{b.turned ? `, ${saysOf(b.turned)!.toLowerCase()}` : ''}</small>}</>
}

/** Writes down that one component took the place of another. Right after that, it is the same step to undo. */
export function keepPlace({ from, to, past }: Place) {
  const S = useBoard.getState(), n = S.nodes.find((m) => m.id === to)
  if (!n) return undefined
  const next = replaced(S.decisions, from, { id: to, name: n.data.label }, uid())
  if (S.past.at(-1) !== past) S.remember()
  useBoard.setState({ decisions: next.list })
  return next.id
}
export const PlaceOffer = ({ place }: { place: Place }) => <button data-do="keep-place" title="The new one becomes the answer, and the old one stays under Before this" onClick={() => { const id = keepPlace(place); useBoard.getState().hush(); if (id) openDecision(id) }}>Write down why</button>

/** What Claude was asked to write down. Throws, in words for Claude, when that cannot be. */
export function lookedBack(d: Decision, a: { turned?: string; learned?: string; before?: number; remind?: string; again?: boolean }): Decision {
  if (d.status) throw new Error('This says why a component has its status, and there is nothing to look back at. Change it with update: status and why.')
  if (a.turned === undefined && a.learned === undefined && a.remind === undefined && !a.again) throw new Error('Say how it turned out, what was learned, when to look back, or again.')
  if (a.turned && !outcomes.some((o) => o.id === a.turned)) throw new Error('turned must be right, partly, wrong or empty.')
  const o = (b: Outcome): Outcome => ({ turned: a.turned === undefined ? b.turned : (a.turned as Turned) || undefined, learned: a.learned === undefined ? b.learned : a.learned || undefined })
  if (a.before !== undefined) {
    const was = d.before?.[a.before - 1]
    if (!was) throw new Error('There is no such earlier answer. before in get_board lists them, and 1 is the first of that list.')
    if (a.remind !== undefined || a.again) throw new Error('For an earlier answer, give only turned and learned.')
    return { ...d, before: d.before!.map((b) => (b === was ? bare({ ...b, ...o(b) }) : b)) }
  }
  if (!pickOf(d)) throw new Error(`This is still open, so there is nothing to look back at.${d.before ? ' For an earlier answer, give before.' : ' Use decide.'}`)
  const r = reminders.find((x) => x.remind === a.remind)
  if (a.remind && !r) throw new Error('remind must be "3 months", "1 year" or empty.')
  if (a.again && a.remind) throw new Error('A question that is open again has nothing to look back at yet. Give remind after it is decided.')
  let next = a.turned === undefined && a.learned === undefined ? d : withOutcome(d, o(d))
  if (a.remind !== undefined) next = bare({ ...next, look_back: r && later(today(), r.months) })
  return a.again ? again(next) : next
}
