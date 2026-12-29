// Boards on disk. Each board is one file; its older versions sit in .versions/<board>/.
import { promises as fs } from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { randomBytes } from 'node:crypto'

export const home = path.resolve(process.env.ARCHBOARD_HOME || path.join(os.homedir(), 'ArchitectureBoard'))
const EXT = '.board.json'
const AUTO_EVERY = Number(process.env.ARCHBOARD_AUTO_MS) || 5 * 60_000
const AUTO_KEEP = 100

export class Problem extends Error { constructor(status, message, extra) { super(message); this.status = status; this.extra = extra } }

export function cleanName(name) {
  const n = typeof name === 'string' ? name.trim() : ''
  if (!/^[\p{L}\p{N}][\p{L}\p{N}\p{M} ._()&+-]{0,79}$/u.test(n) || /[. ]$/.test(n) || /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(n))
    throw new Problem(400, 'Use a name with letters, numbers, spaces, dots or dashes, up to 80 characters.')
  return n
}
const boardPath = (name) => path.join(home, cleanName(name) + EXT)
const versionDir = (name) => path.join(home, '.versions', cleanName(name))
/** The newest kind of file this app can read. Raise it, here and in src/store.ts, when an older app would lose something. */
const FORMAT = 2
/** What is saved of a board. Files with decisions, uses, costs that are added up or what something is built with keep it under `content`: versions of the app from before those (1.12.2 and older) do not look at `format`, but find no board there and refuse the file, instead of saving it without them. */
function packed({ nodes, edges, decisions, uses }) {
  const extra = { ...(decisions?.length ? { decisions } : {}), ...(uses && Object.keys(uses).length ? { uses } : {}) }
  const newer = nodes.some((n) => n?.data?.tech?.length || Array.isArray(n?.data?.pins) && n.data.pins.some((p) => p?.amount !== undefined || p?.out))
  return newer || Object.keys(extra).length ? { format: 2, content: { nodes, edges, ...extra } } : { format: 1, board: { nodes, edges } }
}
function unpacked(f) {
  if (f.format > FORMAT) throw new Problem(422, 'This board was saved by a newer version of Architecture board. Update the app to open it. Nothing was changed.')
  return checkBoard(f.content ?? f.board ?? f)
}
const checkBoard = (b) => { if (!Array.isArray(b?.nodes) || !Array.isArray(b?.edges)) throw new Problem(400, 'This is not an architecture board.'); return b }

/** Writes beside the file and then swaps it in, so a crash never leaves half a board. */
async function writeSafe(file, data) {
  await fs.mkdir(path.dirname(file), { recursive: true })
  const tmp = `${file}.${randomBytes(4).toString('hex')}.tmp`
  await fs.writeFile(tmp, JSON.stringify(data, null, 1))
  for (let i = 0; ; i++) {
    try { return await fs.rename(tmp, file) } catch (e) {
      // Windows: a virus scanner or backup can hold the file for a moment.
      if (i >= 8 || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) { await fs.rm(tmp, { force: true }); throw e }
      await new Promise((r) => setTimeout(r, 40 * (i + 1)))
    }
  }
}
async function readJson(file) {
  let text
  try { text = await fs.readFile(file, 'utf8') } catch (e) { if (e.code === 'ENOENT') return null; throw e }
  try { return JSON.parse(text) } catch { throw new Problem(422, `${path.basename(file)} is damaged and cannot be read. Its older versions are in the .versions folder.`) }
}
const exists = (f) => fs.access(f).then(() => true, () => false)

// One change at a time per board.
const locks = new Map()
function lock(name, job) {
  const key = name.toLowerCase(), run = (locks.get(key) ?? Promise.resolve()).then(job, job)
  locks.set(key, run.catch(() => {}))
  return run
}

export async function list() {
  await fs.mkdir(home, { recursive: true })
  const files = (await fs.readdir(home)).filter((f) => f.endsWith(EXT))
  const out = await Promise.all(files.map(async (f) => ({ name: f.slice(0, -EXT.length), modified: (await fs.stat(path.join(home, f))).mtime.toISOString() })))
  return out.sort((a, b) => b.modified.localeCompare(a.modified))
}
export async function read(name) {
  const f = await readJson(boardPath(name))
  if (!f) throw new Problem(404, `There is no board called “${name}”.`)
  return { name: cleanName(name), rev: f.rev ?? 0, board: unpacked(f) }
}
const pack = (rev, board) => ({ app: 'architecture-board', rev, ...packed(board) })

export const create = (name, board) => lock(cleanName(name), async () => {
  if ((await list()).some((f) => f.name.toLowerCase() === cleanName(name).toLowerCase())) throw new Problem(409, `There is already a board called “${name}”.`)
  await writeSafe(boardPath(name), pack(1, checkBoard(board)))
  return read(name)
})

export async function versions(name) {
  const dir = versionDir(name)
  if (!(await exists(dir))) return []
  const all = await Promise.all((await fs.readdir(dir)).filter((f) => f.endsWith('.json')).map(async (f) => {
    try { const v = await readJson(path.join(dir, f)); return { id: f.slice(0, -5), time: v.time, label: v.label, kind: v.kind, by: v.by, parts: (v.content ?? v.board).nodes.filter((n) => n.type === 'part').length } } catch { return null }
  }))
  return all.filter(Boolean).sort((a, b) => b.id.localeCompare(a.id))
}
async function keep(name, board, { label, kind, by }) {
  const time = new Date().toISOString(), id = `${time.replace(/[:.]/g, '-')}-${randomBytes(2).toString('hex')}`
  await writeSafe(path.join(versionDir(name), id + '.json'), { time, label, kind, by, ...packed(board) })
  if (kind === 'auto') {
    const old = (await versions(name)).filter((v) => v.kind === 'auto').slice(AUTO_KEEP)
    for (const v of old) await fs.rm(path.join(versionDir(name), v.id + '.json'), { force: true })
  }
  return id
}
export async function version(name, id) {
  if (!/^[\dTZ-]+-[0-9a-f]{4}$/.test(id)) throw new Problem(400, 'That version id is not valid.')
  const v = await readJson(path.join(versionDir(name), id + '.json'))
  if (!v) throw new Problem(404, 'That version no longer exists.')
  const { format, content, ...rest } = v
  return { id, ...rest, board: unpacked(v) }
}
const who = (by) => (by === 'Claude' ? 'Claude' : 'You')

/** Autosave. Every few minutes of work, the state from before the change is kept as a version. */
export const save = (name, rev, board, by) => lock(cleanName(name), async () => {
  checkBoard(board)
  const now = await read(name)
  // From something that does not know about decisions: they stay as they are.
  board = { ...board, decisions: board.decisions ?? now.board.decisions, uses: board.uses ?? now.board.uses }
  if (rev !== now.rev) {
    await keep(name, board, { label: 'Changes from another window', kind: 'safety', by: who(by) })
    throw new Problem(409, 'This board was changed in another window.', now)
  }
  const last = (await versions(name))[0]
  if (now.board.nodes.length && (!last || Date.now() - Date.parse(last.time) > AUTO_EVERY)) await keep(name, now.board, { label: 'Autosave', kind: 'auto', by: who(by) })
  await writeSafe(boardPath(name), pack(rev + 1, board))
  return { rev: rev + 1 }
})
/** With a board, keeps that one instead of what is saved: the state from before a change. Such versions make room for newer ones. */
export const addVersion = (name, label, by, board) => lock(cleanName(name), async () => {
  const text = typeof label === 'string' && label.trim() ? label.trim().slice(0, 120) : 'Saved version'
  const now = (await read(name)).board
  return { id: await keep(name, board === undefined ? now : checkBoard(board), { label: text, kind: board === undefined ? 'named' : 'auto', by: who(by) }) }
})
export const restore = (name, id, by) => lock(cleanName(name), async () => {
  const old = await version(name, id), now = await read(name)
  await keep(name, now.board, { label: 'Before going back', kind: 'safety', by: who(by) })
  await writeSafe(boardPath(name), pack(now.rev + 1, checkBoard(old.board)))
  return { ...(await read(name)), restored: old.label }
})
export const rename = (name, to) => lock(cleanName(name), async () => {
  const same = cleanName(name).toLowerCase() === cleanName(to).toLowerCase()
  if (!same && ((await exists(boardPath(to))) || (await exists(versionDir(to))))) throw new Problem(409, `There is already a board called “${to}”.`)
  await read(name)
  await fs.rename(boardPath(name), boardPath(to))
  if (await exists(versionDir(name))) await fs.rename(versionDir(name), versionDir(to))
  await repair(cleanName(name), cleanName(to))
  return { name: cleanName(to) }
})
/** Nothing is erased: the board and its versions go to the .trash folder. */
export const remove = (name) => lock(cleanName(name), async () => {
  await read(name)
  const dir = path.join(home, '.trash', `${cleanName(name)} ${new Date().toISOString().replace(/[:.]/g, '-')}`)
  await fs.mkdir(dir, { recursive: true })
  await fs.rename(boardPath(name), path.join(dir, cleanName(name) + EXT))
  if (await exists(versionDir(name))) await fs.rename(versionDir(name), path.join(dir, 'versions'))
  await repair(cleanName(name))
  return {}
})
// ---- Which boards the Claude sessions of a folder work with: { "<folder>": ["<board>"] }
const folderFile = path.join(home, '.folders.json')
const lower = (s) => s.toLowerCase(), sameFolder = (a, b) => { const [x, y] = [a, b].map((p) => path.resolve(p)); return process.platform === 'win32' ? lower(x) === lower(y) : x === y }
export async function folders() {
  const all = await readJson(folderFile)
  return Object.entries(all && typeof all === 'object' ? all : {}).filter(([, b]) => Array.isArray(b)).map(([folder, b]) => ({ folder, boards: b.filter((x) => typeof x === 'string') }))
}
/** Every Claude session writes this file from its own program, so they take turns across programs too. */
const foldersLock = (job) => lock('.folders', async () => {
  const dir = path.join(home, '.folders.lock')
  await fs.mkdir(home, { recursive: true })
  for (const from = Date.now(); ;) {
    try { await fs.mkdir(dir); break } catch (e) {
      if (!['EEXIST', 'EPERM', 'EACCES'].includes(e.code) || Date.now() - from > 15_000) throw e
      // Left behind by a program that was stopped halfway.
      const made = await fs.stat(dir).then((s) => s.mtimeMs, () => Date.now())
      if (Date.now() - made > 10_000) await fs.rmdir(dir).catch(() => {})
      await new Promise((r) => setTimeout(r, 15 + Math.random() * 30))
    }
  }
  try { return await job() } finally { await fs.rmdir(dir).catch(() => {}) }
})
/** Without boards, the folder is forgotten. */
export const pair = (folder, boards) => foldersLock(async () => {
  if (typeof folder !== 'string' || !path.isAbsolute(folder) || !Array.isArray(boards)) throw new Problem(400, 'Give a folder and its boards.')
  const names = [...new Set(boards.map(cleanName))], rest = (await folders()).filter((f) => !sameFolder(f.folder, folder))
  await writeFolders(names.length ? [...rest, { folder: path.resolve(folder), boards: names }] : rest)
  return { folder: path.resolve(folder), boards: names }
})
const writeFolders = (list) => writeSafe(folderFile, Object.fromEntries(list.map((f) => [f.folder, f.boards])))
/** Keeps the pairs right when a board gets another name, or goes away. */
const repair = (name, to) => foldersLock(async () => {
  const all = await folders()
  if (!all.some((f) => f.boards.some((b) => lower(b) === lower(name)))) return
  await writeFolders(all.map((f) => ({ ...f, boards: f.boards.flatMap((b) => (lower(b) !== lower(name) ? [b] : to ? [to] : [])) })).filter((f) => f.boards.length))
})
/** The boards of a folder that still exist, as they are called now. */
export async function boardsOf(folder) {
  const names = (await folders()).find((f) => sameFolder(f.folder, folder))?.boards ?? [], all = await list()
  return names.flatMap((n) => all.find((f) => lower(f.name) === lower(n))?.name ?? [])
}
export { writeSafe }
