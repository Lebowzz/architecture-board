// Short notes on the board: a cost, a decision, a risk, a question. One line each, always in sight.
import { PINW, pinTop } from './fit'
import { shownText } from './costs'
import { HeadTotal, headOf } from './costview'
import { pinKinds, useBoard, type Data, type PinKind } from './store'
import './notes.css'

const art: Record<PinKind, string> = {
  cost: 'M15 5.500A6 6 0 1 0 15 14.500M3 8.500h8M3 11.500h8', decision: 'M4 10.500l4 4 8-9', risk: 'M10 3l8 14H2zM10 8v4M10 14.500v.1',
  question: 'M6.500 7a3.500 3.500 0 1 1 5.200 3c-1.200.7-1.700 1.300-1.700 2.700M10 16v.1', note: 'M4 5h12M4 10h12M4 15h7',
}
export const PinIcon = ({ kind }: { kind: PinKind }) => <svg className="pinicon" viewBox="0 0 20 20" aria-hidden="true"><path d={art[kind]} /></svg>
const name = (k: PinKind) => pinKinds.find((x) => x.id === k)!.name

/** Under a component. */
export const Pins = ({ data }: { data: Data }) => !!data.pins?.length && (
  <ul className="pins" style={{ top: `calc(100% + ${pinTop(data)}px)`, width: PINW, marginLeft: -PINW / 2 }}>
    {data.pins.map((p) => <li key={p.id} className={`pin n-${p.kind}`} title={`${name(p.kind)}: ${shownText(p)}`}><PinIcon kind={p.kind} /><span>{shownText(p)}</span></li>)}
  </ul>
)
/** Beside the name of a project or an area. */
export const HeadPins = ({ data, width, project, up = 1 }: { data: Data; width?: number; /** Its id, for the total */ project?: string; up?: number }) => {
  const total = useBoard((s) => (project ? headOf(project, s) : ''))
  return (!!data.pins?.length || !!total) && <ul className="pins beside" style={{ '--w': `${width ?? 800}px` } as React.CSSProperties}>
    {total && <HeadTotal id={project!} text={total} label={data.label} width={width ?? 800} up={up} />}
    {data.pins?.map((p) => <li key={p.id} className={`pin n-${p.kind}`} title={`${name(p.kind)}: ${shownText(p)}`}><PinIcon kind={p.kind} /><span>{shownText(p)}</span></li>)}
  </ul>
}
