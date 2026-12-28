// Starts the app without a console window. The shortcuts made by the installer run this.
import os from 'node:os'
import path from 'node:path'
import { promises as fs } from 'node:fs'
import { spawn } from 'node:child_process'
import { home } from './files.mjs'

const root = path.resolve(import.meta.dirname, '..')
/** For tests: starts only the server, and never shows anything. */
const hidden = process.argv.includes('--no-window')
// Started from a menu, the app may not know where Node.js is. Updates need the npm beside it.
process.env.PATH = [path.dirname(process.execPath), process.env.PATH].filter(Boolean).join(path.delimiter)
const child = spawn(process.execPath, [path.join(root, 'server/index.mjs'), ...(hidden ? [] : ['--open'])], { cwd: os.homedir(), detached: true, stdio: 'ignore', windowsHide: true })
let ended
child.on('error', () => { ended = 1 }); child.on('exit', (code) => { ended = code ?? 1 })
const running = async () => JSON.parse(await fs.readFile(path.join(home, '.server.json'), 'utf8').catch(() => '{}') || '{}').pid === child.pid
for (const until = Date.now() + 30_000; ended === undefined && Date.now() < until && !(await running().catch(() => false));) await new Promise((r) => setTimeout(r, 100))
if (ended) {
  // Nobody can see this process, so start the visible way: it repairs what it can and says what is wrong.
  if (process.platform === 'win32' && !hidden) spawn('explorer.exe', [path.join(root, 'Architecture board.cmd')], { detached: true, stdio: 'ignore' }).unref()
  console.error(`Architecture board did not start. To see why, run: node "${path.join(root, 'server/index.mjs')}"`)
}
process.exit(ended ? 1 : 0)
