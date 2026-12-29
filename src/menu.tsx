// The right-click menu, and choosing a second component for it: to connect to, or to take the place of.
import { askCompare, openCompare, showOptions } from './compare'
import { markedBy, setAside, shownAnyway } from './options'
import { openDecision, turnInto, turnsInto } from './deciding'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { create } from 'zustand'
import { following } from './carry'
import { graph, levelOf, opened, within } from './flow'
import { joins } from './gap'
import { stage } from './control'
import { showKeys } from './keys'
import { bringBack, cameFrom, usePutBack } from './putbackdialog'
import { inOrder, projectOf, statuses, levels, useBoard, type BNode } from './store'

export type Spot = { x: number; y: number; node?: string; edge?: string }
type Pick = { from: string; how: 'link' | 'replace' }
export const useMenu = create<{ at?: Spot; pick?: Pick }>(() => ({}))
const close = () => useMenu.setState({ at: undefined })
export const cancelPick = () => { const on = !!useMenu.getState().pick; useMenu.setState({ pick: undefined }); return on }

/** Connects two things, and says so when that is not possible. */
export function link(from: string, to: string) {
  const B = useBoard.getState()
  if (from === to || B.connect(from, to)) return
  B.say('They are already connected in this direction.')
}
/** In Flow, an area shows only because of its connections, so removing it there removes those, not what is inside it. */
export function removeSeen(ids: string[], edges: string[], join = false) {
  const B = useBoard.getState(), areas = B.view === 'flow' && !B.plain ? ids.filter((id) => B.nodes.some((n) => n.id === id && n.type === 'area')) : []
  B.remove(ids.filter((id) => !areas.includes(id)), [...edges, ...B.edges.filter((e) => areas.includes(e.source) || areas.includes(e.target)).map((e) => e.id)], join)
}
/** How many components come after these, when all of them can be taken along with what follows. */
export function laterThan(ids: string[]) {
  const seen = graph(useBoard.getState())
  return ids.every((id) => seen.nodes.some((m) => m.id === id && m.type === 'part')) ? following(seen, ids).size - ids.length : undefined
}
/** Copies or moves things to another project, the way the bar at the top is set. */
export function give(ids: string[], to: string, copy: boolean) {
  const B = useBoard.getState(), later = laterThan(ids)
  if (later === undefined) B.send(ids, to, copy)
  else B.carry({ ids, to, copy, follow: B.follow && later > 0, plain: B.plain && B.view === 'flow' ? (B.tools ? 'tools' : 'only') : undefined })
}
/** The project whose empty space is at a point. */
export const projectAt = (x: number, y: number) => [...document.querySelectorAll('.react-flow__node-project')].find((e) => { const r = e.getBoundingClientRect(); return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom })?.getAttribute('data-id') ?? undefined
const idAt = (x: number, y: number) => document.elementsFromPoint(x, y).map((e) => e.closest('.react-flow__node')).filter((e) => !!e).map((e) => e!.getAttribute('data-id')!)
/** The component under a point, or else the area whose name is there. */
export const targetAt = (x: number, y: number) => {
  const { nodes, view } = useBoard.getState(), seen = graph(useBoard.getState()).nodes, ids = idAt(x, y)
  const part = ids.find((id) => seen.some((n) => n.id === id && n.type === 'part'))
  if (part || view !== 'boxes') return part
  const head = document.elementFromPoint(x, y)?.closest('.boxhead')?.closest('.react-flow__node')?.getAttribute('data-id')
  return nodes.find((n) => n.id === head && n.type === 'area')?.id
}
function choose(to: string) {
  const { pick } = useMenu.getState(), B = useBoard.getState()
  if (!pick || to === pick.from) return
  if (pick.how === 'link') link(pick.from, to)
  else {
    const old = B.nodes.find((n) => n.id === to)!
    if (old.type !== 'part') return B.say('Choose a component, not an area.')
    if (projectOf(B.nodes, to)?.id !== projectOf(B.nodes, pick.from)?.id) return B.say('Choose a component in the same project.')
    B.takePlace(pick.from, to)
  }
  useMenu.setState({ pick: undefined })
}

/** While choosing: a line from the first component to the pointer, and what to do. */
export function Picking() {
  const pick = useMenu((s) => s.pick), name = useBoard((s) => s.nodes.find((n) => n.id === pick?.from)?.data.label), [to, setTo] = useState<{ x: number; y: number; id?: string }>()
  useEffect(() => {
    if (!pick) return
    setTo(undefined)
    const inside = (e: Event) => !!(e.target as Element).closest?.('.react-flow') && !(e.target as Element).closest('.react-flow__controls, .react-flow__minimap')
    const move = (e: PointerEvent) => setTo({ x: e.clientX, y: e.clientY, id: inside(e) ? targetAt(e.clientX, e.clientY) : undefined })
    const click = (e: MouseEvent) => { if (!inside(e)) return; e.stopPropagation(); e.preventDefault(); const id = targetAt(e.clientX, e.clientY); if (id) choose(id) }
    addEventListener('pointermove', move); addEventListener('click', click, true)
    return () => { removeEventListener('pointermove', move); removeEventListener('click', click, true) }
  }, [pick])
  useEffect(() => { if (pick && name === undefined) cancelPick() }, [pick, name])
  if (!pick || name === undefined) return null
  const from = document.querySelector(`.react-flow__node[data-id="${CSS.escape(pick.from)}"]`)?.getBoundingClientRect(), box = to?.id && to.id !== pick.from ? document.querySelector(`.react-flow__node[data-id="${CSS.escape(to.id)}"]`)?.getBoundingClientRect() : undefined
  return <>
    <svg className="picking" aria-hidden="true">{from && to && <path d={`M${from.x + from.width / 2} ${from.y + from.height / 2}L${box ? box.x + box.width / 2 : to.x} ${box ? box.y + box.height / 2 : to.y}`} />}{box && <rect x={box.x - 5} y={box.y - 5} width={box.width + 10} height={box.height + 10} rx="10" />}</svg>
    <div className="pickbar" role="status"><span>{pick.how === 'link' ? <>Click what <b>{name}</b> connects to</> : <>Click the component that <b>{name}</b> takes the place of</>}</span><button onClick={cancelPick}>Cancel</button></div>
  </>
}

type Do = { hide(ids: string[]): void; apart(n: BNode): void; oops(e: unknown): void; zoomTo(n: BNode): void; fit(): void; ownBoard(n: BNode): void; paste?: () => void }
const icons = { note: 'M4 3h12v9l-4 5H4zM16 12h-4v5M7 7h6M7 10h4', hide: 'M2 10s3-5 8-5 8 5 8 5-3 5-8 5-8-5-8-5M4 17L16 3', link: 'M7 13l6-6M8 5l2-2a4 4 0 0 1 7 6l-3 2M12 15l-2 2a4 4 0 0 1-7-6l3-2', swap: 'M3 7h12l-3-3M17 13H5l3 3', open: 'M4 5h12M4 10h12M4 15h7', copy: 'M7 7h10v10H7zM13 7V3H3v10h4', cut: 'M5 4l10 10M15 4L5 14M3.500 16a2 2 0 1 0 4 0 2 2 0 1 0-4 0M12.500 16a2 2 0 1 0 4 0 2 2 0 1 0-4 0', twice: 'M3 3h9v9H3zM8 17h9V8', gone: 'M4 6h12M8 6V3h4v3M6 6l1 11h6l1-11', join: 'M2 10h5M13 10h5M9 7l3 3-3 3', turn: 'M4 8h11l-3-3M16 12H5l3 3', line: 'M3 10h3M8.500 10h3M14 10h3', fit: 'M3 7V3h4M13 3h4v4M17 13v4h-4M7 17H3v-4', undo: 'M7 5L3 9l4 4M3 9h9a4 4 0 0 1 0 8h-2', redo: 'M13 5l4 4-4 4M17 9H8a4 4 0 0 0 0 8h2', first: 'M10 16V4M5 9l5-5 5 5', last: 'M10 4v12M5 11l5 5 5-5', board: 'M2 4h16v12H2zM10 4v12', paste: 'M5 4h10v14H5zM8 2h4v4H8z', left: 'M16 10H4M9 5l-5 5 5 5', right: 'M4 10h12M11 5l5 5-5 5', more: 'M4.500 10h.01M10 10h.01M15.500 10h.01', close: 'M5 5l10 10M15 5L5 15', move: 'M3 10h13M11 5l5 5-5 5', spot: 'M10 3v2M10 15v2M3 10h2M15 10h2M6.500 10a3.500 3.500 0 1 0 7 0 3.500 3.500 0 1 0-7 0', rows: 'M3 4h14v5H3zM3 11h14v5H3z', columns: 'M3 4h6v12H3zM11 4h6v12h-6z', add: 'M10 4v12M4 10h12', keys: 'M2 5h16v10H2zM5 8h.01M8 8h.01M11 8h.01M14 8h.01M6 12h8', all: 'M3 3h5v5H3zM12 3h5v5h-5zM3 12h5v5H3zM12 12h5v5h-5z' }
export const Icon = ({ id }: { id: keyof typeof icons }) => <svg className={`ico i-${id}`} viewBox="0 0 20 20" aria-hidden="true"><path d={icons[id]} /></svg>

export function Menu(go: Do) {
  const at = useMenu((s) => s.at), box = useRef<HTMLDivElement>(null), [place, setPlace] = useState<{ x: number; y: number }>(), was = useRef<Element>(null)
  useLayoutEffect(() => {
    if (!at) { setPlace(undefined); return }
    const { offsetWidth: w, offsetHeight: h } = box.current!
    setPlace({ x: Math.max(6, Math.min(at.x, innerWidth - w - 6)), y: Math.max(6, Math.min(at.y, innerHeight - h - 6)) })
    if (!box.current!.contains(document.activeElement)) was.current = document.activeElement
    box.current!.focus({ preventScroll: true })
  }, [at])
  useEffect(() => {
    if (!at) return
    const out = (e: Event) => { if (!box.current?.contains(e.target as Node)) close() }
    addEventListener('pointerdown', out, true); addEventListener('wheel', out, true); addEventListener('blur', close); addEventListener('resize', close)
    return () => { removeEventListener('pointerdown', out, true); removeEventListener('wheel', out, true); removeEventListener('blur', close); removeEventListener('resize', close) }
  }, [at])
  if (!at) return null
  const B = useBoard.getState(), seen = graph(B), n = seen.nodes.find((m) => m.id === at.node), raw = B.nodes.find((m) => m.id === at.node), e = B.edges.find((x) => x.id === at.edge), many = B.nodes.filter((m) => m.selected && m.type !== 'project')
  const ids = n && many.length > 1 && many.some((m) => m.id === n.id) ? many.map((m) => m.id) : n ? [n.id] : [], one = ids.length === 1, edit = !B.readOnly, plain = B.plain && B.view === 'flow', part = raw?.type === 'part'
  const item = (icon: keyof typeof icons, text: string, run: () => void, o: { key?: string; off?: boolean; danger?: boolean } = {}) => <button key={text} role="menuitem" tabIndex={-1} disabled={o.off} className={o.danger ? 'danger' : ''} onClick={() => { close(); run() }}><svg viewBox="0 0 20 20" aria-hidden="true"><path d={icons[icon]} /></svg><span>{text}</span>{o.key && <kbd aria-hidden="true">{o.key}</kbd>}</button>
  const chips = (title: string, list: readonly { id: string; name: string }[], now: string | undefined, set: (id?: string) => void) => <div className="menuchips" role="group" aria-label={title}>{list.map((x) => <button key={x.id} role="menuitemradio" tabIndex={-1} aria-checked={now === x.id} className={`s-${x.id}`} onClick={() => { close(); set(now === x.id ? undefined : x.id) }}>{x.name}</button>)}</div>
  const copy = (what: 'copy' | 'cut') => { if (!B.nodes.some((m) => m.selected && m.id === ids[0])) B.select(ids); (document.activeElement as HTMLElement | null)?.blur(); setTimeout(() => document.execCommand(what)) }
  const rows: ReactNode[] = [], line = () => rows.push(<hr key={`line-${rows.length}`} />)
  const back = (id: string) => item('undo', `Put ${B.nodes.find((m) => m.id === id)!.data.label} back to how it was…`, () => usePutBack.setState({ ask: { project: id } }))
  const others = inOrder(B.nodes).filter((m) => !ids.every((id) => projectOf(B.nodes, id)?.id === m.id))
  const send = (text: string, isCopy: boolean) => <div key={text} className="menuchips" role="group" aria-label={text}><small>{text}</small>{others.map((o) => <button key={o.id} role="menuitem" tabIndex={-1} aria-label={`${text} ${o.data.label}`} onClick={() => { close(); give(ids, o.id, isCopy) }}><i style={{ background: o.data.color }} />{o.data.label}</button>)}<button role="menuitem" tabIndex={-1} aria-label={`${text} a new project`} onClick={() => { close(); give(ids, B.addProject(), isCopy) }}>New project</button></div>
  const hiding = !B.only && B.nodes.some((m) => B.hidden.includes(m.id)), aside = () => { const out = B.only ? [] : setAside(B); return out.length ? [item('all', 'Show what was not chosen', () => { showOptions(out); go.fit() })] : [] }
  let title: string
  if (raw?.type === 'project') {
    const row = inOrder(B.nodes).map((m) => m.id), seenRow = inOrder(within(B).nodes).map((m) => m.id), i = seenRow.indexOf(raw.id); title = raw.data.label
    rows.push(item('fit', 'Zoom to this project', () => go.zoomTo(stageNode(raw.id) ?? raw)), item('all', 'Show everything', go.fit))
    // Shown, though another one was chosen: then hiding is the same in every window again.
    const again = !B.only && shownAnyway(B.nodes, B.decisions, raw.id)
    if (!B.only && row.length > 1) rows.push(again ? item('hide', 'Hide it again', () => { showOptions([raw.id], false); go.fit() }) : item('hide', 'Hide this project', () => go.hide([...B.hidden, raw.id]), { off: seenRow.length < 2 }))
    rows.push(...aside(), ...(hiding ? [item('all', 'Show the hidden projects', () => go.hide([]))] : []))
    if (row.length > 1) rows.push(item('board', 'Open in its own window', () => go.apart(raw)), B.only ? item('all', 'Show the whole board', () => { B.setOnly(); go.fit() }) : item('open', 'Show only this project here', () => { B.setOnly(raw.id); go.fit() }))
    if (edit) {
      rows.push(item('note', 'Add a decision or note', () => writeNote(raw.id)))
      const from = markedBy(B.decisions, raw.id)
      if (from) rows.push(item('columns', 'Show the options side by side', () => openCompare(from.id)))
      if (row.length > 1) rows.push(item('columns', 'Compare as options…', () => { const on = B.nodes.filter((m) => m.type === 'project' && m.selected).map((m) => m.id); askCompare(on.includes(raw.id) ? on : [raw.id]) }))
      if (B.view === 'flow' && row.length > 1 && !B.only) rows.push(item('first', B.across ? 'Move left' : 'Move up', () => B.reorder(raw.id, seenRow[i - 1]), { off: !i }), item('last', B.across ? 'Move right' : 'Move down', () => B.reorder(raw.id, seenRow[i + 2]), { off: i === seenRow.length - 1 }))
      line(); rows.push(item('open', 'New project from its structure', () => { B.begin(raw.id, true); go.fit() }), item('twice', 'New project from all of it', () => { B.begin(raw.id, false); go.fit() }), back(raw.id))
      if (row.length > 1) rows.push(item('board', 'Copy to a board of its own', () => go.ownBoard(raw)))
      if (go.paste) rows.push(item('paste', 'Paste here', () => { B.select([raw.id]); go.paste!() }, { key: 'Ctrl+V' }))
      line(); rows.push(item('gone', 'Remove the project', () => B.remove([raw.id], []), { danger: true }))
    }
  } else if (n && ids.length) {
    title = one ? n.data.label : `${ids.length} components`
    if (one && part && n.data.stages?.length && B.view === 'flow') { rows.push(item('open', 'Open its steps', () => { B.select([n.id]); B.setOpen(n.id) })); line() }
    if (edit && one && !plain) {
      rows.push(item('link', 'Connect to…', () => useMenu.setState({ pick: { from: n.id, how: 'link' } })))
      if (part) rows.push(item('note', 'Add a decision or note', () => writeNote(n.id)), item('swap', 'Take the place of…', () => useMenu.setState({ pick: { from: n.id, how: 'replace' } })))
      if (part && turnsInto(B, raw!)) rows.push(item('spot', 'Turn into a decision', () => turnInto(raw!)))
      line()
    }
    rows.push(item('copy', 'Copy', () => copy('copy'), { key: 'Ctrl+C' }))
    if (edit) {
      if (!plain) rows.push(item('cut', 'Cut', () => copy('cut'), { key: 'Ctrl+X' }), item('twice', 'Duplicate', () => B.duplicate(ids), { key: 'Ctrl+D' }))
      if (one && part) { line(); rows.push(<div key="marks">{chips('What happens to it', statuses, raw!.data.status, (id) => B.patch(n.id, { status: id as never }))}{chips('Importance', levels, levelOf(raw!.data), (id) => { if (id) B.patch(n.id, { level: id as never }) })}</div>) }
      line(); const follow = B.follow && !!laterThan(ids), what = follow ? ' with what follows' : ''
      rows.push(send(`Copy${what} to`, true), send(`Move${what} to`, false)); line()
      const picked = ids.map((id) => B.nodes.find((m) => m.id === id)!), homes = new Set(picked.map((m) => (m.type === 'part' ? cameFrom(B.nodes, m)?.id : undefined))), home = homes.size === 1 ? [...homes][0] : undefined, from = new Set(ids.map((id) => projectOf(B.nodes, id)?.id))
      if (home) {
        const name = B.nodes.find((m) => m.id === home)!.data.label
        rows.push(item('undo', `Bring back to ${name}, keep a copy here`, () => void bringBack(home, ids, true).catch(go.oops)), item('undo', `Bring back to ${name}, remove from here`, () => void bringBack(home, ids, false).catch(go.oops)))
      }
      if (from.size === 1 && [...from][0]) rows.push(back([...from][0]!))
      if (!plain) {
        line(); const gap = one && part ? joins(B, n.id).length : 0
        if (gap) rows.push(item('join', 'Remove, and join what is around it', () => removeSeen(ids, [], true)))
        rows.push(item('gone', raw?.type === 'area' && B.view === 'flow' && one ? 'Remove its connections' : 'Remove', () => removeSeen(ids, []), { key: 'Del', danger: true }))
      }
    }
  } else if (e) {
    const name = (id: string) => B.nodes.find((m) => m.id === id)?.data.label; title = `${name(e.source)} to ${name(e.target)}`
    if (edit) rows.push(item('turn', 'Turn around', () => B.flip(e.id)), item('line', e.data?.dashed ? 'Make it solid' : 'Make it dashed', () => B.patchEdge(e.id, { dashed: !e.data?.dashed })), <hr key="l" />, item('gone', 'Remove', () => B.remove([], [e.id]), { key: 'Del', danger: true }))
  } else {
    title = 'Board'
    if (edit) rows.push(item('paste', 'Paste', () => go.paste?.(), { key: 'Ctrl+V', off: !go.paste }))
    rows.push(item('all', 'Select all', () => B.select(seen.nodes.filter((m) => m.type === 'part').map((m) => m.id)), { key: 'Ctrl+A', off: !!opened(B) }), item('fit', 'Show everything', go.fit))
    if (hiding) rows.push(item('all', 'Show the hidden projects', () => go.hide([])))
    rows.push(...aside())
    if (edit) { line(); rows.push(item('undo', 'Undo', B.undo, { key: 'Ctrl+Z', off: !B.past.length }), item('redo', 'Redo', B.redo, { key: 'Ctrl+Y', off: !B.future.length })) }
    line(); rows.push(item('keys', 'Keys and mouse', showKeys, { key: '?' }))
  }
  if (!rows.length) return null
  const step = (by: number) => { const all = [...box.current!.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')], i = all.indexOf(document.activeElement as HTMLButtonElement); all[(i < 0 && by < 0 ? all.length - 1 : i + by + all.length) % all.length]?.focus() }
  return (
    <div ref={box} className="rightmenu" role="menu" aria-label={title} tabIndex={-1} style={{ left: place?.x ?? 0, top: place?.y ?? 0, opacity: place ? undefined : 0, '--c': raw?.type === 'project' ? raw.data.color : projectOf(B.nodes, at.node ?? e?.source)?.data.color } as React.CSSProperties}
      onContextMenu={(x) => x.preventDefault()}
      onKeyDown={(x) => { x.stopPropagation(); if (x.key === 'Escape' || x.key === 'Tab') { x.preventDefault(); close(); (was.current as HTMLElement | null)?.focus?.({ preventScroll: true }) } else if (['ArrowDown', 'ArrowRight'].includes(x.key)) { x.preventDefault(); step(1) } else if (['ArrowUp', 'ArrowLeft'].includes(x.key)) { x.preventDefault(); step(-1) } }}>
      <b className="menutitle">{title}</b>{rows}
    </div>
  )
}
/** Selects something, and puts the cursor where a note about it is typed. */
const writeNote = (id: string) => { openDecision(); useBoard.getState().select([id]); setTimeout(() => document.getElementById('new-note')?.focus(), 80) }
const stageNode = (id: string) => stage.flow?.getNode(id) as BNode | undefined
