// Tells the person when a newer version is on GitHub, and installs it when they say so.
import { useEffect, useRef } from 'react'
import { create } from 'zustand'
import { api, useDisk } from './disk'
import { useBoard } from './store'

type Info = { state: 'off' | 'none' | 'test' | 'current' | 'ready' | 'failed'; version?: string; next?: string; branch?: string; changes?: string[]; problem?: string }
export const useUpdates = create<{ info?: Info; asking: boolean; working: boolean; problem?: string }>(() => ({ asking: false, working: false }))

export async function look(force = false) {
  const info = await api<Info>('GET', `update${force ? '/now' : ''}`)
  useUpdates.setState({ info })
  if (force) {
    if (info.state === 'ready') useUpdates.setState({ asking: true, problem: undefined })
    else useBoard.getState().say({ current: 'You have the newest version.', failed: info.problem ?? 'GitHub could not be reached.', test: `This is a test version, from the branch ${info.branch}. It does not update itself.`, off: 'Updates are switched off.', none: 'This copy was not installed with git, so it cannot update itself.' }[info.state])
  }
}
async function install() {
  useUpdates.setState({ working: true, problem: undefined })
  try {
    await useDisk.getState().flush()
    // The server starts again after this, and every window then loads the new version by itself.
    await api('POST', 'update', {})
  } catch (e) { useUpdates.setState({ working: false, problem: (e as Error).message }) }
}

let build: string | undefined
/** The server says which build it serves. When that changes, this window is out of date, so it saves and loads again. */
export async function meet(now: string) {
  build ??= now
  if (build === now) return
  try { await useDisk.getState().flush() } catch { setTimeout(() => void meet(now), 3000); return }
  location.reload()
}

export function UpdateButton() {
  const info = useUpdates((s) => s.info)
  useEffect(() => { const f = () => void look().catch(() => {}); f(); const id = setInterval(f, 6 * 3600_000); return () => clearInterval(id) }, [])
  if (info?.state === 'test') return <span className="testing" title="Boards here are separate from your real ones.">Test version: {info.branch}</span>
  if (info?.state !== 'ready') return null
  return <button className="update" data-do="update" onClick={() => useUpdates.setState({ asking: true, problem: undefined })}>Update ready</button>
}
export function UpdateDialog() {
  const { info, asking, working, problem } = useUpdates(), ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { if (asking) ref.current?.showModal(); else ref.current?.close() }, [asking])
  if (!asking || !info) return null
  return (
    <dialog ref={ref} className="updating" onCancel={(e) => { if (working) e.preventDefault() }} onClose={() => useUpdates.setState({ asking: false })}>
      <h2>{info.next && info.next !== info.version ? `Update from ${info.version} to ${info.next}` : 'A newer version is ready'}</h2>
      <ul>{info.changes?.map((c, i) => <li key={i}>{c}</li>)}</ul>
      {problem ? <p className="bad" role="alert">{problem}</p> : <p role="status">{working ? 'Updating. The app loads again by itself when it is done.' : 'Your boards are not touched. If the update fails, the version you have now comes back.'}</p>}
      <div className="row"><button disabled={working} onClick={() => ref.current!.close()}>Later</button><button className="solid" disabled={working} onClick={() => void install()}>{working ? 'Updating' : 'Update now'}</button></div>
    </dialog>
  )
}
