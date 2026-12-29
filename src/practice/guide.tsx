// The guide in practice: it explains each page, shows one task at a time, and points at what to press.
// It lives in an element of its own, which moves into an open window so that it stays on top and can be pressed.
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { create } from 'zustand'
import { stage } from '../control'
import { useDisk } from '../disk'
import { shown } from '../flow'
import { abs, size, useBoard } from '../store'
import { NOT_HERE, leavePractice, memory, practiceTour } from './boundary'
import { showTours } from './list'
import { heard } from './server'
import { WELCOME, pages, tips, tourOf, type Made, type Now, type Target } from './tours'

const tour = tourOf(practiceTour)
type Box = { x: number; y: number; w: number; h: number }
type Lit = Box & { say: string; side?: Target['side'] }
type State = {
  phase: 'welcome' | 'tips' | 'tour' | 'end' | 'free'
  tip: number; at: number; skipped: number; ended: boolean
  /** The person asked to be shown where to press */
  lit: boolean
  recap?: string; seen: string[]; explain: boolean
}
const useGuide = create<State>(() => ({ phase: tour.id === 'basics' ? 'welcome' : 'tour', tip: 0, at: 0, skipped: 0, ended: false, lit: false, seen: tour.id === 'basics' ? ['flow'] : [], explain: memory.get().explain !== false }))
/** What is on screen right now, measured. */
type View = { place: string; /** Left bright without a ring */ also: Box[]; around?: Box; window: boolean; holes: Lit[]; dim: boolean; missing: boolean; busy: boolean }
const useView = create<{ v: View }>(() => ({ v: { place: 'flow', also: [], window: false, holes: [], dim: false, missing: false, busy: false } }))

const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
const host = Object.assign(document.createElement('div'), { className: 'coach' })

// ---- Which step, from what the board shows
let made: Made = {}, typed = false, armed = false, saw = -1
const first = new Set<string>()
const now = (): Now => ({ b: useBoard.getState(), d: useDisk.getState(), made, first, typed })
function next(recap?: string) {
  const { at, skipped } = useGuide.getState()
  typed = armed = false
  if (at + 1 < tour.steps.length) useGuide.setState({ at: at + 1, lit: false, recap })
  else {
    useGuide.setState({ phase: 'end', at: at + 1, lit: false, recap })
    if (!skipped) memory.set({ done: [...new Set([...(memory.get().done ?? []), tour.id])] })
  }
}
function check() {
  const { phase, at } = useGuide.getState()
  if (phase !== 'tour' || !first.size) return
  const s = tour.steps[at]
  if (s.see && saw !== at && stage.flow) { saw = at; const rs = placeOf([s.see]); if (rs.length) centre(rs) }
  if (s.needs && !made[s.needs]) { useGuide.setState((g) => ({ skipped: g.skipped + 1 })); return next() }
  const r = s.done(now())
  if (s.look && !armed) { armed = !r; return }
  if (r) { if (r !== true) made = { ...made, ...r }; next(typeof s.recap === 'string' ? s.recap : s.recap(now())) }
}

// ---- What is on screen
const isShown = (el: Element) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && el.checkVisibility({ visibilityProperty: true }) }
const find = (on: string, inside: ParentNode = document) => [...inside.querySelectorAll(on)].find(isShown)
const boxOf = (el: Element, pad = 0, least = 0): Box => { const r = el.getBoundingClientRect(), p = Math.max(pad, (least - Math.min(r.width, r.height)) / 2); return { x: Math.round(r.x - p), y: Math.round(r.y - p), w: Math.round(r.width + p * 2), h: Math.round(r.height + p * 2) } }
/** What lies over an element, apart from this guide. */
function over(el: Element) {
  const r = el.getBoundingClientRect(), t = document.elementsFromPoint(r.x + r.width / 2, r.y + r.height / 2).find((x) => !host.contains(x))
  return t && !el.contains(t) && !t.contains(el) ? t : undefined
}
const CLOSE: [string, string, string][] = [
  ['.library', '[data-tour="shelf"]', 'Hide the components first'], ['.menu', '[data-do="files"]', 'Close this menu first'], ['.steps', '[data-do="close-steps"]', 'Close the steps first'], ['.versions', '[data-do="versions"]', 'Close “Versions” first'],
]
let blocked = 0
function choose(list: Target[], dialog: Element | null): Target | undefined {
  const s = useBoard.getState(), instead = (on: string, say: string): Target | undefined => { blocked ||= Date.now(); return Date.now() - blocked > 1200 ? { on, say } : undefined }
  if (dialog) {
    const hit = list.find((t) => find(t.on, dialog))
    if (hit) { blocked = 0; return hit }
    return list.some((t) => find(t.on)) ? instead('dialog[open] .row button, dialog[open] .foot button', 'Close this window first') : undefined
  }
  if (s.view !== 'flow') return instead('[data-view="flow"]', 'Go back to Flow first')
  if (document.querySelector('.versions') && !list.some((t) => t.on === '[data-do="versions"]')) return instead('[data-do="versions"]', 'Close “Versions” first')
  const hit = list.find((t) => find(t.on))
  if (!hit) return s.plain && tour.id !== 'structure' ? instead('[data-take="everything"]', 'Show everything again') : undefined
  let top = over(find(hit.on)!)
  if (top?.closest('.toast')) { s.hush(); top = undefined }
  const way = top && CLOSE.find(([what]) => top.closest(what))
  if (way) return instead(way[1], way[2])
  blocked = 0
  return hit
}

/** The part of the board nothing lies on. On a narrow screen the panels cover some of it. */
function free(): Box {
  const p = boxOf(document.querySelector('.react-flow')!), lib = document.querySelector('.library'), det = document.querySelector('.details')
  if (lib && getComputedStyle(lib).position === 'absolute') { const r = boxOf(lib); p.w -= r.x + r.w - p.x; p.x = r.x + r.w }
  if (det && getComputedStyle(det).position === 'absolute') p.h = boxOf(det).y - p.y
  return p
}
const placeOf = (ids: (string | null | undefined)[]) => { const all = shown().nodes; return ids.flatMap((id) => { const n = all.find((m) => m.id === id); return n ? [{ ...abs(all, n), ...size(n), top: n.type === 'project' ? 60 : 0 }] : [] }) }
/** Moves the view so that these fill the free part of the board. */
function centre(rs: ReturnType<typeof placeOf>, f = free()) {
  const x = Math.min(...rs.map((r) => r.x)), y = Math.min(...rs.map((r) => r.y - r.top)), w = Math.max(...rs.map((r) => r.x + r.w)) - x, h = Math.max(...rs.map((r) => r.y + r.h)) - y
  const zoom = Math.max(0.2, Math.min(1.1, (f.w - 80) / w, (f.h - 130) / h)), pane = boxOf(document.querySelector('.react-flow')!)
  void stage.flow!.setViewport({ zoom, x: f.x - pane.x + f.w / 2 - (x + w / 2) * zoom, y: f.y - pane.y + f.h / 2 - (y + h / 2) * zoom }, { duration: calm ? 0 : 450 })
}
const tries = new Map<string, { n: number; at: number }>()
/** Brings the target into sight, a few times at most, so it never fights the person's own moving around. */
function bring(key: string, els: Element[]) {
  const t = tries.get(key) ?? { n: 0, at: 0 }
  if (t.n >= 3 || Date.now() - t.at < 900) return
  const ids = els.map((e) => e.closest('.react-flow__node')?.getAttribute('data-id')), flow = stage.flow
  if (ids[0] && flow) {
    const f = free(), seen = els.every((e) => { const r = boxOf(e); return r.x > f.x + 4 && r.y > f.y + 4 && r.x + r.w < f.x + f.w - 4 && r.y + r.h < f.y + f.h - 4 }), dot = els[0].matches('.react-flow__handle')
    if (seen && flow.getZoom() > (dot ? 0.75 : 0.4) || f.w < 120) return
    // Inside opened steps, the button itself has to be seen, not the whole panel.
    const part = els[0].closest('.steps') && els[0].getBoundingClientRect(), from = part && flow.screenToFlowPosition(part), to = part && flow.screenToFlowPosition({ x: part.right, y: part.bottom })
    const rs = from && to ? [{ x: from.x - 260, y: from.y - 120, w: to.x - from.x + 520, h: to.y - from.y + 240, top: 0 }] : placeOf(ids)
    if (!rs.length) return
    centre(rs, f)
  } else {
    const r = boxOf(els[0]), inner = els[0].closest('.shelf, .details, .sheet, .pick > *, header nav'), b = inner ? boxOf(inner) : { x: 0, y: 0, w: innerWidth, h: innerHeight }
    if (r.y >= b.y && r.y + r.h <= b.y + b.h && r.x >= 0 && r.x + r.w <= innerWidth) return
    els[0].scrollIntoView({ block: 'center', behavior: calm || t.n ? 'auto' : 'smooth' })
  }
  tries.set(key, { n: t.n + 1, at: Date.now() })
}

let lost = 0, bright: Element[] = []
function measure() {
  const dialog = document.querySelector('dialog[open]:not(.tourlist)'), listing = !!document.querySelector('dialog.tourlist[open]'), g = useGuide.getState(), s = useBoard.getState()
  const home = dialog ?? document.body
  if (host.parentElement !== home) home.append(host)
  check()
  const inPage = dialog ?? document.querySelector('.menu[open] .sheet') ?? document.querySelector('.steps') ?? document.querySelector('.versions')
  const place = dialog ? (dialog.matches('.libraries') ? 'libraries' : '') : inPage?.matches('.sheet') ? 'boards' : inPage?.matches('.steps') ? 'steps' : inPage ? 'versions' : document.querySelector('.compare') ? 'compare' : s.view === 'flow' && s.plain ? 'structure' : s.view
  const v: View = { place, also: [], around: inPage ? boxOf(inPage) : undefined, window: !!dialog || place === 'boards', holes: [], dim: false, missing: false, busy: listing }
  let on: Element[] = []
  if (g.phase === 'tour' && !listing) {
    const t = choose(tour.steps[g.at].at(now()), dialog), el = t && find(t.on, dialog ?? document), to = t?.to ? find(t.to) : undefined
    if (t && el) {
      lost = 0
      const dragging = !!s.held || !!document.querySelector('.react-flow__connection')
      if (g.lit && !dragging) bring(`${g.at} ${t.on}`, to ? [el, to] : [el])
      v.holes = [{ ...boxOf(el, 6, 30), say: t.say, side: t.side }, ...(to ? [{ ...boxOf(to, 6), say: t.toSay ?? '' }] : [])]
      v.dim = !v.window && !dragging && !el.matches('input')
      const whole = el.matches('.react-flow__handle') ? el.closest('.react-flow__node') : null
      if (whole) v.also = [boxOf(whole, 6)]
      if (g.lit) on = [el, whole, to].filter((x): x is Element => !!x?.matches('.react-flow__handle, .react-flow__node'))
    } else if (g.lit) { lost ||= Date.now(); v.missing = Date.now() - lost > 2500 }
  } else if (g.phase === 'tips') {
    const el = tips[g.tip].on.map((on) => find(on)).find((x) => x && x.getBoundingClientRect().x < innerWidth - 10)
    if (el) { v.holes = [{ ...boxOf(el, 4), say: '' }]; v.dim = true }
  }
  bright.filter((x) => !on.includes(x)).forEach((x) => x.removeAttribute('data-lit'))
  on.forEach((x) => x.setAttribute('data-lit', '')); bright = on
  if (JSON.stringify(v) !== JSON.stringify(useView.getState().v)) useView.setState({ v })
}

// ---- Where things go
const EDGE = 12
const hits = (a: Box, b: Box, gap = 0) => a.x < b.x + b.w + gap && a.x + a.w + gap > b.x && a.y < b.y + b.h + gap && a.y + a.h + gap > b.y
const area = (a: Box, b: Box) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y))
const labelSize = (text: string) => { const w = Math.min(260, Math.ceil(text.length * 8.6) + 30); return { w, h: Math.ceil((text.length * 8.6) / (w - 30)) * 20 + 18 } }
/** Beside the target, on the first side with room, covering none of the lit places. */
function beside(t: Box, s: { w: number; h: number }, not: Box[], want?: Target['side']): Box & { side: NonNullable<Target['side']> } {
  const gap = 16, mx = t.x + t.w / 2 - s.w / 2, my = t.y + t.h / 2 - s.h / 2, keep = (v: number, size: number, max: number) => Math.max(EDGE, Math.min(max - size - EDGE, v))
  const at = { right: { x: t.x + t.w + gap, y: keep(my, s.h, innerHeight) }, left: { x: t.x - gap - s.w, y: keep(my, s.h, innerHeight) }, below: { x: keep(mx, s.w, innerWidth), y: t.y + t.h + gap }, above: { x: keep(mx, s.w, innerWidth), y: t.y - gap - s.h } }
  const sides = [want, 'right', 'below', 'above', 'left'].filter((x): x is NonNullable<Target['side']> => !!x), inside = (b: Box) => b.x >= 4 && b.y >= 4 && b.x + b.w <= innerWidth - 4 && b.y + b.h <= innerHeight - 4
  const side = sides.find((k) => inside({ ...at[k], ...s }) && !not.some((n) => hits({ ...at[k], ...s }, n, 4))) ?? sides.find((k) => inside({ ...at[k], ...s })) ?? 'below'
  return { ...at[side], ...s, y: keep(at[side].y, s.h, innerHeight), x: keep(at[side].x, s.w, innerWidth), side }
}
/** The bottom right corner, or else the nearest place that covers nothing needed, trying the edges before the middle. */
function corner(card: { w: number; h: number }, not: Box[]): { x: number; y: number; clear: boolean } {
  const top = (document.querySelector('.stage')?.getBoundingClientRect().y ?? 100) + EDGE, r = innerWidth - card.w - EDGE, b = innerHeight - card.h - EDGE
  const down: number[] = []; for (let y = b; y > top; y -= 30) down.push(y); down.push(Math.min(top, b))
  const all = [{ x: r, y: b }, { x: r, y: top }, { x: EDGE, y: b }, { x: EDGE, y: top }, ...[r, EDGE, (r + EDGE) / 2].flatMap((x) => down.map((y) => ({ x, y })))], cost = (p: { x: number; y: number }) => not.reduce((t, n) => t + (hits({ ...p, ...card }, n, 10) ? 1 + area({ ...p, ...card }, n) : 0), 0)
  const best = all.reduce((a, p) => (cost(p) < cost(a) ? p : a))
  return { ...best, clear: !cost(best) }
}

const css = (b: Box): CSSProperties => ({ left: b.x, top: b.y, width: b.w, height: b.h })
/** Darkens all but the lit places. It is only drawn: every press goes through. */
const Dim = ({ holes, soft }: { holes: Box[]; soft?: boolean }) => (
  <svg className={`g-dim ${soft ? 'soft' : ''}`} aria-hidden="true"><path fillRule="evenodd" d={`M0 0H9999V9999H0Z${holes.map((h) => { const r = Math.min(12, h.w / 2, h.h / 2); return `M${h.x + r} ${h.y}h${h.w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h.h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${2 * r - h.w}a${r} ${r} 0 0 1 ${-r} ${-r}v${2 * r - h.h}a${r} ${r} 0 0 1 ${r} ${-r}Z` }).join('')}`} /></svg>
)
function Label({ hole, box, children }: { hole: Box; box: ReturnType<typeof beside>; children: ReactNode }) {
  const upright = box.side === 'below' || box.side === 'above', p = (v: number, max: number) => Math.max(14, Math.min(max - 14, v))
  const arrow = upright ? { left: p(hole.x + hole.w / 2 - box.x, box.w), [box.side === 'below' ? 'top' : 'bottom']: 0 } : { top: p(hole.y + hole.h / 2 - box.y, box.h), [box.side === 'right' ? 'left' : 'right']: 0 }
  return <div className="g-label" style={{ left: box.x, top: box.y, width: box.w, minHeight: box.h }}><i style={arrow} /><div>{children}</div></div>
}
const Ring = ({ hole }: { hole: Box }) => <><div className="g-ring" style={css(hole)} /><div className="g-halo" style={css({ x: hole.x - 5, y: hole.y - 5, w: hole.w + 10, h: hole.h + 10 })} /></>

/** One line about the page or window, while a light goes around its edge. */
function Page({ title, say, done, more }: { title: string; say: string; done(): void; more?: ReactNode }) {
  const v = useView((s) => s.v), ok = useRef<HTMLButtonElement>(null), root = document.querySelector('#root')!.getBoundingClientRect()
  useEffect(() => { ok.current?.focus() }, [title])
  const b = v.around ?? { x: root.x, y: root.y, w: root.width, h: root.height }, clip = { x: Math.max(2, b.x), y: Math.max(2, b.y) }, edge = { ...clip, w: Math.min(innerWidth - 2, b.x + b.w) - clip.x, h: Math.min(innerHeight - 2, b.y + b.h) - clip.y }
  const w = Math.min(760, innerWidth - 24), side = v.place === 'boards' && innerWidth - edge.x - edge.w > 420, x = side ? edge.x + edge.w + 20 : (innerWidth - w) / 2, top = v.window && !side ? Math.max(10, edge.y - 20) : (document.querySelector('.stage')?.getBoundingClientRect().y ?? 100) + 14
  return (
    <>
      <Dim soft holes={v.around ? [edge] : []} />
      <div className="g-glow soft" style={css(edge)} /><div className="g-glow" style={css(edge)} />
      <section className="g-page" aria-label="About this page" style={{ left: x, top, width: side ? Math.min(w, innerWidth - x - 12) : w }}>
        <div className="g-text"><b>{title}</b><p>{say}</p></div>
        <div className="g-row">{more}<button ref={ok} className="g-go" data-guide="got-it" onClick={done}>Got it</button></div>
      </section>
    </>
  )
}

function Tips() {
  const { tip } = useGuide(), v = useView((s) => s.v), t = tips[tip], hole = v.holes[0], last = tip === tips.length - 1, go = () => useGuide.setState(last ? { phase: 'tour' } : { tip: tip + 1 })
  const w = Math.min(310, innerWidth - 24), box = beside(hole ?? { x: innerWidth / 2, y: 80, w: 0, h: 0 }, { w, h: 172 }, [], hole && hole.h > 200 ? 'right' : 'below')
  return (
    <>
      <Dim holes={v.holes} />
      <div key={tip}>{hole && <Ring hole={hole} />}
        <Label hole={hole ?? box} box={box}>
          <div className="g-tip"><span>{tip + 1} of {tips.length}</span><b>{t.title}</b><p>{t.say}</p>
            <div className="g-row"><button data-guide="skip-intro" onClick={() => useGuide.setState({ phase: 'tour' })}>Skip the intro</button><button className="g-go" autoFocus data-guide="next" onClick={go}>{last ? 'Start the tour' : 'Next'}</button></div></div>
        </Label></div>
    </>
  )
}

/** On a narrow window the panel is below the board, not beside it. */
const here = (text: string) => (innerWidth > 800 ? text : text.replace(/on the right/g, 'at the bottom').replace(/On the right/g, 'At the bottom'))

function Task() {
  const g = useGuide(), v = useView((s) => s.v), ref = useRef<HTMLElement>(null), [high, setHigh] = useState(260), s = tour.steps[g.at], small = innerWidth < 640
  const labels = v.holes.map((h) => beside(h, labelSize(h.say), v.holes, h.side)), w = Math.min(small ? 330 : 360, innerWidth - 24)
  // Panels hold more that the step needs, so the card keeps off all of it where there is room.
  const el = v.holes[0] && document.elementFromPoint(v.holes[0].x + v.holes[0].w / 2, v.holes[0].y + v.holes[0].h / 2)?.closest('.details, .sheet'), not = [...v.holes, ...(g.lit ? labels : [])], full = { w, h: high }
  // Once something is lit, a card without room shrinks to its title and buttons.
  const roomy = [corner(full, el ? [...not, boxOf(el)] : not), corner(full, not)].find((x) => x.clear), tight = g.lit && (small || !roomy), p = tight ? corner({ w, h: 112 }, not) : roomy ?? corner(full, not)
  useEffect(() => { if (ref.current && !tight) setHigh(ref.current.offsetHeight) })
  return (
    <>
      {g.lit && v.holes.length > 0 && <>
        {v.dim && <Dim holes={v.also.length ? [...v.also, ...v.holes.slice(1)] : v.holes} />}
        {v.holes.map((h, i) => <div key={`${g.at} ${h.say}`}><Ring hole={h} /><Label hole={h} box={labels[i]}>{h.say}</Label></div>)}
      </>}
      <section ref={ref} className={`g-card ${tight ? 'tight' : ''}`} aria-label="Guided tour" style={{ left: p.x, top: p.y, width: w }}>
        <div className="g-head"><span>{tour.title}</span><span data-guide="count">Step {g.at + 1} of {tour.steps.length}</span></div>
        <div className="g-bar" aria-hidden="true"><i style={{ width: `${(g.at / tour.steps.length) * 100}%` }} /></div>
        {g.recap && <p className="g-recap" role="status">{here(g.recap)}</p>}
        <b className="g-title">{s.title}</b><p className="g-why">{here(s.why)}</p>
        {v.missing && <p className="g-missing" role="alert">What this step needs is not on the board now. Press Undo at the top, or skip this step.</p>}
        <p className="g-where">You are in: {pages[v.place]?.name ?? 'a window'}</p>
        <div className="g-row"><button data-guide="end" onClick={() => useGuide.setState({ phase: 'end', ended: true, lit: false })}>End tour</button><button data-guide="skip" onClick={() => { useGuide.setState({ skipped: g.skipped + 1 }); next() }}>Skip this step</button>
          <button className="g-go" data-guide="show" aria-pressed={g.lit} onClick={() => { tries.clear(); useGuide.setState({ lit: !g.lit }) }}>{g.lit ? 'Hide' : 'Show me'}</button></div>
      </section>
    </>
  )
}

function End() {
  const { ended, recap } = useGuide(), w = Math.min(420, innerWidth - 24)
  return (
    <section className="g-card g-end" aria-label="End of the tour" style={{ left: (innerWidth - w) / 2, bottom: 24, width: w }}>
      {recap && !ended && <p className="g-recap" role="status">{recap}</p>}
      <b className="g-title">{ended ? 'Tour ended' : `Done: ${tour.title}`}</b><p>{ended ? 'You can start it again at any time.' : tour.end}</p><p>Nothing here changed your own boards.</p>
      <div className="g-row"><button data-guide="explore" onClick={() => useGuide.setState({ phase: 'free' })}>Keep exploring</button><button data-guide="another" onClick={showTours}>Another tour</button><button className="g-go" data-guide="back" onClick={leavePractice}>Back to my boards</button></div>
    </section>
  )
}

function Guide() {
  const g = useGuide(), v = useView((s) => s.v), page = pages[v.place]
  if (v.busy || g.phase === 'free') return null
  if (g.phase === 'welcome') return <Page title={WELCOME.title} say={WELCOME.say} done={() => useGuide.setState({ phase: 'tips' })} />
  if (g.phase === 'tips') return <Tips />
  if (g.phase === 'end') return <End />
  if (page && g.explain && !g.seen.includes(v.place)) return (
    <Page title={page.name} say={page.say} done={() => useGuide.setState({ seen: [...g.seen, v.place] })}
      more={<button data-guide="no-pages" title="Go straight to each task from now on. You can turn this back on in the list of tours." onClick={() => { memory.set({ explain: false }); useGuide.setState({ explain: false }) }}>Skip page explanations</button>} />
  )
  return <Task />
}

/** Runs once, in the practice page only. */
export function begin() {
  const bar = Object.assign(document.createElement('div'), { className: 'practice-bar' })
  document.documentElement.classList.add('practising'); document.title = 'Practice – Architecture board'
  document.body.prepend(bar); document.body.append(host)
  createRoot(bar).render(<><span><b>Practice</b> A made-up board. Nothing you do here is saved.</span><button data-do="leave-practice" onClick={leavePractice}>Leave practice</button></>)
  createRoot(host).render(<Guide />)
  // Bringing in a file would put real work into practice.
  addEventListener('click', (e) => { if (e.target instanceof HTMLInputElement && e.target.type === 'file') { e.preventDefault(); useBoard.getState().say(NOT_HERE) } }, true)
  heard.add(() => void useDisk.getState().refresh())
  addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.target as Element).matches?.('input, textarea')) typed = true }, true)
  addEventListener('focusout', (e) => { if ((e.target as Element).matches?.('input, textarea') && (e.target as HTMLInputElement).value.trim()) typed = true })
  const open = () => { if (!first.size && useDisk.getState().name) useBoard.getState().nodes.forEach((n) => first.add(n.id)); check() }
  useBoard.subscribe(open); useDisk.subscribe(open); open()
  setInterval(measure, 100); addEventListener('resize', measure); addEventListener('scroll', measure, true); addEventListener('close', () => setTimeout(measure), true)
  window.focus()
}
