// Writing down what a component is built with: click what is offered, or type it.
import { useEffect, useRef, useState } from 'react'
import { Icon } from './menu'
import { useBoard, type BNode } from './store'
import { offers, readTech, sameTech, spotOf, techKinds, techText, TECH, TECHS, VERSION, type Tech, type TechKind } from './tech'
import './tech.css'

const nameOf = (k: TechKind) => techKinds.find((x) => x.id === k)!.name
export function BuiltWith({ n }: { n: BNode }) {
  const [q, setQ] = useState(''), [i, setI] = useState(0), nodes = useBoard((s) => s.nodes), S = useBoard.getState(), has = n.data.tech ?? []
  const set = (list: Tech[]) => S.patch(n.id, { tech: readTech(list) })
  const used = nodes.flatMap((m) => (m.id === n.id ? [] : (m.data.tech ?? []).map((tech) => ({ tech, on: m.data.kind }))))
  const list = has.length < TECHS ? offers(q, n.data.kind, has, used) : [], typed = !!q.trim(), at = Math.min(i, list.length - 1), known = list.filter((o) => !o.fresh), fresh = list.filter((o) => o.fresh)
  const add = (t?: Tech) => { if (!t) return; set([...has, { kind: t.kind, name: t.name, version: t.version }]); setQ(''); setI(0); document.getElementById('d-tech')?.focus() }
  // The panel scrolls, so what is offered while typing must not stay below its edge.
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => { if (typed) box.current?.scrollIntoView({ block: 'nearest' }) }, [q, typed])
  const pick = (o: (typeof list)[number]) => { const k = list.indexOf(o); return <button key={spotOf(o)} id={`tech-${k}`} role="option" aria-selected={typed && k === at} tabIndex={-1} data-tech={o.name} title={o.fresh ? undefined : nameOf(o.kind)} onClick={() => add(o)}>{o.fresh ? nameOf(o.kind) : <>{techText(o)}{typed && <small>{nameOf(o.kind)}</small>}</>}</button> }
  return (
    <fieldset className="builtwith"><legend>Built with</legend>
      {has.length > 0 && <ul>{has.map((t, k) => {
        const others = used.filter((u) => sameTech(u.tech, t)).length, change = (d: Partial<Tech>) => set(has.map((x, j) => (j === k ? { ...x, ...d } : x)))
        return <li key={spotOf(t)}>
          <b>{t.name}</b>
          <input key={`${n.id} ${t.version ?? ''}`} aria-label={`Version of ${t.name}`} placeholder="Version" maxLength={VERSION} defaultValue={t.version ?? ''} onBlur={(e) => { if (e.target.value.trim() !== (t.version ?? '')) change({ version: e.target.value }) }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} />
          <button className="icon" data-do="tech-remove" aria-label={`Remove ${t.name}`} title="Remove" onClick={() => set(has.filter((x) => x !== t))}><Icon id="close" /></button>
          <span><select aria-label={`What ${t.name} is`} value={t.kind} onChange={(e) => change({ kind: e.target.value as TechKind })}>{techKinds.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
            {others > 0 && <button data-do="tech-spot" title={`Highlight everything that uses ${t.name}`} onClick={() => S.setSpot(spotOf(t))}>Also in {others} other{others > 1 && 's'}</button>}</span>
        </li>
      })}</ul>}
      {has.length < TECHS && <>
        <input id="d-tech" role="combobox" aria-expanded={list.length > 0} aria-controls="tech-offers" aria-activedescendant={typed && list.length ? `tech-${at}` : undefined} aria-label="Add what it is built with" autoComplete="off" spellCheck={false} maxLength={TECH + VERSION}
          placeholder={has.length ? 'Add another' : 'Such as Python 3.12'} value={q} onFocus={() => box.current?.scrollIntoView({ block: 'nearest' })} onChange={(e) => { setQ(e.target.value); setI(0) }}
          onKeyDown={(e) => {
            const by = { ArrowDown: 1, ArrowUp: -1 }[e.key]
            if (by && list.length) { e.preventDefault(); setI((at + by + list.length) % list.length) }
            if (e.key === 'Enter' && typed) { e.preventDefault(); add(list[at]) }
            if (e.key === 'Escape' && q) { e.stopPropagation(); setQ('') }
          }} />
        {list.length > 0 && <div ref={box} id="tech-offers" className="offers" role="listbox" aria-label="Suggestions">
          {known.map(pick)}{fresh.length > 0 && <><p>Add “{techText(fresh[0])}” as a</p>{fresh.map(pick)}</>}
        </div>}
      </>}
    </fieldset>
  )
}
