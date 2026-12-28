// Looks for a newer version on GitHub and installs it. Only what is on the main branch counts.
// It asks git, so it uses the sign-in this computer already has. Nothing about the person or their boards is sent.
import path from 'node:path'
import { existsSync, promises as fs } from 'node:fs'
import { exec, execFile } from 'node:child_process'
import { Problem } from './files.mjs'

const root = path.resolve(import.meta.dirname, '..')
const env = { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' }
delete env.NODE_ENV
const git = (...args) => new Promise((ok, no) => execFile('git', args, { cwd: root, env, timeout: 45_000, windowsHide: true, maxBuffer: 5e6 }, (e, out) => (e ? no(e) : ok(out.trim()))))
const npm = (what) => new Promise((ok, no) => exec(`npm ${what}`, { cwd: root, env, timeout: 600_000, windowsHide: true, maxBuffer: 20e6 }, (e, out, err) => (e ? no(new Error(`${out}\n${err}`)) : ok())))
const versionIn = (text) => { try { return JSON.parse(text).version } catch { return undefined } }
/** The lock file without our own version number, to know whether other packages changed. */
const packages = (text) => { const l = JSON.parse(text); delete l.version; delete l.packages?.['']?.version; return JSON.stringify(l) }

let last, at = 0, busy
/**
 * state: off (switched off), none (not installed with git), test (not on main), current, ready, or failed
 */
export async function check(force) {
  if (busy) return { ...last, busy: true }
  if (last && !force && Date.now() - at < 10 * 60_000) return last
  last = await look().catch((e) => { console.error(e.message); return { state: 'failed', problem: 'GitHub could not be reached. Check your connection, or that this computer is signed in to GitHub.' } })
  last.version = versionIn(await fs.readFile(path.join(root, 'package.json'), 'utf8'))
  at = Date.now()
  return last
}
async function look() {
  if (process.env.ARCHBOARD_UPDATES === 'off') return { state: 'off' }
  if (!existsSync(path.join(root, '.git'))) return { state: 'none' }
  const branch = await git('rev-parse', '--abbrev-ref', 'HEAD')
  if (branch !== 'main') return { state: 'test', branch }
  await git('fetch', '--quiet', 'origin', 'main')
  const changes = (await git('log', '--format=%s', 'HEAD..origin/main')).split('\n').filter(Boolean)
  if (!changes.length) return { state: 'current' }
  return { state: 'ready', changes: changes.slice(0, 30), next: versionIn(await git('show', 'origin/main:package.json')) }
}

/** Installs what is on main. If anything goes wrong, puts the old version back. */
export function install() {
  busy ??= work().finally(() => { busy = undefined; at = 0 })
  return busy
}
async function work() {
  const now = await look().catch(() => { throw new Problem(502, 'GitHub could not be reached. Nothing was changed.') })
  if (now.state !== 'ready') throw new Problem(409, 'There is nothing to update.')
  if (await git('status', '--porcelain', '--untracked-files=no')) throw new Problem(409, 'The app’s own files were changed on this computer, so I did not overwrite them. Nothing was changed.')
  if (await git('rev-list', '--count', 'origin/main..HEAD') !== '0') throw new Problem(409, 'This copy has changes that are not on GitHub. Nothing was changed.')
  const old = await git('rev-parse', 'HEAD')
  const other = packages(await git('show', 'HEAD:package-lock.json')) !== packages(await git('show', 'origin/main:package-lock.json'))
  // npm ci also builds the app.
  const build = () => npm(other ? 'ci' : 'run build')
  try {
    await git('merge', '--ff-only', '--quiet', 'origin/main')
    await build()
  } catch (e) {
    console.error(e.message)
    try { await git('reset', '--keep', old); await build() } catch (again) { console.error(again.message); throw new Problem(500, 'The update failed, and the old version could not be put back. Run “npm ci” in the app’s folder. Your boards are safe.') }
    throw new Problem(500, 'The update could not be installed, so the version you had is back. Your boards were not touched.')
  }
}
