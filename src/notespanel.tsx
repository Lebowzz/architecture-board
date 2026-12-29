// Writing the short notes, and the list of all of them.
import { Fragment, useRef, useState } from 'react'
import { stage } from './control'
import { shown, within } from './flow'
import { PinIcon } from './pins'
import { readCost, retyped, shownText, withCost } from './costs'
import { CostChips, TotalLine, understood } from './costview'
import { PIN, PINS, abs, isBox, pinKinds, projectOf, size, uid, useBoard, type BNode, type Pin, type PinKind } from './store'

const hints: Record<PinKind, string> = { cost: 'About €40 a month', decision: 'Use one database for both', risk: 'Stops when the key expires', question: 'Who approves this?', note: 'Moves in March' }

/** The notes of one thing: change, remove, add. */
export function NotesEditor({ n }: { n: BNode }) {
  const S = useBoard.getState(), [kind, setKind] = useState<PinKind>('cost'), [text, setText] = useState(''), pins = n.data.pins ?? [], was = useRef<Pin>(undefined)
  const add = () => { const t = text.trim(), pin: Pin = { id: uid(), kind, text: t }, cost = kind === 'cost' ? readCost(t).cost : undefined; if (t) { S.setPins(n.id, [...pins, cost ? withCost(pin, cost) : pin]); setText('') } }
  return (
    <fieldset className="noteseditor"><legend>Notes</legend>{n.type === 'project' && <TotalLine id={n.id} />}
      {pins.map((p) => <Fragment key={p.id}><div className={`noteline n-${p.kind}`}><PinIcon kind={p.kind} />
        <textarea rows={1} aria-label={`${pinKinds.find((k) => k.id === p.kind)!.name}`} maxLength={PIN} value={p.text} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur() } }} onChange={(e) => S.setPins(n.id, pins.map((x) => (x.id === p.id ? retyped(was.current?.id === p.id ? was.current : x, e.target.value.replace(/\n/g, ' ')) : x)), p.id)} onFocus={() => { was.current = p }} onBlur={() => { if (!p.text.trim()) S.setPins(n.id, pins.filter((x) => x.id !== p.id)) }} />
        <button aria-label="Remove this note" title="Remove" data-do="remove-note" onClick={() => S.setPins(n.id, pins.filter((x) => x.id !== p.id))}>×</button></div>{p.kind === 'cost' && <CostChips n={n} p={p} />}</Fragment>)}
      {pins.length < PINS ? <form onSubmit={(e) => { e.preventDefault(); add() }}>
        <div className="notekinds" role="group" aria-label="Kind of note">{pinKinds.map((k) => <button type="button" key={k.id} data-note={k.id} className={`n-${k.id}`} aria-pressed={kind === k.id} onClick={() => setKind(k.id)}><PinIcon kind={k.id} />{k.name}</button>)}</div>
        <div className="noteadd"><input id="new-note" aria-label="New note" placeholder={hints[kind]} maxLength={PIN} value={text} onChange={(e) => setText(e.target.value)} /><button className="solid" data-do="add-note" disabled={!text.trim()}>Add</button></div>{kind === 'cost' && text.trim() && <p className="hintline newcost" role="status">{understood(readCost(text))}</p>}
      </form> : <p className="hintline">Four is the most, so they stay easy to read.</p>}
    </fieldset>
  )
}

/** Goes to something, wherever it can be seen. */
export function goTo(n: BNode) {
  const S = useBoard.getState(), seen = () => shown().nodes.find((m) => m.id === n.id)
  if (S.view === 'services') S.setView('flow')
  if (!within(useBoard.getState()).nodes.some((m) => m.id === n.id)) { S.setOnly(); S.setHidden([]) }
  if (!seen() && useBoard.getState().plain) S.setPlain(false)
  if (!seen()) S.setView('boxes')
  S.select([n.id])
  setTimeout(() => { const m = seen(); if (!m) return; const p = abs(shown().nodes, m), s = size(m); if (isBox(m)) void stage.flow?.fitBounds({ ...p, width: s.w, height: s.h }, { duration: 400, padding: 0.06 }); else void stage.flow?.setCenter(p.x + s.w / 2, p.y + s.h / 2 + 40, { zoom: 1, duration: 400 }) }, 60)
}

export function Notes({ close }: { close(): void }) {
  const nodes = useBoard((s) => s.nodes), readOnly = useBoard((s) => s.readOnly), [only, setOnly] = useState<PinKind>(), picked = nodes.filter((n) => n.selected), one = picked.length === 1 && !readOnly ? picked[0] : undefined
  const all = nodes.flatMap((n) => (n.data.pins ?? []).map((p) => ({ n, p }))), kinds = pinKinds.map((k) => ({ ...k, list: all.filter((x) => x.p.kind === k.id) })).filter((k) => k.list.length)
  const chosen = kinds.some((k) => k.id === only) ? only : undefined
  return (
    <aside className="details notes" aria-label="Notes">
      <div className="row head"><h2>Notes</h2><button onClick={close}>Close</button></div>
      {one ? <><p className="noteon">On <b>{one.data.label}</b></p><NotesEditor key={one.id} n={one} /></> : <p className="hintline">Select a component or a project to add a note to it.</p>}
      {kinds.length > 1 && <div className="chips notefilter" role="group" aria-label="Show"><button aria-pressed={!chosen} onClick={() => setOnly(undefined)}>All</button>{kinds.map((k) => <button key={k.id} aria-pressed={chosen === k.id} onClick={() => setOnly(chosen === k.id ? undefined : k.id)}>{k.many} {k.list.length}</button>)}</div>}
      {kinds.filter((k) => !chosen || k.id === chosen).map((k) => <section key={k.id}><h3>{k.many}</h3><ul className="notelist">{k.list.map(({ n, p }) => { const home = n.type === 'project' ? undefined : projectOf(nodes, n.id)
        return <li key={n.id + p.id}><button className={`n-${p.kind}`} onClick={() => goTo(n)}><PinIcon kind={p.kind} /><span><b>{shownText(p)}</b><small>{n.data.label}{home ? `, ${home.data.label}` : ''}</small></span></button></li> })}</ul></section>)}
      {!kinds.length && <p className="none">No notes yet. Use them for what someone should know at a glance: a cost, a decision, a risk, an open question.</p>}
    </aside>
  )
}
