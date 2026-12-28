import { useEffect, useRef, useState } from 'react'
import { AreaIcon, Shape, kindOf } from './kinds'
import { libraries } from './libraries'
import { useBoard } from './store'

/** Choose a library, and see what runs where before adding it. */
export function LibraryPicker({ done, added }: { done(): void; added(): void }) {
  const [id, setId] = useState(libraries[0].id), ref = useRef<HTMLDialogElement>(null), l = libraries.find((x) => x.id === id)!
  useEffect(() => { ref.current!.showModal() }, [])
  return (
    <dialog ref={ref} className="libraries" onClose={done}>
      <h2>Start from a library</h2>
      <div className="pick">
        <ul>{libraries.map((x) => <li key={x.id}><button data-library={x.id} aria-pressed={x.id === id} onClick={() => setId(x.id)}><b>{x.name}</b><small>{x.what}</small></button></li>)}</ul>
        <div className="runs" key={id} tabIndex={0} aria-label={`What runs where in ${l.name}`}>
          {l.plan.bands.map((b) => <section key={b.id}><h3><AreaIcon id={b.kind} />{b.label}</h3>
            <ul>{b.rows.flat().map((c) => c && <li key={c[0]}><Shape kind={kindOf(c[1])} /><span><b>{c[2]}</b><small>{kindOf(c[1]).name}{c[3] ? `. ${c[3]}` : ''}</small></span></li>)}</ul></section>)}
        </div>
      </div>
      <div className="row"><button onClick={() => ref.current!.close()}>Cancel</button><button className="solid" data-do="add-library" onClick={() => { useBoard.getState().addLibrary(id); ref.current!.close(); added() }}>Add {l.name}</button></div>
    </dialog>
  )
}
