import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from 'react'
import { Background, BackgroundVariant, ConnectionMode, Controls, MiniMap, ReactFlow, SelectionMode, useReactFlow, useViewportStore } from '@xyflow/react'
import { AreaIcon, Shape, areas, categories, kinds } from './kinds'
import { abs, boardText, boxAt, colors, isBox, levels, parseBoard, projectOf, size, statuses, useBoard, withInside, type BEdge, type BNode, type Status } from './store'
import { useDisk, type Version } from './disk'
import { Box, Link, Part, Steps } from './canvas'
import { ClaudeCursor, fit, listen, stage } from './control'
import { download, picture } from './picture'
import { example } from './example'
import { UpdateButton, UpdateDialog, look, useUpdates } from './updates'
import { levelOf, opened, shown } from './flow'
import { PatternIcon, patternOf, patterns } from './patterns'
import { Services } from './services'

const nodeTypes = { part: Part, area: Box, project: Box, steps: Steps }, edgeTypes = { link: Link }
const oops = (e: unknown) => useBoard.getState().say((e as Error).message || 'That did not work.')

const projectsShown = () => shown().nodes.filter((n) => useBoard.getState().view === 'boxes' || n.type === 'project')
/** Adds something at a point. In the Flow view the point only says which project. */
function place(kind: string, at: { x: number; y: number }, area: boolean) {
  const S = useBoard.getState()
  if (S.view !== 'boxes') S.addInto(boxAt(projectsShown(), at)?.id, kind, area)
  else S.add(kind, at, area)
}

// ---- Left: everything you can add
function Library() {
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
    <aside className="library" aria-label="Components">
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
  const ids = picked.map((p) => p.id), movable = picked.every((p) => p.type !== 'project')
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
        {n.type === 'part' && <fieldset><legend>What happens to it</legend><div className="chips">{statuses.map((s) => <button key={s.id} className={`s-${s.id}`} aria-pressed={n.data.status === s.id} onClick={() => S.patch(n.id, { status: n.data.status === s.id ? undefined : (s.id as Status) })}>{s.name}</button>)}</div></fieldset>}
        {n.type === 'part' && <fieldset><legend>Importance</legend><div className="chips level">{levels.map((l) => <button key={l.id} data-level={l.id} aria-pressed={levelOf(n.data) === l.id} onClick={() => S.patch(n.id, { level: l.id })}>{l.name}</button>)}</div></fieldset>}
        {n.type === 'part' && <><label htmlFor="d-pattern">Design pattern</label>
          <select id="d-pattern" value={n.data.pattern ?? ''} onChange={(e) => S.patch(n.id, { pattern: e.target.value || undefined })}>
            <option value="">None</option>{patterns.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>{n.data.pattern && <p className="hintline">{patternOf(n.data.pattern)!.hint}</p>}</>}
        <label htmlFor="d-notes">Notes</label><textarea id="d-notes" rows={4} value={n.data.notes ?? ''} onChange={(e) => S.patch(n.id, { notes: e.target.value })} />
        {steps('Comes before', before, 'source')}{steps('Comes after', after, 'target')}
      </> : <h2>{picked.length} selected</h2>}
      {movable && others.length > 0 && <><h3>Send to another project</h3>{others.map((o) => <div className="send" key={o.id}><i style={{ background: o.data.color }} /><span>{o.data.label}</span><button onClick={() => S.send(ids, o.id, false)}>Move</button><button onClick={() => S.send(ids, o.id, true)}>Copy</button></div>)}</>}
      <div className="row">{movable && <button onClick={() => S.duplicate(ids)}>Duplicate</button>}<button className="danger" onClick={() => S.remove(ids, [])}>Remove</button></div>
    </aside>
  )
}

// ---- Versions
const when = (iso: string) => { const d = new Date(iso), day = d.toDateString() === new Date().toDateString(); return d.toLocaleString([], { ...(day ? {} : { day: 'numeric', month: 'short' }), hour: '2-digit', minute: '2-digit' }) }
function Versions({ close }: { close(): void }) {
  const { versions, looking } = useDisk(), [label, setLabel] = useState(''), D = useDisk.getState()
  const shut = () => { if (looking) void D.look().catch(oops); close() }
  const row = (v: Version) => (
    <li key={v.id}><button aria-pressed={looking?.id === v.id} onClick={() => void D.look(v).then(fit).catch(oops)}><b>{v.label}</b><small>{when(v.time)} · {v.by === 'Claude' ? 'Claude' : 'you'} · {v.parts} components</small></button></li>
  )
  return (
    <aside className="details versions" aria-label="Versions">
      <div className="row head"><h2>Versions</h2><button onClick={shut}>Close</button></div>
      <p>Your work saves by itself. An older state is kept every few minutes, and whenever you save a version.</p>
      <form className="row" onSubmit={(e) => { e.preventDefault(); void D.keep(label).then(() => { setLabel(''); useBoard.getState().say('Version saved') }).catch(oops) }}>
        <input id="version-name" aria-label="Name for this version" placeholder="Name this version" value={label} onChange={(e) => setLabel(e.target.value)} disabled={!!looking} /><button className="solid" disabled={!!looking}>Save version</button>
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
  const free = (n: string) => { let out = n; for (let i = 2; D.files.some((f) => f.name.toLowerCase() === out.toLowerCase()); i++) out = `${n} ${i}`; return out }
  const save = () => { const u = URL.createObjectURL(new Blob([boardText(useBoard.getState())], { type: 'application/json' })); download(u, `${D.name}.board.json`); setTimeout(() => URL.revokeObjectURL(u), 5000) }
  return (
    <details className="menu" ref={box} onToggle={(e) => { if (e.currentTarget.open) void D.refresh().catch(oops) }}>
      <summary data-do="files">{D.name ?? 'Boards'}</summary>
      <div className="sheet">
        <h3>Your boards</h3>
        <ul>{D.files.map((f) => <li key={f.name}><button aria-current={f.name === D.name} onClick={() => run(async () => { await D.open(f.name); await fit() })}><b>{f.name}</b><small>{when(f.modified)}</small></button></li>)}</ul>
        <hr />
        <button onClick={() => run(() => ask('Name the new board', free('New board'), async (v) => { await D.make(v, { nodes: [], edges: [] }); useBoard.getState().addProject(); await fit() }))}>New board</button>
        <button onClick={() => run(async () => { await D.make(free('Example'), example()); await fit() })}>New from the example</button>
        <button onClick={() => pick.current!.click()}>Import a board file</button>
        <button onClick={() => run(save)}>Export a copy</button>
        <button onClick={() => run(async () => { const p = await picture(); download(p.url, `${D.name}.png`) })}>Save as a picture</button>
        <hr />
        <button onClick={() => run(() => ask('Rename this board', D.name ?? '', (v) => D.rename(v)))}>Rename</button>
        <button className="danger" onClick={() => run(async () => { const n = D.name!; if (confirm(`Move “${n}” and its versions to the .trash folder?`)) { await D.remove(n); await fit() } })}>Delete</button>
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
  const view = useBoard((s) => s.view), on = shown({ nodes, edges: useBoard((s) => s.edges), view, open: useBoard((s) => s.open) }).nodes
  const hits = q.trim() ? on.filter((n) => `${n.data.label} ${n.data.detail ?? ''}`.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 8) : []
  const go = (n: BNode) => { const p = abs(on, n), s = size(n); setQ(''); if (view === 'services') useBoard.getState().setView('flow'); useBoard.getState().select([n.id]); void flow.setCenter(p.x + s.w / 2, p.y + s.h / 2, { zoom: isBox(n) ? 0.7 : 1, duration: 400 }) }
  return (
    <div className="find">
      <input id="find-board" type="search" placeholder="Find on the board" aria-label="Find on the board" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && hits[0]) go(hits[0]); if (e.key === 'Escape') setQ('') }} />
      {q.trim() && <ul>{hits.map((n) => <li key={n.id}><button onClick={() => go(n)}><b>{n.data.label}</b><small>{projectOf(nodes, n.id)?.data.label}</small></button></li>)}{!hits.length && <li className="none">Nothing found</li>}</ul>}
    </div>
  )
}

/** The patterns on this board. Choosing one lights up the parts that use it. */
function PatternBar() {
  const nodes = useBoard((s) => s.nodes), spot = useBoard((s) => s.spot), S = useBoard.getState()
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

export function App() {
  const { nodes, edges, mode, readOnly, past, future } = useBoard(), S = useBoard.getState(), view = useBoard((s) => s.view), open = useBoard((s) => s.open), board = useMemo(() => shown({ nodes, edges, view, open }), [nodes, edges, view, open])
  const disk = useDisk(), flow = useReactFlow<BNode, BEdge>(), far = useViewportStore((s) => s.transform[2] < 0.55)
  const [ask, setAsk] = useState<{ title: string; value: string; go: (v: string) => Promise<void> }>(), [history, setHistory] = useState(false), [shelf, setShelf] = useState(() => innerWidth > 800), [dead, setDead] = useState('')
  const alt = useRef(false), started = useRef(false)
  stage.flow = flow
  useEffect(() => {
    if (started.current) return
    started.current = true
    useDisk.getState().start().then(async () => { listen(); await fit() }).catch((e) => setDead(e.message))
  }, [])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      alt.current = e.altKey
      if (e.type === 'keyup') return
      const typing = (e.target as HTMLElement).closest?.('input,textarea,select,dialog'), cmd = e.ctrlKey || e.metaKey, k = e.key.toLowerCase(), B = useBoard.getState()
      if (cmd && k === 's') { e.preventDefault(); if (!B.readOnly) void useDisk.getState().keep('Saved version').then(() => B.say('Version saved')).catch(oops); return }
      if (typing || B.readOnly) return
      const ids = B.nodes.filter((n) => n.selected).map((n) => n.id)
      if (cmd && k === 'z') { e.preventDefault(); e.shiftKey ? B.redo() : B.undo() }
      else if (cmd && k === 'y') { e.preventDefault(); B.redo() }
      else if (cmd && k === 'd') { e.preventDefault(); B.duplicate(ids) }
      else if (cmd && k === 'a') { e.preventDefault(); B.select(B.nodes.filter((n) => n.type === 'part').map((n) => n.id)) }
      else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); B.remove(ids, B.edges.filter((x) => x.selected).map((x) => x.id)) }
      else if (e.key === 'Escape') { if (B.step) B.setStep(); else if (opened(B)) { B.select([]); B.setOpen() } else B.setSpot() }
    }
    addEventListener('keydown', key); addEventListener('keyup', key)
    return () => { removeEventListener('keydown', key); removeEventListener('keyup', key) }
  }, [])
  // Opening a component moves the view to its steps; closing goes back to where the person was.
  const back = useRef<{ x: number; y: number; zoom: number }>(undefined)
  useEffect(() => {
    if (!open) { if (back.current) void flow.setViewport(back.current, { duration: 400 }); back.current = undefined; return }
    back.current ??= flow.getViewport()
    const id = setTimeout(() => { const n = shown().nodes.find((m) => m.type === 'steps'); if (n) void flow.fitBounds({ ...n.position, width: n.width!, height: n.height! }, { duration: 450, padding: 0.02 }) }, 80)
    return () => clearTimeout(id)
  }, [open])
  const over = useCallback((_: unknown, n: BNode, all: BNode[]) => {
    if (n.type === 'project') return
    const now = useBoard.getState().nodes, me = now.find((m) => m.id === n.id)!, a = abs(now, me), s = size(me)
    useBoard.getState().setDropOn(boxAt(now, { x: a.x + s.w / 2, y: a.y + (me.type === 'area' ? 20 : s.h / 2) }, withInside(now, all.map((m) => m.id)))?.id)
  }, [])
  const projects = useMemo(() => board.nodes.filter((n) => n.type === 'project'), [board])
  const zoomTo = (n: BNode) => { if (view === 'services') { document.querySelector(`.services [data-project="${CSS.escape(n.id)}"]`)?.scrollIntoView({ behavior: 'smooth' }); return }
    const s = size(n); void flow.fitBounds({ x: n.position.x, y: n.position.y - 50, width: s.w, height: s.h + 50 }, { duration: 450, padding: 0.04 }) }
  if (dead) return <main className="dead"><h1>The board could not be opened</h1><p>{dead}</p><button className="solid" onClick={() => location.reload()}>Try again</button></main>
  return (
    <div className="app">
      <header>
        <button className="icon" aria-label="Show or hide components" aria-pressed={shelf} onClick={() => setShelf(!shelf)}><svg viewBox="0 0 20 20"><rect x="2" y="3" width="16" height="14" rx="2" /><path d="M8 3v14" /></svg></button>
        <Files ask={(title, value, go) => setAsk({ title, value, go })} />
        <span className={`saved ${disk.state}`} title={disk.problem}>{disk.looking ? 'Old version' : disk.state === 'saved' ? 'Saved' : disk.state === 'saving' ? 'Saving' : 'Not saved'}</span>
        <UpdateButton />
        <nav aria-label="Projects">
          <button onClick={() => { if (view === 'services') document.querySelector('.services')?.scrollTo({ top: 0, behavior: 'smooth' }); else void fit() }}>All</button>
          {projects.map((p) => <button key={p.id} onClick={() => zoomTo(p)}><i style={{ background: p.data.color }} />{p.data.label}</button>)}
          <button data-do="add-project" disabled={readOnly} onClick={() => { S.addProject(); void fit() }}>+ Project</button>
        </nav>
        <Find />
        <fieldset className="mode"><legend>View</legend>
          <button data-view="flow" aria-pressed={view === 'flow'} title="What comes before what, from left to right" onClick={() => { S.setView('flow'); void fit() }}>Flow</button>
          <button data-view="services" aria-pressed={view === 'services'} title="Everything that does work: what starts it, what it does and what it touches" onClick={() => S.setView('services')}>Services</button>
          <button data-view="boxes" aria-pressed={view === 'boxes'} title="Where each part runs. Drag parts to arrange them." onClick={() => { S.setView('boxes'); void fit() }}>Boxes</button>
        </fieldset>
        {view === 'boxes' && <fieldset className="mode dragmode" disabled={readOnly}><legend>Dragging to another project</legend>
          {(['move', 'copy'] as const).map((m) => <button key={m} aria-pressed={mode === m} title={m === 'move' ? 'Dragging between projects moves the component. Hold Alt to copy.' : 'Dragging between projects leaves the original in place.'} onClick={() => S.setMode(m)}>{m === 'move' ? 'Move' : 'Copy'}</button>)}
        </fieldset>}
        <button className="icon" data-do="undo" aria-label="Undo" title="Undo (Ctrl+Z)" disabled={!past.length || readOnly} onClick={S.undo}><svg viewBox="0 0 20 20"><path d="M7 4L3 8l4 4M3 8h9a5 5 0 0 1 0 9H8" /></svg></button>
        <button className="icon" data-do="redo" aria-label="Redo" title="Redo (Ctrl+Y)" disabled={!future.length || readOnly} onClick={S.redo}><svg viewBox="0 0 20 20"><path d="M13 4l4 4-4 4M17 8H8a5 5 0 0 0 0 9h4" /></svg></button>
        <button data-do="versions" aria-pressed={history} onClick={() => { if (history && disk.looking) void disk.look().catch(oops); setHistory(!history); void disk.loadVersions().catch(oops) }}>Versions</button>
      </header>
      {view !== 'services' && <PatternBar />}
      <div className="body">
        {shelf && !readOnly && view !== 'services' && <Library />}
        <main className={`stage ${view} ${opened({ nodes, edges, view, open }) ? 'opened' : ''} ${far ? 'far' : ''}`} onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; const p = flow.screenToFlowPosition({ x: e.clientX, y: e.clientY }); S.setDropOn(boxAt(projectsShown(), p)?.id) }} onDragLeave={() => S.setDropOn(undefined)}
          onDrop={(e) => { e.preventDefault(); S.setDropOn(undefined); const raw = e.dataTransfer.getData('application/x-board'); if (raw && !readOnly) { const d = JSON.parse(raw); place(d.kind, flow.screenToFlowPosition({ x: e.clientX, y: e.clientY }), d.area) } }}>
          <ReactFlow<BNode, BEdge> nodes={board.nodes} edges={board.edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes} onNodesChange={S.onNodesChange} onEdgesChange={S.onEdgesChange}
            onPaneClick={() => S.setOpen()}
            onNodeClick={(e, n) => {
              if (view !== 'flow' || e.shiftKey || e.ctrlKey || e.metaKey || n.type === 'steps') { if (n.type === 'steps') S.setStep(); return }
              S.setStep()
              if (n.data.stages?.length) S.setOpen(n.id)
              else if (!n.data.near) S.setOpen()
            }}
            onConnect={(c) => S.connect(c.source, c.target)}
            onConnectEnd={(e, c) => {
              // Dropping anywhere on a component counts, not only on its small dots.
              if (c.isValid || !c.fromNode) return
              const p = 'changedTouches' in e ? e.changedTouches[0] : e
              const to = document.elementsFromPoint(p.clientX, p.clientY).map((x) => x.closest('.react-flow__node-part')?.getAttribute('data-id')).find(Boolean)
              if (to) S.connect(c.fromNode.id, to)
            }} connectionMode={ConnectionMode.Loose} connectionRadius={36}
            onNodeDragStart={() => S.remember()} onNodeDrag={over} onNodeDragStop={(_, __, all) => S.drop(all.map((n) => n.id), mode === 'copy' || alt.current)}
            nodesDraggable={!readOnly && view === 'boxes'} nodesConnectable={!readOnly} selectNodesOnDrag={false} elevateNodesOnSelect={false} zIndexMode="manual" selectionMode={SelectionMode.Partial}
            deleteKeyCode={null} minZoom={0.08} maxZoom={2.2} fitView proOptions={{ hideAttribution: false }}>
            <Background variant={BackgroundVariant.Dots} gap={24} size={1.6} />
            <Controls showInteractive={false} />
            <MiniMap pannable zoomable nodeColor={(n) => (n.type === 'project' ? (n.data as BNode['data']).color ?? '#888' : n.type === 'area' ? '#ffffff66' : '#ffffffcc')} nodeStrokeWidth={0} />
          </ReactFlow>
          {view === 'services' && <Services />}
          {!nodes.length && disk.name && <div className="blank"><h1>This board is empty</h1><p>Add a project, then drag components into it.</p><button className="solid" onClick={() => { S.addProject(); void fit() }}>Add a project</button></div>}
          {disk.looking && <div className="old" role="status"><span>You are looking at <b>{disk.looking.label}</b>, {when(disk.looking.time)}</span><button onClick={() => void disk.look().then(fit).catch(oops)}>Back to now</button><button className="solid" onClick={() => void disk.restore(disk.looking!.id).then((l) => S.say(`Went back to ${l}. The newer state is kept in the list.`)).catch(oops)}>Go back to this version</button></div>}
          {disk.state === 'failed' && <div className="old warn" role="alert">{disk.problem}</div>}
          <Toast />
        </main>
        {history ? <Versions close={() => setHistory(false)} /> : !readOnly && <Details />}
      </div>
      {ask && <Ask q={ask} done={() => setAsk(undefined)} />}
      <UpdateDialog />
      <ClaudeCursor />
    </div>
  )
}
