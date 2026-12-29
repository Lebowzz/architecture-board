// Choosing which older state a project goes back to, and what happens to what moved to another project.
import { useEffect, useRef, useState } from 'react'
import { create } from 'zustand'
import { useDisk, type Version } from './disk'
import { compare, type Difference, type PutBack } from './putback'
import { projectOf, useBoard, type BNode, type Board } from './store'

/** `node`: something that left the project, to find the last version that still had it there. */
export const usePutBack = create<{ ask?: { project: string; node?: string } }>(() => ({}))
export type Choice = { version: Version; board: Board; diff: Difference }

/** Every kept state in which the project was different from now, the newest first. States that look the same count once. */
export async function choices(project: string): Promise<Choice[]> {
  const D = useDisk.getState(), { nodes, edges } = useBoard.getState(), out: Choice[] = []
  await D.flush(); await D.loadVersions()
  const list = useDisk.getState().versions
  let last = ''
  for (let i = 0; i < list.length; i += 8) {
    for (const [j, board] of (await Promise.all(list.slice(i, i + 8).map((v) => D.boardOf(v.id).catch(() => undefined)))).entries()) {
      const diff = board && compare({ nodes, edges }, board, project)
      if (!board || !diff || (!diff.missing.length && !diff.extra.length && !diff.changed)) continue
      const key = JSON.stringify([diff.missing.map((m) => m.node.id), diff.extra.map((n) => n.id), diff.changed])
      if (key !== last) out.push({ version: list[i + j], board, diff })
      last = key
    }
  }
  return out
}
const names = (l: BNode[]) => { const p = l.filter((n) => n.type === 'part'), all = p.length ? p : l; return all.slice(0, 4).map((n) => n.data.label).join(', ') + (all.length > 4 ? ` and ${all.length - 4} more` : '') }
export function told({ missing, extra, changed }: Difference) {
  return [missing.length && `Brings back ${names(missing.map((m) => m.node))}`, extra.length && `Since then came ${names(extra)}`, changed && `${changed} other ${changed === 1 ? 'thing' : 'things'} changed`].filter(Boolean).join('. ')
}
const when = (iso: string) => new Date(iso).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

export function PutBackDialog() {
  const ask = usePutBack((s) => s.ask)
  return ask ? <Ask key={ask.project} {...ask} /> : null
}
function Ask({ project, node }: { project: string; node?: string }) {
  const ref = useRef<HTMLDialogElement>(null), [list, setList] = useState<Choice[]>(), [at, setAt] = useState<string>(), [scope, setScope] = useState<PutBack['scope']>('missing'), [copies, setCopies] = useState(true), [bad, setBad] = useState(''), [busy, setBusy] = useState(false)
  const nodes = useBoard((s) => s.nodes), name = nodes.find((n) => n.id === project)?.data.label ?? '', done = () => usePutBack.setState({ ask: undefined })
  useEffect(() => {
    ref.current!.showModal()
    choices(project).then((l) => { setList(l); setAt((l.find((c) => (node ? c.diff.missing.some((m) => m.node.id === node) : c.diff.missing.length)) ?? l[0])?.version.id) }, (e) => setBad(e.message))
  }, [])
  const c = list?.find((x) => x.version.id === at), some = !!c?.diff.missing.length, more = !!c && !!(c.diff.extra.length || c.diff.changed), all = !some || (more && scope === 'all')
  const moved = c?.diff.missing.filter((m) => m.now && m.node.type === 'part') ?? [], where = [...new Set(moved.map((m) => m.now!.data.label))].join(' and '), what = names(moved.map((m) => m.node)), one = moved.length === 1
  const go = async () => {
    setBusy(true)
    try { await useDisk.getState().putBack(project, c!.board, { scope: all ? 'all' : 'missing', copies }); ref.current?.close() } catch (e) { setBad((e as Error).message); setBusy(false) }
  }
  const choice = (group: string, on: boolean, set: () => void, title: string, hint: string, id: string) => <label className="choice"><input type="radio" name={group} data-choose={id} checked={on} onChange={set} /><span><b>{title}</b><small>{hint}</small></span></label>
  return (
    <dialog ref={ref} className="putback" onClose={done} aria-labelledby="putback-title">
      <h2 id="putback-title">Put {name} back to how it was</h2>
      {!list && !bad && <p role="status">Looking through the older versions…</p>}
      {list && !list.length && <p>{name} looks the same in every version that is kept.</p>}
      {!!list?.length && <ul className="states">{list.map((x) => <li key={x.version.id}><button data-state={x.version.label} aria-pressed={x === c} onClick={() => setAt(x.version.id)}><b>{x.version.label}</b><small>{when(x.version.time)}</small><span>{told(x.diff)}</span></button></li>)}</ul>}
      {some && more && <fieldset><legend>How much goes back</legend>
        {choice('scope', scope === 'missing', () => setScope('missing'), 'Only what is missing', `What changed in ${name} since then stays.`, 'missing')}
        {choice('scope', scope === 'all', () => setScope('all'), 'Everything, as it was then', `What was added or changed in ${name} since then goes.`, 'all')}
      </fieldset>}
      {!!moved.length && <fieldset><legend>{what} {one ? 'is' : 'are'} in {where} now</legend>
        {choice('copies', copies, () => setCopies(true), `${where} keeps ${one ? 'its own copy' : 'its own copies'}`, `As if ${one ? 'it was' : 'they were'} copied instead of moved.`, 'copies')}
        {choice('copies', !copies, () => setCopies(false), `Take ${one ? 'it' : 'them'} out of ${where}`, `As if ${one ? 'it' : 'they'} never left ${name}.`, 'out')}
      </fieldset>}
      {bad && <p className="bad" role="alert">{bad}</p>}
      <div className="row"><button onClick={() => ref.current!.close()}>Cancel</button>{c && <button className="solid" data-do="put-back" disabled={busy} onClick={() => void go()}>Put {name} back</button>}</div>
    </dialog>
  )
}
/** Brings moved components back without asking more. When no kept state has them in that project, the dialog opens instead. */
export async function bringBack(project: string, ids: string[], copies: boolean) {
  const c = (await choices(project)).find((x) => ids.every((id) => x.diff.missing.some((m) => m.node.id === id)))
  if (!c) return usePutBack.setState({ ask: { project, node: ids[0] } })
  await useDisk.getState().putBack(project, c.board, { scope: 'missing', copies, only: ids })
}
/** The project a component says it came from, if that is still on the board. */
export const cameFrom = (nodes: BNode[], n?: BNode) => (n?.data.from ? nodes.find((m) => m.type === 'project' && m.data.label === n.data.from && m.id !== projectOf(nodes, n.id)?.id) : undefined)
