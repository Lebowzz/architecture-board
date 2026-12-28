// Which boards a window shows: one, or several live ones side by side. The address says which, so a window keeps its own board.
import { useEffect, useState } from 'react'
import { practising } from './practice/boundary'

const query = (names: string[]) => '/?' + new URLSearchParams(names.map((n) => ['file', n]))
export const asked = (w: Window = window) => [...new Set(new URLSearchParams(w.location.search).getAll('file'))].slice(0, 4)
/** This is one of the boards in a window that shows several. */
export const framed = window.parent !== window && !practising
const titled = (names: string[]) => { const n = names.join(' + '); return n && n !== 'Architecture board' ? `${n} – Architecture board` : 'Architecture board' }

/** The boards in this window, whichever of them this is. */
export const together = () => (framed ? asked(window.parent) : asked())
/** Remembers in the address which board is on screen here. */
export function here(name: string) {
  if (practising) return
  history.replaceState(null, '', query([name]))
  document.title = titled([name])
  if (!framed) return
  const all = asked(window.parent), i = Number(window.name.replace('pane-', ''))
  if (all[i] === undefined) return
  all[i] = name
  window.parent.history.replaceState(null, '', query(all)); window.parent.document.title = titled(all)
}
export const go = (names: string[]) => { if (practising) throw new Error('Side by side is not part of practice. It works like this in the real app.'); window.parent.location.href = query(names) }
export const tab = (names: string[]) => window.open(query(names))

export function Beside() {
  const [names] = useState(() => asked())
  useEffect(() => { document.title = titled(names) }, [names])
  return <div className="panes">{names.map((n, i) => <iframe key={n} name={`pane-${i}`} title={n} src={query([n])} allow="clipboard-read; clipboard-write" />)}</div>
}
