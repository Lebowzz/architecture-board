// The local server: serves the app, keeps the files, and passes Claude's commands to the open window.
// It only listens on this computer.
import http from 'node:http'
import path from 'node:path'
import { existsSync, promises as fs } from 'node:fs'
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { WebSocketServer } from 'ws'
import * as files from './files.mjs'
import * as updates from './updates.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const dist = path.join(root, 'dist')
const { version } = JSON.parse(await fs.readFile(path.join(root, 'package.json'), 'utf8'))
const wantOpen = process.argv.includes('--open')
/** Boards to show in the window that opens: --board=<name>, more than once for side by side. */
const wanted = process.argv.filter((a) => a.startsWith('--board=')).map((a) => a.slice(8))
const infoFile = path.join(files.home, '.server.json')

// ---- Only one server per data folder
const old = await fs.readFile(infoFile, 'utf8').then(JSON.parse).catch(() => null)
if (old) {
  const alive = await fetch(`http://127.0.0.1:${old.port}/api/health`, { signal: AbortSignal.timeout(1500) }).then((r) => r.json()).catch(() => null)
  if (alive?.app === 'architecture-board' && alive.pid === old.pid) {
    if (wantOpen) await fetch(`http://127.0.0.1:${old.port}/api/open-window`, { method: 'POST', headers: { 'x-token': old.token, 'content-type': 'application/json' }, body: JSON.stringify({ boards: wanted }) })
    console.log(`Architecture board is already running at http://127.0.0.1:${old.port}`)
    process.exit(0)
  }
}
if (!existsSync(path.join(dist, 'index.html'))) { console.error('The app is not built yet. Run: npm run build'); process.exit(1) }

/** Changes whenever the app is built again with other content. */
/** What a window compares to know that it is out of date. The version counts too: an update may change nothing on screen. */
const buildId = async () => createHash('sha256').update(version).update(await fs.readFile(path.join(dist, 'index.html'))).digest('hex').slice(0, 16)
const token = randomBytes(24).toString('hex')
let port = Number(process.env.ARCHBOARD_PORT ?? 4777)
const tokenOk = (t) => typeof t === 'string' && t.length === token.length && timingSafeEqual(Buffer.from(t), Buffer.from(token))
const mine = (host) => [`127.0.0.1:${port}`, `localhost:${port}`].includes(host)
/** Blocks other websites open in the browser from reaching this server. */
const sameOrigin = (req) => mine(req.headers.host) && (!req.headers.origin || mine(req.headers.origin.replace(/^http:\/\//, '')))

function openWindow(boards = [], project) {
  const url = `http://127.0.0.1:${port}/${boards.length ? '?' + new URLSearchParams([...boards.map((b) => ['file', b]), ...(project ? [['project', project]] : [])]) : ''}`
  const env = process.env, tries = process.platform === 'win32'
    ? ['ProgramFiles(x86)', 'ProgramFiles', 'LOCALAPPDATA'].flatMap((k) => env[k] ? [path.join(env[k], 'Microsoft/Edge/Application/msedge.exe'), path.join(env[k], 'Google/Chrome/Application/chrome.exe')] : [])
    : process.platform === 'darwin' ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge'] : ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/microsoft-edge']
  const browser = tries.find((p) => existsSync(p))
  const [cmd, args] = browser ? [browser, [`--app=${url}`, '--window-size=1500,950']]
    : process.platform === 'win32' ? ['explorer.exe', [url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]]
  const p = spawn(cmd, args, { detached: true, stdio: 'ignore' })
  p.on('error', () => console.log(`Open ${url} in your browser.`))
  p.unref()
}

// ---- HTTP
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json' }
async function body(req) {
  if (!/^application\/json\b/.test(req.headers['content-type'] ?? '')) throw new files.Problem(415, 'Send JSON.')
  const parts = []; let n = 0
  for await (const c of req) { n += c.length; if (n > 30e6) throw new files.Problem(413, 'This board is too large.'); parts.push(c) }
  try { return JSON.parse(Buffer.concat(parts).toString('utf8')) } catch { throw new files.Problem(400, 'The data could not be read.') }
}
async function api(req, parts) {
  const [area, rawName, sub, id, act] = parts, m = req.method
  if (area === 'health' && m === 'GET') return { app: 'architecture-board', version, windows: windows.length, boards: [...new Set(windows.flatMap((w) => w.board ?? []))], pid: process.pid }
  if (area === 'open-window' && m === 'POST') { 
    // From outside with the token, or from the app itself, which sameOrigin has checked.
    if (!tokenOk(req.headers['x-token']) && !req.headers.origin) throw new files.Problem(403, 'Not allowed.')
    const { boards = [], project } = req.headers['content-type'] ? await body(req) : {}
    if (project !== undefined && (typeof project !== 'string' || project.length > 100)) throw new files.Problem(400, 'project must be the id of a project.')
    if (!Array.isArray(boards)) throw new files.Problem(400, 'boards must be a list.')
    openWindow(boards.slice(0, 4).map(files.cleanName), project); return {}
  }
  if (area === 'folders' && m === 'GET') return { folders: await files.folders() }
  if (area === 'folders' && m === 'PUT') { const b = await body(req); return files.pair(b.folder, b.boards) }
  if (area === 'update' && m === 'GET') return updates.check(rawName === 'now')
  if (area === 'update' && m === 'POST') { await body(req); await updates.install(); setTimeout(restart, 300); return { restarting: true } }
  if (area !== 'files') throw new files.Problem(404, 'Not found.')
  if (!rawName) {
    if (m === 'GET') return { folder: files.home, files: await files.list() }
    if (m === 'POST') { const b = await body(req); return files.create(b.name, b.board) }
  }
  const name = rawName ?? ''
  if (!sub) {
    if (m === 'GET') return files.read(name)
    if (m === 'PUT') { const b = await body(req); const r = await files.save(name, b.rev, b.board, b.by); tell(req, name, r.rev); return r }
    if (m === 'PATCH') { const r = await files.rename(name, (await body(req)).name); tellAll({ event: 'renamed', name, to: r.name }, req.headers['x-window']); return r }
    if (m === 'DELETE') return files.remove(name)
  }
  if (sub === 'versions') {
    if (!id && m === 'GET') return { versions: await files.versions(name) }
    if (!id && m === 'POST') { const b = await body(req); return files.addVersion(name, b.label, b.by, b.board) }
    if (id && !act && m === 'GET') return files.version(name, id)
    if (act === 'restore' && m === 'POST') { const b = await body(req); const r = await files.restore(name, id, b.by); tell(req, name); return r }
  }
  throw new files.Problem(404, 'Not found.')
}
const server = http.createServer(async (req, res) => {
  const send = (code, data) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(data)) }
  try {
    if (!sameOrigin(req)) return send(403, { error: 'Not allowed.' })
    const parts = new URL(req.url, 'http://x').pathname.split('/').filter(Boolean).map(decodeURIComponent)
    if (parts[0] === 'api') return send(200, await api(req, parts.slice(1)))
    const file = path.resolve(dist, parts.join('/') || 'index.html')
    if (!file.startsWith(dist + path.sep)) return send(404, { error: 'Not found.' })
    const data = await fs.readFile(file).catch(() => null)
    if (!data) return send(404, { error: 'Not found.' })
    res.writeHead(200, { 'content-type': types[path.extname(file)] ?? 'application/octet-stream', 'x-content-type-options': 'nosniff', 'cache-control': parts[0] === 'assets' ? 'max-age=31536000' : 'no-cache',
      'content-security-policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' data: blob:; frame-ancestors 'self'" })
    res.end(data)
  } catch (e) {
    if (!(e instanceof files.Problem)) console.error(e)
    if (!res.headersSent) send(e.status ?? (e instanceof URIError ? 400 : 500), { error: e instanceof files.Problem ? e.message : 'The file could not be saved or read.', ...(e.extra ? { latest: e.extra } : {}) })
  }
})

// ---- Windows of the app, and controllers (the MCP)
const wss = new WebSocketServer({ noServer: true, maxPayload: 80e6 })
/** Last used first. */
let windows = []
const waiting = new Map()
let count = 0
const tellAll = (msg, not) => windows.forEach((w) => w.id !== not && w.send(JSON.stringify(msg)))
const tell = (req, name, rev) => tellAll({ event: 'changed', name, rev }, req.headers['x-window'])

server.on('upgrade', (req, socket, head) => {
  const url = new URL(req.url, 'http://x'), role = url.searchParams.get('role')
  const ok = url.pathname === '/ws' && sameOrigin(req) && (role === 'app' ? !!req.headers.origin : role === 'controller' && tokenOk(url.searchParams.get('token')))
  if (!ok) return socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
  wss.handleUpgrade(req, socket, head, (ws) => (role === 'app' ? appWindow(ws, url.searchParams.get('window')) : controller(ws, url.searchParams.get('name'))))
})
function appWindow(ws, id) {
  ws.id = id
  windows.unshift(ws)
  void buildId().then((build) => ws.send(JSON.stringify({ event: 'hello', build }))).catch(() => {})
  ws.on('message', (raw) => {
    let m; try { m = JSON.parse(raw) } catch { return }
    if (m.event === 'focus') windows = [ws, ...windows.filter((w) => w !== ws)]
    else if (m.event === 'board') { ws.board = typeof m.name === 'string' ? m.name : undefined; ws.has = Array.isArray(m.has) ? new Set(m.has) : undefined }
    else waiting.get(m.id)?.(m)
  })
  ws.on('close', () => {
    windows = windows.filter((w) => w !== ws)
    for (const [k, done] of waiting) if (k.startsWith(ws.id + ':')) done({ ok: false, code: 'failed', error: 'The app window was closed before this finished.' })
  })
}
function controller(ws, name) {
  ws.on('message', (raw) => {
    let m; try { m = JSON.parse(raw) } catch { return }
    void run(m, (name || 'Claude').slice(0, 24)).then((r) => ws.readyState === 1 && ws.send(JSON.stringify({ id: m.id, ...r })))
  })
}
/** Each command goes to a window that shows its board. Each window does one at a time, so one board never waits for another. */
async function run(m, by) {
  const names = new Set(windows.flatMap((w) => w.board?.toLowerCase() ?? []))
  // What kinds exist does not depend on the board.
  if (m.board === undefined && names.size > 1 && m.cmd !== 'list_kinds') return { ok: false, code: 'bad_args', error: 'Several boards are open, and this Claude session does not say which one it means. Restart the session, or reconnect architecture-board with /mcp.' }
  const open = windows.filter((w) => m.board === undefined || w.board?.toLowerCase() === String(m.board).toLowerCase())
  // Windows that show one project come after those with the whole board, unless what is asked is in one of them.
  const words = (v) => (typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(words) : []), about = open.some((w) => w.has) ? words(m.args).filter((x) => open.some((w) => w.has?.has(x))) : []
  const win = open.find((w) => !w.has) ?? open.find((w) => about.every((x) => w.has.has(x))) ?? open[0]
  if (!win) return { ok: false, code: 'no_window', error: m.board === undefined ? 'No Architecture board window is open.' : `No window shows the board “${m.board}”.` }
  return (win.line = (win.line ?? Promise.resolve()).then(() => send(win, m, by)))
}
function send(win, m, by) {
  if (win.readyState !== 1) return { ok: false, code: 'no_window', error: 'The app window was closed.' }
  if (typeof m.cmd !== 'string') return { ok: false, code: 'bad_args', error: 'The command is missing.' }
  return new Promise((resolve) => {
    const id = `${win.id}:${++count}`
    const done = ({ ok, result, error, code }) => { clearTimeout(timer); waiting.delete(id); resolve(ok ? { ok, result } : { ok: false, error, code: code ?? 'failed' }) }
    const timer = setTimeout(() => done({ ok: false, code: 'timeout', error: 'The app did not finish this within 60 seconds. It may still have happened: check the board.' }), 60_000)
    waiting.set(id, done)
    win.send(JSON.stringify({ id, cmd: m.cmd, args: m.args ?? {}, board: m.board, by }))
  })
}
const beat = setInterval(() => wss.clients.forEach((c) => c.ping()), 25_000)

// ---- Start
server.on('error', (e) => { if (e.code === 'EADDRINUSE' && port) { port = 0; server.listen(0, '127.0.0.1') } else { console.error(e.message); process.exit(1) } })
server.on('listening', async () => {
  port = server.address().port
  await files.writeSafe(infoFile, { port, token, pid: process.pid, version })
  console.log(`Architecture board: http://127.0.0.1:${port}\nYour files: ${files.home}\nClose this window to stop it.`)
  if (wantOpen) openWindow(wanted)
})
server.listen(port, '127.0.0.1')
const stop = async () => {
  clearInterval(beat)
  const now = await fs.readFile(infoFile, 'utf8').then(JSON.parse).catch(() => null)
  if (now?.pid === process.pid) await fs.rm(infoFile, { force: true })
  process.exit(0)
}
/** Starts the new version on the same address, so open windows find it again. */
async function restart() {
  clearInterval(beat)
  wss.clients.forEach((c) => c.terminate())
  const closed = new Promise((r) => server.close(r))
  server.closeAllConnections()
  await closed
  await fs.rm(infoFile, { force: true })
  spawn(process.execPath, [path.join(root, 'server/index.mjs')], { cwd: root, env: { ...process.env, ARCHBOARD_PORT: String(port) }, detached: true, stdio: 'ignore', windowsHide: true }).unref()
  process.exit(0)
}
process.on('SIGINT', stop); process.on('SIGTERM', stop)
