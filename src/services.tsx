// The Services view: everything on the board that does work, what it does and what it touches, as one list.
// It is worked out from the connections and the steps inside each component. Nothing here is saved.
import { withLines } from './decisions'
import { PinIcon } from './pins'
import { useState } from 'react'
import { Shape, categories, kindOf } from './kinds'
import { within } from './flow'
import { patternOf } from './patterns'
import { inOrder, statuses, useBoard, type BEdge, type BNode } from './store'

const sorts = [
  { id: 'called', name: 'Called on request', kinds: ['mcp', 'api', 'gateway', 'server', 'container', 'webapp', 'agent', 'tool'] },
  { id: 'flow', name: 'Workflows', kinds: ['workflow', 'dataflow'] },
  { id: 'timed', name: 'On a schedule', kinds: ['timer'] },
  { id: 'logic', name: 'Shared logic', kinds: ['function', 'rule', 'licence'] },
] as const
const sortOf = (n: BNode) => sorts.findIndex((s) => (s.kinds as readonly string[]).includes(n.data.kind))

type Touch = { id: string; name: string; how: string[]; cat: string }
type Said = { name: string; detail?: string }
export type Service = { node: BNode; sort: number; asks: Said[]; callers: string[]; touches: Touch[]; gives: Said[]; count: number; warns: number }
export type Place = { id: string; name: string; project?: BNode; services: Service[] }

/** Everything that does work, by project and then by where it runs. */
export function services(nodes: BNode[], edges: BEdge[]): Place[] {
  const by = new Map(nodes.map((n) => [n.id, n])), places = new Map<string, Place>()
  const top = (n?: BNode): BNode | undefined => { while (n && n.type !== 'project') n = by.get(n.parentId ?? ''); return n }
  for (const n of nodes) {
    const sort = n.type === 'part' ? sortOf(n) : -1
    if (sort < 0) continue
    const steps = n.data.stages?.flatMap((g) => g.steps) ?? [], touched = new Map<string, Touch>()
    const touch = (id: string, how?: string) => {
      const p = by.get(id); if (!p || id === n.id) return
      const t = touched.get(id) ?? { id, name: p.data.label, how: [], cat: kindOf(p.data.kind).cat }
      if (how && !t.how.includes(how)) t.how.push(how)
      touched.set(id, t)
    }
    for (const s of steps) for (const u of s.uses ?? []) touch(u.id, u.label)
    for (const e of edges) if (e.source === n.id && !touched.has(e.target)) touch(e.target, e.data?.label)
    const home = by.get(n.parentId ?? ''), project = top(n), key = home?.id ?? ''
    const place = places.get(key) ?? { id: key, name: home?.type === 'area' ? home.data.label : '', project, services: [] }
    place.services.push({
      node: n, sort, touches: [...touched.values()], count: steps.length, warns: steps.filter((s) => s.warn).length,
      asks: steps.filter((s) => s.kind === 'trigger'),
      callers: [...new Set(edges.filter((e) => e.target === n.id && e.source !== n.id).map((e) => by.get(e.source)?.data.label).filter((x) => x !== undefined))],
      gives: steps.filter((s) => s.kind === 'end'),
    })
    places.set(key, place)
  }
  const order = inOrder(nodes).map((n) => n.id)
  const rank = (p: Place) => (p.project ? order.indexOf(p.project.id) : order.length)
  for (const p of places.values()) p.services.sort((a, b) => a.sort - b.sort)
  return [...places.values()].sort((a, b) => rank(a) - rank(b) || b.services.length - a.services.length)
}

export function Services() {
  const decisions = useBoard((s) => s.decisions), board = within({ nodes: useBoard((s) => s.nodes), edges: useBoard((s) => s.edges), decisions, only: useBoard((s) => s.only), hidden: useBoard((s) => s.hidden), peek: useBoard((s) => s.peek) }), [only, setOnly] = useState<number>(), all = services(withLines(board.nodes, decisions), board.edges)
  const count = (i?: number) => all.reduce((n, p) => n + p.services.filter((s) => i === undefined || s.sort === i).length, 0)
  const some = all.map((p) => ({ ...p, services: p.services.filter((s) => only === undefined || s.sort === only) })).filter((p) => p.services.length)
  // Without steps and notes nothing says what a service does or gives back, and an empty column only takes room.
  const does = all.some((p) => p.services.some(({ node: { data: d } }) => d.stages?.length || d.notes))
  const gives = all.some((p) => p.services.some((s) => s.gives.length > 0))
  const go = (n: BNode) => { const S = useBoard.getState(); if (n.data.stages?.length) S.setOpen(n.id); else { S.setView('flow'); S.select([n.id]) } }
  return (
    <section className="services" aria-label="Services">
      <div className="sheetof">
        <div className="filters" role="group" aria-label="Which services">
          <button aria-pressed={only === undefined} onClick={() => setOnly(undefined)}>All <small>{count()}</small></button>
          {sorts.map((s, i) => count(i) > 0 && <button key={s.id} data-sort={s.id} aria-pressed={only === i} onClick={() => setOnly(only === i ? undefined : i)}>{s.name} <small>{count(i)}</small></button>)}
        </div>
        {!some.length && <p className="none">Nothing here does work yet. Add a tool, an API, a workflow, a timer job or a code module.</p>}
        {some.map((p, i) => (
          <section key={p.id} className="placeof">
            {p.project?.id !== some[i - 1]?.project?.id && <h2 data-project={p.project?.id}><i style={{ background: p.project?.data.color }} />{p.project?.data.label ?? 'Not in a project'}</h2>}
            {p.name && <h3>{p.name}</h3>}
            <table>
              <thead><tr><th>Service</th><th>Starts when</th>{does && <th>What it does</th>}<th>Works with</th>{gives && <th>Gives back</th>}</tr></thead>
              <tbody>{p.services.map((s) => <Row key={s.node.id} s={s} go={go} does={does} gives={gives} />)}</tbody>
            </table>
          </section>
        ))}
      </div>
    </section>
  )
}

const Say = ({ name, detail }: Said) => <div className="said"><p>{name}</p>{detail && <small>{detail}</small>}</div>
function Row({ s, go, does, gives }: { s: Service; go(n: BNode): void; does: boolean; gives: boolean }) {
  const d = s.node.data, kind = kindOf(d.kind), pattern = patternOf(d.pattern)
  return (
    <tr data-service={s.node.id} className={d.status === 'drop' ? 'dropped' : ''} onClick={() => go(s.node)}>
      <th scope="row"><div className="who">
        <span className={`mini c-${kind.cat}`} title={`${kind.name} (${categories.find((c) => c.id === kind.cat)?.name})`}><Shape kind={kind} /></span>
        <div><button onClick={(e) => { e.stopPropagation(); go(s.node) }}>{d.label}</button>{d.detail && <small>{d.detail}</small>}
          {(d.status || pattern) && <span className="marks">{d.status && <em className={`s-${d.status}`}>{statuses.find((x) => x.id === d.status)!.name}</em>}{pattern && <em className="pat">{pattern.name}</em>}</span>}{!!d.lines?.length && <ul className="rownotes">{d.lines.map((l) => <li key={l.id} className={`n-${l.kind}`} title={l.kind === 'more' ? l.why : undefined}>{l.kind === 'more' ? `${l.text} more` : <><PinIcon kind={l.kind} /><span>{l.text}{l.why && <small>{l.why}</small>}</span></>}</li>)}</ul>}</div>
      </div></th>
      <td>{s.asks.map((a, i) => <Say key={i} {...a} />)}{s.callers.length > 0 && <small className="from-who">From {s.callers.join(', ')}</small>}</td>
      {does && <td>{d.stages?.length ? <><ol>{d.stages.map((g, i) => <li key={i}>{g.name}{g.loop && <small> (repeats)</small>}</li>)}</ol><small className="more">{s.count} steps{s.warns > 0 && <b> {s.warns} to know about</b>}</small></> : <>{d.notes && <p>{d.notes}</p>}{!d.notes && <small title="No steps added yet">–</small>}</>}</td>}
      <td><ul>{s.touches.map((t) => <li key={t.id}><i className={`c-${t.cat}`} />{t.name}{t.how.length > 0 && <small> {t.how.join(', ')}</small>}</li>)}</ul></td>
      {gives && <td>{s.gives.map((g, i) => <Say key={i} {...g} />)}</td>}
    </tr>
  )
}
