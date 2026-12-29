// What the mouse and the keys can do, in one place. Opened with the question mark key, or from the menus.
import { useEffect, useRef } from 'react'
import { create } from 'zustand'

const useKeys = create<{ on: boolean }>(() => ({ on: false }))
export const showKeys = () => useKeys.setState({ on: true })

const groups: { name: string; rows: [string, string][] }[] = [
  { name: 'With the mouse', rows: [
    ['Right-click', 'See what you can do with a component, connection or project'],
    ['Drag from a blue dot', 'Connect a component to another one'],
    ['Drag to another project', 'Copy or move it there. Hold Alt to do the other one'],
    ['Shift + click', 'Select several, one by one'],
    ['Shift + drag', 'Select everything in a frame'],
    ['Drag the empty board', 'Move around'],
    ['Scroll', 'Zoom in and out'],
  ] },
  { name: 'With the keys', rows: [
    ['Ctrl + F', 'Find something on the board'],
    ['Ctrl + Z, Ctrl + Y', 'Undo and redo'],
    ['Ctrl + C, X, V', 'Copy, cut and paste, also to another board'],
    ['Ctrl + D', 'Duplicate'],
    ['Ctrl + A', 'Select all components'],
    ['Ctrl + S', 'Save a version'],
    ['Delete', 'Remove what is selected'],
    ['Arrow keys', 'In Boxes: move what is selected. With Shift: further'],
    ['Esc', 'Close, or select nothing'],
    ['?', 'Show this list'],
  ] },
]

export function Keys() {
  const on = useKeys((s) => s.on), ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { if (on) ref.current!.showModal() }, [on])
  if (!on) return null
  return (
    <dialog ref={ref} className="keys" aria-labelledby="keys-title" onClose={() => useKeys.setState({ on: false })}>
      <h2 id="keys-title">Keys and mouse</h2>
      <div className="keygroups">{groups.map((g) => <section key={g.name}><h3>{g.name}</h3><dl>{g.rows.map(([k, what]) => <div key={k}><dt>{k}</dt><dd>{what}</dd></div>)}</dl></section>)}</div>
      <div className="row"><button className="solid" onClick={() => ref.current!.close()}>Close</button></div>
    </dialog>
  )
}
