import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent, type ReactNode } from 'react'
import { Background, BackgroundVariant, ConnectionMode, Controls, MiniMap, ReactFlow, SelectionMode, useReactFlow, useViewportStore } from '@xyflow/react'
import { AreaIcon, Shape, areas, categories, kindOf, kinds } from './kinds'
import { abs, boardText, boxAt, colors, inOrder, isBox, lasso, levels, parseBoard, projectOf, size, statuses, useBoard, withInside, type BEdge, type BNode, type Status } from './store'
import { api, useDisk, type Version, hooks, hiddenOn } from './disk'
import { framed, go, tab, together, hereOnly } from './panes'
import { Box, Link, Part, Steps } from './canvas'
import { ClaudeCursor, fit, listen, stage } from './control'
import { download, picture } from './picture'
import { example } from './example'
import { Notes, NotesEditor } from './notespanel'
import { UpdateButton, UpdateDialog, UpdateNotice, look, useUpdates } from './updates'
import { graph, levelOf, opened, shown, within } from './flow'
import { following } from './carry'
import { CLIP, clipOf, paste, readClip } from './clip'
import { PatternIcon, patternOf, patterns } from './patterns'
import { Services } from './services'
import { Menu, Picking, cancelPick, link, removeSeen, targetAt, useMenu, give, laterThan, projectAt } from './menu'
import { LibraryPicker } from './librarypicker'
import { announce, comeBack, hand, landed, outside, reach } from './live'
import { PutBackDialog, cameFrom, usePutBack } from './putbackdialog'
import { Tours, showTours } from './practice/list'
import { practising } from './practice/boundary'

const nodeTypes = { part: Part, area: Box, project: Box, steps: Steps }, edgeTypes = { link: Link }
const oops = (e: unknown) => useBoard.getState().say((e as Error).message || 'That did not work.')

const freeName = (n: string) => { const { files } = useDisk.getState(); let out = n; for (let i = 2; files.some((f) => f.name.toLowerCase() === out.toLowerCase()); i++) out = `${n} ${i}`; return out }
const fileName = (n: string) => n.replace(/[^\p{L}\p{N} ._()&+-]/gu, ' ').replace(/^[^\p{L}\p{N}]+|[. ]+$/gu, '').slice(0, 70)
/** A window of its own, or a tab when the app runs in a normal browser. */
const openApart = async (names: string[], project?: string) => { if (practising) throw new Error('This would open in a window of its own. In practice, find it in the menu with the board’s name.'); if (matchMedia('(display-mode: browser)').matches) tab(names, project); else await api('POST', 'open-window', { boards: names, project }) }
/** Shows one project in a window of its own. It is still the same board. */
async function projectApart(n: BNode) { const D = useDisk.getState(); await D.flush(); await openApart([D.name!], n.id) }
/** Copies a project to a board of its own. The project here stays. */
async function ownBoard(n: BNode) {
  const { nodes, edges, say } = useBoard.getState(), D = useDisk.getState(), clip = readClip(clipOf({ nodes, edges }, [n.id])!.text)!
  await D.refresh()
  const b = paste({ nodes: [], edges: [] }, clip, {}), { name } = await api('POST', 'files', { name: freeName(fileName(n.data.label) || 'Project'), board: JSON.parse(boardText(b)) })
  await openApart([name]); say(`${n.data.label} now has a board of its own, called ${name}. This one stays as it was.`)
}

const projectsShown = () => shown().nodes.filter((n) => useBoard.getState().view === 'boxes' || n.type === 'project')
/** Adds something at a point. In the Flow view the point only says which project. */
function place(kind: string, at: { x: number; y: number }, area: boolean) {
  const S = useBoard.getState()
  if (S.view !== 'boxes') S.addInto(boxAt(projectsShown(), at)?.id ?? S.only, kind, area)
  else S.add(kind, at, area)
}

// ---- Left: everything you can add
function Library({ pick }: { pick(): void }) {
  const [find, setFind] = useState(''), flow = useReactFlow<BNode, BEdge>()
  const q = find.trim().toLowerCase(), hit = (k: { name: string; hint: string }) => !q || `${k.name} ${k.hint}`.toLowerCase().includes(q)
  const start = (e: DragEvent, kind: string, area: boolean) => { e.dataTransfer.setData('application/x-board', JSON.stringify({ kind, area })); e.dataTransfer.effectAllowed = 'copy' }
  const put = (kind: string, area: boolean) => {
    const r = document.querySelector('.react-flow')!.getBoundingClientRect()
    place(kind, flow.screenToFlowPosition({ x: r.x + r.width / 2, y: r.y + r.height / 2 }), area)
  }
  const item = (id: string, name: string, hint: string, area: boolean, art: ReactNode) => (
    <button key={id} className="item" draggable data-kind={id} data-area={area} title={hint} onDragStart={(e) => start(e, id, area)} onClick={() => put(id, area)}>{art}<span>{name}</span></button>
  )
  const shown = areas.filter(hit)
  return (
    <aside className="library" data-tour="components" aria-label="Components">
      <button className="solid" data-do="libraries" title="Ready-made architectures: LangChain, LangGraph, LlamaIndex and more" onClick={pick}>Start from a library</button>
      <input id="find-kind" type="search" placeholder="Find a component" aria-label="Find a component" value={find} onChange={(e) => setFind(e.target.value)} />
      <div className="shelf">
        {shown.length > 0 && <section><h2>Areas to group things</h2><div className="grid">{shown.map((a) => item(a.id, a.name, a.hint, true, <AreaIcon id={a.id} />))}</div></section>}
        {categories.map((c) => {
          const list = kinds.filter((k) => k.cat === c.id && hit(k))
          return list.length > 0 && <section key={c.id}><h2>{c.name}</h2><div className="grid">{list.map((k) => item(k.id, k.name, k.hint, false, <Shape kind={k} />))}</div></section>
        })}
        {!shown.length && !kinds.some(hit) && <p className="none">Nothing called “{find}”. “Outside system” fits most other things.</p>}
      </div>
    </aside>
  )
}

// ---- Right: details of what is selected
function Details() {
  const nodes = useBoard((s) => s.nodes), edges = useBoard((s) => s.edges), openId = useBoard((s) => s.open), stepId = useBoard((s) => s.step), S = useBoard.getState()
  const plain = useBoard((s) => s.plain && s.view === 'flow'), follow = useBoard((s) => s.follow)
  const across = useBoard((s) => s.across), flowing = useBoard((s) => s.view === 'flow')
  const picked = nodes.filter((n) => n.selected), n = picked.length === 1 ? picked[0] : undefined, link = edges.find((e) => e.selected)
  const name = (id: string) => nodes.find((m) => m.id === id)?.data.label
  if (!picked.length && link) return (
    <aside className="details" aria-label="Details">
      <h2>Connection</h2><p>{name(link.source)} to {name(link.target)}</p>
      <label htmlFor="link-label">Label</label><input id="link-label" value={link.data?.label ?? ''} onChange={(e) => S.patchEdge(link.id, { label: e.target.value })} />
      <label className="check"><input id="link-dashed" type="checkbox" checked={!!link.data?.dashed} onChange={(e) => S.patchEdge(link.id, { dashed: e.target.checked })} />Dashed line</label>
      <div className="row"><button onClick={() => S.flip(link.id)}>Reverse direction</button><button className="danger" onClick={() => S.remove([], [link.id])}>Remove</button></div>
    </aside>
  )
  const parent = nodes.find((m) => m.id === openId), step = parent?.data.stages?.flatMap((g) => g.steps).find((x) => x.id === stepId)
  if (step && parent) return (
    <aside className="details" aria-label="Details">
      <h2>Step in {parent.data.label}</h2><p className="stepname">{step.name}</p>
      {step.detail && <p>{step.detail}</p>}
      {step.warn && <p className="warnbox"><b>Good to know</b><br />{step.warn}</p>}
      {!!step.uses?.length && <><h3>Works with</h3><ul className="links">{step.uses.filter((u) => name(u.id)).map((u) => <li key={u.id}><button onClick={() => { S.setStep(); S.select([u.id]) }}><b>{name(u.id)}</b>{u.label ? `: ${u.label}` : ''}</button></li>)}</ul></>}
    </aside>
  )
  if (!picked.length) return null
  const home = new Set(picked.map((p) => projectOf(nodes, p.id)?.id)), others = nodes.filter((m) => m.type === 'project' && !(home.size === 1 && home.has(m.id)))
  const seen = graph(useBoard.getState()), later = laterThan(picked.map((p) => p.id)) ?? 0
  const ids = picked.map((p) => p.id), movable = picked.every((p) => p.type !== 'project')
  const row = inOrder(nodes).map((m) => m.id), seenRow = inOrder(within(S).nodes).map((m) => m.id), place = n ? seenRow.indexOf(n.id) : -1
  const box = n && nodes.find((m) => m.id === n.parentId), inside = n?.type === 'area' ? nodes.filter((m) => m.type === 'part' && withInside(nodes, [n.id]).has(m.id)) : []
  const before = n ? edges.filter((e) => e.target === n.id) : [], after = n ? edges.filter((e) => e.source === n.id) : []
  const steps = (title: string, list: BEdge[], end: 'source' | 'target') => list.length > 0 && <><h3>{title}</h3><ul className="links">{list.map((e) => <li key={e.id}><button onClick={() => S.select([e[end]])}><b>{name(e[end])}</b>{e.data?.label ? `: ${e.data.label}` : ''}</button></li>)}</ul></>
  return (
    <aside className="details" aria-label="Details">
      {n ? <>
        <h2>{n.type === 'project' ? 'Project' : n.type === 'area' ? 'Area' : 'Component'}</h2>
        <label htmlFor="d-name">Name</label><input id="d-name" value={n.data.label} onChange={(e) => S.patch(n.id, { label: e.target.value })} />
        {n.type === 'part' && <><label htmlFor="d-detail">Short description</label><input id="d-detail" value={n.data.detail ?? ''} onChange={(e) => S.patch(n.id, { detail: e.target.value })} /></>}
        {!!n.data.stages?.length && openId !== n.id && <div className="row"><button className="solid" onClick={() => S.setOpen(n.id)}>Show its steps</button></div>}
        {n.type !== 'project' && <><label htmlFor="d-kind">Type</label>
          <select id="d-kind" value={n.data.kind} onChange={(e) => S.patch(n.id, { kind: e.target.value })}>
            {n.type === 'area' ? areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>) : categories.map((c) => <optgroup key={c.id} label={c.name}>{kinds.filter((k) => k.cat === c.id).map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}</optgroup>)}
          </select></>}
        {n.type === 'project' && <fieldset><legend>Color</legend><div className="swatches">{colors.map((c) => <button key={c} aria-label={`Color ${c}`} aria-pressed={n.data.color === c} style={{ background: c }} onClick={() => S.patch(n.id, { color: c })} />)}</div></fieldset>}
        {n.type === 'part' && <fieldset><legend>What happens to it</legend><div className="chips">{statuses.map((s) => <button key={s.id} data-status={s.id} className={`s-${s.id}`} aria-pressed={n.data.status === s.id} onClick={() => S.patch(n.id, { status: n.data.status === s.id ? undefined : (s.id as Status) })}>{s.name}</button>)}</div></fieldset>}
        {n.type === 'part' && <fieldset><legend>Importance</legend><div className="chips level">{levels.map((l) => <button key={l.id} data-level={l.id} aria-pressed={levelOf(n.data) === l.id} onClick={() => S.patch(n.id, { level: l.id })}>{l.name}</button>)}</div></fieldset>}
        {n.type === 'part' && <><label htmlFor="d-pattern">Design pattern</label>
          <select id="d-pattern" value={n.data.pattern ?? ''} onChange={(e) => S.patch(n.id, { pattern: e.target.value || undefined })}>
            <option value="">None</option>{patterns.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>{n.data.pattern && <p className="hintline">{patternOf(n.data.pattern)!.hint}</p>}</>}
        <NotesEditor key={n.id} n={n} />
        <label htmlFor="d-notes">Background</label><textarea id="d-notes" rows={3} placeholder="Longer text, shown only here" value={n.data.notes ?? ''} onChange={(e) => S.patch(n.id, { notes: e.target.value })} />
        {box?.type === 'area' && <><h3>Runs in</h3><ul className="links"><li><button data-do="runs-in" onClick={() => S.select([box.id])}><b>{box.data.label}</b></button></li></ul></>}
        {n.type === 'area' && inside.length > 0 && <><h3>Inside it</h3><ul className="links inside-it">{inside.map((m) => <li key={m.id}><button onClick={() => { if (plain && !seen.nodes.some((x) => x.id === m.id)) S.setPlain(false); S.select([m.id]) }}><b>{m.data.label}</b>: {kindOf(m.data.kind).name}</button></li>)}</ul></>}
        {steps('Comes before', before, 'source')}{steps('Comes after', after, 'target')}
      </> : <h2>{picked.length} selected</h2>}
      {n?.type === 'project' && flowing && seenRow.length > 1 && <><h3>Place among the projects</h3><div className="row">
        <button data-do="earlier" disabled={place === 0} onClick={() => S.reorder(n.id, seenRow[place - 1])}>{across ? 'Move left' : 'Move up'}</button><button data-do="later" disabled={place === seenRow.length - 1} onClick={() => S.reorder(n.id, seenRow[place + 2])}>{across ? 'Move right' : 'Move down'}</button></div></>}
      {n?.type === 'project' && <><h3>Undo what changed in it</h3><button data-do="put-back-ask" onClick={() => usePutBack.setState({ ask: { project: n.id } })}>Put it back to how it was…</button></>}
      {n?.type === 'part' && cameFrom(nodes, n) && <button data-do="bring-back" onClick={() => usePutBack.setState({ ask: { project: cameFrom(nodes, n)!.id, node: n.id } })}>Bring it back to {n.data.from}…</button>}
      {n?.type === 'project' && row.length > 1 && <><h3>Work on it apart</h3><button data-do="own-window" title="The same board. Drag components from one window to the other" onClick={() => void projectApart(n).catch(oops)}>Open in its own window</button><button data-do="own-board" onClick={() => void ownBoard(n).catch(oops)}>Copy to a board of its own</button></>}
      {n?.type === 'project' && <><h3>Start a new project from this one</h3><div className="row"><button data-do="begin-structure" onClick={() => { S.begin(n.id, true); void fit() }}>Structure only</button><button data-do="begin-all" onClick={() => { S.begin(n.id, false); void fit() }}>Everything</button></div></>}
      {movable && <><h3>Take it to another project</h3>{later > 0 && <label className="check"><input id="d-follow" type="checkbox" checked={follow} onChange={(e) => S.setTake({ follow: e.target.checked })} />With the {later} that follow{later === 1 ? 's' : ''}</label>}
      <div className="send"><span>A new project</span><button onClick={() => { give(ids, S.addProject(), false) }}>Move</button><button onClick={() => { give(ids, S.addProject(), true) }}>Copy</button></div>{others.map((o) => <div className="send" key={o.id}><i style={{ background: o.data.color }} /><span>{o.data.label}</span><button onClick={() => give(ids, o.id, false)}>Move</button><button onClick={() => give(ids, o.id, true)}>Copy</button></div>)}</>}
      <div className="row">{movable && <button title="Ctrl+D" onClick={() => S.duplicate(ids)}>Duplicate</button>}<button className="danger" data-do="remove" onClick={() => removeSeen(ids, [])}>Remove</button></div>
    </aside>
  )
}

// ---- Versions
const when = (iso: string) => { const d = new Date(iso), day = d.toDateString() === new Date().toDateString(); return d.toLocaleString([], { ...(day ? {} : { day: 'numeric', month: 'short' }), hour: '2-digit', minute: '2-digit' }) }
function Versions({ close }: { close(): void }) {
  const { versions, looking } = useDisk(), [label, setLabel] = useState(''), D = useDisk.getState()
  const shut = () => { if (looking) void D.look().catch(oops); close() }
  const row = (v: Version) => (
    <li key={v.id}><button data-version={v.label} aria-pressed={looking?.id === v.id} onClick={() => void D.look(v).then(fit).catch(oops)}><b>{v.label}</b><small>{when(v.time)} · {v.by === 'Claude' ? 'Claude' : 'you'} · {v.parts} components</small></button></li>
  )
  return (
    <aside className="details versions" aria-label="Versions">
      <div className="row head"><h2>Versions</h2><button onClick={shut}>Close</button></div>
      <p>Your work saves by itself. An older state is kept every few minutes, and whenever you save a version.</p>
      <form className="row" onSubmit={(e) => { e.preventDefault(); void D.keep(label).then(() => { setLabel(''); useBoard.getState().say('Version saved') }).catch(oops) }}>
        <input id="version-name" aria-label="Name for this version" placeholder="Name this version" value={label} onChange={(e) => setLabel(e.target.value)} disabled={!!looking} /><button className="solid" data-do="keep" disabled={!!looking}>Save version</button>
      </form>
      {versions.length ? <ul className="timeline">{versions.map(row)}</ul> : <p>No older versions yet.</p>}
    </aside>
  )
}

// ---- Files
function Files({ ask }: { ask(title: string, value: string, go: (v: string) => Promise<void>): void }) {
  const version = useUpdates((s) => s.info?.version)
  const D = useDisk(), box = useRef<HTMLDetailsElement>(null), pick = useRef<HTMLInputElement>(null)
  const run = (job: () => unknown) => { box.current!.open = false; Promise.resolve().then(job).catch(oops) }
  useEffect(() => { const f = (e: PointerEvent) => { if (box.current && !box.current.contains(e.target as Node)) box.current.open = false }; addEventListener('pointerdown', f, true); return () => removeEventListener('pointerdown', f, true) }, [])
  const free = freeName, [folders, setFolders] = useState<{ folder: string; boards: string[] }[]>([]), mine = folders.filter((f) => f.boards.some((b) => b.toLowerCase() === D.name?.toLowerCase())), shows = together()
  const readFolders = () => api('GET', 'folders').then((r) => setFolders(r.folders))
  const unpair = (f: { folder: string; boards: string[] }) => api('PUT', 'folders', { folder: f.folder, boards: f.boards.filter((b) => b.toLowerCase() !== D.name?.toLowerCase()) }).then(readFolders).catch(oops)
  const save = () => { const u = URL.createObjectURL(new Blob([boardText(useBoard.getState())], { type: 'application/json' })); download(u, `${D.name}.board.json`); setTimeout(() => URL.revokeObjectURL(u), 5000) }
  return (
    <details className="menu" ref={box} onToggle={(e) => { if (e.currentTarget.open) void Promise.all([D.refresh(), readFolders()]).catch(oops) }}>
      <summary data-do="files">{D.name ?? 'Boards'}</summary>
      <div className="sheet">
        <h3>Your boards</h3>
        <ul>{D.files.map((f) => <li key={f.name}><button data-board={f.name} aria-current={f.name === D.name} onClick={() => run(async () => { await D.open(f.name); await fit() })}><b>{f.name}</b><small>{when(f.modified)}</small></button>
          {f.name !== D.name && <span><button data-do="apart" aria-label={`Open ${f.name} in another window`} title="Open in another window" onClick={() => run(() => openApart([f.name]))}><svg viewBox="0 0 20 20"><path d="M8 4H4v12h12v-4M11 3h6v6M17 3l-8 8" /></svg></button>
            {!shows.includes(f.name) && shows.length < 4 && <button data-do="beside" aria-label={`Show ${f.name} beside this board`} title="Show beside this board" onClick={() => run(async () => { await D.flush(); go([...(framed ? shows : [D.name!]), f.name]) })}><svg viewBox="0 0 20 20"><rect x="2" y="4" width="16" height="12" rx="2" /><path d="M10 4v12" /></svg></button>}</span>}
        </li>)}</ul>
        {framed && <button data-do="alone" onClick={() => run(async () => { await D.flush(); go([D.name!]) })}>Show only this board</button>}
        <hr />
        <h3 data-tour="folders">Claude works on this board from</h3>
        {mine.map((f) => <div className="folder" key={f.folder}><code>{f.folder}</code><button aria-label={`Stop Claude in ${f.folder} from using this board`} onClick={() => void unpair(f)}>Remove</button></div>)}
        {!mine.length && <p>No folder yet. Start Claude in a project folder and mention the board. It asks which board belongs there.</p>}
        <hr />
        <button onClick={() => run(() => ask('Name the new board', free('New board'), async (v) => { await D.make(v, { nodes: [], edges: [] }); useBoard.getState().addProject(); await fit() }))}>New board</button>
        <button onClick={() => run(async () => { await D.make(free('Example'), example()); await fit() })}>New from the example</button>
        <button onClick={() => pick.current!.click()}>Import a board file</button>
        <button onClick={() => run(save)}>Export a copy</button>
        <button onClick={() => run(async () => { const p = await picture(); download(p.url, `${D.name}.png`) })}>Save as a picture</button>
        <hr />
        <button onClick={() => run(() => ask('Rename this board', D.name ?? '', (v) => D.rename(v)))}>Rename</button>
        <button className="danger" onClick={() => run(async () => { const n = D.name!; if (confirm(`Move “${n}” and its versions to the .trash folder?`)) { await D.remove(n); await fit() } })}>Delete</button>
        <button data-do="tours" onClick={() => run(showTours)}>Guided tours</button>
        <button data-do="check-updates" onClick={() => run(() => look(true))}>Check for updates{version && <small> Version {version}</small>}</button>
        <p>Files stay on this computer:<br /><code>{D.folder}</code></p>
        <input ref={pick} hidden type="file" accept=".json" onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; if (file) run(async () => {
          const raw = JSON.parse(await file.text().then((t) => t || '{}')), b = parseBoard(JSON.stringify(raw.board ?? raw))
          await D.make(free(file.name.replace(/(\.board)?\.json$/i, '').replace(/[^\p{L}\p{N} ._()&+-]/gu, ' ').trim() || 'Imported'), b); await fit()
        }) }} />
      </div>
    </details>
  )
}

function Ask({ q, done }: { q: { title: string; value: string; go: (v: string) => Promise<void> }; done(): void }) {
  const [v, setV] = useState(q.value), [bad, setBad] = useState(''), ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current!.showModal() }, [])
  return (
    <dialog ref={ref} onClose={done}>
      <form onSubmit={(e) => { e.preventDefault(); q.go(v).then(() => ref.current?.close(), (x) => setBad(x.message)) }}>
        <label htmlFor="ask">{q.title}</label><input id="ask" autoFocus value={v} onChange={(e) => setV(e.target.value)} onFocus={(e) => e.target.select()} />
        {bad && <p className="bad">{bad}</p>}
        <div className="row"><button type="button" onClick={() => ref.current!.close()}>Cancel</button><button className="solid">OK</button></div>
      </form>
    </dialog>
  )
}

function Toast() {
  const t = useBoard((s) => s.toast)
  useEffect(() => { if (!t) return; const id = setTimeout(() => useBoard.getState().hush(), 6000); return () => clearTimeout(id) }, [t])
  return <div className="toast" role="status">{t && <div><span>{t.text}</span>{t.undo && <button onClick={() => useBoard.getState().undo()}>Undo</button>}</div>}</div>
}

function Find() {
  const [q, setQ] = useState(''), nodes = useBoard((s) => s.nodes), flow = useReactFlow()
  const view = useBoard((s) => s.view), on = shown({ nodes, edges: useBoard((s) => s.edges), view, open: useBoard((s) => s.open), plain: useBoard((s) => s.plain), only: useBoard((s) => s.only), hidden: useBoard((s) => s.hidden) }).nodes
  const hits = q.trim() ? on.filter((n) => `${n.data.label} ${n.data.detail ?? ''}`.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 8) : []
  const go = (n: BNode) => { const p = abs(on, n), s = size(n); setQ(''); if (view === 'services') useBoard.getState().setView('flow'); useBoard.getState().select([n.id]); void flow.setCenter(p.x + s.w / 2, p.y + s.h / 2, { zoom: isBox(n) ? 0.7 : 1, duration: 400 }) }
  return (
    <div className="find">
      <input id="find-board" type="search" placeholder="Find on the board" aria-label="Find on the board" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && hits[0]) go(hits[0]); if (e.key === 'Escape') setQ('') }} />
      {q.trim() && <ul>{hits.map((n) => <li key={n.id}><button onClick={() => go(n)}><b>{n.data.label}</b><small>{projectOf(nodes, n.id)?.data.label}</small></button></li>)}{!hits.length && <li className="none">Nothing found</li>}</ul>}
    </div>
  )
}

// ---- Dragging a part to another project in the Flow view. The part stays where it is, and a note follows the pointer.
function hold(e: unknown, n: BNode, all: BNode[]) {
  const S = useBoard.getState(), was = S.held, p = e as MouseEvent & TouchEvent, at = p.touches?.[0] ?? p.changedTouches?.[0] ?? p, seen = graph(S)
  if (!at || n.type !== 'part' || (!S.plain && S.nodes.find((m) => m.id === n.id)?.type !== 'part') || (was && was.lead !== n.id)) return
  const lead = all.filter((m) => m.type === 'part').map((m) => m.id), ids = was?.ids ?? [...(S.follow ? following(seen, lead) : lead)]
  if (outside(at)) { reach(at, projectOf(S.nodes, n.id)?.id, heldText(ids, n.id)); S.setHeld({ ids, lead: n.id, x: at.clientX, y: at.clientY, out: true }); S.setDropOn(undefined); return }
  comeBack()
  const under = document.elementsFromPoint(at.clientX, at.clientY).map((x) => x.closest('.react-flow__node')).filter((x) => !!x), home = projectOf(S.nodes, n.id)?.id
  const spot = under.map((x) => S.nodes.find((m) => m.id === x!.getAttribute('data-id'))).find((m) => m?.type === 'part' && projectOf(S.nodes, m.id)?.id !== home)
  const point = stage.flow!.screenToFlowPosition({ x: at.clientX, y: at.clientY }), box = under.length || document.elementFromPoint(at.clientX, at.clientY)?.closest('.react-flow') ? boxAt(projectsShown(), point)?.id : undefined, to = spot ? projectOf(S.nodes, spot.id)?.id : box
  S.setHeld({ ids, lead: n.id, x: at.clientX, y: at.clientY, to: to === home ? undefined : to, after: spot?.id })
  S.setDropOn(to === home ? undefined : to)
}
/** Dragging a project by its name in the Flow view, to put it somewhere else among the others. */
function carryProject(e: unknown, n: BNode) {
  const S = useBoard.getState(), p = e as MouseEvent & TouchEvent, at = p.touches?.[0] ?? p.changedTouches?.[0] ?? p
  if (!at) return
  const to = stage.flow!.screenToFlowPosition({ x: at.clientX, y: at.clientY }), all = projectsShown(), order = inOrder(within(S).nodes).map((m) => m.id), others = order.filter((id) => id !== n.id)
  const past = others.filter((id) => { const b = all.find((m) => m.id === id)!, s = size(b); return S.across ? to.x > b.position.x + s.w / 2 : to.y > b.position.y + s.h / 2 }).length
  // Nothing to show where it already is.
  S.setHeld({ ids: [n.id], lead: n.id, x: at.clientX, y: at.clientY, slot: past === order.indexOf(n.id) ? null : past < others.length ? { id: others[past], end: 'before' } : { id: others.at(-1)!, end: 'after' } })
}
function letGoProject() {
  const S = useBoard.getState(), h = S.held
  S.setHeld()
  if (h?.slot) S.reorder(h.lead, h.slot.end === 'before' ? h.slot.id : undefined)
}
const heldText = (ids: string[], lead: string) => { const S = useBoard.getState(), more = ids.length - 1; return `${S.mode === 'copy' ? 'Copy' : 'Move'} ${S.nodes.find((n) => n.id === lead)?.data.label}${more > 0 ? ` and ${more} more` : ''}` }
/** Let go over another window, or over nothing. The change is made here when it is the same board, so it can be undone here too. */
async function letGoOutside(lead: string[], all: string[], copy: boolean, boxes: boolean) {
  hooks.dropping = true
  try {
    const S = useBoard.getState(), at = await landed()
    if (boxes) S.unmove()
    if (!at?.to) return
    const D = useDisk.getState(), what = (ids: string[]) => (ids.length === 1 ? useBoard.getState().nodes.find((n) => n.id === ids[0])?.data.label : `${ids.length} components`)
    if (at.board.toLowerCase() === D.name?.toLowerCase()) {
      const parts = lead.every((id) => graph(S).nodes.some((n) => n.id === id && n.type === 'part')), from = projectOf(S.nodes, lead[0])?.data.label
      const ids = parts ? S.carry({ ids: lead, to: at.to, after: at.after, copy, follow: !boxes && S.follow, plain: !boxes && S.plain ? (S.tools ? 'tools' : 'only') : undefined }) : S.send(lead, at.to, copy)
      if (ids.length) announce(at.window, ids, `${copy ? 'Copied' : 'Moved'} ${what(ids)} here${from ? ` from ${from}` : ''}`)
      useBoard.getState().select(copy ? lead : [])
    } else {
      const text = clipOf({ nodes: S.nodes, edges: S.edges }, all, !boxes && S.plain ? (S.tools || !copy ? 'tools' : 'only') : undefined)
      if (!text) return
      const name = what(lead)
      if (!(await hand(at.window, text.text, at.to, at.after))) return S.say('The other window did not take it, so nothing changed here.')
      if (!copy) S.remove(text.ids, [])
      S.say(`${copy ? 'Copied' : 'Moved'} ${name} to the board ${at.board}`, !copy)
    }
  } finally { hooks.dropping = false; comeBack() }
}
function letGo(flip: boolean) {
  const S = useBoard.getState(), h = S.held, lead = S.nodes.filter((n) => n.selected && h?.ids.includes(n.id)).map((n) => n.id)
  const lead2 = h && (lead.includes(h.lead) ? lead : [h.lead])
  if (h?.out && lead2) { void letGoOutside(lead2, h.ids, (S.mode === 'copy') !== flip, false).catch(oops); S.setHeld(); S.setDropOn(undefined); return }
  S.setHeld(); S.setDropOn(undefined)
  if (h?.to) S.carry({ ids: lead.includes(h.lead) ? lead : [h.lead], to: h.to, after: h.after, copy: (S.mode === 'copy') !== flip, follow: S.follow, plain: S.plain ? (S.tools ? 'tools' : 'only') : undefined })
}
function Held() {
  const h = useBoard((s) => s.held), nodes = useBoard((s) => s.nodes), mode = useBoard((s) => s.mode), guest = useBoard((s) => s.guest)
  if (guest) return <div className="held" role="status" style={{ left: guest.x, top: guest.y }}><b>{guest.what}</b><span>{guest.where}</span></div>
  if (!h) return null
  const name = (id?: string) => nodes.find((n) => n.id === id)?.data.label, more = h.ids.length - 1
  if (h.slot !== undefined) return <div className="held" role="status" style={{ left: h.x, top: h.y }}><b>Move {name(h.lead)}</b><span>{h.slot ? `${h.slot.end === 'before' ? 'Before' : 'After'} ${name(h.slot.id)}` : 'Drag it past another project'}</span></div>
  return <div className="held" role="status" style={{ left: h.x, top: h.y }}><b>{mode === 'copy' ? 'Copy' : 'Move'} {name(h.lead)}{more > 0 ? ` and ${more} more` : ''}</b><span>{h.to ? `To ${name(h.to)}${h.after ? `, after ${name(h.after)}` : ''}` : 'Drop it on another project, or on a component there'}</span></div>
}

/** What is shown, the patterns, and what dragging to another project does. */
function Toolbar() {
  const across = useBoard((s) => s.across), several = useBoard((s) => within(s).nodes.filter((n) => n.type === 'project').length > 1)
  const { view, plain, mode, follow, tools, readOnly } = useBoard(), S = useBoard.getState(), flow = view === 'flow'
  const pick = (on: boolean, text: string, title: string, go: () => void, key: string) => <button key={key} data-take={key} aria-pressed={on} title={title} onClick={go}>{text}</button>
  return (
    <div className="toolbar">
      {flow && <fieldset className="mode"><legend>What to show</legend>
        {pick(!plain, 'Everything', 'All components, with their details', () => { S.setPlain(false); void fit() }, 'everything')}
        {pick(plain, 'Structure only', 'Only the resources and how they connect, without tools, code and details', () => { S.setPlain(true); void fit() }, 'structure')}
      </fieldset>}
      {flow && several && <fieldset className="mode"><legend>How projects are placed</legend>
        {pick(!across, 'Stacked', 'Projects one below the other. Drag a project by its name to change the order.', () => { S.setAcross(false); void fit() }, 'stacked')}
        {pick(across, 'Side by side', 'Projects next to each other. Drag a project by its name to change the order.', () => { S.setAcross(true); void fit() }, 'across')}
      </fieldset>}
      {view === 'boxes' && !readOnly && <button data-do="tidy" title="Put everything neatly next to each other, wider than tall" onClick={() => { S.tidy(); void fit() }}>Tidy up</button>}
      {!(plain && flow) && <PatternBar />}
      {!readOnly && <div className="take"><span>Drag to another project:</span>
        <fieldset className="mode"><legend>Copy or move</legend>
          {pick(mode === 'copy', 'Copy', 'The original stays. Hold Alt to move instead.', () => S.setMode('copy'), 'copy')}
          {pick(mode === 'move', 'Move', 'Takes it out of its project. Hold Alt to copy instead.', () => S.setMode('move'), 'move')}
        </fieldset>
        {flow && <fieldset className="mode"><legend>How much to take</legend>
          {pick(!follow, 'Just it', 'Only the component you drag', () => S.setTake({ follow: false }), 'one')}
          {pick(follow, 'With what follows', 'Also everything that comes after it', () => S.setTake({ follow: true }), 'follow')}
        </fieldset>}
        {flow && plain && mode === 'copy' && <fieldset className="mode"><legend>Tools inside</legend>
          {pick(!tools, 'Without tools', 'Only the resources you see', () => S.setTake({ tools: false }), 'bare')}
          {pick(tools, 'With tools', 'Also the tools and code inside them', () => S.setTake({ tools: true }), 'tools')}
        </fieldset>}
      </div>}
    </div>
  )
}

/** The patterns on this board. Choosing one lights up the parts that use it. */
function PatternBar() {
  const { nodes } = within({ nodes: useBoard((s) => s.nodes), edges: useBoard((s) => s.edges), only: useBoard((s) => s.only), hidden: useBoard((s) => s.hidden) }), spot = useBoard((s) => s.spot), S = useBoard.getState()
  const used = patterns.map((p) => ({ ...p, n: nodes.filter((n) => n.data.pattern === p.id).length })).filter((p) => p.n)
  if (!used.length) return null
  return (
    <div className="patternbar" role="group" aria-label="Design patterns">
      <b>Patterns</b>
      {used.map((p) => <button key={p.id} data-pattern={p.id} aria-pressed={spot === p.id} title={p.hint} onClick={() => S.setSpot(spot === p.id ? undefined : p.id)}><PatternIcon id={p.id} />{p.name}<small>{p.n}</small></button>)}
      {spot && <span>{patternOf(spot)?.hint}</span>}
    </div>
  )
}

/** Typing in a field, where the keys belong to the text. After choosing from a list, Ctrl keys work on the board again. */
const typingIn = (t: EventTarget | null, cmd: boolean) => { const el = t instanceof Element ? t : undefined; return !!el?.closest('input:not([type="checkbox"]),textarea,dialog') || (!cmd && !!el?.closest('select')) }
const arrows: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
const mouse = { x: -1, y: -1, down: { x: 0, y: 0 }, was: [] as string[] }
const nodeAt = (x: number, y: number) => document.elementsFromPoint(x, y).map((m) => m.closest('.react-flow__node')?.getAttribute('data-id')).find(Boolean)

/** Ctrl+C, Ctrl+X and Ctrl+V, through the browser's own events, so no permission is needed. */
/** What was copied last in this window, for Paste in the right-click menu. */
let copied = ''
function onClipboard(e: ClipboardEvent) {
  const B = useBoard.getState()
  if (typingIn(e.target, true) || typingIn(document.activeElement, true) || !e.clipboardData) return
  if (e.type === 'paste') {
    const text = e.clipboardData.getData(CLIP)
    if (!text || B.readOnly) return
    e.preventDefault()
    pasteText(text)
    return
  }
  if (!getSelection()?.isCollapsed) return
  const cut = e.type === 'cut' && !B.readOnly, done = B.clip(B.nodes.filter((n) => n.selected).map((n) => n.id), cut)
  if (done) { copied = done.text; e.preventDefault(); e.clipboardData.setData(CLIP, done.text); e.clipboardData.setData('text/plain', done.names.join('\n')) }
}
function pasteText(text: string) {
    const B = useBoard.getState()
    if (B.view === 'services') return B.say('Choose Flow or Boxes at the top, then paste.')
    // Where the pointer is. In Flow, a project that was clicked comes first.
    const over = document.elementFromPoint(mouse.x, mouse.y)?.closest('.react-flow') ? stage.flow!.screenToFlowPosition(mouse) : undefined, projects = within(B).nodes.filter((n) => n.type === 'project')
    const home = () => { try { return JSON.parse(text).home } catch { return undefined } }, to = projects.find((n) => n.selected)?.id ?? (B.view === 'flow' && over ? boxAt(projectsShown(), over)?.id : undefined) ?? projects.find((n) => n.id === home())?.id ?? projects[0]?.id
    if (!B.paste(text, B.view === 'boxes' && over && (!B.only || boxAt(projectsShown(), over)) ? { at: over } : { to })) B.say('That could not be pasted.')
}

export function App() {
  const { nodes, edges, mode, readOnly, past, future } = useBoard(), S = useBoard.getState(), view = useBoard((s) => s.view), open = useBoard((s) => s.open), plain = useBoard((s) => s.plain), across = useBoard((s) => s.across), only = useBoard((s) => s.only), hidden = useBoard((s) => s.hidden), board = useMemo(() => shown({ nodes, edges, view, open, plain, across, only, hidden }), [nodes, edges, view, open, plain, across, only, hidden]), isOpen = !!opened({ nodes, edges, view, open })
  const disk = useDisk(), flow = useReactFlow<BNode, BEdge>(), far = useViewportStore((s) => s.transform[2] < 0.55)
  const [ask, setAsk] = useState<{ title: string; value: string; go: (v: string) => Promise<void> }>(), [history, setHistory] = useState(false), [noting, setNoting] = useState(false), [picking, setPicking] = useState(false), [shelf, setShelf] = useState(() => innerWidth > (S.only ? 1200 : 800) && !framed), [dead, setDead] = useState('')
  const alt = useRef(false), started = useRef(false)
  stage.flow = flow
  hooks.toBoard = (x, y) => flow.screenToFlowPosition({ x, y })
  // A window with one project: the address remembers it, and what is not in it is not selected either.
  const mainName = only && nodes.find((n) => n.id === only)?.data.label
  useEffect(() => { if (disk.name) hereOnly(disk.name, only && mainName !== undefined ? { id: only, label: mainName } : undefined) }, [disk.name, only, mainName])
  useEffect(() => {
    if ((!only && !hidden.length) || !disk.name || !nodes.length) return
    if (only && mainName === undefined) { S.setOnly(); S.say('That project is not on this board any more, so this is the whole board.'); return }
    const seen = new Set(within({ nodes, edges, only, hidden }).nodes.map((n) => n.id)), unseen = nodes.filter((n) => n.selected && !seen.has(n.id))
    if (!unseen.length) return
    S.select(nodes.filter((n) => n.selected && seen.has(n.id)).map((n) => n.id))
    const made = only && unseen.find((n) => n.type === 'project')
    if (made) S.say(`${made.data.label} is on the board. Choose Whole board at the top to see it.`)
  }, [nodes, only, hidden, disk.name])
  /** Leaves projects out of this window. They stay on the board. */
  const hide = (ids: string[]) => { S.setHidden(ids); if (disk.name) hiddenOn.set(disk.name, ids); void fit() }
  const offProjects = only ? [] : inOrder(nodes).filter((n) => hidden.includes(n.id))
  const [away, setAway] = useState(false), from = useRef<{ x: number; y: number; zoom: number }>(undefined)
  useEffect(() => {
    if (started.current) return
    started.current = true
    useDisk.getState().start().then(async () => { listen(); await fit() }).catch((e) => setDead(e.message))
  }, [])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      alt.current = e.altKey
      if (e.type === 'keyup') return
      const cmd = e.ctrlKey || e.metaKey, typing = typingIn(e.target, cmd), k = e.key.toLowerCase(), B = useBoard.getState()
      if (cmd && k === 's') { e.preventDefault(); if (!B.readOnly) void useDisk.getState().keep('Saved version').then(() => B.say('Version saved')).catch(oops); return }
      if (typing || B.readOnly) return
      const ids = B.nodes.filter((n) => n.selected).map((n) => n.id)
      if (cmd && k === 'z') { e.preventDefault(); e.shiftKey ? B.redo() : B.undo() }
      else if (cmd && k === 'y') { e.preventDefault(); B.redo() }
      else if (B.view === 'services' && e.key !== 'Escape') { if (cmd && k === 'a') e.preventDefault(); return }
      else if (cmd && k === 'd') { e.preventDefault(); B.duplicate(ids) }
      else if (cmd && k === 'a') { e.preventDefault(); if (!opened(B)) B.select(graph(B).nodes.filter((n) => n.type === 'part').map((n) => n.id)) }
      else if (B.view === 'boxes' && ids.length && !cmd && !e.altKey && arrows[e.key]) { e.preventDefault(); e.stopPropagation(); const [x, y] = arrows[e.key], far = e.shiftKey ? 40 : 10; B.nudge(ids, x * far, y * far) }
      else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); removeSeen(ids, B.edges.filter((x) => x.selected).map((x) => x.id)) }
      else if (e.key === 'Escape') { if (cancelPick()) return; if (B.held) B.setHeld(); else if (B.step) B.setStep(); else if (opened(B)) { B.select([]); B.setOpen() } else B.setSpot() }
    }
    const move = (e: PointerEvent) => { mouse.x = e.clientX; mouse.y = e.clientY }, clips = ['copy', 'cut', 'paste'] as const
    addEventListener('keydown', key, true); addEventListener('keyup', key, true); addEventListener('pointermove', move, true); clips.forEach((c) => document.addEventListener(c, onClipboard))
    return () => { removeEventListener('keydown', key, true); removeEventListener('keyup', key, true); removeEventListener('pointermove', move, true); clips.forEach((c) => document.removeEventListener(c, onClipboard)) }
  }, [])
  // Opening a component moves the view to its steps; closing goes back to where the person was.
  const back = useRef<{ x: number; y: number; zoom: number }>(undefined)
  useEffect(() => {
    if (!open) { if (back.current) void flow.setViewport(back.current, { duration: 400 }); back.current = undefined; return }
    back.current ??= flow.getViewport()
    const id = setTimeout(() => { const n = shown().nodes.find((m) => m.type === 'steps'); if (n) void flow.fitBounds({ ...n.position, width: n.width!, height: n.height! }, { duration: 450, padding: 0.02 }) }, 80)
    return () => clearTimeout(id)
  }, [open])
  const over = useCallback((e: unknown, n: BNode, all: BNode[]) => {
    if (n.type === 'project') return
    const p = e as MouseEvent, leaves = typeof p.clientX === 'number' && outside(p)
    setAway(leaves)
    if (leaves) { useBoard.getState().setDropOn(undefined); reach(p, projectOf(useBoard.getState().past.at(-1)?.nodes ?? [], n.id)?.id, heldText(all.map((m) => m.id), n.id)); return }
    comeBack()
    const now = useBoard.getState().nodes, me = now.find((m) => m.id === n.id)!, a = abs(now, me), s = size(me)
    useBoard.getState().setDropOn(boxAt(within({ nodes: now, edges: [], only: useBoard.getState().only, hidden: useBoard.getState().hidden }).nodes, { x: a.x + s.w / 2, y: a.y + (me.type === 'area' ? 20 : s.h / 2) }, withInside(now, all.map((m) => m.id)))?.id)
  }, [])
  /** Our own menu in place of the browser's. Text fields keep theirs. */
  const menu = (e: { preventDefault(): void; clientX: number; clientY: number }, what: { node?: string; edge?: string }) => {
    e.preventDefault()
    const B = useBoard.getState()
    if (cancelPick() || opened(B)) return
    const id = what.node ?? what.edge, there = B.nodes.some((n) => n.id === id && n.selected)
    if (what.node && !there) B.select([what.node])
    if (what.edge) B.selectEdge(what.edge)
    mouse.x = e.clientX; mouse.y = e.clientY
    useMenu.setState({ at: { x: e.clientX, y: e.clientY, ...what } })
  }
  useEffect(() => { const stop = (e: MouseEvent) => { if (!typingIn(e.target, true) && getSelection()?.isCollapsed) e.preventDefault() }; addEventListener('contextmenu', stop); return () => removeEventListener('contextmenu', stop) }, [])
  // When something comes or goes in Flow, the rest glides to its new place, so the eye can follow.
  const [gliding, setGliding] = useState(false), counts = useRef<{ n: number; view: string; name?: string }>(undefined), size0 = nodes.length * 10000 + edges.length
  if (counts.current?.n !== size0 || counts.current.view !== view || counts.current.name !== disk.name) {
    const was = counts.current; counts.current = { n: size0, view, name: disk.name }
    if (was && was.view === view && was.name === disk.name && view === 'flow' && !gliding && !document.hidden) setGliding(true)
  }
  useEffect(() => { if (!gliding) return; const id = setTimeout(() => setGliding(false), 550); return () => clearTimeout(id) }, [gliding, size0])
  const dot = useViewportStore((s) => Math.round(Math.min(3, Math.max(1, 0.75 / s.transform[2])) * 4) / 4), picking2 = useMenu((s) => !!s.pick)
  const projects = useMemo(() => { const by = new Map(board.nodes.map((n) => [n.id, n])); return inOrder(nodes).flatMap((n) => by.get(n.id) ?? []) }, [board, nodes])
  const zoomTo = (n: BNode) => { if (view === 'services') { document.querySelector(`.services [data-project="${CSS.escape(n.id)}"]`)?.scrollIntoView({ behavior: 'smooth' }); return }
    const s = size(n); void flow.fitBounds({ x: n.position.x, y: n.position.y - 50, width: s.w, height: s.h + 50 }, { duration: 450, padding: 0.04 }) }
  if (dead) return <main className="dead"><h1>The board could not be opened</h1><p>{dead}</p><button className="solid" onClick={() => location.reload()}>Try again</button></main>
  return (
    <div className="app">
      <header>
        <button className="icon" data-tour="shelf" aria-label="Show or hide components" aria-pressed={shelf} onClick={() => setShelf(!shelf)}><svg viewBox="0 0 20 20"><rect x="2" y="3" width="16" height="14" rx="2" /><path d="M8 3v14" /></svg></button>
        <Files ask={(title, value, go) => setAsk({ title, value, go })} />
        <span className={`saved ${disk.state}`} title={disk.problem}>{disk.looking ? 'Old version' : disk.state === 'saved' ? 'Saved' : disk.state === 'saving' ? 'Saving' : 'Not saved'}</span>
        <UpdateButton />
        <nav aria-label="Projects">
          {only && <button data-do="whole-board" title="This window shows one project. Show all of them here" onClick={() => { S.setOnly(); void fit() }}>Whole board</button>}
          {!only && <button onClick={() => { if (view === 'services') document.querySelector('.services')?.scrollTo({ top: 0, behavior: 'smooth' }); else void fit() }}>All</button>}
          {projects.map((p) => <button key={p.id} onClick={() => zoomTo(p)}><i style={{ background: p.data.color }} />{p.data.label}</button>)}
          {offProjects.map((p) => <button key={p.id} className="off" data-show={p.id} title={`${p.data.label} is hidden. Click to show it`} aria-label={`Show ${p.data.label}`} onClick={() => hide(hidden.filter((id) => id !== p.id))}><i style={{ background: p.data.color }} />{p.data.label}</button>)}
          {!only && <button data-do="add-project" disabled={readOnly} onClick={() => { S.addProject(); void fit() }}>+ Project</button>}
        </nav>
        <Find />
        <fieldset className="mode" data-tour="views"><legend>View</legend>
          <button data-view="flow" aria-pressed={view === 'flow'} title="What comes before what, from left to right" onClick={() => { S.setView('flow'); void fit() }}>Flow</button>
          <button data-view="services" aria-pressed={view === 'services'} title="Everything that does work: what starts it, what it does and what it touches" onClick={() => S.setView('services')}>Services</button>
          <button data-view="boxes" aria-pressed={view === 'boxes'} title="Where each part runs. Drag parts to arrange them." onClick={() => { S.setView('boxes'); void fit() }}>Boxes</button>
        </fieldset>
        <button className="icon" data-do="undo" aria-label="Undo" title="Undo (Ctrl+Z)" disabled={!past.length || readOnly} onClick={S.undo}><svg viewBox="0 0 20 20"><path d="M7 4L3 8l4 4M3 8h9a5 5 0 0 1 0 9H8" /></svg></button>
        <button className="icon" data-do="redo" aria-label="Redo" title="Redo (Ctrl+Y)" disabled={!future.length || readOnly} onClick={S.redo}><svg viewBox="0 0 20 20"><path d="M13 4l4 4-4 4M17 8H8a5 5 0 0 0 0 9h4" /></svg></button>
        <button data-do="notes" aria-pressed={noting && !history} title="Costs, decisions, risks and questions, all in one list" onClick={() => { if (history && disk.looking) void disk.look().catch(oops); setHistory(false); setNoting(history || !noting) }}>Notes</button>
        <button data-do="versions" aria-pressed={history} onClick={() => { if (history && disk.looking) void disk.look().catch(oops); setHistory(!history); void disk.loadVersions().catch(oops) }}>Versions</button>
        <button className="icon" data-do="tours" aria-label="Guided tours" title="Guided tours: learn by doing, on a practice board" onClick={showTours}><svg viewBox="0 0 20 20"><circle cx="10" cy="10" r="8" /><path d="M7.600 7.700a2.400 2.400 0 1 1 3.400 2.200c-.7.35-1 .8-1 1.600M10 14.200v.1" /></svg></button>
      </header>
      {view !== 'services' && <Toolbar />}
      <div className="body">
        {shelf && !readOnly && view !== 'services' && <Library pick={() => setPicking(true)} />}
        <main className={`stage ${view} ${isOpen ? 'opened' : ''} ${plain && view === 'flow' ? 'plain' : ''} ${across && view === 'flow' ? 'across' : ''} ${gliding ? 'gliding' : ''} ${picking2 ? 'choosing' : ''} ${far ? 'far' : ''}`} style={{ '--dot': dot } as CSSProperties} onPointerDownCapture={(e) => { getSelection()?.removeAllRanges(); mouse.down = { x: e.clientX, y: e.clientY }; mouse.was = useBoard.getState().nodes.filter((n) => n.selected).map((n) => n.id) }} onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; const p = flow.screenToFlowPosition({ x: e.clientX, y: e.clientY }); S.setDropOn(boxAt(projectsShown(), p)?.id) }} onDragLeave={() => S.setDropOn(undefined)}
          onDrop={(e) => { e.preventDefault(); S.setDropOn(undefined); const raw = e.dataTransfer.getData('application/x-board'); if (raw && !readOnly) { const d = JSON.parse(raw); place(d.kind, flow.screenToFlowPosition({ x: e.clientX, y: e.clientY }), d.area) } }}>
          <ReactFlow<BNode, BEdge> nodes={board.nodes} edges={board.edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes} onNodesChange={S.onNodesChange} onEdgesChange={S.onEdgesChange}
            onPaneClick={() => S.setOpen()} multiSelectionKeyCode={['Shift', 'Control', 'Meta']}
            onSelectionStart={() => { lasso.base = new Set(mouse.was); S.select(mouse.was) }}
            onSelectionEnd={(e) => {
              lasso.base = undefined
              // A click with a shaky hand is still a click.
              const { x, y } = mouse.down, id = Math.hypot(e.clientX - x, e.clientY - y) < 5 ? nodeAt(x, y) : undefined
              if (id) S.select(mouse.was.includes(id) ? mouse.was.filter((i) => i !== id) : [...mouse.was, id])
            }}
            onNodeClick={(e, n) => {
              // A plain click on one of several selected components selects only that one.
              if (!e.shiftKey && !e.ctrlKey && !e.metaKey && nodes.filter((m) => m.selected).length > 1) S.select([n.id])
              if (view !== 'flow' || e.shiftKey || e.ctrlKey || e.metaKey || n.type === 'steps') { if (n.type === 'steps') S.setStep(); return }
              S.setStep()
              if (n.data.stages?.length) S.setOpen(n.id)
              else if (!n.data.near) S.setOpen()
            }}
            onConnect={(c) => link(c.source, c.target)}
            onNodeContextMenu={(e, n) => menu(e, { node: n.id })} onEdgeContextMenu={(e, x) => menu(e, { edge: x.id })} onPaneContextMenu={(e) => menu(e, { node: projectAt(e.clientX, e.clientY) })} onSelectionContextMenu={(e, all) => menu(e, { node: all[0]?.id })}
            onConnectEnd={(e, c) => {
              // Dropping anywhere on a component counts, not only on its small dots.
              if (c.isValid || !c.fromNode) return
              const p = 'changedTouches' in e ? e.changedTouches[0] : e
              const to = targetAt(p.clientX, p.clientY)
              if (to) link(c.fromNode.id, to)
            }} connectionMode={ConnectionMode.Loose} connectionRadius={36}
            onNodeDragStart={(e, n, all) => { from.current = flow.getViewport(); if (view === 'boxes') S.remember(); else if (n.type === 'project') carryProject(e, n); else hold(e, n, all) }} onNodeDrag={(e, n, all) => (view === 'boxes' ? over(e, n, all) : n.type === 'project' ? carryProject(e, n) : (hold(e, n, all), setAway(!!useBoard.getState().held?.out)))} autoPanOnNodeDrag={!away}
            onNodeDragStop={(_, n, all) => {
              setAway(false)
              // Let go outside this window: the view stays where it was before the pointer passed the edge.
              if (away && n.type !== 'project') { void flow.setViewport(from.current!); if (view === 'boxes') { const ids = all.map((m) => m.id); void letGoOutside(ids, ids, (mode === 'copy') !== alt.current, true).catch(oops); return } }
              if (view === 'boxes') S.drop(all.map((n) => n.id), (mode === 'copy') !== alt.current); else if (n.type === 'project') letGoProject(); else letGo(alt.current) }} nodeDragThreshold={5}
            nodesDraggable={!readOnly && !isOpen} nodesConnectable={!readOnly && !(plain && view === 'flow')} selectNodesOnDrag={false} elevateNodesOnSelect={false} zIndexMode="manual" selectionMode={SelectionMode.Partial}
            deleteKeyCode={null} minZoom={0.08} maxZoom={2.2} fitView proOptions={{ hideAttribution: false }}>
            <Background variant={BackgroundVariant.Dots} gap={24} size={1.6} />
            <Controls showInteractive={false} />
            <MiniMap pannable zoomable nodeColor={(n) => (n.type === 'project' ? (n.data as BNode['data']).color ?? '#888' : n.type === 'area' ? '#ffffff66' : '#ffffffcc')} nodeStrokeWidth={0} />
          </ReactFlow>
          {view === 'services' && <Services />}
          {!nodes.length && disk.name && <div className="blank"><h1>This board is empty</h1><p>Add a project, then drag components into it.</p><button className="solid" onClick={() => { S.addProject(); void fit() }}>Add a project</button><button onClick={() => setPicking(true)}>Start from a library</button></div>}
          {disk.looking && <div className="old" role="status"><span>You are looking at <b>{disk.looking.label}</b>, {when(disk.looking.time)}</span><button onClick={() => void disk.look().then(fit).catch(oops)}>Back to now</button><button className="solid" data-do="go-back" onClick={() => void disk.restore(disk.looking!.id).then((l) => S.say(`Went back to ${l}. The newer state is kept in the list.`)).catch(oops)}>Go back to this version</button></div>}
          {disk.state === 'failed' && <div className="old warn" role="alert">{disk.problem}</div>}
          <Toast />
        </main>
        {history ? <Versions close={() => setHistory(false)} /> : noting ? <Notes close={() => setNoting(false)} /> : !readOnly && <Details />}
      </div>
      {ask && <Ask q={ask} done={() => setAsk(undefined)} />}
      {picking && <LibraryPicker done={() => setPicking(false)} added={() => {
        // From the list, show it where it can be seen as a whole.
        if (useBoard.getState().view === 'services') S.setView('flow')
        setTimeout(() => { const n = shown().nodes.find((m) => m.type === 'project' && m.selected); if (n) zoomTo(n) }, 150)
      }} />}
      <Tours />
      <UpdateNotice />
      <UpdateDialog />
      <Held />
      <Picking />
      <PutBackDialog />
      <Menu hide={hide} apart={(n) => void projectApart(n).catch(oops)} oops={oops} zoomTo={zoomTo} fit={() => void fit()} ownBoard={(n) => void ownBoard(n).catch(oops)} paste={copied ? () => pasteText(copied) : undefined} />
      <ClaudeCursor />
    </div>
  )
}
