// Practice runs in a page of its own, laid over the app in a frame. The real app stays loaded underneath and is not
// touched, so leaving practice is only taking the frame away. In that page nothing can reach the real boards: this file
// answers every request from memory, keeps settings in memory, and closes the line Claude uses.
// It must be the first import in main.tsx and import nothing itself, because the stores read their settings as they load.

const FRAME = 'practice '
/** This page is the practice one. The name of the frame says so, which stays true when the frame loads again. */
export const practising = window.parent !== window && window.name.startsWith(FRAME)
export const practiceTour = practising ? window.name.slice(FRAME.length) : ''
/** The page that holds the practice frame: the app's own, or the one around several boards side by side. */
const outer = window.parent
const frame = () => outer.document.querySelector<HTMLIFrameElement>(`iframe[name^="${FRAME}"]`)

// ---- What the tours remember on this computer. Their own key, and the only thing practice ever writes.
const disk = (() => { try { return window.localStorage } catch { return undefined } })()
type Memory = { /** The first-run offer: due, or answered */ offer?: 'due' | 'done'; /** Explain each page before its task */ explain?: boolean; done?: string[] }
export const memory = {
  get: (): Memory => { try { const m = JSON.parse(disk?.getItem('tours') ?? '{}'); return m && typeof m === 'object' ? m : {} } catch { return {} } },
  set: (m: Memory) => { try { disk?.setItem('tours', JSON.stringify({ ...memory.get(), ...m })) } catch { /* fine */ } },
}

/** Starts a tour, or another one in place of the one that is open. */
export function openPractice(tour: string) {
  const d = outer.document, old = frame(), f = d.createElement('iframe')
  f.name = FRAME + tour; f.title = 'Practice'; f.className = 'practice-frame'; f.src = '/?practice'; f.allow = 'clipboard-read; clipboard-write'
  d.body.append(f)
  // Last, because this may be the page the old frame holds.
  old?.remove()
}
export function leavePractice() { outer.focus(); frame()?.remove() }

export const NOT_HERE = 'Files are not part of practice.'
if (practising) {
  const kept = new Map<string, string>()
  const inMemory: Storage = {
    get length() { return kept.size }, key: (i) => [...kept.keys()][i] ?? null, clear: () => kept.clear(),
    getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, String(v)), removeItem: (k) => void kept.delete(k),
  }
  const swap = (name: string, value: unknown) => Object.defineProperty(window, name, { value, configurable: true })
  swap('localStorage', inMemory)
  const web = window.fetch.bind(window)
  swap('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input), location.href)
    if (!['http:', 'https:'].includes(url.protocol) || !url.pathname.startsWith('/api')) return web(input, init)
    const { answer } = await import('./server')
    return answer(init?.method ?? 'GET', url.pathname, init?.body ? JSON.parse(String(init.body)) : undefined)
  })
  swap('WebSocket', class { constructor() { throw new Error('Practice does not talk to the server.') } })
  swap('open', () => null)
  // Pressing the guide must not close the menu it is explaining.
  window.addEventListener('pointerdown', (e) => { if ((e.target as Element).closest?.('.coach')) e.stopImmediatePropagation() }, true)
  // Nor are keys pressed on the guide meant for the board. Esc is the same as Got it.
  window.addEventListener('keydown', (e) => {
    if (!['Escape', 'Delete', 'Backspace'].includes(e.key) || !(e.target instanceof Element && e.target.closest('.coach'))) return
    e.preventDefault(); e.stopImmediatePropagation()
    if (e.key === 'Escape') document.querySelector<HTMLElement>('[data-guide="got-it"]')?.click()
  }, true)
} else {
  // The app underneath hears no keys while practice covers it, except on the button that stops Claude.
  const covered = (e: Event) => !!frame() && !(e.target instanceof Element && e.target.closest('.working'))
  for (const t of ['keydown', 'keyup', 'copy', 'cut', 'paste'] as const) window.addEventListener(t, (e) => {
    if (!covered(e)) return
    e.stopImmediatePropagation()
    if (e instanceof KeyboardEvent && ['Enter', ' ', 'Tab'].includes(e.key)) e.preventDefault()
  }, true)
  window.addEventListener('focusin', (e) => { if (covered(e)) frame()!.focus() })
}
