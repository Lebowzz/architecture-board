// Stands in for the local server while practising. Everything is in memory and gone when practice ends.
import { boards, folder, folders } from './seed'

type Raw = { nodes: any[]; edges: any[] }
type Kept = { id: string; time: string; label: string; kind: 'auto' | 'named' | 'safety'; by: string; board: Raw }
type Row = { name: string; rev: number; modified: string; board: Raw; versions: Kept[] }

class No extends Error { constructor(public status: number, message: string) { super(message) } }
const now = () => new Date().toISOString(), low = (s: string) => s.toLowerCase(), copy = <T>(v: T): T => JSON.parse(JSON.stringify(v))
let count = 0
const version = (board: Raw, label: string, kind: Kept['kind'], by = 'You', time = now()): Kept => ({ id: `${time}-${++count}`, time, label, kind, by, board: copy(board) })
let rows: Row[] = boards().map((b) => ({ name: b.name, rev: 1, modified: b.modified, board: copy(b.board), versions: b.versions.map((v) => version(v.board, v.label, v.kind, 'You', v.time)) }))
let pairs = copy(folders)
/** Hears when there is a board more or less. */
export const heard = new Set<() => void>()
const tell = () => heard.forEach((f) => f())

const row = (name: string) => { const r = rows.find((x) => low(x.name) === low(name)); if (!r) throw new No(404, `There is no board called “${name}”.`); return r }
const free = (name: string, but?: Row) => { const n = String(name ?? '').trim(); if (!/^[\p{L}\p{N}][\p{L}\p{N}\p{M} ._()&+-]{0,79}$/u.test(n) || /[. ]$/.test(n)) throw new No(400, 'Use a name with letters, numbers, spaces, dots or dashes, up to 80 characters.'); if (rows.some((x) => x !== but && low(x.name) === low(n))) throw new No(409, `There is already a board called “${n}”.`); return n }
const read = (r: Row) => ({ name: r.name, rev: r.rev, board: copy(r.board) })
const write = (r: Row, board: Raw) => { r.board = copy(board); r.rev++; r.modified = now() }

function route(method: string, [area, name, sub, id, act]: string[], b: any): unknown {
  const at = `${method} ${area}`
  if (at === 'GET update' && !name) return { state: 'none' }
  if (area === 'update') throw new No(400, 'Updates are not part of practice.')
  if (at === 'GET folders') return { folders: copy(pairs) }
  if (at === 'PUT folders') { pairs = [...pairs.filter((f) => f.folder !== b.folder), ...(b.boards.length ? [{ folder: b.folder, boards: b.boards }] : [])]; return {} }
  if (area !== 'files') throw new No(400, 'That is not part of practice.')
  if (!name) {
    if (method === 'GET') return { folder, files: rows.map((r) => ({ name: r.name, modified: r.modified })).sort((x, y) => y.modified.localeCompare(x.modified)) }
    if (method === 'POST') { const r: Row = { name: free(b.name), rev: 1, modified: now(), board: copy(b.board), versions: [] }; rows.push(r); tell(); return read(r) }
  }
  const r = row(name)
  if (!sub) {
    if (method === 'GET') return read(r)
    if (method === 'PUT') {
      if (!r.versions.some((v) => Date.now() - Date.parse(v.time) < 5 * 60_000)) r.versions.push(version(r.board, 'Autosave', 'auto'))
      write(r, b.board); return { rev: r.rev }
    }
    if (method === 'PATCH') { const to = free(b.name, r); pairs = pairs.map((f) => ({ ...f, boards: f.boards.map((x) => (low(x) === low(r.name) ? to : x)) })); r.name = to; return { name: to } }
    if (method === 'DELETE') { rows = rows.filter((x) => x !== r); tell(); return {} }
  }
  if (sub === 'versions') {
    if (!id && method === 'GET') return { versions: r.versions.map(({ board, ...v }) => ({ ...v, parts: board.nodes.filter((n) => n.type === 'part').length })).sort((x, y) => y.time.localeCompare(x.time)) }
    if (!id && method === 'POST') { const v = version(b.board ?? r.board, b.label?.trim() || 'Saved version', b.board ? 'auto' : 'named', b.by); r.versions.push(v); return { id: v.id } }
    const v = r.versions.find((x) => x.id === id); if (!v) throw new No(404, 'That version no longer exists.')
    if (!act && method === 'GET') return copy(v)
    if (act === 'restore') { r.versions.push(version(r.board, 'Before going back', 'safety')); write(r, v.board); return { ...read(r), restored: v.label } }
  }
  throw new No(400, 'That is not part of practice.')
}

export function answer(method: string, path: string, body?: unknown): Response {
  const send = (status: number, data: unknown) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } })
  try { return send(200, route(method.toUpperCase(), path.split('/').slice(2).map(decodeURIComponent), body)) } catch (e) {
    return send(e instanceof No ? e.status : 500, { error: (e as Error).message })
  }
}
