// Installs, repairs, updates and removes the app the way a person does, all in a temporary folder.
// Nothing real is touched: shortcuts, Claude Code, winget and GitHub are stand-ins, and no window opens.
import { chromium } from 'playwright-core'
import { execFileSync, spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import assert from 'node:assert/strict'

if (process.platform !== 'win32') { console.log('skip  the Windows installer can only be tested on Windows'); process.exit(0) }
const root = path.resolve(import.meta.dirname, '..'), top = await mkdtemp(path.join(os.tmpdir(), 'archboard-install-'))
const dir = (...n) => path.join(top, ...n), git = (cwd, ...a) => execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'core.autocrlf=false', ...a], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
const step = (t) => console.log(`ok    ${t}`)
// Spaces and unusual letters on purpose.
const app = dir('My apps ü ع', 'architecture-board'), menu = dir('Start menu ع'), desktop = dir('Desk top'), boards = dir('boards')
const lnk = path.join(menu, 'Architecture board.lnk'), gone = path.join(menu, 'Uninstall Architecture board.lnk'), log = async (n) => readFile(dir('tools', n), 'utf8').catch(() => '')
const system = `${process.env.SystemRoot}\\System32;${process.env.SystemRoot}\\System32\\WindowsPowerShell\\v1.0`
const env = { ...process.env, ARCHBOARD_HOME: boards, ARCHBOARD_PORT: '0', TEMP: dir('temp'), TMP: dir('temp'), npm_config_prefer_offline: 'true' }
for (const k of Object.keys(env)) if (/^(path|archboard_updates)$/i.test(k)) delete env[k]

/** Runs Install.cmd or Uninstall.cmd with these answers. Every place is given, so it can never reach a real one. */
function run(file, answers, { find = process.env.PATH, claude = 'claude-stand-in', source = dir('origin.git'), to = app } = {}) {
  const args = ['-InstallDir', to, '-Source', source, '-StartMenu', menu, '-Desktop', desktop, '-Claude', dir('tools', claude), '-Winget', dir('tools', 'winget-stand-in'), '-FreshPath', system]
  return new Promise((done) => {
    const p = spawn('cmd.exe', ['/d', '/s', '/c', `""${file}" ${args.map((a) => `"${a}"`).join(' ')}"`], { cwd: top, env: { ...env, Path: find }, windowsVerbatimArguments: true, windowsHide: true })
    let text = ''; p.stdout.on('data', (d) => { text += d }); p.stderr.on('data', (d) => { text += d })
    p.on('close', (code) => { if (process.env.SHOW) console.log(text); done({ code, text }) }); p.stdin.on('error', () => {}); p.stdin.end(answers.map((a) => `${a}\r\n`).join(''))
  })
}
/** What a shortcut says, read by Windows itself: target, arguments, icon, name on the taskbar. */
const shortcut = (file) => JSON.parse(execFileSync('powershell.exe', ['-NoProfile', '-Command', `
  $s = (New-Object -ComObject Shell.Application).NameSpace((Split-Path $env:LNK)); $i = $s.ParseName((Split-Path $env:LNK -Leaf)); $l = $i.GetLink; $n = ''; $null = $l.GetIconLocation([ref]$n)
  $json = @{ target = $l.Path; args = $l.Arguments; icon = $n; id = [string]$i.ExtendedProperty('System.AppUserModel.ID') } | ConvertTo-Json -Compress
  [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($json))`], { env: { ...process.env, LNK: file }, encoding: 'utf8' }).trim().replace(/^.*$/s, (b) => Buffer.from(b, 'base64').toString('utf8')))
const info = async () => JSON.parse(await readFile(path.join(boards, '.server.json'), 'utf8').catch(() => '{}'))
const alive = (pid) => { try { process.kill(pid, 0); return true } catch { return false } }
/** Opens a copy of the shortcut the way a click does, but without the app's window. */
const start = async () => {
  await cp(lnk, dir('temp', 'click.lnk'))
  execFileSync('powershell.exe', ['-NoProfile', '-Command', `$l = (New-Object -ComObject Shell.Application).NameSpace($env:TEMP).ParseName('click.lnk').GetLink; $l.Arguments += ' --no-window'; $l.Save(); Start-Process (Join-Path $env:TEMP 'click.lnk')`], { env: { ...env, Path: process.env.PATH }, windowsHide: true })
  for (let i = 0; i < 100 && !(await info()).pid; i++) await new Promise((r) => setTimeout(r, 100))
  return info()
}
let browser, pid
try {
  for (const d of ['dev', 'tools', 'temp', 'boards', 'unpacked']) await mkdir(dir(d))
  for (const f of git(root, 'ls-files', '-co', '--exclude-standard').split('\n')) if (existsSync(path.join(root, f))) await cp(path.join(root, f), path.join(dir('dev'), f), { recursive: true })
  git(top, 'init', '--quiet', '--bare', '-b', 'main', 'origin.git'); git(dir('dev'), 'init', '--quiet', '-b', 'main'); git(dir('dev'), 'add', '-A'); git(dir('dev'), 'commit', '--quiet', '-m', 'First'); git(dir('dev'), 'remote', 'add', 'origin', dir('origin.git')); git(dir('dev'), 'push', '--quiet', 'origin', 'main')
  // What Download ZIP on GitHub gives.
  git(dir('dev'), 'archive', '--format=zip', '--prefix=architecture-board-main/', '-o', dir('app.zip'), 'HEAD'); execFileSync(`${process.env.SystemRoot}\\System32\\tar.exe`, ['-xf', dir('app.zip'), '-C', dir('unpacked')])
  const zip = dir('unpacked', 'architecture-board-main'), install = path.join(zip, 'Install.cmd')
  for (const f of ['Install.cmd', 'Uninstall.cmd', 'Architecture board.cmd']) assert.ok(!/[^\r]\n/.test(await readFile(path.join(zip, f), 'latin1')), `${f} has Windows line ends`)
  assert.ok(!/[^\x00-\x7f]/.test(await readFile(path.join(zip, 'installer/install.ps1'), 'latin1')), 'Windows PowerShell 5.1 reads only plain ASCII well')

  await writeFile(dir('tools', 'claude.mjs'), `import fs from 'node:fs'
    const f = import.meta.dirname + '/claude.json', a = process.argv.slice(2), has = fs.existsSync(f) && JSON.parse(fs.readFileSync(f)); fs.appendFileSync(import.meta.dirname + '/claude.log', JSON.stringify(a) + '\\n')
    if (a[1] === 'get') { if (!has) { console.error('No MCP server found'); process.exit(1) } console.log('architecture-board:\\n  Scope: User config\\n  Command: node\\n  Args: ' + has.join(' ')) }
    if (a[1] === 'add') { if (has) process.exit(1); fs.writeFileSync(f, JSON.stringify(a.slice(a.indexOf('--') + 2))) }
    if (a[1] === 'remove') fs.rmSync(f)`)
  await writeFile(dir('tools', 'claude-stand-in.cmd'), `@"${process.execPath}" "%~dp0claude.mjs" %*\r\n`)
  await writeFile(dir('tools', 'winget-stand-in.cmd'), '@echo %*>>"%~dp0winget.log"\r\n')
  await writeFile(dir('tools', 'node.cmd'), '@echo v18.19.0\r\n')

  // The one file people download.
  const setup = dir('Architecture-board-Setup.exe'); execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(dir('dev'), 'installer/make-setup.ps1'), '-Out', setup], { windowsHide: true }); assert.ok(existsSync(setup))

  let r = await run(install, ['y'], { find: system }); assert.equal(r.code, 1); assert.match(r.text, /Git is needed/); assert.match(r.text, /https:\/\/git-scm\.com/); assert.equal(await log('winget.log'), '', 'no consent, no install')
  const gitDir = path.dirname(execFileSync('where.exe', ['git'], { encoding: 'utf8' }).split(/\r?\n/)[0])
  r = await run(install, ['y', 'n'], { find: `${dir('tools')};${gitDir};${system}` }); assert.equal(r.code, 1); assert.match(r.text, /Node\.js 22 or newer is needed/); assert.match(r.text, /https:\/\/nodejs\.org/); assert.equal(await log('winget.log'), '')
  assert.ok(!existsSync(app) && !existsSync(menu))
  r = await run(install, ['y', 'y'], { find: system, source: dir('nowhere.git') }); assert.equal((await log('winget.log')).trim(), 'install --id Git.Git --exact --source winget'); assert.equal(r.code, 1); assert.match(r.text, /not ready yet|could not be downloaded/); assert.ok(!existsSync(app))
  step('says what is missing, and gets it only after a yes')

  r = await run(setup, ['n']); assert.equal(r.code, 0); assert.match(r.text, /Nothing was changed/); assert.ok(!existsSync(app))
  r = await run(install, ['y'], { source: dir('nowhere.git') }); assert.equal(r.code, 1); assert.match(r.text, /could not be downloaded/); assert.ok(!existsSync(app) && !existsSync(menu))
  await mkdir(dir('taken')); await writeFile(dir('taken', 'mine.txt'), 'mine'); r = await run(install, ['y'], { to: dir('taken') }); assert.equal(r.code, 1); assert.deepEqual(await readdir(dir('taken')), ['mine.txt'])
  r = await run(install, ['y'], { to: dir('this & that') }); assert.equal(r.code, 1); assert.match(r.text, /npm cannot work/); assert.ok(!existsSync(dir('this & that')))
  step('stops cleanly: declined, no access, or a folder that cannot be used')

  r = await run(setup, ['y', 'n', 'n', 'n']); assert.equal(r.code, 0, r.text); assert.ok(!(await readdir(dir('temp'))).some((f) => f.startsWith('architecture-board-setup')), 'leaves nothing behind'); assert.ok(existsSync(path.join(app, 'dist/index.html')))
  assert.equal(git(app, 'rev-parse', '--abbrev-ref', 'HEAD'), 'main'); assert.equal(git(app, 'status', '--porcelain'), ''); assert.ok(!existsSync(desktop)); assert.ok(!(await log('claude.log')).includes('"add"'))
  const s = shortcut(lnk); assert.match(s.target, /conhost\.exe$/i); assert.ok(s.args.includes(path.join(app, 'server\\start.mjs')), s.args); assert.equal(s.icon, path.join(app, 'installer\\icon.ico')); assert.match(s.id, /^(MSEdge|Chrome)\.127\.0\.0\.1_\/$/)
  assert.equal(shortcut(gone).target, path.join(app, 'Uninstall.cmd'))
  step('Setup.exe installs into a path with spaces, and leaves out what was declined')

  await writeFile(lnk, 'broken'); await rm(path.join(app, 'server/files.mjs')); await rm(path.join(app, 'dist'), { recursive: true })
  r = await run(path.join(app, 'Install.cmd'), ['y', 'y', 'y', 'n']); assert.equal(r.code, 0, r.text); assert.match(r.text, /Repair/)
  assert.equal(git(app, 'status', '--porcelain'), ''); assert.ok(existsSync(path.join(app, 'dist/index.html'))); assert.equal(shortcut(lnk).args, s.args); assert.equal(shortcut(path.join(desktop, 'Architecture board.lnk')).args, s.args)
  const known = [`${app.replaceAll('\\', '/')}/mcp/index.mjs`]; assert.deepEqual(JSON.parse(await log('claude.json')), known)
  step('repairs a damaged copy, adds the desktop shortcut and connects Claude Code')

  pid = (await start()).pid; assert.ok(alive(pid)); const { port } = await info(), url = `http://127.0.0.1:${port}`, api = async (p) => (await fetch(`${url}/api/${p}`)).json()
  assert.equal((await api('update/now')).state, 'current')
  for (const channel of ['msedge', 'chrome']) try { browser ??= await chromium.launch({ channel }) } catch { /* next */ }
  const page = await browser.newPage(); await page.addInitScript(() => localStorage.setItem('tours', '{"offer":"done"}')); await page.goto(url); await page.locator('.part').first().waitFor(); await page.waitForFunction(() => document.querySelector('.saved')?.textContent === 'Saved')
  step('the shortcut starts the app without a window of its own, and it is up to date')

  const pkg = dir('dev', 'package.json'); await writeFile(pkg, (await readFile(pkg, 'utf8')).replace(/"version": "[^"]+"/, '"version": "9.9.9"')); git(dir('dev'), 'commit', '--quiet', '-am', 'Newer'); git(dir('dev'), 'push', '--quiet', 'origin', 'main')
  await page.locator('[data-do="files"]').click(); await page.locator('[data-do="check-updates"]').click(); await page.getByRole('button', { name: 'Update now' }).click()
  for (let i = 0; i < 300 && (await info()).version !== '9.9.9'; i++) await new Promise((r) => setTimeout(r, 200))
  assert.equal((await info()).version, '9.9.9'); pid = (await info()).pid; assert.equal((await api('update/now')).state, 'current')
  step('the installed copy updates itself')

  // Claude Code connected to another copy stays as it is, whether installing or removing.
  await writeFile(dir('tools', 'claude.json'), '["C:/elsewhere/mcp/index.mjs"]'); r = await run(path.join(app, 'Install.cmd'), ['y', 'n', 'n']); assert.match(r.text, /another copy/); assert.equal(await log('claude.json'), '["C:/elsewhere/mcp/index.mjs"]')
  r = await run(path.join(app, 'Uninstall.cmd'), ['']); assert.match(r.text, /Nothing was changed/); assert.ok(existsSync(lnk) && alive(pid))
  // Work of one's own in the folder is never deleted.
  await writeFile(path.join(app, 'my notes.txt'), 'mine'); r = await run(path.join(app, 'Uninstall.cmd'), ['y']); assert.match(r.text, /folder stays/); assert.ok(existsSync(path.join(app, 'my notes.txt')) && !existsSync(lnk) && !alive(pid)); assert.equal(await log('claude.json'), '["C:/elsewhere/mcp/index.mjs"]')
  await rm(path.join(app, 'my notes.txt')); await writeFile(path.join(app, 'Mine.board.json'), '{}'); r = await run(path.join(app, 'Uninstall.cmd'), ['y']); assert.match(r.text, /boards inside/); assert.ok(existsSync(path.join(app, 'Mine.board.json'))); await rm(path.join(app, 'Mine.board.json'))
  step('leaves other connections and your own files alone')

  await writeFile(dir('tools', 'claude.json'), JSON.stringify(known)); const before = await readFile(path.join(boards, 'Example.board.json'), 'utf8')
  r = await run(path.join(app, 'Uninstall.cmd'), ['y', 'y']); assert.equal(r.code, 0, r.text); assert.ok(!existsSync(app), 'the app is gone'); assert.deepEqual(await readdir(menu), []); assert.deepEqual(await readdir(desktop), []); assert.equal(await log('claude.json'), '')
  assert.equal(await readFile(path.join(boards, 'Example.board.json'), 'utf8'), before); assert.doesNotMatch(r.text, /cannot be found/)
  step('removes the app and keeps every board')
} catch (e) { process.exitCode = 1; console.log(`FAIL  ${e.stack}`) } finally {
  await browser?.close()
  pid = (await info()).pid ?? pid
  if (pid && alive(pid)) try { process.kill(pid) } catch { /* gone */ }
  await rm(top, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }).catch((e) => console.log(`Could not clear ${top}: ${e.message}`))
}
