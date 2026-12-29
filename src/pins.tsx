// Decisions and short notes on the board, always in sight: a cost, a risk, a question, or an answer with its reason in grey.
import { Fragment } from 'react'
import type { Line } from './decisions'
import { PINW, pinTop } from './fit'
import { pinKinds, useBoard, type Data, type PinKind } from './store'
import { ALL, spotOf, techText, type Tech } from './tech'
import './notes.css'

const art: Record<PinKind | 'not' | 'tech', string> = {
  tech: 'M7 6l-4 4 4 4M13 6l4 4-4 4',
  not: 'M5 5l10 10M15 5L5 15',
  cost: 'M15 5.500A6 6 0 1 0 15 14.500M3 8.500h8M3 11.500h8', decision: 'M4 10.500l4 4 8-9', risk: 'M10 3l8 14H2zM10 8v4M10 14.500v.1',
  question: 'M6.500 7a3.500 3.500 0 1 1 5.200 3c-1.200.7-1.700 1.300-1.700 2.700M10 16v.1', note: 'M4 5h12M4 10h12M4 15h7',
}
export const PinIcon = ({ kind }: { kind: PinKind | 'not' | 'tech' }) => <svg className="pinicon" viewBox="0 0 20 20" aria-hidden="true"><path d={art[kind]} /></svg>
const name = (k: PinKind | 'tech') => k === 'tech' ? 'Built with' : pinKinds.find((x) => x.id === k)!.name

const said = (l: Line) => (l.kind === 'more' ? `${l.text} more:\n${l.why}` : `${name(l.kind)}: ${l.text}${l.why ? `. ${l.why}` : ''}`)
/** `on`: only on screen, or only in a picture. */
export const Row = ({ l, on = '' }: { l: Line; on?: string }) => l.kind === 'more' ? <li className={`pin rest ${on}`} title={said(l)}><b>{l.text}</b><span>more</span></li>
  : <li className={`pin n-${l.kind} ${on}`} title={said(l)}><PinIcon kind={l.kind} /><span>{l.text}{l.why && <small>{l.why}</small>}</span></li>

/** Under a component. */
/** What it is built with, where only what is pointed out lights up. */
function BuiltLine({ l, tech }: { l: Line; tech: Tech[] }) {
  const spot = useBoard((s) => (s.spot?.startsWith(ALL) ? s.spot : undefined))
  return <li className="builtline" title={said(l)}><span>{tech.map((t, i) => <Fragment key={spotOf(t)}>{i > 0 && ' · '}{spot === ALL || spot === spotOf(t) ? <mark>{techText(t)}</mark> : techText(t)}</Fragment>)}</span></li>
}

export const Pins = ({ data }: { data: Data }) => !!data.lines?.length && (
  <ul className="pins" style={{ top: `calc(100% + ${pinTop(data)}px)`, width: PINW, marginLeft: -PINW / 2 }}>{data.lines.map((l) => (l.kind === 'tech' ? <BuiltLine key={l.id} l={l} tech={data.tech ?? []} /> : <Row key={l.id} l={l} />))}</ul>
)
/** Beside the name of an area. For a project, see ProjectHead in costview. */
export const HeadPins = ({ data }: { data: Data }) => !!data.lines?.length && (
  <ul className="pins beside">{data.lines.map((l) => <Row key={l.id} l={l} />)}</ul>
)
