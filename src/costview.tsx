// The cost of a note as it was understood, the total beside a project's name, and how that total is made.
import { useEffect, useRef, useState } from 'react'
import { create } from 'zustand'
import { addUp, amountText, costOf, costText, howText, many, partsText, perOf, readAmount, readCost, sumText, totalTexts, withCost, type Cost, type Reading, type Total, type Uses } from './costs'
import { kindOf } from './kinds'
import { PinIcon } from './pins'
import { useBoard, type BNode, type Pin } from './store'
import { canCount, setUse, usesOf } from './uses'
import './costs.css'

/** People and loose remarks never cost anything, so they are not missing a cost. */
const aside = (kind: string) => ['people', 'notes'].includes(kindOf(kind).cat)
let kept: { nodes?: BNode[]; uses?: Uses; by: Map<string, Total> } = { by: new Map() }
/** The total of a project, worked out once for every state of the board. */
export function totalOf(id: string, s: { nodes: BNode[] } = useBoard.getState()): Total {
  const uses = usesOf(s)
  if (kept.nodes !== s.nodes || kept.uses !== uses) kept = { nodes: s.nodes, uses, by: new Map() }
  const t = kept.by.get(id) ?? addUp(s.nodes, id, uses, aside)
  kept.by.set(id, t)
  return t
}
export const useCosts = create<{ of?: string }>(() => ({}))
const showCosts = (of: string) => useCosts.setState({ of })

// ---- Beside the name of a project
type Head = { pills: string[]; gap?: string; /** Nothing is added up yet, but there is something to add */ ask?: string }
/** As text, so a project is only drawn again when its total changes. */
export function headOf(id: string, s: { nodes: BNode[] }): string {
  if (!s.nodes.some((n) => n.data.pins?.some((p) => p.kind === 'cost'))) return ''
  const t = totalOf(id, s), pills = totalTexts(t), open = t.missed.filter((m) => !m.out), here = open.filter((m) => m.on !== id).length
  if (!pills.length) return here ? JSON.stringify({ pills, ask: `Add up ${here} ${here === 1 ? 'cost' : 'costs'}` } satisfies Head) : ''
  // A part without any cost in the total is already missing from the number of parts.
  const beside = open.filter((m) => !t.unpriced.some((u) => u.id === m.on)).length, gap = [t.priced < t.parts && `${t.priced} of ${t.parts} parts`, beside > 0 && `${beside} not added`].filter(Boolean).join(', ')
  return JSON.stringify({ pills, gap: gap || undefined } satisfies Head)
}
const wide = (text: string) => text.length * 8.1 + 44
const headWide = (h: Head, n: number) => h.pills.slice(0, n).reduce((w, p) => w + wide(p) + 6, h.gap ? h.gap.length * 6.8 + 8 : 0)
const nameWide = (label: string) => label.length * 11.4 + 42
/** How wide the name of a project is with everything beside it, before it is made bigger. For pictures. */
export function headRoom(n: BNode) { const text = headOf(n.id, useBoard.getState()), h: Head | undefined = text ? JSON.parse(text) : undefined; return nameWide(n.data.label) + (h ? headWide(h, 9) : 0) + (n.data.pins ?? []).reduce((w, p) => w + wide(p.text) + 6, 0) }

/** Whole amounts or none: half an amount reads as another amount. What does not fit leaves only the sign, which opens the rest. */
function Pills({ h, room, where }: { h: Head; room: number; where: string }) {
  const n = h.pills.findLastIndex((_, i) => headWide(h, i + 1) <= room) + 1
  if (h.ask) return where === 'inshot' ? null : <span className={where}><span className="pin"><PinIcon kind="cost" />{wide(h.ask) <= room && <span>{h.ask}</span>}</span></span>
  return <span className={where}>{n ? h.pills.slice(0, n).map((p, i) => <span className="pin" key={i}><PinIcon kind="cost" /><span>{p}{i === n - 1 && h.gap && <small>{h.gap}</small>}</span></span>) : <span className="pin"><PinIcon kind="cost" /></span>}</span>
}
export function HeadTotal({ id, text, label, width, up }: { id: string; text: string; label: string; width: number; up: number }) {
  const h: Head = JSON.parse(text), free = useBoard((s) => s.view === 'flow' && !s.across), room = (k: number) => (free ? Infinity : width / k - nameWide(label)), say = h.ask ?? `Total: ${h.pills.join('. ')}${h.gap ? `. ${h.gap}` : ''}`
  return <li className="total n-cost"><button className="nodrag" data-do="costs" aria-label={`${label}. ${say}. Show how it is made`} title={`${say}\nClick to see how it is made`} onPointerDown={(e) => e.stopPropagation()} onKeyDown={(e) => { if (e.key !== 'Escape') e.stopPropagation() }} onClick={(e) => { e.stopPropagation(); showCosts(id) }}>
    <Pills h={h} room={room(up)} where="onscreen" /><Pills h={h} room={room(1.6)} where="inshot" />
  </button></li>
}

// ---- A cost note, as it was understood
const often = (per: string) => (per === 'month' ? 'Each month' : per === 'year' ? 'Each year' : per === 'once' ? 'Once' : `For each ${per}`)
/** Asks how many there are a month, once for the whole board. */
export function UsesField({ name }: { name: string }) {
  const has = useBoard((s) => usesOf(s)[name]), off = useBoard((s) => !!s.readOnly), [text, setText] = useState<string>(), id = `uses-${name.replace(/ /g, '-')}`
  const save = () => { if (text === undefined) return; const n = text.trim() ? Number(text) : undefined; if (n !== has && (n === undefined || (Number.isFinite(n) && n >= 0 && n <= 1e9))) setUse(name, n === undefined ? n : +n.toFixed(6)); setText(undefined) }
  if (!canCount) return null
  return <div className="usesfield"><label htmlFor={id}>How many {name} a month?</label><input id={id} type="number" min={0} max={1e9} step="any" disabled={off} value={text ?? has ?? ''} onChange={(e) => setText(e.target.value)} onBlur={save} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); save() } }} /></div>
}

/** What is said about a note while it is typed. */
export const understood = (r: Reading) => (r.cost ? `Understood: ${costText(r.cost)}${r.cost.estimate ? ', an estimate' : ''}` : r.either && r.got.unit ? `Is that ${r.either.map((a) => amountText({ amount: a, unit: r.got.unit! })).join(' or ')}?` : r.why!)
export function CostChips({ n, p }: { n: BNode; p: Pin }) {
  const S = useBoard.getState(), counts = costOf(p), r = readCost(p.text), [draft, setDraft] = useState<Partial<Cost>>({}), [field, setField] = useState<'amount' | 'per'>(), [text, setText] = useState(''), [bad, setBad] = useState('')
  const now: Partial<Cost> = counts ?? { ...r.got, ...draft }, whole = now.amount !== undefined && !!now.unit && !!now.per
  const pers = useBoard((s) => [...new Set(s.nodes.flatMap((m) => m.data.pins ?? []).flatMap((x) => costOf(x)?.per ?? []))].filter((x) => !['month', 'year', 'once'].includes(x)).sort().join('\n')), list = [...new Set(['month', 'year', 'once', ...pers.split('\n'), now.per ?? ''])].filter(Boolean)
  const put = (next: Pin) => S.setPins(n.id, (useBoard.getState().nodes.find((m) => m.id === n.id)?.data.pins ?? []).map((x) => (x.id === p.id ? next : x)))
  const take = (d: Partial<Cost>) => { const c = { ...now, ...d }; if (c.to === undefined) delete c.to; if (!c.estimate) delete c.estimate; if (c.amount !== undefined && c.unit && c.per) { put(withCost(p, c as Cost)); setDraft({}) } else setDraft({ ...draft, ...d }) }
  const start = (f: 'amount' | 'per') => { setField(f); setBad(''); setText(f === 'amount' && now.amount !== undefined && now.unit ? amountText(now as Cost) : '') }
  const done = () => {
    if (!field) return
    if (field === 'amount' && text.trim()) { const a = readAmount(text, now.unit); if (!a) return setBad('Write it like €40, or €15 to €30.'); if (a.amount !== now.amount || a.to !== now.to || a.unit !== now.unit) take({ to: undefined, ...a }) }
    if (field === 'per' && text.trim()) { const per = perOf(text); if (!per) return setBad('Write one thing it is paid for, such as order.'); take({ per }) }
    setField(undefined); setBad('')
  }
  const type = (label: string, holder: string) => <input className="chipfield" autoFocus aria-label={label} placeholder={holder} value={text} aria-invalid={!!bad} onChange={(e) => setText(e.target.value)} onBlur={done} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); done() } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setField(undefined); setBad('') } }} />
  return (
    <div className="understood" role="group" aria-label={`Cost as understood: ${p.text}`}>
      <div className="costchips">
        {field === 'amount' ? type('Amount', '€40') : r.either && !counts && draft.amount === undefined && now.unit ? r.either.map((a) => <button type="button" key={a} data-amount={a} onClick={() => take({ amount: a })}>{amountText({ amount: a, unit: now.unit! })}</button>)
          : <button type="button" data-chip="amount" title="Correct the amount" onClick={() => start('amount')}>{now.amount === undefined ? 'How much?' : now.unit ? amountText(now as Cost) : `${now.amount}, which currency?`}</button>}
        {field === 'per' ? type('What it is paid for', 'order') : <select data-chip="per" aria-label="How often" title="Correct how often" value={now.per ?? ''} onChange={(e) => (e.target.value === '+' ? start('per') : take({ per: e.target.value }))}>
          {!now.per && <option value="">How often?</option>}{list.map((x) => <option key={x} value={x}>{often(x)}</option>)}<option value="+">For each…</option></select>}
        <button type="button" data-chip="estimate" aria-pressed={!!now.estimate} title={now.estimate ? 'Click when the price is certain' : 'Click when the price is not certain'} onClick={() => take({ estimate: !now.estimate })}>Estimate</button>
        {counts ? <button type="button" className="quietly" data-chip="out" title="Keep the note, but do not add it up" onClick={() => put({ id: p.id, kind: p.kind, text: p.text, out: true })}>Leave out</button>
          : whole && <button type="button" className="solid" data-chip="in" onClick={() => take({})}>Add to the total</button>}
      </div>
      {bad ? <p className="bad" role="alert">{bad}</p> : !counts && <p className="hintline">{p.out ? 'Left out of the total.' : `Not in the total. ${r.cost || (whole && r.either) ? 'Is this right?' : understood(r)}`}</p>}
      {counts && !['month', 'year', 'once'].includes(counts.per) && <UsesField name={many(counts.per)} />}
    </div>
  )
}

/** In the details of a project: its total, also when there is no room for it beside the name. */
export function TotalLine({ id }: { id: string }) {
  const text = useBoard((s) => headOf(id, s))
  if (!text) return null
  const h: Head = JSON.parse(text), t = totalOf(id)
  return <div className="totalline">{h.pills.map((p) => <b key={p}>{p}</b>)}<small>{partsText(t)}</small><button type="button" data-do="how-made" onClick={() => showCosts(id)}>{h.ask ?? 'How it is made'}</button></div>
}

// ---- How it is made
export function CostTable({ total, go }: { total: Total; go?(id: string): void }) {
  return <>{total.sums.map((s) => (
    <table key={s.per + s.unit} className="costtable">
      <caption><span>{s.per === 'month' ? 'Each month' : 'Once'}</span><b>{s.estimate ? 'About ' : ''}{amountText(s)}</b></caption>
      <thead><tr><th scope="col">What</th><th scope="col">Cost</th><th scope="col">Comes to</th></tr></thead>
      <tbody>{s.lines.map((l) => <tr key={l.on + l.note} title={l.date && `“${l.text}”, noted ${l.date}`}><th scope="row"><PinIcon kind="cost" />{go ? <button onClick={() => go(l.on)}>{l.name}</button> : l.name}{l.cost.estimate && <em>, estimate</em>}</th><td>{howText(l)}</td><td>{amountText({ amount: l.amount, to: l.to, unit: s.unit })}</td></tr>)}</tbody>
    </table>
  ))}
  {total.sums.some((s) => s.yearly) && <p className="tiny">A cost each year counts for a twelfth each month.{total.sums.some((s) => s.rounded) ? ' Amounts are rounded to the cent.' : ''}</p>}</>
}
export function CostDialog({ go }: { go(n: BNode): void }) {
  const of = useCosts((s) => s.of), n = useBoard((s) => s.nodes.find((m) => m.id === of))
  return n?.type === 'project' ? <Made key={n.id} n={n} go={go} /> : null
}
function Made({ n, go }: { n: BNode; go(n: BNode): void }) {
  const nodes = useBoard((s) => s.nodes), readOnly = useBoard((s) => !!s.readOnly), uses = useBoard(usesOf), ref = useRef<HTMLDialogElement>(null), t = addUp(nodes, n.id, uses, aside), S = useBoard.getState()
  useEffect(() => { ref.current!.showModal() }, [])
  const to = (id: string) => { const m = nodes.find((x) => x.id === id); ref.current!.close(); if (m) go(m) }
  const asks = [...new Set([...t.missed.flatMap((m) => m.uses ?? []), ...t.sums.flatMap((s) => s.lines.flatMap((l) => (l.times === undefined ? [] : many(l.cost.per))))])]
  const without = t.unpriced.filter((u) => !t.missed.some((m) => m.on === u.id)).map((u) => u.name)
  const add = (m: Total['missed'][number]) => { const on = nodes.find((x) => x.id === m.on)!; S.setPins(on.id, on.data.pins!.map((p) => (p.id === m.note ? withCost(p, m.ready!) : p))) }
  return (
    <dialog ref={ref} className="costs" aria-labelledby="costs-title" onClose={() => useCosts.setState({ of: undefined })}>
      <h2 id="costs-title">What {n.data.label} costs</h2>
      {!t.sums.length && <p>Not known yet.</p>}
      <CostTable total={t} go={to} />
      {asks.map((u) => <UsesField key={u} name={u} />)}
      {!!t.missed.length && <section><h3>Not in the total</h3><ul>{t.missed.map((m) => <li key={m.on + m.note}><PinIcon kind="cost" /><div><b>{m.text}</b><small>{m.name}. {m.why}</small></div>{m.ready && !readOnly ? <button onClick={() => add(m)}>Add it</button> : <button onClick={() => to(m.on)}>Show it</button>}</li>)}</ul></section>}
      <p className="tiny">{partsText(t)}.{without.length > 0 && ` No cost noted on: ${without.join(', ')}. ${without.length === 1 ? 'It is' : 'They are'} not in the total.`}{t.dropped.length > 0 && ` Left out because of Drop: ${t.dropped.map((x) => x.name).join(', ')}.`}</p>
      <div className="row"><button className="solid" onClick={() => ref.current!.close()}>Close</button></div>
    </dialog>
  )
}

/** For Claude, after a change: what the project comes to now. */
export const projectNow = (id: string) => { const t = totalOf(id); return [...totalTexts(t), partsText(t), ...t.missed.filter((m) => !m.out).map((m) => `Not added: ${m.text} (${m.name}). ${m.why}`)].join('. ') }
/** For Claude: the totals of a project in words and numbers, with everything that is missing from them. */
export function totalOut(id: string) {
  const t = totalOf(id)
  if (!t.sums.length && !t.missed.length) return undefined
  const line = (s: Total['sums'][number]) => ({ unit: s.unit, per: s.per, amount: s.amount, to: s.to, estimate: s.estimate, made_of: s.lines.map((l) => ({ on: l.on, name: l.name, how: howText(l), amount: l.amount, to: l.to, estimate: !!l.cost.estimate })) })
  return { each_month: sumText(t, 'month') ?? 'not known', once: sumText(t, 'once') ?? 'not known', missing: partsText(t), no_cost_on: t.unpriced.filter((u) => !t.missed.some((m) => m.on === u.id)).map((x) => x.name), not_added: t.missed.map(({ on, name, note, text, why }) => ({ on, name, note, text, why })), left_out_drop: t.dropped.map((x) => x.name), sums: t.sums.map(line) }
}
