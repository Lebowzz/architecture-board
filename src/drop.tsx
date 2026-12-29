// A small panel that opens under a button, for settings that need not be on screen all the time.
import { useEffect, useRef, type ReactNode } from 'react'

/** Closes what is open under a button. Says whether there was anything. */
export function closeDrops() {
  const open = [...document.querySelectorAll<HTMLDetailsElement>('.drop[open], .menu[open]')]
  for (const d of open) { const back = d.contains(document.activeElement); d.open = false; if (back) d.querySelector('summary')!.focus() }
  return open.length > 0
}

/** Choosing something in it closes it, as in a menu. The button then says what was chosen. */
export function Drop({ id, label, title, on, children }: { id: string; label: ReactNode; title: string; on?: boolean; children: ReactNode }) {
  const box = useRef<HTMLDetailsElement>(null)
  useEffect(() => { const f = (e: PointerEvent) => { if (box.current && !box.current.contains(e.target as Node)) box.current.open = false }; addEventListener('pointerdown', f, true); return () => removeEventListener('pointerdown', f, true) }, [])
  return (
    <details className="drop" ref={box}>
      <summary data-do={id} className={on ? 'on' : ''} title={title}>{label}</summary>
      <div className="dropped-down" onClick={(e) => { if ((e.target as Element).closest('button')) { box.current!.open = false; box.current!.querySelector('summary')!.focus({ preventScroll: true }) } }}>{children}</div>
    </details>
  )
}
