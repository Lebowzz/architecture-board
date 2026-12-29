// The cost of a note as it was understood, the total beside a project's name, and how that total is made.
import { useViewportStore } from '@xyflow/react'
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { create } from 'zustand'
import { addUp, amountText, costOf, costText, howText, many, partsText, perOf, readAmount, readCost, shownText, sumText, totalTexts, withCost, type Cost, type Reading, type Total, type Uses } from './costs'
import type { Line } from './decisions'
import { lines as rowsOf } from './fit'
import { kindOf } from './kinds'
import { PinIcon, Row } from './pins'
import { MarkButton } from './compare'
import { markName, marksOf, type Mark } from './options'
import { size, useBoard, type BNode, type Data, type Pin } from './store'
import './costs.css'

/** People and loose remarks never cost anything, so they are not missing a cost. */
const aside = (kind: string) => ['people', 'notes'].includes(kindOf(kind).cat)
let kept: { nodes?: BNode[]; uses?: Uses; by: Map<string, Total> } = { by: new Map() }
/** The total of a project, worked out once for every state of the board. */
export function totalOf(id: string, s: { nodes: BNode[]; uses: Uses } = useBoard.getState()): Total {
  if (kept.nodes !== s.nodes || kept.uses !== s.uses) kept = { nodes: s.nodes, uses: s.uses, by: new Map() }
  const t = kept.by.get(id) ?? addUp(s.nodes, id, s.uses, aside)
  kept.by.set(id, t)
  return t
}
export const useCosts = create<{ of?: string }>(() => ({}))
const showCosts = (of: string) => useCosts.setState({ of })

// ---- Beside the name of a project
type Head = { pills: string[]; gap?: string; /** Nothing is added up yet, but there is something to add */ ask?: string }
/** As text, so a project is only drawn again when its total changes. */
export function headOf(id: string, s: { nodes: BNode[]; uses: Uses }): string {
  if (!s.nodes.some((n) => n.data.pins?.some((p) => p.kind === 'cost'))) return ''
  const t = totalOf(id, s), pills = totalTexts(t), open = t.missed.filter((m) => !m.out), here = open.filter((m) => m.on !== id).length
  if (!pills.length) return here ? JSON.stringify({ pills, ask: `Add up ${here} ${here === 1 ? 'cost' : 'costs'}` } satisfies Head) : ''
  // A part without any cost in the total is already missing from the number of parts.
  const beside = open.filter((m) => !t.unpriced.some((u) => u.id === m.on)).length, gap = [t.priced < t.parts && `${t.priced} of ${t.parts} parts`, beside > 0 && `${beside} not added`].filter(Boolean).join(', ')
  return JSON.stringify({ pills, gap: gap || undefined } satisfies Head)
}
const wide = (text: string) => text.length * 8.1 + 44
const totalWide = (h: Head) => (h.ask ? wide(h.ask) + 6 : h.pills.reduce((w, p) => w + wide(p) + 6, h.gap ? h.gap.length * 6.8 + 8 : 0))
const lineWide = (l: Line) => (l.kind === 'more' ? 70 : wide(l.text) + (l.why ? l.why.length * 7.5 + 9 : 0) + 6)
const nameWide = (label: string, mark?: Mark) => label.length * 11.4 + 42 + (mark ? markName[mark].length * 7.8 + 38 : 0)
const SIGN = 44, NAME = 37, ROW = 19, MOST = 6
type Plan = { total?: 'beside' | 'under' | 'sign'; /** How wide it may be under the name */ width: number; /** How tall name and total are together */ tall: number; /** How many lines stand beside the name */ lines: number; /** How the others are counted: “+3 more”, “+3”, or not at all */ count?: 'more' | 'few'; /** The total under the name is one line */ flat: boolean }
/** Where everything about a project goes. Its total is always whole: beside the name, or on a line of its own under it. Only when even that is too narrow, its sign is left, which opens the rest.
 * `more` is free room to the right of the project, and `sight` how much of the room is inside the window. `whole`: lines beside the name are read whole or counted. Otherwise they may be cut short, down to their sign. */
function planOf(name: number, h: Head | undefined, lines: Line[], room: number, more: number, whole: boolean, sight = room): Plan {
  const all = lines.reduce((w, l) => w + lineWide(l), 0), beside = !!h && name + totalWide(h) + (lines.length ? Math.min(all, whole ? 70 : SIGN * lines.length) : 0) <= room
  const rows = (w: number) => [...h!.pills.map((p) => rowsOf(p, w - 48, 15, 0.56)), h!.gap ? rowsOf(h!.gap, w - 48, 13, 0.55) : 0].reduce((t, n) => t + n, 0)
  // One below the other, there is little room above a project, so there everything goes on one line when it can.
  const flat = (w: number) => whole && h!.pills.reduce((t, p) => t + p.length * 8.1 + 12, (h!.gap?.length ?? 0) * 6.8) <= w - 48, tallOf = (w: number) => (flat(w) ? 1 : rows(w))
  // Inside the project when that is not too tall, and else over the empty room beside it.
  const width = !h || beside || h.ask ? undefined : [room, room + more].find((w, i) => tallOf(w) <= (i ? MOST : 3)) ?? (tallOf(room) <= MOST ? room : undefined)
  const total = !h ? undefined : beside ? 'beside' : width ? 'under' : 'sign', left = Math.min(room, sight) - name - (beside ? totalWide(h!) : total === 'sign' ? 36 : 0)
  let n = lines.length
  if (!whole && SIGN * n > left) n = Math.max(0, Math.floor((left - 70) / SIGN))
  if (whole && all > left) for (n = 0; n < lines.length && lines.slice(0, n + 1).reduce((w, l) => w + lineWide(l), 0) + 70 <= left;) n++
  return { total, width: width ?? 0, tall: NAME + (width ? tallOf(width) * ROW + 14 : 0), lines: n, count: left >= 70 || n ? 'more' : left >= 40 ? 'few' : undefined, flat: !!width && flat(width) }
}
const PICTURE = 1.6
const inPicture = (name: number, h: Head | undefined, lines: Line[], width: number, stacked: boolean, across: boolean) => planOf(name, h, lines, width / PICTURE, across ? 30 / PICTURE : 0, stacked)
/** How far the name of a project, with its total, reaches above it in a picture. */
export function headTall(n: BNode) {
  const s = useBoard.getState(), text = headOf(n.id, s), h: Head | undefined = text ? JSON.parse(text) : undefined
  return inPicture(nameWide(n.data.label, marksOf(s.decisions).marks.get(n.id)), h?.ask ? undefined : h, n.data.lines ?? [], size(n).w, s.view === 'flow' && !s.across, s.view === 'flow' && s.across).tall * PICTURE
}

/** The name of a project, its total, and its decisions and notes. What fits differs on screen and in a picture, so both are here and one is shown. */
export function ProjectHead({ id, data, width, x, up, zoom }: { id: string; data: Data; width: number; x: number; up: number; zoom: number }) {
  const text = useBoard((s) => headOf(id, s)), stacked = useBoard((s) => s.view === 'flow' && !s.across), across = useBoard((s) => s.view === 'flow' && s.across), pane = useViewportStore((s) => s.width) || Infinity
  // In steps, so moving the board does not draw this again all the time.
  const from = useViewportStore((s) => (stacked ? Math.ceil(Math.max(0, s.transform[0] + x * s.transform[2]) / 40) * 40 : 0))
  const h: Head | undefined = text ? JSON.parse(text) : undefined, still = h?.ask ? undefined : h, lines = data.lines ?? [], seen = stacked ? Math.min(width, (pane - 40) / zoom) : width
  const mark = useBoard((s) => marksOf(s.decisions).marks.get(id)), full = nameWide(data.label, mark), slim = nameWide(data.label) + (mark ? 34 : 0), fits = (room: number) => !mark || full <= room
  const on = planOf(fits(seen / up) ? full : slim, h, lines, seen / up, across ? 150 / up : 0, stacked, stacked ? (pane - from) / zoom / up : undefined), shot = inPicture(fits(width / PICTURE) ? full : slim, still, lines, width, stacked, across)
  const say = h && (h.ask ?? `Total: ${h.pills.join('. ')}${h.gap ? `. ${h.gap}` : ''}`), rest = (n: number) => lines.slice(n).reduce((t, l) => t + (l.kind === 'more' ? Number(l.text.slice(1)) : 1), 0)
  const button = (under: boolean, body: ReactNode) => <button className={`nodrag ${under ? `total under n-cost onscreen ${on.flat ? 'flat' : ''}` : ''}`} style={under ? { maxWidth: on.width } : undefined} data-do="costs" aria-label={`${data.label}. ${say}. Show how it is made`} title={`${say}\nClick to see how it is made`} onPointerDown={(e) => e.stopPropagation()} onKeyDown={(e) => { if (e.key !== 'Escape') e.stopPropagation() }} onClick={(e) => { e.stopPropagation(); showCosts(id) }}>{body}</button>
  const row = (t: Head, p: Plan) => <span>{p.total === 'sign' ? <span className="pin"><PinIcon kind="cost" /></span> : t.ask ? <span className="pin"><PinIcon kind="cost" /><span>{t.ask}</span></span> : t.pills.map((x, i) => <span className="pin" key={x}><PinIcon kind="cost" /><span>{x}{i === t.pills.length - 1 && t.gap && <small>{' ' + t.gap}</small>}</span></span>)}</span>
  const under = (t: Head) => <><PinIcon kind="cost" /><span>{t.pills.map((x) => <b key={x}>{x} </b>)}{t.gap && <small>{t.gap}</small>}</span></>
  const more = ({ lines: n, count }: Plan, c: string) => n < lines.length && !!count && <Row on={`${c} ${count}`} l={{ id: 'more', kind: 'more', text: `+${rest(n)}`, why: lines.slice(n).map((l) => (l.kind === 'more' ? l.why : l.text)).join('\n') }} />
  return <>
    <div className="nameline"><span>{data.label}</span>{mark && <MarkButton id={id} mark={mark} label={data.label} slim={`${fits(seen / up) ? '' : 'slim'} ${fits(width / PICTURE) ? '' : 'slimshot'}`} />}{(!!lines.length || !!h) && <ul className="pins beside" style={{ '--wide': `${seen}px`, '--wideshot': `${width}px` } as CSSProperties}>
      {h && on.total !== 'under' && <li className="total n-cost onscreen">{button(false, row(h, on))}</li>}
      {still && shot.total !== 'under' && <li className="total n-cost inshot">{row(still, shot)}</li>}
      {lines.slice(0, Math.max(on.lines, shot.lines)).map((l, i) => <Row key={l.id} l={l} on={i >= shot.lines ? 'onscreen' : i >= on.lines ? 'inshot' : ''} />)}
      {more(on, 'onscreen')}{more(shot, 'inshot')}
    </ul>}</div>
    {h && on.total === 'under' && button(true, under(h))}
    {still && shot.total === 'under' && <div className={`total under n-cost inshot ${shot.flat ? 'flat' : ''}`} style={{ maxWidth: shot.width }}>{under(still)}</div>}
  </>
}

// ---- A cost note, as it was understood
const often = (per: string) => (per === 'month' ? 'Each month' : per === 'year' ? 'Each year' : per === 'once' ? 'Once' : `For each ${per}`)
/** Asks how many there are a month, once for the whole board. */
export function UsesField({ name }: { name: string }) {
  const has = useBoard((s) => s.uses[name]), off = useBoard((s) => !!s.readOnly), [text, setText] = useState<string>(), id = `uses-${name.replace(/ /g, '-')}`
  const save = () => { if (text === undefined) return; const n = text.trim() ? Number(text) : undefined; if (n !== has && (n === undefined || (Number.isFinite(n) && n >= 0 && n <= 1e9))) useBoard.getState().setUses(name, n === undefined ? n : +n.toFixed(6)); setText(undefined) }
  return <div className="usesfield"><label htmlFor={id}>How many {name} a month?</label><input id={id} type="number" min={0} max={1e9} step="any" disabled={off} value={text ?? has ?? ''} onChange={(e) => setText(e.target.value)} onBlur={save} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); save() } }} /></div>
}

/** What is said about a note while it is typed. */
export const understood = (r: Reading) => (r.cost ? `Understood: ${costText(r.cost)}${r.cost.estimate ? ', an estimate' : ''}` : r.either && r.got.unit ? `Is that ${r.either.map((a) => amountText({ amount: a, unit: r.got.unit! })).join(' or ')}?` : r.why!)
export function CostChips({ n, p }: { n: BNode; p: Pin }) {
  const S = useBoard.getState(), counts = costOf(p), r = readCost(p.text), [draft, setDraft] = useState<Partial<Cost>>({}), [field, setField] = useState<'amount' | 'per'>(), [text, setText] = useState(''), [bad, setBad] = useState('')
  const now: Partial<Cost> = counts ?? { ...(costOf({ ...p, out: false }) ?? r.got), ...draft }, whole = now.amount !== undefined && !!now.unit && !!now.per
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
    <div className="understood" role="group" aria-label={`Cost as understood: ${shownText(p)}`}>
      <div className="costchips">
        {field === 'amount' ? type('Amount', '€40') : r.either && now.amount === undefined && now.unit ? r.either.map((a) => <button type="button" key={a} data-amount={a} onClick={() => take({ amount: a })}>{amountText({ amount: a, unit: now.unit! })}</button>)
          : <button type="button" data-chip="amount" title="Correct the amount" onClick={() => start('amount')}>{now.amount === undefined ? 'How much?' : now.unit ? amountText(now as Cost) : `${now.amount}, which currency?`}</button>}
        {field === 'per' ? type('What it is paid for', 'order') : <select data-chip="per" aria-label="How often" title="Correct how often" value={now.per ?? ''} onChange={(e) => (e.target.value === '+' ? start('per') : take({ per: e.target.value }))}>
          {!now.per && <option value="">How often?</option>}{list.map((x) => <option key={x} value={x}>{often(x)}</option>)}<option value="+">For each…</option></select>}
        <button type="button" data-chip="estimate" aria-pressed={!!now.estimate} title={now.estimate ? 'Click when the price is certain' : 'Click when the price is not certain'} onClick={() => take({ estimate: !now.estimate })}>Estimate</button>
        {counts ? <button type="button" className="quietly" data-chip="out" title="Keep the note, but do not add it up" onClick={() => put({ ...p, out: true })}>Leave out</button>
          : whole && <button type="button" className="solid" data-chip="in" onClick={() => take({})}>Add to the total</button>}
      </div>
      {bad ? <p className="bad" role="alert">{bad}</p> : !counts && <p className="hintline">{p.out ? 'Left out of the total.' : `Not in the total. ${whole && (r.cost || r.either || p.out) ? 'Is this right?' : understood(r)}`}</p>}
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
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current!.showModal() }, [])
  return (
    <dialog ref={ref} className="costs" aria-labelledby="costs-title" onClose={() => useCosts.setState({ of: undefined })}>
      <h2 id="costs-title">What {n.data.label} costs</h2>
      <CostParts n={n} go={(m) => { ref.current!.close(); go(m) }} />
      <div className="row"><button className="solid" onClick={() => ref.current!.close()}>Close</button></div>
    </dialog>
  )
}
/** Every line of a total, and everything that is missing from it. */
export function CostParts({ n, go }: { n: BNode; go(n: BNode): void }) {
  const nodes = useBoard((s) => s.nodes), readOnly = useBoard((s) => !!s.readOnly), uses = useBoard((s) => s.uses), t = addUp(nodes, n.id, uses, aside), S = useBoard.getState()
  const to = (id: string) => { const m = nodes.find((x) => x.id === id); if (m) go(m) }
  const asks = [...new Set([...t.missed.flatMap((m) => m.uses ?? []), ...t.sums.flatMap((s) => s.lines.flatMap((l) => (l.times === undefined ? [] : many(l.cost.per))))])]
  const without = t.unpriced.filter((u) => !t.missed.some((m) => m.on === u.id)).map((u) => u.name)
  const add = (m: Total['missed'][number]) => { const on = nodes.find((x) => x.id === m.on)!; S.setPins(on.id, on.data.pins!.map((p) => (p.id === m.note ? withCost(p, m.ready!) : p))) }
  return <>
      {!t.sums.length && <p>Not known yet.</p>}
      <CostTable total={t} go={to} />
      {asks.map((u) => <UsesField key={u} name={u} />)}
      {!!t.missed.length && <section><h3>Not in the total</h3><ul>{t.missed.map((m) => <li key={m.on + m.note}><PinIcon kind="cost" /><div><b>{m.text}</b><small>{m.name}. {m.why}</small></div>{m.ready && !readOnly ? <button onClick={() => add(m)}>Add it</button> : <button onClick={() => to(m.on)}>Show it</button>}</li>)}</ul></section>}
      <p className="tiny">{partsText(t)}.{without.length > 0 && ` No cost noted on: ${without.join(', ')}. ${without.length === 1 ? 'It is' : 'They are'} not in the total.`}{t.dropped.length > 0 && ` Left out because of Drop: ${t.dropped.map((x) => x.name).join(', ')}.`}</p>
  </>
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
