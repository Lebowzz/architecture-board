// Options side by side: the projects that are choices of one decision, in a table that is filled in on the spot.
import { usedTech } from './tech'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { create } from 'zustand'
import { amountText, many, partsText, type Sum, type Total } from './costs'
import { CostParts, totalOf } from './costview'
import { Field, dayText, openDecision } from './deciding'
import { ANSWER, CHOICES, QUESTION, REASON, asks, bare, isEmpty, isOpen, pickOf, suggestionOf, type Choice, type Decision } from './decisions'
import { goTo } from './notespanel'
import { COLUMNS, markName, markedBy, setAside, withShown, type Mark } from './options'
import { PIN, PINS, inOrder, uid, useBoard, withInside, type BNode, type Pin } from './store'
import './compare.css'

/** The decision whose table is open, or the projects that are about to be compared. */
export const useCompare = create<{ id?: string; ask?: string[] }>(() => ({}))
let from: Element | null = null
export function openCompare(id: string) {
  if (!useCompare.getState().id) from = document.activeElement
  openDecision(); useBoard.getState().select([]); useCompare.setState({ id, ask: undefined })
}
export function closeCompare() {
  if (!useCompare.getState().id) return
  useCompare.setState({ id: undefined })
  setTimeout(() => { if (from instanceof HTMLElement && from.isConnected && document.activeElement === document.body) from.focus({ preventScroll: true }); from = null })
}
export const askCompare = (ids: string[]) => useCompare.setState({ ask: ids })

/** Shows projects that were not chosen, or puts them away again, in every window. An older version cannot be changed, so there it is only for this window. */
export function showOptions(ids: string[], on = true) {
  const S = useBoard.getState()
  if (S.readOnly) { S.setPeek(on ? [...S.peek, ...ids] : S.peek.filter((id) => !ids.includes(id))); return }
  S.hush(); S.setPeek(S.peek.filter((id) => !ids.includes(id)))
  const next = withShown(S.decisions, ids, on)
  if (next.some((d, i) => d !== S.decisions[i])) { S.remember(); useBoard.setState({ decisions: next }) }
}
/** Chooses, or takes the choice back. What was not chosen goes out of sight by itself. */
export function choose(d: Decision, c?: Choice) {
  const S = useBoard.getState()
  S.setPeek([]); S.setDecision(bare({ ...d, picked: c?.id }))
  const now = useBoard.getState(), gone = setAside(now).filter((id) => d.choices.some((x) => x.project === id)).length
  if (c && gone) S.say(`Chosen: ${c.text}. ${gone === 1 ? 'The other one is' : 'The others are'} hidden, with ${gone === 1 ? 'its name' : 'their names'} at the top`, true)
}
/** Starts a project for a choice that was only a name. One step to undo. */
function draw(d: Decision, c: Choice) {
  const S = useBoard.getState(), id = S.addProject(c.text), kept = !!pickOf(d) && d.picked !== c.id
  useBoard.setState((s) => ({ decisions: s.decisions.map((x) => (x.id === d.id ? { ...x, choices: x.choices.map((y) => (y.id === c.id ? bare({ ...y, project: id, shown: kept ? true as const : undefined }) : y)) } : x)) }))
  closeCompare(); goTo(useBoard.getState().nodes.find((n) => n.id === id)!)
}

/** “Chosen” beside the name of a project. Opens the table it comes from. */
export function MarkButton({ id, mark, label, slim }: { id: string; mark: Mark; label: string; slim: string }) {
  return <button className={`mark nodrag m-${mark} ${slim}`} data-do="open-compare" aria-label={`${label}: ${markName[mark].toLowerCase()}. Compare the options`} title="Compare the options" onPointerDown={(e) => e.stopPropagation()} onKeyDown={(e) => { if (e.key !== 'Escape') e.stopPropagation() }} onClick={(e) => { e.stopPropagation(); const d = markedBy(useBoard.getState().decisions, id); if (d) openCompare(d.id) }}><Sign mark={mark} /><span>{markName[mark]}</span></button>
}
const signs: Record<Mark, string> = { chosen: 'M4 10.500l4 4 8-9', suggested: 'M10 3l2 5 5 2-5 2-2 5-2-5-5-2 5-2z', not: 'M5 5l10 10M15 5L5 15' }
export const Sign = ({ mark }: { mark: Mark }) => <svg className="sign" viewBox="0 0 20 20" aria-hidden="true"><path d={signs[mark]} /></svg>

// ---- Asking what to compare
export function AskCompare() {
  const ask = useCompare((s) => s.ask)
  return ask ? <Asking first={ask} /> : null
}
function Asking({ first }: { first: string[] }) {
  const projects = inOrder(useBoard((s) => s.nodes)), decisions = useBoard((s) => s.decisions), ref = useRef<HTMLDialogElement>(null)
  // With two projects on the board, it is clear which ones.
  const [on, setOn] = useState(() => (projects.length === 2 ? projects.map((p) => p.id) : first).slice(0, COLUMNS)), [names, setNames] = useState<string[]>([]), [name, setName] = useState(''), [question, setQuestion] = useState('')
  useEffect(() => { ref.current!.showModal() }, [])
  const picked = projects.filter((p) => on.includes(p.id)), count = picked.length + names.length, there = picked.length > 1 ? decisions.find((d) => isOpen(d) && picked.every((p) => d.choices.some((c) => c.project === p.id))) : undefined
  const addName = () => { const t = name.trim(); if (!t || count >= COLUMNS) return; setNames([...names, t]); setName('') }
  const go = () => {
    const extra = name.trim() && count < COLUMNS ? [...names, name.trim()] : names, all = picked.length + extra.length
    if (!question.trim() || all < 2) return
    const id = uid()
    useBoard.getState().setDecision({ id, question: question.trim(), choices: [...picked.map((p): Choice => ({ id: uid(), text: p.data.label.trim() || 'Project', project: p.id })), ...extra.map((text): Choice => ({ id: uid(), text }))] })
    ref.current!.close(); openCompare(id)
  }
  return (
    <dialog ref={ref} className="askcompare" aria-labelledby="compare-title" onClose={() => useCompare.setState({ ask: undefined })}>
      <form onSubmit={(e) => { e.preventDefault(); go() }}>
        <h2 id="compare-title">Compare as options</h2>
        <label htmlFor="compare-question">What do you have to choose?</label><input id="compare-question" autoFocus maxLength={QUESTION} placeholder="How do we take orders online?" value={question} onChange={(e) => setQuestion(e.target.value)} />
        {there && <p className="hintline">These are already compared in “{asks(there)}”. <button type="button" onClick={() => { ref.current!.close(); openCompare(there.id) }}>Open it</button></p>}
        <fieldset><legend>Options</legend>{projects.map((p) => <label key={p.id} className="check"><input type="checkbox" data-option={p.id} checked={on.includes(p.id)} disabled={!on.includes(p.id) && count >= COLUMNS} onChange={(e) => setOn(e.target.checked ? [...on, p.id] : on.filter((x) => x !== p.id))} /><i style={{ background: p.data.color }} />{p.data.label}</label>)}
          {names.map((n, i) => <div key={i} className="onlyname"><span>{n}</span><button type="button" aria-label={`Remove ${n}`} title="Remove" onClick={() => setNames(names.filter((_, k) => k !== i))}>×</button></div>)}
          {count < COLUMNS ? <div className="noteadd"><input id="compare-name" aria-label="An option that is only a name" placeholder="Something not drawn, only its name" maxLength={ANSWER} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addName() } }} /><button type="button" disabled={!name.trim()} onClick={addName}>Add</button></div> : <p className="hintline">Four options next to each other is the most.</p>}</fieldset>
        <div className="row"><button type="button" onClick={() => ref.current!.close()}>Cancel</button><button className="solid" data-do="start-compare" disabled={!question.trim() || count + (name.trim() && count < COLUMNS ? 1 : 0) < 2}>Compare</button></div>
      </form>
    </dialog>
  )
}

// ---- The table
const counted = (n: number) => n.toLocaleString('en-US')
/** What an option costs. What is not known is said, and never read as nothing. */
function Money({ t, per }: { t?: Total; per: Sum['per'] }) {
  const s = t?.sums.filter((x) => x.per === per) ?? [], one = (x: Sum, first: boolean) => `${x.estimate ? (first ? 'About ' : 'about ') : ''}${amountText(x)}${x.unit === 'days' ? ' of work' : ''}`
  return s.length ? <><b className="amount">{one(s[0], true)}</b>{s.slice(1).map((x) => <small key={x.unit}>and {one(x, false)}</small>)}</> : <span className="unknown">{t?.sums.length && t.priced === t.parts && !t.missed.some((m) => !m.out) ? 'None noted' : 'Not known'}</span>
}
/** A field that adds something when it is left or Enter is pressed. */
function AddField({ label, max, add }: { label: string; max: number; add(text: string): void }) {
  const [text, setText] = useState(''), done = () => { const t = text.trim(); if (t) add(t); setText('') }
  return <input className="addfield" aria-label={label} placeholder={label} maxLength={max} value={text} onChange={(e) => setText(e.target.value)} onBlur={done} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); done() } }} />
}

export function CompareTable({ d }: { d: Decision }) {
  const nodes = useBoard((s) => s.nodes), decisions = useBoard((s) => s.decisions), uses = useBoard((s) => s.uses), off = useBoard((s) => !!s.readOnly), S = useBoard.getState(), head = useRef<HTMLHeadingElement>(null)
  const chosen = pickOf(d), hint = suggestionOf(d), [made, setMade] = useState<string | null>(), [cols, setCols] = useState<string[]>([]), [name, setName] = useState('')
  useEffect(() => { head.current?.focus({ preventScroll: true }) }, [d.id])
  const save = (next: Partial<Decision>, typing?: string) => S.setDecision(bare({ ...d, ...next }), typing), change = (c: Choice, to: Partial<Choice>, typing: string) => save({ choices: d.choices.map((x) => (x.id === c.id ? bare({ ...x, ...to }) : x)) }, `${c.id} ${typing}`)
  // At most four next to each other. The one that was chosen is always there.
  const first = [...(chosen ? [chosen] : []), ...d.choices.filter((c) => c !== chosen)].slice(0, COLUMNS).map((c) => c.id), asked = cols.filter((id) => d.choices.some((c) => c.id === id)), on = d.choices.length <= COLUMNS ? d.choices.map((c) => c.id) : asked.length ? [...asked, ...first.filter((id) => !asked.includes(id))].slice(0, COLUMNS) : first
  const options = d.choices.filter((c) => on.includes(c.id)).map((c) => {
    const p = nodes.find((n) => n.id === c.project && n.type === 'project'), inside = p ? withInside(nodes, [p.id]) : new Set<string>(), all = nodes.filter((n) => inside.has(n.id)), mark: Mark | undefined = chosen ? (c === chosen ? 'chosen' : 'not') : c === hint ? 'suggested' : undefined
    return { c, p, mark, tech: usedTech(all.map((n) => n.data)), t: p && totalOf(p.id, { nodes, uses }), gone: !!c.project && !p, risks: all.flatMap((n) => (n.data.pins ?? []).filter((x) => x.kind === 'risk').map((x) => ({ n, x }))), open: decisions.filter((x) => x.id !== d.id && isOpen(x) && inside.has(x.on ?? '')), unsure: all.filter((n) => n.data.status === 'undecided') }
  })
  type Option = (typeof options)[number]
  const without = (c: Choice) => { const next = { choices: d.choices.filter((x) => x.id !== c.id), picked: chosen === c ? undefined : d.picked, suggested: d.suggested === c.id ? undefined : d.suggested }; if (isEmpty({ ...d, ...next })) { S.removeDecision(d.id); closeCompare() } else save(next) }
  const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()
  /** A project joins, in the place of its name when that was already there. */
  const join = (p: BNode) => { const c = d.choices.find((x) => !x.project && same(x.text, p.data.label)); if (c) change(c, { project: p.id }, 'project'); else save({ choices: [...d.choices, { id: uid(), text: p.data.label.trim() || 'Project', project: p.id }] }) }
  const addName = () => { const text = name.trim(); if (!text) return; save({ choices: [...d.choices, { id: uid(), text }] }); setName('') }
  const free = inOrder(nodes).filter((p) => !d.choices.some((c) => c.project === p.id)), full = d.choices.length >= CHOICES
  const perUse = [...new Set(options.flatMap((o) => (o.t ? [...o.t.missed.flatMap((m) => m.uses ?? []), ...o.t.sums.flatMap((s) => s.lines.flatMap((l) => (l.times === undefined ? [] : many(l.cost.per))))] : [])))]
  const some = options.some((o) => o.t?.sums.length), missing = options.some((o) => !o.t || o.t.priced < o.t.parts || o.t.missed.some((m) => !m.out))
  const which = made === null ? undefined : options.find((o) => o.c.id === (made ?? chosen?.id) && o.t && (o.t.sums.length || o.t.missed.length))
  const setPins = (n: BNode, pins: Pin[], typing?: string) => S.setPins(n.id, pins, typing), leave = (n: BNode) => { closeCompare(); goTo(n) }
  const text = (o: Option, side: 'yes' | 'no', label: string) => (off ? o.c[side] || <span className="unknown">–</span> : <Field aria-label={`${label}: ${o.c.text}`} placeholder="A few words" max={REASON} value={o.c[side] ?? ''} set={(t) => change(o.c, { [side]: t }, side)} />)
  const row = (id: string, title: ReactNode, cell: (o: Option) => ReactNode) => <tr data-row={id}><th scope="row">{title}</th>{options.map((o) => <td key={o.c.id} data-option={o.c.text} className={o.mark === 'chosen' ? 'won' : ''}>{cell(o)}</td>)}</tr>
  return (
    <section className="compare" aria-label="Options side by side" onKeyDown={(e) => {
      if (e.key !== 'Escape') return
      e.stopPropagation(); if ((e.target as Element).matches('input, textarea')) (e.target as HTMLElement).blur(); else closeCompare()
    }}>
      <div className="comparesheet">
        <div className="comparehead"><div><h2 ref={head} tabIndex={-1}>{d.choices.length < 2 ? 'Options' : `${chosen ? 'Chosen from' : 'Choosing between'} ${d.choices.length}`}</h2>
          {off ? <p className="comparequestion">{asks(d)}</p> : <Field className="comparequestion" aria-label="Question" placeholder="What do you have to choose?" max={QUESTION} value={d.question ?? ''} set={(question) => save({ question }, 'question')} />}</div>
          <div className="row">{!off && <button data-do="compare-details" title={chosen ? 'How it turned out, what came before, and when to look back' : 'The same decision as a list'} onClick={() => { closeCompare(); openDecision(d.id) }}>{chosen ? 'Look back' : 'As a list'}</button>}<button data-do="close-compare" onClick={closeCompare}>Close</button></div></div>
        {d.choices.length > COLUMNS && <div className="chips" role="group" aria-label="Options in the table">{d.choices.map((c) => { const is = on.includes(c.id); return <button key={c.id} aria-pressed={is} disabled={is} onClick={() => { const keep = on.filter((id) => id !== chosen?.id); setCols([...(chosen ? [chosen.id] : []), ...keep.slice(0, COLUMNS - (chosen ? 2 : 1)), c.id]) }}>{c.text}</button> })}<small>Four at once is the most. Press a name to see that one.</small></div>}
        <table className={`n${options.length}`}>
          <thead><tr><td />{options.map((o) => <th key={o.c.id} scope="col" data-option={o.c.text} className={o.mark === 'chosen' ? 'won' : ''}>
            {options.some((x) => x.mark) && <p className={`optionmark m-${o.mark ?? 'none'}`}>{o.mark && <><Sign mark={o.mark} />{markName[o.mark]}{o.mark === 'chosen' && d.date ? `, ${dayText(d.date)}` : ''}</>}</p>}
            <div className="optionname">{o.p && <i style={{ background: o.p.data.color }} />}{o.p || off ? <b>{o.c.text}</b> : <Field aria-label="Option" max={ANSWER} value={o.c.text} set={(t) => change(o.c, { text: t }, 'text')} empty={() => without(o.c)} />}{!off && !chosen && <button className="quietly" aria-label={`Remove ${o.c.text} from the options`} title="Take it out of the options. Its drawing stays" onClick={() => without(o.c)}>×</button>}</div>
            <div className="optiondo">
              {!off && (!chosen || o.mark === 'chosen') && <button className={chosen ? '' : 'solid'} data-do={chosen ? 'change-choice' : 'choose-option'} aria-label={chosen ? `Change the choice. ${o.c.text} is chosen now` : `Choose ${o.c.text}`} title={chosen ? 'Choose again. The other options are shown again' : undefined} onClick={() => choose(d, chosen ? undefined : o.c)}>{chosen ? 'Change' : 'Choose this'}</button>}
              {o.mark !== 'chosen' && (o.p ? <button data-do="show-drawing" aria-label={`Show the drawing of ${o.c.text}`} onClick={() => leave(o.p!)}>Show the drawing</button> : !off && <button data-do="draw-it" title={o.gone ? 'Its drawing was removed. This starts a new one' : 'Starts a project with this name'} aria-label={`Draw ${o.c.text}`} onClick={() => draw(d, o.c)}>Draw it</button>)}
            </div></th>)}</tr></thead>
          <tbody>
            {row('yes', 'Why yes', (o) => text(o, 'yes', 'Why yes'))}
            {row('no', 'Why not', (o) => text(o, 'no', 'Why not'))}
            {options.some((o) => o.tech.length) && row('tech', 'Built with', (o) => o.tech.length ? <div className="cellitem">{o.tech.map((t) => t.tech.name).join(', ')}</div> : <span className="unknown">None noted</span>)}
            {row('month', <>Each month{perUse.filter((u) => uses[u] !== undefined).map((u) => <small key={u}>at {counted(uses[u])} {u}</small>)}</>, (o) => <><Money t={o.t} per="month" /><small>{o.t ? partsText(o.t) : o.gone ? 'Its drawing was removed' : 'Not drawn yet'}</small>{o.t && (o.t.sums.length > 0 || o.t.missed.length > 0) && <button className="linky" data-do="how-made" aria-expanded={which === o} aria-label={`How the costs of ${o.c.text} are made`} onClick={() => setMade(which === o ? null : o.c.id)}>How it is made</button>}</>)}
            {row('once', 'Once', (o) => <Money t={o.t} per="once" />)}
            {row('risks', 'Risks', (o) => <>{!o.risks.length && <span className={`unknown ${off || !o.p ? '' : 'inshot'}`}>None noted</span>}
              {o.risks.map(({ n, x }) => <div key={n.id + x.id} className="cellitem">{off ? x.text : <Field aria-label={`Risk of ${n.data.label}`} max={PIN} value={x.text} set={(t) => setPins(n, n.data.pins!.map((y) => (y.id === x.id ? { ...y, text: t } : y)), x.id)} empty={() => setPins(n, n.data.pins!.filter((y) => y.id !== x.id))} />}{n !== o.p && <small>{n.data.label}</small>}</div>)}
              {!off && o.p && (o.p.data.pins?.length ?? 0) < PINS && <AddField label={o.risks.length ? 'Another risk' : 'None noted. Add one'} max={PIN} add={(t) => setPins(o.p!, [...(o.p!.data.pins ?? []), { id: uid(), kind: 'risk', text: t }])} />}</>)}
            {row('open', 'Still open', (o) => <>{!o.open.length && !o.unsure.length && <span className={`unknown ${off || !o.p ? '' : 'inshot'}`}>None noted</span>}
              {o.open.map((x) => <button key={x.id} className="linky" disabled={off} title="Open it, to decide" onClick={() => { closeCompare(); openDecision(x.id) }}>{asks(x)}</button>)}
              {o.unsure.map((n) => <button key={n.id} className="linky" title="Marked Undecided. Show it on the board" onClick={() => leave(n)}>What happens to {n.data.label}?</button>)}
              {!off && o.p && <AddField label={o.open.length + o.unsure.length ? 'Another question' : 'None noted. Add one'} max={QUESTION} add={(t) => S.setDecision({ id: uid(), on: o.p!.id, question: t, choices: [] })} />}</>)}
          </tbody>
        </table>
        {some && missing && <p className="comparenote">Some costs are not known yet, so the totals cannot be compared fairly.</p>}
        {!off && !chosen && (full ? <p className="comparenote">Five options is the most in one decision.</p> : <form className="addoption" onSubmit={(e) => { e.preventDefault(); addName() }}><span>Add an option</span>{free.map((p) => <button type="button" key={p.id} data-join={p.id} onClick={() => join(p)}><i style={{ background: p.data.color }} />{p.data.label}</button>)}<input id="new-option" aria-label="A new option, only its name" placeholder="Only a name" maxLength={ANSWER} value={name} onChange={(e) => setName(e.target.value)} /><button data-do="add-option" disabled={!name.trim()}>Add</button></form>)}
        {which && <section className="howmade costs" aria-label={`How the costs of ${which.c.text} are made`}><h3>How the costs of {which.c.text} are made</h3><CostParts n={which.p!} go={leave} /></section>}
      </div>
    </section>
  )
}
