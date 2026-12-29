// Writing decisions and short notes, and the list of all of them.
import { Fragment, useRef, useState } from 'react'
import { stage } from './control'
import { corrected, readCost, retyped, shownText, withCost } from './costs'
import { CostChips, TotalLine, understood } from './costview'
import { ANSWER, QUESTION, REASON, asks, bare, isDecided, isDue, isOpen, notPicked, pickOf, suggestionOf, type Decision } from './decisions'
import { openCompare } from './compare'
import { aboutOf, openDecision } from './deciding'
import { shown, within } from './flow'
import { OutcomeLine, useToday } from './lookback'
import { setAside } from './options'
import { PinIcon } from './pins'
import { PIN, PINS, abs, isBox, pinKinds, projectOf, size, uid, useBoard, type BNode, type Pin, type PinKind } from './store'

const hints: Record<PinKind, string> = { cost: 'About €40 a month', decision: 'Use one database for both', risk: 'Stops when the key expires', question: 'Who approves this?', note: 'Moves in March' }
const isNote = (k: PinKind) => k !== 'decision' && k !== 'question'

/** The decisions and notes of one thing, or decisions about the whole board: change, remove, add. */
export function NotesEditor({ n }: { n?: BNode }) {
  const S = useBoard.getState(), decisions = useBoard((s) => s.decisions), [kind, setKind] = useState<PinKind>('decision'), [text, setText] = useState(''), [why, setWhy] = useState(''), pins = n?.data.pins ?? [], mine = n ? decisions.filter((d) => d.on === n.id && !d.status) : [], full = isNote(kind) && pins.length >= PINS, max = kind === 'decision' ? ANSWER : kind === 'question' ? QUESTION : PIN, long = text.trim().length > max, was = useRef<Pin>(undefined)
  /** What is typed over is the note as it stands on the board. */
  const said = (p: Pin) => corrected(p) ?? p.text
  const add = () => {
    const t = text.trim(); if (!t || long) return
    if (kind === 'question') S.setDecision(bare({ id: uid(), on: n?.id, question: t, choices: [] }))
    else if (kind === 'decision') S.setDecision(bare({ id: uid(), on: n?.id, choices: [bare({ id: 'a', text: t, yes: why.trim() || undefined })], picked: 'a' }))
    else if (n) { const pin: Pin = { id: uid(), kind, text: t }, cost = kind === 'cost' ? readCost(t).cost : undefined; S.setPins(n.id, [...pins, cost ? withCost(pin, cost) : pin]) }
    setText(''); setWhy('')
  }
  return (
    <fieldset className="noteseditor"><legend>{n ? 'Decisions and notes' : 'About the whole board'}</legend>{n?.type === 'project' && <TotalLine id={n.id} />}
      {mine.map((d) => { const c = pickOf(d); return <button key={d.id} className={`decline ${c ? 'n-decision' : 'n-question'}`} data-decision={d.id} title="Open it, to choose or to say why" onClick={() => openDecision(d.id)}><PinIcon kind={c ? 'decision' : 'question'} /><span>{c?.text ?? asks(d)}{c?.yes && <small>{c.yes}</small>}</span>{!c && <em>Decide</em>}</button> })}
      {n && pins.map((p) => <Fragment key={p.id}><div className={`noteline n-${p.kind}`}><PinIcon kind={p.kind} />
        <textarea rows={1} aria-label={`${pinKinds.find((k) => k.id === p.kind)!.name}`} maxLength={Math.max(PIN, said(p).length)} value={said(p)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur() } }} onChange={(e) => S.setPins(n.id, pins.map((x) => (x.id === p.id ? retyped(was.current?.id === p.id ? was.current : { ...x, text: said(x) }, e.target.value.replace(/\n/g, ' ')) : x)), p.id)} onFocus={() => { was.current = { ...p, text: said(p) } }} onBlur={() => { if (!p.text.trim()) S.setPins(n.id, pins.filter((x) => x.id !== p.id)) }} />
        <button aria-label="Remove this note" title="Remove" data-do="remove-note" onClick={() => S.setPins(n.id, pins.filter((x) => x.id !== p.id))}>×</button></div>{p.kind === 'cost' && <CostChips n={n} p={p} />}</Fragment>)}
      <form onSubmit={(e) => { e.preventDefault(); add() }}>
        <div className="notekinds" role="group" aria-label="What to add">{pinKinds.filter((k) => n || !isNote(k.id)).map((k) => <button type="button" key={k.id} data-note={k.id} className={`n-${k.id}`} aria-pressed={kind === k.id} onClick={() => setKind(k.id)}><PinIcon kind={k.id} />{k.name}</button>)}</div>
        {full ? <p className="hintline">Four notes is the most, so they stay easy to read.</p> : <div className="noteadd">
          <input id="new-note" aria-label={`New ${pinKinds.find((k) => k.id === kind)!.name.toLowerCase()}`} placeholder={hints[kind]} maxLength={max} value={text} onChange={(e) => setText(e.target.value)} />
          {kind === 'decision' && <input id="new-why" aria-label="Why" placeholder="Why? (optional)" maxLength={REASON} value={why} onChange={(e) => setWhy(e.target.value)} />}
          <button className="solid" data-do="add-note" disabled={!text.trim() || long}>Add</button>{long && <p className="hintline" role="status">Keep it to {max} characters.</p>}</div>}{!full && kind === 'cost' && text.trim() && <p className="hintline newcost" role="status">{understood(readCost(text))}</p>}
      </form>
    </fieldset>
  )
}

/** Brings projects into sight in this window. One that was not chosen is only shown for now. */
export function reveal(ids: string[]) {
  const S = useBoard.getState(), out = (id: string) => !within(useBoard.getState()).nodes.some((m) => m.id === id), homes = [...new Set(ids.filter(out).map((id) => projectOf(S.nodes, id)?.id ?? id))]
  if (!homes.length) return
  if (S.only) S.setOnly()
  if (homes.some((id) => S.hidden.includes(id))) S.setHidden([])
  const aside = setAside(useBoard.getState()).filter((id) => homes.includes(id))
  if (aside.length) S.setPeek([...S.peek, ...aside])
}
/** Goes to something, wherever it can be seen. */
export function goTo(n: BNode) {
  const S = useBoard.getState(), seen = () => shown().nodes.find((m) => m.id === n.id)
  if (S.view === 'services') S.setView('flow')
  reveal([n.id])
  if (!seen() && useBoard.getState().plain) S.setPlain(false)
  if (!seen()) S.setView('boxes')
  S.select([n.id])
  setTimeout(() => { const m = seen(); if (!m) return; const p = abs(shown().nodes, m), s = size(m); if (isBox(m)) void stage.flow?.fitBounds({ ...p, width: s.w, height: s.h }, { duration: 400, padding: 0.06 }); else void stage.flow?.setCenter(p.x + s.w / 2, p.y + s.h / 2 + 40, { zoom: 1, duration: 400 }) }, 60)
}

/** One decision in the list. What it is about takes you there, and the rest opens it. */
function Card({ d, nodes, due }: { d: Decision; nodes: BNode[]; due?: boolean }) {
  const n = nodes.find((m) => m.id === d.on), about = aboutOf(d, nodes), c = pickOf(d), hint = suggestionOf(d), not = notPicked(d), open = () => (d.status && n ? goTo(n) : d.choices.some((x) => x.project) ? openCompare(d.id) : openDecision(d.id))
  return <li className={c ? 'n-decision' : 'n-question'}>
    {about && (n ? <button className="about" title="Show it on the board" onClick={() => goTo(n)}>{about}</button> : <p className="about">{about}</p>)}
    {c && d.question && <p className="about">{d.question}</p>}
    <button className="answer" data-decision={d.id} onClick={open}><PinIcon kind={c ? 'decision' : 'question'} /><b>{c?.text ?? asks(d)}</b></button>
    {c?.yes && <p>{c.yes}</p>}
    {hint && <small>Claude suggests: {hint.text}</small>}
    {not.length > 0 && <small>Not chosen: {not.map((x) => x.text).join(', ')}</small>}
    <OutcomeLine d={d} />
    {due && <button className="solid" data-do="look-back" aria-label={`Look back: ${c!.text}`} onClick={open}>Look back</button>}
    {!c && <button className="solid" data-do="decide" aria-label={`Decide: ${asks(d)}`} onClick={open}>Decide</button>}
  </li>
}

export function Notes({ close }: { close(): void }) {
  const nodes = useBoard((s) => s.nodes), decisions = useBoard((s) => s.decisions), readOnly = useBoard((s) => s.readOnly), [only, setOnly] = useState<PinKind>(), picked = nodes.filter((n) => n.selected), one = picked.length === 1 && !readOnly ? picked[0] : undefined
  const all = nodes.flatMap((n) => (n.data.pins ?? []).map((p) => ({ n, p }))), kinds = pinKinds.map((k) => ({ ...k, list: all.filter((x) => x.p.kind === k.id) })).filter((k) => k.list.length)
  const day = useToday(), due = decisions.filter((d) => isDue(d, day)).sort((a, b) => a.look_back!.localeCompare(b.look_back!)), open = decisions.filter(isOpen), unsure = nodes.filter((n) => n.data.status === 'undecided'), decided = decisions.filter((d) => isDecided(d) && !due.includes(d)).sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '')), waits = open.length + unsure.length, some = waits + due.length + decided.length
  const chips = [...(some ? [{ id: 'decision' as PinKind, text: `Decisions ${some}` }] : []), ...kinds.map((k) => ({ id: k.id, text: `${k.many} ${k.list.length}` }))], chosen = chips.some((k) => k.id === only) ? only : undefined, has = (k: PinKind) => !chosen || chosen === k
  return (
    <aside className="details notes" aria-label="Decisions and notes">
      <div className="row head"><h2>Decisions and notes</h2><button onClick={close}>Close</button></div>
      {one ? <><p className="noteon">On <b>{one.data.label}</b></p><NotesEditor key={one.id} n={one} /></> : !readOnly && <><p className="hintline">Select a component or a project to write about it.</p><details className="fold" open={!chips.length || undefined}><summary data-do="about-board">Write about the whole board</summary><NotesEditor /></details></>}
      {chips.length > 1 && <div className="chips notefilter" role="group" aria-label="Show"><button aria-pressed={!chosen} onClick={() => setOnly(undefined)}>All</button>{chips.map((k) => <button key={k.id} aria-pressed={chosen === k.id} onClick={() => setOnly(chosen === k.id ? undefined : k.id)}>{k.text}</button>)}</div>}
      {has('decision') && waits > 0 && <section data-list="open"><h3>Still open <small>{waits}</small></h3><ul className="declist">{open.map((d) => <Card key={d.id} d={d} nodes={nodes} />)}
        {unsure.map((n) => <li key={n.id} className="n-question"><p className="about">Marked Undecided</p><button className="answer" data-undecided={n.id} title="Show it on the board" onClick={() => goTo(n)}><PinIcon kind="question" /><b>{n.data.label}</b></button></li>)}</ul></section>}
      {has('decision') && due.length > 0 && <section data-list="back"><h3>Look back <small>{due.length}</small></h3><ul className="declist">{due.map((d) => <Card key={d.id} d={d} nodes={nodes} due />)}</ul></section>}
      {has('decision') && decided.length > 0 && <section data-list="decided"><h3>Decided <small>{decided.length}</small></h3><ul className="declist">{decided.map((d) => <Card key={d.id} d={d} nodes={nodes} />)}</ul></section>}
      {kinds.filter((k) => has(k.id)).map((k) => <section key={k.id}><h3>{k.many}</h3><ul className="notelist">{k.list.map(({ n, p }) => { const home = n.type === 'project' ? undefined : projectOf(nodes, n.id)
        return <li key={n.id + p.id}><button className={`n-${p.kind}`} onClick={() => goTo(n)}><PinIcon kind={p.kind} /><span><b>{shownText(p)}</b><small>{n.data.label}{home ? `, ${home.data.label}` : ''}</small></span></button></li> })}</ul></section>)}
      {!chips.length && <p className="none">Nothing here yet. Write down what you decided and why, what is still open, and what someone should know at a glance, such as a cost or a risk.</p>}
    </aside>
  )
}
