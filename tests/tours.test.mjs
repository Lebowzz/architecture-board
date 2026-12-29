// Walks the guided tours like a new person, in a real browser, and checks that practice never reaches the real boards.
import { chromium } from 'playwright-core'
import { spawn } from 'node:child_process'
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import assert from 'node:assert/strict'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'

const root = path.resolve(import.meta.dirname, '..'), only = process.argv[2], shots = process.env.SHOTS
const launch = async () => { for (const channel of ['msedge', 'chrome']) try { return await chromium.launch({ channel }) } catch { /* next */ } throw new Error('This test needs Edge or Chrome.') }
const browser = await launch()

async function world(job, { size = { width: 1500, height: 950 }, remember = { offer: 'done' }, ...more } = {}) {
  const home = await mkdtemp(path.join(os.tmpdir(), 'archboard-tours-'))
  await writeFile(path.join(home, '.folders.json'), JSON.stringify({ [path.join(home, 'shop')]: ['Example'] }))
  const env = { ...process.env, ARCHBOARD_HOME: home, ARCHBOARD_PORT: '0', ARCHBOARD_UPDATES: 'off' }
  const server = spawn(process.execPath, [path.join(root, 'server/index.mjs')], { env, stdio: ['ignore', 'pipe', 'inherit'] })
  const url = await new Promise((ok, no) => { server.stdout.on('data', (d) => { const m = /http:\/\/127\.0\.0\.1:\d+/.exec(d); if (m) ok(m[0]) }); server.on('exit', () => no(new Error('server stopped'))) })
  const context = await browser.newContext({ viewport: size, ...more }), page = await context.newPage(), errors = [], asked = []
  if (remember) await context.addInitScript((v) => { if (window.parent === window && !localStorage.getItem('tours')) localStorage.setItem('tours', v) }, JSON.stringify(remember))
  page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  context.on('request', (r) => asked.push({ method: r.method(), url: r.url(), practice: r.frame().name().startsWith('practice ') }))
  try {
    await page.goto(url); await page.locator('.part').first().waitFor(); await page.waitForTimeout(600)
    await job({ page, url, home, env, context, asked, practice: page.frameLocator('iframe.practice-frame') })
    assert.deepEqual(errors, [], 'errors in the page')
    assert.deepEqual(asked.filter((r) => !r.url.startsWith(url) && !/^(data|blob):/.test(r.url)), [], 'nothing goes outside this computer')
    assert.deepEqual(asked.filter((r) => r.practice && r.url.includes('/api')), [], 'practice never asks the server')
  } finally { await context.close(); const gone = new Promise((r) => server.on('exit', r)); server.kill(); await gone; await rm(home, { recursive: true, force: true, maxRetries: 5 }) }
}
/** Every file in the data folder with its content, except the one that says which server runs. */
async function files(home) {
  const out = {}
  for (const f of (await readdir(home, { recursive: true, withFileTypes: true })).filter((x) => x.isFile() && x.name !== '.server.json')) { const p = path.join(f.parentPath, f.name); out[path.relative(home, p)] = await readFile(p, 'utf8') }
  return out
}
/** Chooses what dragging to another project does. Those choices are under a button. */
const take = async (p, what) => { await p.locator('[data-do="drag-options"]').click(); await p.locator(`[data-take="${what}"]`).click() }
const settings = (page) => page.evaluate(() => { const o = { ...localStorage }; delete o.tours; return o })
const middle = (b) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 }), apart = (a, b) => a.x + a.width <= b.x + 1 || b.x + b.width <= a.x + 1 || a.y + a.height <= b.y + 1 || b.y + b.height <= a.y + 1
const start = async (page, tour) => { await page.locator('header > [data-do="tours"]').click(); await page.locator(`[data-start="${tour}"]`).click(); await page.frameLocator('iframe.practice-frame').locator('.coach section, .g-tip').first().waitFor() }

/** Does what the guide points at, and nothing else, until the end card. Fails when nothing is lit, or when something is in the way. */
async function walk(page, name) {
  const p = page.frameLocator('iframe.practice-frame'), g = (id) => p.locator(`[data-guide="${id}"]`), rings = p.locator('.g-ring'), view = page.viewportSize(), log = []
  const shot = async (what) => { if (shots) { await mkdir(shots, { recursive: true }); await page.waitForTimeout(450); await page.screenshot({ path: path.join(shots, `${name}-${String(log.length).padStart(2, '0')}-${what}.png`) }) } }
  const now = async () => JSON.stringify([await p.locator('.g-label').allTextContents(), await g('count').allTextContents(), await p.locator('.g-page').count()])
  for (let turn = 0; turn < 60; turn++) {
    if (await g('back').isVisible()) { log.push('end'); await shot('end'); return log }
    if (await g('got-it').isVisible()) { log.push(await p.locator('.g-page b').textContent()); await shot('page'); await g('got-it').click(); await page.waitForTimeout(250); continue }
    if (await g('next').isVisible()) { log.push(await p.locator('.g-tip b').textContent()); await shot('tip'); assert.equal(await rings.count(), 1, 'the tip points at something'); await g('next').click(); await page.waitForTimeout(250); continue }
    if (await g('show').getAttribute('aria-pressed') === 'false') { log.push(await p.locator('.g-title').textContent()); assert.equal(await rings.count(), 0, 'nothing is lit before asking'); await shot('task'); await g('show').click(); await page.waitForTimeout(700) }
    const step = `${name}: ${await p.locator('.g-title').textContent()}`
    await rings.first().waitFor({ timeout: 5000 }).catch(() => { throw new Error(`${step}: nothing is lit`) })
    // Wait until the board has come to rest.
    let at = ''; for (let i = 0; i < 25; i++) { const b = JSON.stringify(await rings.first().boundingBox()); if (b === at) break; at = b; await page.waitForTimeout(160) }
    const holes = [], labels = []; for (const r of await rings.all()) holes.push(await r.boundingBox()); for (const l of await p.locator('.g-label').all()) labels.push(await l.boundingBox())
    const card = await p.locator('.g-card').boundingBox(), said = (await p.locator('.g-label').allTextContents()).join(' / ')
    log.push(`  ${said}`); await shot('lit')
    for (const b of holes) { const m = middle(b); assert.ok(m.x > 0 && m.y > 0 && m.x < view.width && m.y < view.height, `${step}: “${said}” is on screen`); assert.ok(apart(b, card), `${step}: the card covers “${said}”`) }
    for (const b of labels) { assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.width <= view.width && b.y + b.height <= view.height, `${step}: the label “${said}” is on screen`); assert.ok(apart(b, card), `${step}: the card covers the label “${said}”`) }
    const was = await now(), a = middle(holes[0]), words = /[“]([^”]+)[”], then press Enter/.exec(said)?.[1] ?? (said.startsWith('Type') ? 'Before the summer' : undefined)
    if (holes[1]) { const b = middle(holes[1]); await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 6 }); await page.mouse.move(b.x, b.y, { steps: 8 }); if (shots) await shot('drag'); await page.mouse.up() }
    else { await page.mouse.click(a.x, a.y); if (words) { await page.keyboard.press('Control+a'); await page.keyboard.type(words, { delay: 15 }); await page.keyboard.press('Enter') } }
    for (let i = 0; i < 20 && was === await now(); i++) await page.waitForTimeout(150)
    assert.notEqual(await now(), was, `${step}: doing “${said}” moves the tour on`)
    await page.waitForTimeout(250)
  }
  throw new Error(`${name}: no end`)
}
const TOURS = { basics: 5, library: 4, take: 3, structure: 3, decide: 4, back: 5, boards: 3 }
const all = async (page, names, tag = '') => { for (const t of names) { await start(page, t); const log = await walk(page, `${t}${tag}`); if (process.env.SAY) console.log(t, log); await page.frameLocator('iframe.practice-frame').locator('[data-guide="back"]').click(); await page.locator('iframe.practice-frame').waitFor({ state: 'detached' }) } }
const done = async (page, names) => assert.deepEqual((await page.evaluate(() => JSON.parse(localStorage.getItem('tours')).done)).sort(), [...names].sort())

const tests = {}
for (const [label, opts] of [['desktop', {}], ['narrow window', { size: { width: 760, height: 900 } }], ['small screen, dark, calm', { size: { width: 400, height: 800 }, colorScheme: 'dark', reducedMotion: 'reduce' }]])
  for (const half of [['basics', 'library'], ['take', 'structure', 'decide', 'back', 'boards']])
    tests[`${half.join(', ')} to the end: ${label}`] = () => world(async ({ page, home }) => {
      const before = await files(home), kept = await settings(page)
      await all(page, half, `-${label.split(' ')[0]}`); await done(page, half)
      assert.deepEqual(await files(home), before, 'no file changed'); assert.deepEqual(await settings(page), kept, 'no setting changed')
    }, opts)

const claude = async (env, folder) => { const c = new Client({ name: 'test', version: '1' }); await c.connect(new StdioClientTransport({ command: process.execPath, args: [path.join(root, 'mcp/index.mjs')], env: { ...env, CLAUDE_PROJECT_DIR: path.join(env.ARCHBOARD_HOME, folder), ARCHBOARD_LAUNCH: JSON.stringify([process.execPath, '-e', 'process.exit(1)']) } })); return c }
/** What the person sees: selection, place on the board, view, address, title and whether there is something to undo. */
const seen = (page) => page.evaluate(() => ({ on: [...document.querySelectorAll('.react-flow__node.selected')].map((n) => n.dataset.id), at: document.querySelector('.react-flow__viewport').style.transform, nodes: [...document.querySelectorAll('.react-flow__node')].map((n) => [n.dataset.id, n.style.transform]), url: location.href, title: document.title, undo: !document.querySelector('[data-do="undo"]').disabled, view: document.querySelector('[data-view][aria-pressed="true"]').textContent, mode: document.querySelector('[data-take="move"]')?.getAttribute('aria-pressed'), step: history.length }))
const leave = async (page, p) => { await p.locator('[data-do="leave-practice"]').click(); await page.locator('iframe.practice-frame').waitFor({ state: 'detached' }) }
const quick = async (p) => { await p.locator('[data-guide="got-it"]').click(); if (await p.locator('[data-guide="skip-intro"]').isVisible()) await p.locator('[data-guide="skip-intro"]').click(); await p.locator('[data-guide="show"]').waitFor() }

tests['practice is kept apart, and leaving goes back to exactly where it was'] = () => world(async ({ page, home, env, practice: p }) => {
  // The person is in the middle of something: Boxes, Move, one component chosen, zoomed in, with a change to undo.
  await page.locator('[data-view="boxes"]').click(); await take(page, 'move'); await page.waitForTimeout(600)
  await page.locator('.react-flow__node[data-id="s8"]').click(); await page.locator('#d-name').fill('My own change'); await page.mouse.move(800, 600); await page.mouse.wheel(0, -300); await page.waitForTimeout(1500)
  const was = await seen(page), before = await files(home), kept = await settings(page); assert.ok(was.undo); assert.deepEqual(was.on, ['s8'])
  await start(page, 'basics'); await quick(p)
  assert.equal(await p.locator('.react-flow__node[data-id="s8"]').count(), 0, 'the own board is not in practice'); assert.equal(await p.locator('[data-take="copy"]').getAttribute('aria-pressed'), 'true', 'practice starts with its own settings')
  // Everything that writes: settings, edits, versions, new, renamed and deleted boards, folders.
  await take(p, 'move'); await p.locator('[data-take="across"]').click(); await take(p, 'follow'); await p.locator('[data-take="structure"]').click(); await p.locator('[data-view="services"]').click()
  await p.locator('[data-do="add-project"]').click(); await page.keyboard.press('Control+s'); await p.locator('.toast', { hasText: 'Version saved' }).waitFor()
  const menu = async (name) => { await p.locator('[data-do="files"]').click(); await p.locator('.sheet').getByRole('button', { name, exact: true }).click() }
  await menu('New board'); await p.locator('#ask').fill('Example'); await p.getByRole('button', { name: 'OK', exact: true }).click(); await p.locator('[data-do="files"]', { hasText: 'Example' }).waitFor()
  await menu('Rename'); await p.locator('#ask').fill('Other'); await p.getByRole('button', { name: 'OK', exact: true }).click(); await p.locator('[data-do="files"]', { hasText: 'Other' }).waitFor()
  page.once('dialog', (d) => d.accept()); await menu('Delete'); await p.locator('[data-do="files"]', { hasText: 'Bike rental' }).waitFor()
  await p.locator('[data-do="files"]').click(); await p.locator('.folder button').click(); await p.locator('.folder').waitFor({ state: 'detached' }); await p.locator('[data-do="files"]').click()
  await page.waitForTimeout(1200); assert.deepEqual(await files(home), before, 'no file changed'); assert.deepEqual(await settings(page), kept)
  // Keys that end up in the app underneath do nothing there.
  await page.evaluate(() => { document.activeElement.blur(); window.focus(); for (const key of ['Delete', 'z', 's', 'a']) document.body.dispatchEvent(new KeyboardEvent('keydown', { key, ctrlKey: key !== 'Delete', bubbles: true, cancelable: true })) })
  await leave(page, p); assert.deepEqual(await seen(page), was, 'back where it was'); await page.waitForTimeout(1200); assert.deepEqual(await files(home), before)
  await page.locator('[data-do="undo"]').click(); await page.locator('.react-flow__node[data-id="s8"]', { hasText: 'Order emails' }).waitFor()
  // Claude goes on with the real board while the person practises, can be stopped, and never sees practice.
  await start(page, 'take'); await quick(p); const c = await claude(env, 'shop'), call = async (name, args = {}) => { const r = await c.callTool({ name, arguments: args }), t = r.content[0].text; if (r.isError) throw new Error(t); return JSON.parse(t) }
  try {
    const b = await call('get_board'); assert.equal(b.file, 'Example'); assert.ok(!JSON.stringify(b).includes('Rentals')); const l = await call('list_files'); assert.deepEqual([l.boards, l.others], [['Example'], []])
    await call('add_project', { name: 'From Claude' }); assert.ok(!(await p.locator('header nav').textContent()).includes('From Claude')); assert.ok((await readFile(path.join(home, 'Example.board.json'), 'utf8')).includes('From Claude'))
    await page.locator('.working button', { hasText: 'Stop' }).click(); await assert.rejects(call('add_project', { name: 'No' }), /Stop/); await page.locator('.working button', { hasText: 'Resume' }).click()
  } finally { await c.close() }
  await leave(page, p); await page.locator('header nav', { hasText: 'From Claude' }).waitFor()
})
tests['loading again or closing in the middle of a tour'] = () => world(async ({ page, home, context, url, practice: p }) => {
  const before = await files(home), kept = await settings(page), was = await seen(page), dialogs = []; page.on('dialog', (d) => { dialogs.push(d.type()); void d.accept() })
  const change = async (q, pg) => { await start(pg, 'basics'); await quick(q); await q.locator('[data-do="add-project"]').click(); await q.locator('[data-view="boxes"]').click() }
  // At once, while practice still has something waiting to be saved.
  await change(p, page); await page.reload(); await page.locator('.part').first().waitFor(); await page.waitForTimeout(700)
  assert.equal(await page.locator('iframe.practice-frame').count(), 0); const now = await seen(page); assert.deepEqual({ ...now, step: 0 }, { ...was, step: 0 }); assert.deepEqual(await files(home), before); assert.deepEqual(await settings(page), kept)
  // Loading only the frame again starts practice anew. It never becomes the real app.
  await change(p, page); const f = page.frames().find((x) => x.name().startsWith('practice ')); await f.evaluate(() => location.reload()).catch(() => {}); await p.locator('[data-guide="got-it"]').waitFor(); assert.equal(await p.locator('[data-do="files"]').textContent(), 'Bike rental'); assert.equal(await p.locator('header nav button', { hasText: 'New project' }).count(), 0)
  await quick(p); await p.locator('[data-do="add-project"]').click(); await page.close({ runBeforeUnload: true }); await new Promise((r) => setTimeout(r, 800))
  assert.deepEqual(dialogs, [], 'nothing to confirm'); assert.deepEqual(await files(home), before)
  const again = await context.newPage(); await again.goto(url); await again.locator('.part').first().waitFor(); assert.equal(await again.locator('iframe').count(), 0); assert.deepEqual(await settings(again), kept)
})
tests['what does not belong in practice is refused, with the reason'] = () => world(async ({ page, context, practice: p }) => {
  await start(page, 'boards'); await quick(p); let got = 0; page.on('download', () => got++); page.on('filechooser', () => got++); context.on('page', () => got++)
  const menu = async (b) => { await p.locator('[data-do="files"]').click(); await b.click() }, says = (t) => p.locator('.toast', { hasText: t }).waitFor(), item = (name) => p.locator('.sheet').getByRole('button', { name, exact: true })
  for (const b of ['Export a copy', 'Save as a picture', 'Import a board file']) { await menu(item(b)); await says('Files are not part of practice'); await p.locator('.toast div').waitFor({ state: 'detached', timeout: 9000 }); if (await p.locator('.menu[open]').count()) await p.locator('[data-do="files"]').click() }
  await menu(p.locator('.sheet [data-do="check-updates"]')); await says('Updates are not part of practice')
  await menu(item('New from the example')); await p.locator('[data-do="files"]', { hasText: 'Example' }).waitFor()
  await menu(p.locator('[data-do="beside"]')); await says('Side by side is not part of practice'); await menu(p.locator('[data-do="apart"]')); await says('This would open in a window of its own'); assert.equal(got, 0, 'no download, file window or new window')
})
tests['the offer to a new person, the list, and page explanations'] = () => world(async ({ page, practice: p }) => {
  await page.locator('.tourlist h2', { hasText: 'New here?' }).waitFor(); assert.equal(await page.locator('[data-start]').count(), Object.keys(TOURS).length)
  if (shots) { await mkdir(shots, { recursive: true }); await page.screenshot({ path: path.join(shots, 'offer.png') }) }
  const first = await page.locator('[data-start="basics"]').boundingBox(), list = await page.locator('.tourlist').boundingBox(); assert.ok(first.width > list.width * 0.8 && first.y > list.y + 50, 'the first tour is a wide band below the title')
  for (const [id, n] of Object.entries(TOURS)) assert.match(await page.locator(`[data-start="${id}"]`).textContent(), new RegExp(`${n} steps`))
  await page.locator('[data-do="not-now"]').click(); await page.locator('.tourlist').waitFor({ state: 'detached' }); await page.reload(); await page.locator('.part').first().waitFor(); await page.waitForTimeout(500); assert.equal(await page.locator('.tourlist').count(), 0, 'offered once')
  await start(page, 'structure'); await p.locator('[data-guide="no-pages"]').click(); await p.locator('[data-guide="show"]').waitFor(); await p.locator('[data-take="structure"]').click(); await p.locator('[data-guide="count"]', { hasText: 'Step 2' }).waitFor(); assert.equal(await p.locator('.g-page').count(), 0, 'no explanation on the next page')
  // Ending early says so, does not count as done, and another tour starts from there.
  await p.locator('[data-guide="end"]').click(); await p.locator('.g-end', { hasText: 'Tour ended' }).waitFor(); await p.locator('[data-guide="another"]').click(); assert.ok(!await p.locator('#explain-pages').isChecked()); await p.locator('#explain-pages').check(); assert.equal(await p.locator('.tourlist em').count(), 0)
  await p.locator('[data-start="library"]').click(); await p.locator('.g-page', { hasText: 'Flow' }).waitFor(); assert.equal(await page.locator('iframe').count(), 1); assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('tours')).explain), true)
  await page.keyboard.press('Escape'); await p.locator('[data-guide="show"]').waitFor(); await leave(page, p)
}, { remember: null })
tests['only the right action counts, and the guide leads back'] = () => world(async ({ page, practice: p }) => {
  const count = async (t) => p.locator('[data-guide="count"]', { hasText: t }).waitFor(), label = async (t) => { await page.waitForTimeout(400); if (await p.locator('[data-guide="got-it"]').isVisible()) await p.locator('[data-guide="got-it"]').click(); await p.locator('.g-label', { hasText: t }).waitFor({ timeout: 6000 }) }
  await start(page, 'basics'); await quick(p); await p.locator('[data-kind="queue"]').click(); await count('Step 2'); await p.locator('.react-flow__node[data-id="prices"]').click(); await p.locator('#d-name').fill('Something else'); await page.keyboard.press('Enter'); await page.waitForTimeout(400); await count('Step 2')
  await p.locator('[data-guide="show"]').click(); await label('Click your new component')
  // Somewhere else, or behind a window: first the way back.
  await p.locator('[data-view="boxes"]').click(); await label('Go back to Flow first'); await p.locator('[data-view="flow"]').click(); await p.locator('[data-do="versions"]').click(); await label('Close “Versions” first'); await p.locator('[data-do="versions"]').click()
  // Without the component, its steps have nothing to do.
  await p.locator('[data-guide="skip"]').click(); await count('Step 3'); await p.locator('[data-guide="skip"]').click(); await count('Step 4'); await leave(page, p)
  await start(page, 'basics'); await quick(p); await p.locator('[data-guide="skip"]').click(); await count('Step 4'); await p.locator('[data-guide="show"]').click(); await label('Bike database'); await p.locator('.react-flow__node[data-id="bikes"]').click(); await page.keyboard.press('Delete'); await count('Step 5'); await p.locator('[data-guide="show"]').click(); await p.locator('.g-missing').waitFor({ timeout: 8000 }); await p.locator('[data-do="undo"]').click(); await p.locator('.g-missing').waitFor({ state: 'detached' }); await leave(page, p)
  // A window in the way.
  await start(page, 'take'); await quick(p); await p.locator('[data-guide="show"]').click(); await p.locator('[data-do="libraries"]').click(); await label('Close this window first'); await p.locator('dialog[open] .row button').first().click(); await label('Open this first'); await p.locator('[data-do="drag-options"]').click(); await label('With what follows'); await leave(page, p)
  assert.equal((await page.evaluate(() => JSON.parse(localStorage.getItem('tours')).done)), undefined, 'a tour with steps left out is not done')
})
tests['nothing can be pasted from practice into a real board, or back'] = () => world(async ({ page, practice: p }) => {
  // With events made here, so the clipboard of this computer is not used.
  const copy = (id) => (f) => f.evaluate((id) => { const d = new DataTransfer(); document.querySelector(`.react-flow__node[data-id="${id}"]`).dispatchEvent(new ClipboardEvent('copy', { clipboardData: d, bubbles: true, cancelable: true })); return Object.fromEntries([...d.types].map((t) => [t, d.getData(t)])) }, id)
  const paste = (f, data) => f.evaluate((data) => { const d = new DataTransfer(); for (const [t, v] of Object.entries(data)) d.setData(t, v); document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })) }, data), parts = (f) => f.locator('.react-flow__node-part').count()
  await page.locator('.react-flow__node[data-id="s8"]').click(); const real = await copy('s8')(page); assert.equal(Object.keys(real).length, 2)
  await start(page, 'basics'); await quick(p); const f = page.frames().find((x) => x.name().startsWith('practice ')); await p.locator('.react-flow__node[data-id="bookings"]').click(); const made = await copy('bookings')(f); assert.equal(Object.keys(made).length, 2)
  const n = await parts(p); await paste(f, real); await page.waitForTimeout(200); assert.equal(await parts(p), n, 'not into practice'); await paste(f, made); await page.waitForTimeout(200); assert.equal(await parts(p), n + 1, 'within practice it works')
  await leave(page, p); const m = await parts(page); await paste(page, made); await page.waitForTimeout(200); assert.equal(await parts(page), m, 'not into the real board'); await paste(page, real); await page.waitForTimeout(200); assert.equal(await parts(page), m + 1)
})
tests['the offer makes way for Claude, and comes back the next time'] = () => world(async ({ page, env }) => {
  await page.locator('.tourlist').waitFor(); const c = await claude(env, 'shop')
  try { const r = await c.callTool({ name: 'add_project', arguments: { name: 'From Claude' } }); assert.ok(!r.isError, r.content[0].text) } finally { await c.close() }
  await page.waitForTimeout(6500); assert.equal(await page.locator('.tourlist').count(), 0); await page.reload(); await page.locator('.tourlist').waitFor()
}, { remember: null })
tests['from boards side by side, practice covers both'] = () => world(async ({ page, url, home }) => {
  await page.evaluate(() => fetch('/api/files', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Second', board: { nodes: [], edges: [] } }) }))
  await page.goto(`${url}/?file=Example&file=Second`); const left = page.frameLocator('iframe[name="pane-0"]'); await left.locator('.part').first().waitFor(); await page.waitForTimeout(900); const before = await files(home)
  await left.locator('header > [data-do="tours"]').click(); await left.locator('[data-start="take"]').click(); const p = page.frameLocator('iframe.practice-frame'); await quick(p); assert.equal((await page.locator('iframe.practice-frame').boundingBox()).width, 1500)
  await p.locator('[data-do="add-project"]').click(); await page.waitForTimeout(900); await leave(page, p); assert.equal(await page.locator('iframe').count(), 2); assert.equal(page.url(), `${url}/?file=Example&file=Second`); assert.equal(await left.locator('.react-flow__node-project').count(), 2); assert.deepEqual(await files(home), before)
})

const todo = Object.entries(tests).filter(([n]) => !only || n.includes(only))
const results = await Promise.all(todo.map(async ([name, run]) => { const t = Date.now(); try { await run(); return `ok    ${name} (${((Date.now() - t) / 1000).toFixed(1)} s)` } catch (e) { process.exitCode = 1; return `FAIL  ${name}\n      ${String(e.stack ?? e).split('\n').slice(0, 7).join('\n      ')}` } }))
console.log(results.join('\n'))
await browser.close()
