// Updates a real installed copy from a stand-in for GitHub, all in a temporary folder.
import { chromium } from 'playwright-core'
import { execFileSync, spawn } from 'node:child_process'
import { cp, mkdir, mkdtemp, readFile, rm, symlink, unlink, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import assert from 'node:assert/strict'

const root = path.resolve(import.meta.dirname, '..'), top = await mkdtemp(path.join(os.tmpdir(), 'archboard-update-'))
const dir = (n) => path.join(top, n), git = (cwd, ...a) => execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'core.autocrlf=false', ...a], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
const modules = [], share = async (n) => { await symlink(path.join(root, 'node_modules'), path.join(dir(n), 'node_modules'), 'junction'); modules.push(path.join(dir(n), 'node_modules')) }
const launch = async () => { for (const channel of ['msedge', 'chrome']) try { return await chromium.launch({ channel }) } catch { /* next */ } throw new Error('This test needs Edge or Chrome.') }
const info = async () => JSON.parse(await readFile(path.join(dir('home'), '.server.json'), 'utf8'))
const step = (t) => console.log(`ok    ${t}`)
let browser, pid
try {
  await mkdir(dir('dev'))
  for (const f of git(root, 'ls-files', '-co', '--exclude-standard').split('\n')) await cp(path.join(root, f), path.join(dir('dev'), f), { recursive: true })
  git(top, 'init', '--quiet', '--bare', '-b', 'main', 'origin.git'); git(dir('dev'), 'init', '--quiet', '-b', 'main'); git(dir('dev'), 'add', '-A'); git(dir('dev'), 'commit', '--quiet', '-m', 'First'); git(dir('dev'), 'remote', 'add', 'origin', dir('origin.git')); git(dir('dev'), 'push', '--quiet', 'origin', 'main')
  git(top, 'clone', '--quiet', 'origin.git', 'app'); await share('app'); await cp(path.join(root, 'dist'), path.join(dir('app'), 'dist'), { recursive: true })
  const release = async (title, file, change) => { const p = path.join(dir('dev'), file), was = await readFile(p, 'utf8'), now = change(was); assert.notEqual(now, was); await writeFile(p, now); git(dir('dev'), 'commit', '--quiet', '-am', title); git(dir('dev'), 'push', '--quiet', 'origin', 'main') }

  const env = { ...process.env, ARCHBOARD_HOME: dir('home'), ARCHBOARD_PORT: '0' }; delete env.ARCHBOARD_UPDATES
  const server = spawn(process.execPath, [path.join(dir('app'), 'server/index.mjs')], { env, stdio: ['ignore', 'pipe', 'inherit'] })
  const url = await new Promise((ok, no) => { server.stdout.on('data', (d) => { const m = /http:\/\/127\.0\.0\.1:\d+/.exec(d); if (m) ok(m[0]) }); server.on('exit', () => no(new Error('server stopped'))) })
  pid = (await info()).pid
  const api = async (p) => (await fetch(`${url}/api/${p}`)).json()
  browser = await launch()
  const context = await browser.newContext({ viewport: { width: 1500, height: 900 } }), page = await context.newPage(), other = await context.newPage()
  await context.addInitScript(() => localStorage.setItem('tours', '{"offer":"done"}'))
  for (const p of [page, other]) { await p.goto(url); await p.locator('.part').first().waitFor() }
  const look = async () => { await page.locator('[data-do="files"]').click(); await page.locator('[data-do="check-updates"]').click() }

  await look(); await page.locator('.toast', { hasText: 'newest version' }).waitFor(); assert.equal(await page.locator('[data-do="update"]').count(), 0)
  step('says when there is nothing newer')

  git(dir('dev'), 'checkout', '--quiet', '-b', 'sit'); git(dir('dev'), 'commit', '--quiet', '--allow-empty', '-m', 'Only on sit'); git(dir('dev'), 'push', '--quiet', 'origin', 'sit'); git(dir('dev'), 'checkout', '--quiet', 'main')
  assert.equal((await api('update/now')).state, 'current')
  step('does not offer what is only on sit')

  await release('Say hello', 'src/App.tsx', (t) => t.replace('+ Project</button>', '+ Hello project</button>'))
  await release('Version 9.9.9', 'package.json', (t) => t.replace(/"version": "[^"]+"/, '"version": "9.9.9"'))
  // The person is told, can put it off, and is told again a day later or on coming back.
  const notice = page.locator('.notice'); assert.equal(await notice.count(), 0); await api('update/now')
  await page.reload(); await notice.filter({ hasText: 'Version 9.9.9 is ready' }).waitFor(); if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS })
  await page.locator('[data-do="update-later"]').click(); await notice.waitFor({ state: 'detached' }); await page.reload(); await page.locator('[data-do="update"]').waitFor(); assert.equal(await notice.count(), 0, 'put off')
  await page.clock.install(); await page.reload(); await page.locator('[data-do="update"]').waitFor(); await page.clock.setSystemTime(Date.now() + 25 * 3600_000); await page.evaluate(() => dispatchEvent(new Event('focus'))); await notice.waitFor()
  await page.clock.resume(); await page.locator('[data-do="update-later"]').click()
  step('tells the person, and reminds them the next day')
  await page.locator('.react-flow__node-part').first().click(); await page.locator('#d-name').fill('Typed just before')
  await look(); await page.locator('.updating', { hasText: 'Say hello' }).waitFor(); await page.getByRole('button', { name: 'Update now' }).click()
  for (const p of [page, other]) await p.getByRole('button', { name: '+ Hello project' }).waitFor({ timeout: 60_000 })
  const now = await info(); assert.notEqual(now.pid, pid); pid = now.pid; assert.equal(now.version, '9.9.9'); assert.ok(url.endsWith(`:${now.port}`), 'same address')
  await page.locator('.part', { hasText: 'Typed just before' }).waitFor()
  step('updates, starts again, and both windows load the new version with the last change kept')

  // A release can change nothing on screen, such as only a text of the server. The windows still have to load again.
  await release('Only the version', 'package.json', (t) => t.replace('"version": "9.9.9"', '"version": "9.9.10"'))
  for (const p of [page, other]) await p.evaluate(() => { window.old = true })
  await look(); await page.locator('.updating', { hasText: 'Only the version' }).waitFor(); await page.getByRole('button', { name: 'Update now' }).click()
  for (const p of [page, other]) { await p.waitForFunction(() => !window.old, undefined, { timeout: 60_000 }); await p.locator('.part').first().waitFor(); assert.equal(await p.locator('.updating').count(), 0) }
  assert.equal((await info()).version, '9.9.10'); pid = (await info()).pid
  step('loads again too when a release changes nothing on screen')

  const good = git(dir('app'), 'rev-parse', 'HEAD')
  await release('Broken', 'src/main.tsx', (t) => `${t}\nconst broken: number = 'text'\n`)
  await look(); await page.getByRole('button', { name: 'Update now' }).click(); await page.locator('.updating .bad', { hasText: 'version you had is back' }).waitFor({ timeout: 60_000 })
  assert.equal(git(dir('app'), 'rev-parse', 'HEAD'), good); assert.equal((await info()).pid, pid)
  await page.reload(); await page.getByRole('button', { name: '+ Hello project' }).waitFor()
  step('puts the old version back when a release is broken')

  const file = path.join(dir('app'), 'README.md'), text = await readFile(file, 'utf8'); await writeFile(file, `${text}\nmine\n`)
  await look(); await page.getByRole('button', { name: 'Update now' }).click(); await page.locator('.updating .bad', { hasText: 'changed on this computer' }).waitFor()
  assert.ok((await readFile(file, 'utf8')).endsWith('mine\n')); await writeFile(file, text)
  step('never overwrites changes made on this computer')

  git(dir('app'), 'checkout', '--quiet', '-b', 'sit'); await api('update/now'); await page.reload(); await page.locator('.testing', { hasText: 'sit' }).waitFor()
  step('shows a test version on another branch')
} catch (e) { process.exitCode = 1; console.log(`FAIL  ${e.stack}`) } finally {
  await browser?.close()
  if (pid) try { process.kill(pid) } catch { /* gone */ }
  // The shared packages are links: take the links away first, never what they point to.
  for (const m of modules) await unlink(m).catch(() => {})
  await rm(top, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }).catch((e) => console.log(`Could not clear ${top}: ${e.message}`))
}
