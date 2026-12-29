import { Fragment, memo, type CSSProperties } from 'react'
import { EdgeLabelRenderer, Handle, NodeResizer, Position, getBezierPath, useInternalNode, useViewportStore, type EdgeProps, type NodeProps } from '@xyflow/react'
import { AreaIcon, H, Shape, W, kindOf } from './kinds'
import { PatternIcon, patternOf } from './patterns'
import { ALL, spotted } from './tech'
import { graph, opened, trail } from './flow'
import { fitWords } from './fit'
import { ProjectHead } from './costview'
import { HeadPins, Pins } from './pins'
import { SH, SW, type StepKind } from './steps'
import { projectOf, statuses, useBoard, type BEdge, type BNode } from './store'

/** Lets long names like get_query_guide break after the underscore. */
const Breakable = ({ text }: { text: string }) => text.split(/(?<=[_/.])/).map((p, i) => <Fragment key={i}>{i > 0 && <wbr />}{p}</Fragment>)

/** What to keep bright: the selected component or link and everything it touches. In the Flow view, everything before and after it. */
export function useDim(id: string, edge = false) {
  return useBoard((full) => {
    if (opened(full)) return true
    const s = { ...full, ...graph(full) }, link = s.edges.find((e) => e.selected)
    if (full.held && full.held.slot === undefined) {
      const bright = (n: string) => full.held!.ids.includes(n) || projectOf(full.nodes, n)?.id === full.held!.to, e = edge && s.edges.find((x) => x.id === id)
      return e ? !bright(e.source) || !bright(e.target) : !bright(id)
    }
    const parts = s.nodes.filter((n) => n.selected && n.type === 'part')
    if (!parts.length && !link && s.spot) {
      const has = (n: string) => s.nodes.some((m) => m.id === n && !!spotted(m.data, s.spot)), e = edge && s.edges.find((x) => x.id === id)
      return e ? !has(e.source) && !has(e.target) : !has(id)
    }
    if (parts.length !== 1 && !link) return false
    if (link && !parts.length) return edge ? link.id !== id : link.source !== id && link.target !== id
    const me = parts[0]?.id
    if (s.view === 'flow') return !trail(s.edges, me)[edge ? 'links' : 'nodes'].has(id)
    if (edge) { const e = s.edges.find((x) => x.id === id); return !!e && e.source !== me && e.target !== me }
    return id !== me && !s.edges.some((e) => (e.source === me && e.target === id) || (e.target === me && e.source === id))
  })
}

export const Part = memo(({ id, data, selected }: NodeProps<BNode>) => {
  const kind = kindOf(data.kind), far = useDim(id), target = useBoard((s) => s.held?.after === id), dim = far && !data.near, pattern = patternOf(data.pattern), hit = useBoard((s) => (s.spot?.startsWith(ALL) ? spotted(data, s.spot) : undefined)), [t, r, b, l] = kind.pad
  // On a note, the text is the point, so without a short line it shows its longer one.
  const detail = data.detail || (kind.cat === 'notes' ? data.notes : undefined), fit = fitWords(data.label, detail, W - l - r, H - t - b)
  const style = { padding: `${t}px ${r}px ${b}px ${l}px`, textAlign: kind.align ?? 'center', '--near': `${fit.near}px`, '--far': `${fit.far}px`, '--small': `${fit.small}px`, '--rows': fit.rows } as CSSProperties
  const big = data.big && data.big !== 1 ? { transform: `scale(${data.big})`, transformOrigin: '0 0' } : undefined
  return (
    <div className={`part c-${kind.cat} ${selected ? 'on' : ''} ${dim ? 'dim' : ''} ${data.status === 'drop' ? 'dropped' : ''} ${pattern ? 'patterned' : ''} ${data.level === 'main' ? 'main' : ''} ${target ? 'target' : ''}`} style={big} title={[data.detail, data.notes].filter(Boolean).join('\n\n') || undefined}>
      <Shape kind={kind} />
      <div className="words" style={style}><b><Breakable text={data.label} /></b>{detail && fit.rows > 0 && <small>{detail}</small>}</div>
      {data.status && <span className={`status s-${data.status}`}>{statuses.find((s) => s.id === data.status)!.name}</span>}
      {pattern && <span className="pattern" title={pattern.hint}><PatternIcon id={pattern.id} />{pattern.name}</span>}
      {hit && <span className="techhit">{hit}</span>}
      {!!data.stages?.length && <span className={`inside ${data.status ? 'beside' : ''}`}>{data.stages.reduce((n, s) => n + s.steps.length, 0)} steps</span>}
      {data.first && <span className="first">Start</span>}
      {data.place && <span className="place">{data.place}</span>}
      {data.from && <span className="from" style={{ background: data.fromColor }}>from {data.from}</span>}
      <Pins data={data} />
      {[Position.Top, Position.Right, Position.Bottom, Position.Left].map((p) => <Handle key={p} id={p} type="source" position={p} />)}
    </div>
  )
})

const zoomOf = (s: { transform: [number, number, number] }) => Math.round(s.transform[2] * 20) / 20

export const Box = memo(({ id, type, data, selected, width, positionAbsoluteX }: NodeProps<BNode>) => {
  const isProject = type === 'project', over = useBoard((s) => s.dropOn === id), locked = useBoard((s) => s.readOnly || s.view !== 'boxes')
  const slot = useBoard((s) => (s.held?.slot?.id === id ? `slot-${s.held.slot.end}` : s.held?.slot !== undefined && s.held.lead === id ? 'lifted' : ''))
  const zoom = useViewportStore(zoomOf), empty = useBoard((s) => isProject && !s.nodes.some((n) => n.parentId === id))
  const up = Math.min(3.2, Math.max(1, 0.8 / Math.max(zoom, 0.1))), style = { '--c': data.color ?? 'var(--quiet)', '--up': up } as CSSProperties
  return (
    <div className={`box ${type} a-${data.kind} ${selected ? 'on' : ''} ${over ? 'over' : ''} ${slot}`} style={style}>
      <NodeResizer isVisible={!!selected && !locked} minWidth={230} minHeight={110} onResizeStart={() => useBoard.getState().remember()} />
      {data.guide && <div className="guide" aria-hidden="true">
        {data.guide.columns.map((c, i) => <div key={i} className="column" style={{ left: c.x, width: c.w, bottom: data.guide!.band ? `calc(100% - ${data.guide!.band.y}px)` : 0 }}><b>{c.name}</b></div>)}
        {data.guide.band && <div className="band" style={{ top: data.guide.band.y }}><b>{data.guide.band.name}</b></div>}
      </div>}
      <div className="boxhead">{isProject ? <ProjectHead id={id} data={data} width={width ?? 800} x={positionAbsoluteX} up={up} zoom={zoom} /> : <><AreaIcon id={data.kind} /><span>{data.label}</span><HeadPins data={data} /></>}</div>
      {empty && <p className="hint">Drag components here from the left, or from another project.</p>}
    </div>
  )
})

const stepIcon: Record<StepKind, string> = {
  trigger: 'M11 2L4 11h5l-1 7 7-9h-5z', action: 'M4 5h12M4 10h12M4 15h7', ai: 'M10 2l2 6 6 2-6 2-2 6-2-6-6-2 6-2z', data: 'M3 5c0-3 14-3 14 0v10c0 3-14 3-14 0zM3 5c0 3 14 3 14 0', decision: 'M10 2l8 8-8 8-8-8z', message: 'M2 4h16v12H2zM2 4l8 7 8-7', end: 'M4 4h12v12H4z',
}
const stepCat: Record<StepKind, string> = { trigger: 'people', action: 'compute', ai: 'ai', data: 'data', decision: 'notes', message: 'messaging', end: 'operate' }

/** An opened component: its steps in place of itself, wired to the parts they use. */
export const Steps = memo(({ id, data }: NodeProps<BNode>) => {
  const p = data.panel!, step = useBoard((s) => s.step), listed = useBoard((s) => s.listed), parts = useBoard((s) => s.nodes), S = useBoard.getState()
  const chosen = parts.find((n) => n.selected && n.id !== id && p.parts.has(n.id))?.id, cat = (x?: string) => kindOf(parts.find((n) => n.id === x)?.data.kind ?? '').cat
  const lit = (w: { part?: string; step?: string }) => !!w.part && (step ? w.step === step : chosen === w.part), quiet = step || chosen
  return (
    <div className="steps" style={{ width: p.w, height: p.h }}>
      <header><b>{data.label}</b><span>{data.detail ? `${data.detail}. ` : ''}Click a step to see what it does.</span><button data-do="close-steps" onClick={(e) => { e.stopPropagation(); S.setOpen() }}>{listed ? 'Back to services' : 'Close'}</button></header>
      {p.rows.map((r, i) => <div key={i} className={`stagebox ${r.loop ? 'loop' : ''}`} style={{ left: r.x, top: r.y, width: r.w, height: r.h }}><b>{i + 1}. {r.name}</b></div>)}
      <svg width={p.w} height={p.h} aria-hidden="true">{p.wires.map((w, i) => <g key={i} className={`wire ${w.part ? `out c-${cat(w.part)}` : ''} ${w.loop ? 'again' : ''} ${lit(w) ? 'lit' : quiet && w.part ? 'quiet' : ''}`}><path d={w.d} />{lit(w) && <path className="stream" d={w.d} />}<path className="end" d="M0 0L-10 -5L-10 5Z" transform={`translate(${w.tip.x} ${w.tip.y}) rotate(${w.tip.turn})`} /></g>)}</svg>
      {p.wires.map((w, i) => w.label && <span key={i} className="linklabel" style={{ transform: `translate(-50%,-50%) translate(${w.label.x}px,${w.label.y}px)` }}>{w.label.text}</span>)}
      {p.steps.map((s) => (
        <button key={s.id} data-step={s.id} className={`step k-${s.kind} c-${stepCat[s.kind]} ${chosen && !s.uses?.some((u) => u.id === chosen) ? 'faded' : ''}`} aria-pressed={step === s.id} style={{ left: s.x, top: s.y, width: SW, height: SH }} onClick={(e) => { e.stopPropagation(); S.select([]); S.setStep(step === s.id ? undefined : s.id) }}>
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d={stepIcon[s.kind]} /></svg><span><b>{s.name}</b>{s.detail && <small>{s.detail}</small>}</span>{s.warn && <i title={s.warn}>!</i>}
        </button>
      ))}
    </div>
  )
})

type Side = Position
const mid = (n: { x: number; y: number }, s: Side, w: number, h: number) => ({
  x: n.x + (s === Position.Left ? 0 : s === Position.Right ? w : w / 2),
  y: n.y + (s === Position.Top ? 0 : s === Position.Bottom ? h : h / 2),
})
/** Picks the sides that face each other, and goes around when something would sit in between. */
function sides(a: { x: number; y: number }, b: { x: number; y: number }): [Side, Side] {
  const dx = b.x - a.x, dy = b.y - a.y
  if (Math.abs(dy) < H * 0.6) return Math.abs(dx) > W * 1.8 ? [Position.Top, Position.Top] : dx > 0 ? [Position.Right, Position.Left] : [Position.Left, Position.Right]
  if (Math.abs(dx) < W * 0.4 && Math.abs(dy) > H * 2) return [Position.Right, Position.Right]
  if (Math.abs(dx) > Math.abs(dy) * 1.6) return dx > 0 ? [Position.Right, Position.Left] : [Position.Left, Position.Right]
  return dy > 0 ? [Position.Bottom, Position.Top] : [Position.Top, Position.Bottom]
}
const turn: Record<Side, number> = { top: 90, right: 180, bottom: 270, left: 0 }

export const Link = memo(({ id, source, target, data, selected }: EdgeProps<BEdge>) => {
  const lit = useBoard((x) => !!selected || graph(x).nodes.some((n) => n.selected && (n.id === source || n.id === target || (x.view === 'flow' && n.type === 'part' && trail(graph(x).edges, n.id).links.has(id)))))
  // With a whole project selected, everything in it moves.
  const moving = useBoard((x) => lit || (!!x.nodes.length && x.nodes.some((n) => n.selected && n.type === 'project' && projectOf(x.nodes, source)?.id === n.id && projectOf(x.nodes, target)?.id === n.id)))
  const a = useInternalNode<BNode>(source), b = useInternalNode<BNode>(target), dim = useDim(id, true)
  if (!a || !b) return null
  const pa = a.internals.positionAbsolute, pb = b.internals.positionAbsolute
  // Areas have their own size; what counts is where the middles are.
  const big = (n: typeof a) => (n.type === 'area' ? [n.measured.width ?? W, n.measured.height ?? H] : [W * (n.data.big ?? 1), H * (n.data.big ?? 1)]), [aw, ah] = big(a), [bw, bh] = big(b)
  const [sa, sb] = sides({ x: pa.x + (aw - W) / 2, y: pa.y + (ah - H) / 2 }, { x: pb.x + (bw - W) / 2, y: pb.y + (bh - H) / 2 }), s = mid(pa, sa, aw, ah), t = mid(pb, sb, bw, bh)
  /** A short gap has no room for the words; they show once the link or one of its ends is selected. */
  const tight = sa === Position.Right !== (sb === Position.Right) && Math.abs(t.x - s.x) < (data?.label?.length ?? 0) * 6.5 + 26
  // Both ends on the same side: loop around with a clear bulge.
  const same = sa === sb, side = sa === Position.Right, far = same ? Math.max(46, Math.hypot(t.x - s.x, t.y - s.y) * 0.16) : 0
  const out = side ? Math.max(s.x, t.x) + far : Math.min(s.y, t.y) - far
  const loop: [string, number, number] = side ? [`M${s.x} ${s.y}C${out} ${s.y} ${out} ${t.y} ${t.x} ${t.y}`, (s.x + t.x + 6 * out) / 8, (s.y + t.y) / 2] : [`M${s.x} ${s.y}C${s.x} ${out} ${t.x} ${out} ${t.x} ${t.y}`, (s.x + t.x) / 2, (s.y + t.y + 6 * out) / 8]
  const route = data?.route
  const [path, x, y] = route ? [route.d, route.x, route.y] : same ? loop : getBezierPath({ sourceX: s.x, sourceY: s.y, targetX: t.x, targetY: t.y, sourcePosition: sa, targetPosition: sb, curvature: 0.32 })
  return (
    <>
      <path d={path} className="react-flow__edge-interaction" fill="none" stroke="transparent" strokeWidth={18} />
      <path d={path} className={`link ${lit ? 'lit' : ''} ${selected ? 'on' : ''} ${dim ? 'dim' : ''} ${data?.dashed ? 'dashed' : ''} ${route?.quiet ? 'quiet' : ''}`} />
      {moving && <path d={path} className="stream" />}
      <path d="M0 0L-11 -5.500L-11 5.500Z" transform={`${route ? `translate(${route.tx} ${route.ty}) rotate(${route.turn})` : `translate(${t.x} ${t.y}) rotate(${turn[sb]})`}`} className={`tip ${route?.quiet ? 'quiet' : ''} ${lit ? 'lit' : ''} ${selected ? 'on' : ''} ${dim ? 'dim' : ''}`} />
      {data?.label && ((route ? !route.quiet : !tight) || lit) && <EdgeLabelRenderer><span className={`linklabel ${selected ? 'on' : ''} ${dim ? 'dim' : ''}`} style={{ transform: `translate(-50%,-50%) translate(${x}px,${y}px)` }}>{data.label}</span></EdgeLabelRenderer>}
    </>
  )
})
