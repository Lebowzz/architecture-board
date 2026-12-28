// The list of guided tours, and the offer to a new person. Starting one opens practice over the app.
import { useEffect, useRef, useState } from 'react'
import { create } from 'zustand'
import { useCursor } from '../control'
import { useDisk } from '../disk'
import { framed } from '../panes'
import { memory, openPractice, practising } from './boundary'
import { tours } from './tours'
import './practice.css'

const useList = create<{ shows?: 'list' | 'offer' }>(() => ({}))
export const showTours = () => useList.setState({ shows: 'list' })

export function Tours() {
  const shows = useList((s) => s.shows), fresh = useDisk((s) => s.fresh), name = useDisk((s) => s.name), claude = useCursor((s) => s.on), quiet = useRef(false)
  // Offered once, to someone who had no board yet. Never while Claude is at work: then it waits for the next start.
  useEffect(() => {
    if (practising || framed || !name) return
    if (claude) { quiet.current = true; if (shows === 'offer') useList.setState({ shows: undefined }) }
    if (fresh && !memory.get().offer) memory.set({ offer: 'due' })
    if (memory.get().offer === 'due' && !quiet.current) useList.setState({ shows: 'offer' })
  }, [fresh, name, claude])
  return shows ? <List offer={shows === 'offer'} /> : null
}

function List({ offer }: { offer: boolean }) {
  const ref = useRef<HTMLDialogElement>(null), [seen] = useState(memory.get), [explain, setExplain] = useState(seen.explain !== false)
  useEffect(() => { ref.current!.showModal() }, [])
  const card = (t: (typeof tours)[number]) => (
    <button key={t.id} data-start={t.id} autoFocus={t.id === 'basics'} onClick={() => { ref.current!.close(); openPractice(t.id) }}>
      <b>{t.title}</b><span className="what">{t.what}</span><span className="much">{t.steps.length} steps{seen.done?.includes(t.id) && <em>Done</em>}</span>
    </button>
  )
  const groups = [...new Set(tours.map((t) => t.group))].slice(1)
  return (
    <dialog ref={ref} className="tourlist" onClose={() => { memory.set({ offer: 'done' }); useList.setState({ shows: undefined }) }}>
      <h2>{offer ? 'New here? Learn by doing' : 'Guided tours'}</h2>
      <p>Do real tasks on the real screens, with a made-up board. Your own boards are not touched.</p>
      <div className="start-here">{card(tours[0])}</div>
      <div className="groups">{groups.map((g) => <section key={g}><h3>{g}</h3>{tours.filter((t) => t.group === g).map(card)}</section>)}</div>
      <div className="foot">
        <div className="tick"><input id="explain-pages" type="checkbox" checked={explain} onChange={(e) => { setExplain(e.target.checked); memory.set({ explain: e.target.checked }) }} /><label htmlFor="explain-pages">Explain each page in one line before its task</label></div>
        <button data-do="not-now" onClick={() => ref.current!.close()}>{offer ? 'Not now' : 'Close'}</button>
      </div>
      {offer && <p className="later">You can find these again with the question mark at the top right.</p>}
    </dialog>
  )
}
