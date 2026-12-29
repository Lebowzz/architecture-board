import { create } from 'zustand'
import { example } from './example'
import { asked, here } from './panes'
import { practising } from './practice/boundary'
import { boardText, full, parseBoard, projectOf, sameFull, useBoard, type BNode, type Board, type Full } from './store'
import type { PutBack } from './putback'

export type FileRow = { name: string; modified: string }
export type Version = { id: string; time: string; label: string; kind: 'auto' | 'named' | 'safety'; by: string; parts: number }
export const windowId = Math.random().toString(36).slice(2, 10)

/** Filled in by live.ts, which keeps windows with the same board the same. */
export const hooks = {
  shown: (_: Full) => {}, changed: (_s: ReturnType<typeof useBoard.getState>, _p: ReturnType<typeof useBoard.getState>) => {}, saved: (_base: number, _rev: number, _b: Full) => {},
  /** Changes the board without treating it as an edit of this window. */
  quietly: (f: () => void) => { const was = quiet; quiet = true; try { f() } finally { quiet = was } },
  /** Something here is not on disk yet. */
  busy: () => dirty || !!running,
  toBoard: (x: number, y: number) => ({ x, y }), dropping: false,
}

class ApiError extends Error { constructor(message: string, public status: number, public latest?: any) { super(message) } }
export async function api<T = any>(method: string, path: string, body?: unknown, keepalive = false): Promise<T> {
  let r: Response
  try {
    r = await fetch('/api/' + path, { method, keepalive, headers: { 'x-window': windowId, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined })
  } catch { throw new ApiError('The local server is not running. Start Architecture board again; this window will then save.', 0) }
  const data = await r.json().catch(() => ({}))
  if (!r.ok) throw new ApiError(data.error ?? 'Something went wrong.', r.status, data.latest)
  return data
}
const f = (name: string, rest = '') => `files/${encodeURIComponent(name)}${rest}`
/** Always with decisions and uses, also when there are none, so the server knows this app has them. */
const plain = (b: Board & Partial<Full>) => { const { nodes, edges, decisions = [], uses = {} } = JSON.parse(boardText(full(b))); return { nodes, edges, decisions, uses } }

type Disk = {
  name?: string; rev: number; files: FileRow[]; folder: string; versions: Version[]; state: 'saved' | 'saving' | 'failed'; problem?: string
  /** This computer had no board yet, so the example was made */
  fresh?: boolean
  /** An older version being looked at. Nothing is saved while it is open. */
  looking?: Version
  start(): Promise<void>
  refresh(): Promise<void>
  open(name: string): Promise<void>
  make(name: string, board: Board & Partial<Full>): Promise<void>
  rename(to: string): Promise<void>
  /** Another window gave this board another name. */
  renamed(to: string): void
  remove(name: string): Promise<void>
  flush(): Promise<void>
  loadVersions(): Promise<void>
  keep(label: string, by?: string): Promise<string>
  /** The board as it was in a version. */
  boardOf(id: string): Promise<Full>
  /** Keeps a state from before a change as a version. */
  snapshot(label: string, board: Full): Promise<void>
  putBack(project: string, old: Board, o: PutBack): Promise<void>
  look(v?: Version): Promise<void>
  restore(id: string, by?: string): Promise<string>
}
let dirty = false, timer: ReturnType<typeof setTimeout> | undefined, running: Promise<void> | undefined, quiet = false
const last = { get: () => { try { return localStorage.getItem('last-board') } catch { return null } }, set: (n: string) => { try { localStorage.setItem('last-board', n) } catch { /* fine */ } } }

/** The projects that are hidden on a board, on this computer. */
export const hiddenOn = {
  get: (name: string): string[] => { try { const v = JSON.parse(localStorage.getItem(`hidden ${name}`) ?? '[]'); return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [] } catch { return [] } },
  set: (name: string, ids: string[]) => { try { if (ids.length) localStorage.setItem(`hidden ${name}`, JSON.stringify(ids)); else localStorage.removeItem(`hidden ${name}`) } catch { /* fine */ } },
}
/** Puts a board on screen without treating it as an edit. */
function show(b: Full) { quiet = true; useBoard.getState().show(b); useBoard.setState({ readOnly: false }); quiet = false; dirty = false; hooks.shown(full(useBoard.getState())) }

export const useDisk = create<Disk>((set, get) => ({
  rev: 0, files: [], folder: '', versions: [], state: 'saved',
  start: async () => {
    await get().refresh()
    const { files } = get(), own = asked()[0], want = own ?? last.get()
    const pick = files.find((x) => x.name.toLowerCase() === want?.toLowerCase()) ?? files[0]
    if (own && pick && pick.name.toLowerCase() !== own.toLowerCase()) useBoard.getState().say(`There is no board called “${own}” any more, so this is another one.`)
    if (pick) {
      // One that a newer version saved cannot be opened here, but the others can.
      const rest = [pick, ...files.filter((x) => x !== pick)]
      for (const [i, x] of rest.entries()) try { await get().open(x.name); if (i) useBoard.getState().say(`“${pick.name}” was saved by a newer version of the app, so this is another board. Update the app to open it.`); return } catch (e) { if ((e as ApiError).status !== 422 || i === rest.length - 1) throw e }
    }
    else { await get().make('Example', example()); set({ fresh: true }) }
  },
  refresh: async () => { const { files, folder } = await api('GET', 'files'); set({ files, folder }) },
  open: async (name) => {
    await get().flush()
    // Another board has other projects.
    if (get().name && get().name !== name) useBoard.getState().setOnly()
    if (get().name !== name) { useBoard.getState().setHidden(hiddenOn.get(name)); useBoard.getState().setPeek([]) }
    const file = await api('GET', f(name))
    show(parseBoard(JSON.stringify(file.board)))
    set({ name: file.name, rev: file.rev, looking: undefined, state: 'saved', problem: undefined })
    last.set(file.name); here(file.name)
    await get().loadVersions()
  },
  make: async (name, board) => { await get().flush(); const file = await api('POST', 'files', { name, board: plain(board) }); await get().refresh(); await get().open(file.name) },
  rename: async (to) => {
    await get().flush()
    const r = await api('PATCH', f(get().name!), { name: to })
    set({ name: r.name }); last.set(r.name); here(r.name)
    await get().refresh()
  },
  renamed: (to) => { set({ name: to }); here(to) },
  remove: async (name) => {
    if (name === get().name) await get().flush()
    await api('DELETE', f(name)); await get().refresh()
    if (name === get().name) { set({ name: undefined }); history.replaceState(null, '', '/'); await get().start() }
  },
  flush: async () => {
    clearTimeout(timer)
    while (running) await running
    const { name, rev, looking } = get()
    if (!dirty || !name || looking) return
    dirty = false
    set({ state: 'saving' })
    let again = false
    running = (async () => {
      try {
        const b = full(useBoard.getState()), r = await api('PUT', f(name), { rev, board: plain(b), by: useBoard.getState().by })
        set({ rev: r.rev, state: dirty ? 'saving' : 'saved', problem: undefined })
        hooks.saved(rev, r.rev, b)
      } catch (e) {
        const err = e as ApiError
        // Two windows saved at the same moment. When this one already has what the other saved, it only has to save again.
        if (err.status === 409 && err.latest) for (let i = 0; i < 20 && get().rev < err.latest.rev; i++) await new Promise((r) => setTimeout(r, 25))
        if (err.status === 409 && err.latest && get().name === name && get().rev >= err.latest.rev) { dirty = true; again = true }
        else if (err.status === 409 && err.latest) {
          show(parseBoard(JSON.stringify(err.latest.board)))
          set({ rev: err.latest.rev, state: 'saved' })
          useBoard.getState().say('This board was changed in another window, so I loaded that. Your changes are in the version list.')
          void get().loadVersions()
        } else { dirty = true; set({ state: 'failed', problem: err.message }); clearTimeout(timer); timer = setTimeout(() => void get().flush().catch(() => {}), 3000); throw err }
      } finally { running = undefined }
    })()
    await running
    if (again) await get().flush()
  },
  loadVersions: async () => { const n = get().name; if (n) { const r = await api('GET', f(n, '/versions')); if (get().name === n) set({ versions: r.versions }) } },
  keep: async (label, by = 'You') => { await get().flush(); const r = await api('POST', f(get().name!, '/versions'), { label, by }); await get().loadVersions(); return r.id },
  boardOf: async (id) => parseBoard(JSON.stringify((await api('GET', f(get().name!, `/versions/${id}`))).board)),
  snapshot: async (label, board) => { noted = board.nodes; await api('POST', f(get().name!, '/versions'), { label, by: useBoard.getState().by, board: plain(board) }) },
  putBack: async (project, old, o) => {
    const b = full(useBoard.getState())
    await get().snapshot(`Before putting back ${b.nodes.find((n) => n.id === project)!.data.label}`, b)
    useBoard.getState().putBack(project, old, o)
    await get().loadVersions()
  },
  look: async (v) => {
    if (!v) { const n = get().name; if (n) { set({ looking: undefined }); await get().open(n) } return }
    if (!get().looking) await get().flush()
    const old = await api('GET', f(get().name!, `/versions/${v.id}`))
    set({ looking: v })
    show(parseBoard(JSON.stringify(old.board)))
    useBoard.setState({ readOnly: true })
  },
  restore: async (id, by = 'You') => {
    if (!get().looking) await get().flush()
    const r = await api('POST', f(get().name!, `/versions/${id}/restore`), { by })
    show(parseBoard(JSON.stringify(r.board)))
    set({ rev: r.rev, looking: undefined, state: 'saved' })
    await get().loadVersions()
    return r.restored
  },
}))

/** The state that was kept last, so it is not kept twice. */
let noted: BNode[] | undefined
function leftHome(old: BNode[], now: BNode[]) {
  if (old.every((n, i) => n.id === now[i]?.id && n.parentId === now[i].parentId)) return []
  const was = new Map(old.map((n) => [n.id, n]))
  return now.filter((n) => n.type === 'part' && was.has(n.id) && projectOf(old, n.id) && projectOf(old, n.id)!.id !== projectOf(now, n.id)?.id)
}
useBoard.subscribe((s, p) => {
  if (!quiet && !useDisk.getState().looking && (!sameFull(s, p) || s.past !== p.past || s.future !== p.future)) hooks.changed(s, p)
  if (quiet || sameFull(s, p) || useDisk.getState().looking) return
  // Selecting or measuring something is not an edit.
  const same = s.decisions === p.decisions && s.uses === p.uses && s.nodes.length === p.nodes.length && s.edges.length === p.edges.length
    && s.nodes.every((n, i) => { const o = p.nodes[i]; return n === o || (n.id === o.id && n.data === o.data && n.position === o.position && n.width === o.width && n.height === o.height && n.parentId === o.parentId) })
    && s.edges.every((e, i) => { const o = p.edges[i]; return e === o || (e.id === o.id && e.data === o.data && e.source === o.source) })
  if (same) return
  dirty = true
  // Just before something leaves its project, the board is kept, so the project can be put back later.
  const before = s.past.at(-1), left = s.past === p.past && before && before.nodes !== noted ? leftHome(before.nodes, s.nodes) : []
  if (left.length) {
    const to = projectOf(s.nodes, left[0].id)?.data.label ?? 'the open board'
    void useDisk.getState().snapshot(`Before moving ${left.length > 1 ? `${left.length} components` : left[0].data.label} to ${to}`.slice(0, 120), before!).catch(() => {})
  }
  if (useDisk.getState().state !== 'failed') useDisk.setState({ state: 'saving' })
  clearTimeout(timer)
  timer = setTimeout(() => void useDisk.getState().flush().then(() => useDisk.getState().loadVersions()).catch(() => {}), 700)
})
addEventListener('pagehide', () => void useDisk.getState().flush().catch(() => {}))
addEventListener('beforeunload', (e) => { if (dirty && !practising) { void useDisk.getState().flush().catch(() => {}); e.preventDefault() } })
