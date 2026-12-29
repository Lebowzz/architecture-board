// Runs the real server and app in a real browser, on a temporary data folder.
import { chromium } from 'playwright-core'
import { spawn } from 'node:child_process'
import { mkdtemp, readFile, readdir, rm, mkdir, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import WebSocket from 'ws'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'

const root = path.resolve(import.meta.dirname, '..')
const only = process.argv[2]
const launch = async () => { for (const channel of ['msedge', 'chrome']) try { return await chromium.launch({ channel }) } catch { /* next */ } throw new Error('This test needs Edge or Chrome.') }
const browser = await launch()

async function world(job, view = 'boxes') {
  const home = await mkdtemp(path.join(os.tmpdir(), 'archboard-'))
  const env = { ...process.env, ARCHBOARD_HOME: home, ARCHBOARD_PORT: '0', ARCHBOARD_AUTO_MS: '1500', ARCHBOARD_UPDATES: 'off' }
  const server = spawn(process.execPath, [path.join(root, 'server/index.mjs')], { env, stdio: ['ignore', 'pipe', 'inherit'] })
  const url = await new Promise((ok, no) => { server.stdout.on('data', (d) => { const m = /http:\/\/127\.0\.0\.1:\d+/.exec(d); if (m) ok(m[0]) }); server.on('exit', () => no(new Error('server stopped'))) })
  const context = await browser.newContext({ viewport: { width: 1500, height: 950 } }), page = await context.newPage(), errors = []
  await context.addInitScript((v) => { if (!localStorage.getItem('view')) localStorage.setItem('view', v); localStorage.setItem('tours', '{"offer":"done"}') }, view)
  page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => m.type() === 'error' && !/ (400|422) \(/.test(m.text()) && errors.push(m.text()))
  try {
    await page.goto(url)
    await page.locator('.part').first().waitFor()
    await page.waitForTimeout(700)
    await job({ page, url, home, env, disk: async (n = 'Example') => { const f = JSON.parse(await readFile(path.join(home, `${n}.board.json`), 'utf8')); return { ...f, board: f.content ?? f.board } } })
    assert.deepEqual(errors, [], 'errors in the page')
  } finally { await context.close(); const gone = new Promise((r) => server.on('exit', r)); server.kill(); await gone; await rm(home, { recursive: true, force: true, maxRetries: 5 }) }
}
const part = (page, name) => page.locator('.react-flow__node-part', { hasText: name }).first()
const middle = async (l) => { const b = await l.boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 } }
const drag = async (page, a, b) => { await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 6 }); await page.mouse.move(b.x, b.y, { steps: 8 }); await page.mouse.up() }
const find = (file, name) => file.board.nodes.filter((n) => n.data.label === name)
const projectOf = (file, n) => { while (n && n.type !== 'project') n = file.board.nodes.find((m) => m.id === n.parentId); return n?.data.label }
const saved = async (page) => { await page.waitForTimeout(250); await page.locator('.saved.saved').waitFor({ state: 'attached' }); await page.waitForFunction(() => document.querySelector('.saved')?.textContent === 'Saved') }
/** A board as text, whether or not it has been saved again since. */
const tidy = (v) => (Array.isArray(v) ? v.map(tidy) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([, x]) => x !== '' && x !== false && !(Array.isArray(x) && !x.length)).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => [k, tidy(x)])) : v)
const same = (b) => JSON.stringify(tidy({ nodes: b.nodes, edges: b.edges.map((e) => [e.source, e.target, e.data ?? {}]) }))
/** All pages here share one clipboard, so tests that use it take turns. */
let turn = Promise.resolve()
const inTurn = (run) => { const mine = turn.then(run); turn = mine.catch(() => {}); return mine }
/** A Claude session in a folder that is paired with these boards. It must never open a real window. */
async function claude(env, name, boards) {
  const folder = path.join(env.ARCHBOARD_HOME, name), c = new Client({ name: 'test', version: '1' })
  await c.connect(new StdioClientTransport({ command: process.execPath, args: [path.join(root, 'mcp/index.mjs')], env: { ...env, CLAUDE_PROJECT_DIR: folder, ARCHBOARD_LAUNCH: JSON.stringify([process.execPath, '-e', 'process.exit(1)']) } }))
  if (boards) await c.callTool({ name: 'use_boards', arguments: { names: boards } })
  return c
}
/** Real windows next to each other, each at its own place on the screen. */
async function windows(url, addresses, view = 'flow') {
  const context = await browser.newContext({ viewport: null }), pages = [], errors = []; context.setDefaultTimeout(8000)
  await context.addInitScript((v) => { if (!localStorage.getItem('view')) localStorage.setItem('view', v); localStorage.setItem('tours', '{"offer":"done"}') }, view)
  const start = await context.newPage(); await start.goto(url + '/api/health')
  for (const [i, a] of addresses.entries()) {
    const [p] = await Promise.all([context.waitForEvent('page'), start.evaluate((u) => { window.open(u, '_blank', 'popup,width=900,height=800') }, url + a)]), s = await context.newCDPSession(p), { windowId } = await s.send('Browser.getWindowForTarget')
    p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => m.type() === 'error' && !m.text().includes('409 (Conflict)') && errors.push(m.text())) // Saving at the same moment is refused once, and then done again.
    await s.send('Browser.setWindowBounds', { windowId, bounds: { left: i * 1100, top: 0, width: 1100, height: 900 } }); await p.locator('.part').first().waitFor(); pages.push(p)
  }
  await start.close(); await pages[0].waitForTimeout(500)
  for (const p of pages) await p.locator('.react-flow__controls-fitview').click(); await pages[0].waitForTimeout(500)
  /** From a place in one window to a place in another, with the button held all the way. */
  const across = async (a, from, b, to, during) => {
    const at = (p) => p.evaluate(() => ({ x: screenX + (outerWidth - innerWidth) / 2, y: screenY + outerHeight - innerHeight - (outerWidth - innerWidth) / 2 })), A = await at(a), B = await at(b)
    await a.mouse.move(from.x, from.y); await a.mouse.down(); await a.mouse.move(from.x + 30, from.y + 10, { steps: 4 }); await a.mouse.move(to.x + B.x - A.x, to.y + B.y - A.y, { steps: 12 }); await a.waitForTimeout(150); await during?.(); await a.mouse.up(); await a.waitForTimeout(400)
  }
  return { context, pages, errors, across }
}
/** Chooses what dragging to another project does. Those choices are under a button. */
const take = async (p, what) => { await p.locator('[data-do="drag-options"]').click(); await p.locator(`[data-take="${what}"]`).click() }
const areaSpot = async (page, name) => { const b = await page.locator('.react-flow__node-area', { hasText: name }).first().boundingBox(); return b }

const tests = {
  'drag between projects, undo, copy mode': () => world(async ({ page, disk }) => {
    const target = async () => { const b = await page.locator('.react-flow__node-project').nth(1).boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height * 0.86 } }
    await take(page, 'move')
    await drag(page, await middle(part(page, 'Card payments')), await target()); await saved(page)
    let f = await disk(); assert.equal(projectOf(f, find(f, 'Card payments')[0]), 'Shop next'); assert.equal(find(f, 'Card payments')[0].data.from, 'Shop today')
    assert.ok(f.board.edges.some((e) => e.target === find(f, 'Card payments')[0].id), 'keeps its connections')
    await page.keyboard.press('Control+z'); await saved(page)
    f = await disk(); assert.equal(projectOf(f, find(f, 'Card payments')[0]), 'Shop today')
    await take(page, 'copy')
    await drag(page, await middle(part(page, 'Card payments')), await target()); await saved(page)
    f = await disk(); assert.deepEqual(find(f, 'Card payments').map((n) => projectOf(f, n)).sort(), ['Shop next', 'Shop today'])
  }),
  'flow view: order, trail, connecting, and nothing saved moves': () => world(async ({ page, disk }) => {
    const places = (f) => f.board.nodes.map((n) => [n.id, n.position, n.parentId, n.width]), x = async (id) => (await page.locator(`.react-flow__node[data-id="${id}"]`).boundingBox()).x
    let f = await disk(); const before = places(f), n = f.board.edges.length
    for (const e of f.board.edges.filter((e) => e.target !== 's3')) assert.ok(await x(e.source) < await x(e.target), `${e.source} is left of ${e.target}`)
    const box = (id) => page.locator(`.react-flow__node[data-id="${id}"]`).boundingBox()
    // Every column holds one role, supporting parts stand below, and main ones are bigger.
    assert.ok((await box('s11')).x > (await box('s9')).x, 'outside systems come after data'); assert.ok((await box('s3')).y > (await box('s9')).y, 'sign-in is below the flow')
    assert.equal(await page.locator('.column b', { hasText: 'Outside systems' }).count(), 1)
    const small = (await box('s2')).width; assert.ok((await box('s3')).width < small)
    assert.equal(await page.locator('.react-flow__node-area').count(), 0)
    await page.getByRole('button', { name: 'Shop today' }).first().click(); await page.waitForTimeout(700)
    await page.locator('.react-flow__node[data-id="s5"]').click(); await page.waitForTimeout(250)
    for (const id of ['s1', 's2', 's4', 's5', 's9']) assert.equal(await page.locator(`.react-flow__node[data-id="${id}"] .part.dim`).count(), 0, `${id} is bright`)
    for (const id of ['s6', 's7', 's11']) assert.equal(await page.locator(`.react-flow__node[data-id="${id}"] .part.dim`).count(), 1, `${id} fades`)
    await page.locator('.details h3', { hasText: 'Comes before' }).waitFor()
    const was = (await box('s5')).width; await page.locator('[data-level="main"]').click(); await page.waitForTimeout(200); assert.ok((await box('s5')).width > was * 1.3); await page.keyboard.press('Control+z')
    const from = page.locator('.react-flow__node[data-id="s7"]'); await from.hover()
    await drag(page, await middle(from.locator('.react-flow__handle-right')), await middle(page.locator('.react-flow__node[data-id="s8"]'))); await saved(page)
    f = await disk(); assert.equal(f.board.edges.length, n + 1, 'connected'); assert.deepEqual(places(f), before, 'saved places stay')
    assert.ok(!JSON.stringify(f.board).includes('route'), 'the drawing is not saved')
    await page.locator('[data-view="boxes"]').click(); await page.locator('.react-flow__node-area').first().waitFor(); await page.waitForTimeout(700); await saved(page)
    assert.deepEqual(places(await disk()), before)
  }, 'flow'),
  'design patterns: tag, save, point out': () => world(async ({ page, disk }) => {
    await page.locator('.react-flow__node[data-id="s4"]').click(); await page.locator('#d-pattern').selectOption('adapter')
    await page.locator('.react-flow__node[data-id="s4"] .pattern', { hasText: 'Adapter' }).waitFor(); await saved(page)
    assert.equal((await disk()).board.nodes.find((n) => n.id === 's4').data.pattern, 'adapter')
    await page.reload(); await page.locator('[data-do="patterns"]').click(); await page.locator('[data-pattern="adapter"]').click(); await page.waitForTimeout(250)
    assert.deepEqual(await page.locator('.part:not(.dim)').evaluateAll((l) => l.map((x) => x.closest('.react-flow__node').dataset.id)), ['s4'])
    await page.keyboard.press('Escape'); await page.waitForTimeout(100); assert.equal(await page.locator('.part.dim').count(), 0)
  }, 'flow'),
  'built with: write down, offer, highlight, find, keep': () => world(async ({ page, disk, url }) => {
    const node = (id) => page.locator(`.react-flow__node[data-id="${id}"]`), tech = async (id) => (await disk()).board.nodes.find((n) => n.id === id).data.tech, lit = () => page.locator('.part:not(.dim)').evaluateAll((l) => l.map((x) => x.closest('.react-flow__node').dataset.id).sort())
    await node('s8').click(); const field = page.locator('#d-tech')
    // A click on what is offered for this kind of component, a known name with its version, and one nobody knows.
    await page.locator('#tech-offers [data-tech="SendGrid"]').click(); await field.fill('python 3.12'); await page.keyboard.press('Enter')
    await field.fill('Our mail kit'); await page.locator('.offers p', { hasText: 'Our mail kit' }).waitFor(); await page.locator('#tech-offers button', { hasText: 'Library' }).click(); await saved(page)
    assert.deepEqual(await tech('s8'), [{ kind: 'language', name: 'Python', version: '3.12' }, { kind: 'library', name: 'Our mail kit' }, { kind: 'product', name: 'SendGrid' }])
    // The same thing is offered once more only while it is not there yet, and a version can be changed.
    await field.fill('sendgrid'); assert.equal(await page.locator('#tech-offers button').count(), 0); await field.fill('')
    await page.getByLabel('Version of SendGrid').fill('4'); await page.keyboard.press('Enter'); await saved(page); assert.equal((await tech('s8'))[2].version, '4')
    await page.getByLabel('Remove Our mail kit').click(); await saved(page); assert.equal((await tech('s8')).length, 2); await page.keyboard.press('Control+z'); await saved(page); assert.equal((await tech('s8')).length, 3)
    await page.keyboard.press('Escape'); await page.reload(); await page.locator('[data-do="patterns"]').click(); await page.locator('[data-pattern="tech:language:python"]').click(); await page.waitForTimeout(250)
    assert.deepEqual(await lit(), ['n4', 'n5', 's8']); assert.equal(await node('s8').locator('.techhit').textContent(), 'Python 3.12')
    await page.keyboard.press('Escape'); await page.waitForTimeout(100); assert.equal(await page.locator('.part.dim').count(), 0)
    await node('n5').click(); await page.locator('[data-do="tech-spot"]').first().click(); await page.waitForTimeout(250); assert.deepEqual(await lit(), ['n4', 'n5', 's8']); await page.keyboard.press('Escape')
    // Gone from the board, so nothing stays dimmed.
    await page.locator('[data-do="patterns"]').click(); await page.locator('[data-pattern="tech:product:rabbitmq"]').click(); await page.locator('.part.dim').first().waitFor()
    await node('n6').click(); await page.getByLabel('Remove RabbitMQ').click(); await page.keyboard.press('Escape'); await page.waitForTimeout(250); assert.equal(await page.locator('.part.dim').count(), 0)
    await page.locator('#find-board').fill('postgres'); await page.locator('.find button', { hasText: 'Orders' }).first().waitFor()
  }, 'flow'),
  'built with: Claude, copies, and older apps': () => world(async ({ page, disk, env, home }) => {
    const c = await claude(env, 'shop', ['Example']), run = async (name, args = {}) => { const r = await c.callTool({ name, arguments: args }); if (r.isError) throw new Error(r.content[0].text); return JSON.parse(r.content[0].text) }
    try {
      // Known names need no kind and get their usual spelling. Others do.
      await run('update', { id: 's10', built_with: [{ name: 'amazon s3' }, { name: 'Our uploader', is: 'library', version: '2.1' }] })
      await assert.rejects(run('update', { id: 's10', built_with: [{ name: 'Whatsit' }] }), /Say what .Whatsit. is/); await assert.rejects(run('update', { id: 'shop', built_with: [{ name: 'Python' }] }), /Only a component/)
      const { ids } = await run('add_many', { components: [{ ref: 'q', kind: 'queue', name: 'Mail queue', built_with: [{ name: 'Azure Service Bus' }], in: 'shop-run' }] }).then(() => run('get_board')).then((b) => ({ ids: b.components }))
      assert.deepEqual(ids.find((x) => x.name === 'Mail queue').built_with, [{ is: 'product', name: 'Azure Service Bus' }]); assert.deepEqual(ids.find((x) => x.id === 's10').built_with, [{ is: 'library', name: 'Our uploader', version: '2.1' }, { is: 'product', name: 'Amazon S3' }])
      await run('move', { ids: ['s10'], to: 'next-data', copy: true }); await saved(page); assert.deepEqual(find(await disk(), 'Product photos').map((n) => n.data.tech?.length), [2, 2], 'a copy keeps it')
      // An app from before this finds no board in the file, and refuses it instead of losing the details.
      assert.ok(!JSON.parse(await readFile(path.join(home, 'Example.board.json'), 'utf8')).board)
      await run('update', { id: 's10', built_with: [] }); await saved(page); assert.equal((await disk()).board.nodes.find((n) => n.id === 's10').data.tech, undefined)
    } finally { await c.close() }
  }, 'flow'),
  'links are drawn in a window that is hidden behind others': () => world(async ({ page, disk }) => {
    // Such a window gets no resize events.
    await page.addInitScript(() => { window.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } })
    await page.reload(); await page.locator('.part').first().waitFor({ state: 'attached' }); await page.waitForTimeout(700)
    assert.equal(await page.locator('path.link').count(), (await disk()).board.edges.length)
  }, 'flow'),
  'add from the library, edit, connect, remove, reload': () => world(async ({ page, disk }) => {
    await page.getByRole('button', { name: 'Shop next' }).first().click(); await page.waitForTimeout(700)
    const a = await areaSpot(page, 'Storage'), all = await page.locator('.react-flow__node-area', { hasText: 'Storage' }).all()
    const box = await all.at(-1).boundingBox(); assert.ok(a)
    await page.locator('[data-kind="queue"]').dragTo(page.locator('.react-flow__pane'), { targetPosition: { x: box.x - 244 + box.width * 0.84, y: box.y - 53 + box.height * 0.6 }, force: true })
    await page.locator('#d-name').fill('Returns queue')
    await page.getByRole('button', { name: 'Rework' }).click(); await saved(page)
    let f = await disk(), q = find(f, 'Returns queue')[0]
    assert.equal(q.data.kind, 'queue'); assert.equal(q.data.status, 'rework'); assert.equal(projectOf(f, q), 'Shop next')
    await page.keyboard.press('Escape'); await page.locator('.react-flow__pane').click({ position: { x: 5, y: 400 } })
    const from = part(page, 'Orders').page().locator('.react-flow__node-part', { hasText: 'Order service' }).first(); await from.hover()
    const n = f.board.edges.length
    await drag(page, await middle(from.locator('.react-flow__handle-bottom')), await middle(part(page, 'Returns queue'))); await saved(page)
    f = await disk(); assert.equal(f.board.edges.length, n + 1, 'connected')
    await page.locator('#find-board').fill('Returns queue'); await page.keyboard.press('Enter'); await page.waitForTimeout(500); await part(page, 'Returns queue').click(); await page.keyboard.press('Delete'); await saved(page)
    f = await disk(); assert.equal(find(f, 'Returns queue').length, 0); assert.equal(f.board.edges.length, n)
    await page.getByRole('button', { name: '+ Project' }).click(); await saved(page); await page.reload(); await page.locator('.part').first().waitFor()
    assert.equal(await page.locator('.react-flow__node-project').count(), 3)
  }),
  'autosave versions, look, go back': () => world(async ({ page, disk }) => {
    const rename = async (to) => { await part(page, /./).waitFor(); await page.locator('.react-flow__node-part').first().click(); await page.locator('#d-name').fill(to); await saved(page) }
    await rename('First'); await page.waitForTimeout(1700); await rename('Second')
    await page.locator('[data-do="versions"]').click()
    await page.locator('#version-name').fill('Before the big change'); await page.getByRole('button', { name: 'Save version' }).click()
    await page.locator('.timeline li', { hasText: 'Before the big change' }).waitFor()
    assert.ok(await page.locator('.timeline li', { hasText: 'Autosave' }).count() >= 2, 'autosaves are kept')
    await page.locator('[data-do="versions"]').click(); await rename('Third'); await page.locator('[data-do="versions"]').click()
    await page.locator('.timeline button', { hasText: 'Before the big change' }).click()
    await page.locator('.part', { hasText: 'Second' }).waitFor()
    assert.equal(find(await disk(), 'Third').length, 1, 'looking changes nothing on disk')
    await page.getByRole('button', { name: 'Go back to this version' }).click(); await page.waitForTimeout(600)
    const f = await disk(); assert.equal(find(f, 'Second').length, 1); assert.equal(find(f, 'Third').length, 0)
    await page.locator('.timeline li', { hasText: 'Before going back' }).waitFor()
  }),
  'files, and two windows on one board': () => world(async ({ page, home, url, disk }) => {
    await page.locator('[data-do="files"]').click(); await page.getByRole('button', { name: 'New board' }).click()
    await page.locator('#ask').fill('../bad'); await page.getByRole('button', { name: 'OK' }).click(); await page.locator('.bad').waitFor()
    await page.locator('#ask').fill('Mine'); await page.getByRole('button', { name: 'OK' }).click()
    await page.waitForFunction(() => document.title === 'Mine – Architecture board' && document.querySelector('[data-do="files"]').textContent === 'Mine' && document.querySelectorAll('.react-flow__node-project').length === 1); await saved(page)
    assert.equal((await disk('Mine')).board.nodes.length, 1); assert.ok((await disk()).board.nodes.length > 10, 'the other board is untouched')
    const two = await page.context().newPage(); await two.goto(`${url}/?file=Mine`); await two.locator('.react-flow__node-project').waitFor(); await two.waitForTimeout(500)
    await two.getByRole('button', { name: '+ Project' }).click(); await saved(two)
    await page.waitForFunction(() => document.querySelectorAll('.react-flow__node-project').length === 2, null, { timeout: 5000 }); await two.close()
    page.once('dialog', (d) => d.accept()); await page.locator('[data-do="files"]').click(); await page.getByRole('button', { name: 'Delete' }).click()
    await page.waitForFunction(() => document.querySelector('[data-do="files"]').textContent === 'Example'); assert.equal((await readdir(path.join(home, '.trash'))).length, 1)
  }),
  'each Claude folder keeps to its own board': () => world(async ({ page, url, env, home, disk }) => {
    // Many programs pairing folders at the same moment: none is lost.
    const pairs = Array.from({ length: 8 }, (_, i) => new Promise((r) => spawn(process.execPath, ['--input-type=module', '-e', `import { pair } from ${JSON.stringify(pathToFileURL(path.join(root, 'server/files.mjs')).href)}; await pair(${JSON.stringify(path.join(home, `many-${i}`))}, ['Example'])`], { env, stdio: 'inherit' }).on('exit', r)))
    assert.deepEqual(await Promise.all(pairs), Array(8).fill(0)); assert.equal(Object.keys(JSON.parse(await readFile(path.join(home, '.folders.json'), 'utf8'))).length, 8)
    const post = (p, method, b) => page.evaluate(([p, method, b]) => fetch('/api/' + p, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }).then((r) => r.json()), [p, method, b])
    await post('files', 'POST', { name: 'Bank', board: { nodes: [], edges: [] } })
    const two = await page.context().newPage(); await two.goto(`${url}/?file=Bank`); await two.waitForFunction(() => document.title.startsWith('Bank')); await two.waitForTimeout(400)
    const [a, b, none] = await Promise.all([claude(env, 'shop', ['Example']), claude(env, 'bank', ['Bank']), claude(env, 'other')])
    const call = async (c, name, args = {}) => { const r = await c.callTool({ name, arguments: args }), t = r.content[0].text; if (r.isError) throw new Error(t); return JSON.parse(t) }
    try {
      await assert.rejects(call(none, 'add_project', { name: 'Lost' }), /no board yet/)
      // Both at once, while the person has the other window in front.
      await two.bringToFront(); await two.mouse.click(700, 850)
      await Promise.all([call(a, 'add_project', { name: 'From shop' }), call(b, 'add_project', { name: 'From bank' }), call(a, 'add_project', { name: 'From shop 2' })]); await saved(page); await saved(two)
      const names = async (n) => (await disk(n)).board.nodes.filter((x) => x.type === 'project').map((x) => x.data.label)
      assert.deepEqual(await names('Bank'), ['From bank']); assert.deepEqual((await names('Example')).filter((n) => n !== 'From bank').length, 4); assert.ok(!(await names('Example')).includes('From bank'))
      await assert.rejects(call(a, 'get_board', { board: 'Bank' }), /does not work with/)
      // An old session that does not say which board it means is refused, not guessed.
      const { token } = JSON.parse(await readFile(path.join(home, '.server.json'), 'utf8')), old = new WebSocket(`${url.replace('http', 'ws')}/ws?role=controller&token=${token}`), said = await new Promise((r) => { old.on('open', () => old.send('{"id":"1","cmd":"add_project","args":{"name":"Lost"}}')); old.on('message', (m) => r(JSON.parse(m))) }); old.close(); assert.match(said.error, /Several boards/)
      // One session for both, on request.
      await call(b, 'use_boards', { names: ['Bank', 'Example'], only_this_session: true }); assert.equal((await call(b, 'get_board', { board: 'Example' })).file, 'Example'); assert.equal((await call(b, 'get_board', { board: 'Bank' })).projects.length, 1); await assert.rejects(call(b, 'get_board'), /Say which/)
      // In a window nobody sees it still works, and quickly.
      await two.evaluate(() => Object.defineProperty(document, 'hidden', { get: () => true })); const t = Date.now(); await call(b, 'add_project', { name: 'Unseen', board: 'Bank' }); assert.ok(Date.now() - t < 2500)
      // Another name for a board keeps the pair, in every window; the menu shows the folder and can end it.
      await post('files/Bank', 'PATCH', { name: 'Savings' }); await two.waitForFunction(() => document.title.startsWith('Savings')); await two.getByRole('button', { name: '+ Project' }).click(); await saved(two); assert.equal((await names('Savings')).length, 3)
      await call(b, 'use_boards', { names: ['Savings'] }); assert.equal((await call(b, 'get_board')).file, 'Savings')
      await two.locator('[data-do="files"]').click(); await two.locator('.folder', { hasText: 'bank' }).getByRole('button').click(); await two.locator('.folder').waitFor({ state: 'detached' }); await assert.rejects(call(b, 'get_board'), /no board yet/)
    } finally { await Promise.all([a.close(), b.close(), none.close()]) }
  }),
  'flow: removing or replacing something in the middle keeps the rest in order': () => world(async ({ page, disk }) => {
    const at = (id) => page.locator(`.react-flow__node[data-id="${id}"]`), xs = () => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.react-flow__node-part')].map((n) => [n.dataset.id, +n.style.transform.match(/-?[\d.]+/)[0]])))
    const menu = async (id, text) => { await at(id).click({ button: 'right' }); await page.locator('.rightmenu').getByRole('menuitem', { name: text }).click() }, links = async () => (await disk()).board.edges.map((e) => `${e.source}>${e.target}`).sort()
    const first = await xs(), f0 = await disk(), was = same(f0.board), parts = f0.board.nodes.filter((n) => n.type === 'part' && n.id.startsWith('s')).map((n) => n.id)
    // s4 is Orders: emails, stock, payments and the database come after it.
    const after = f0.board.edges.filter((e) => e.source === 's4').map((e) => e.target); assert.ok(after.length > 2)
    await at('s4').click(); assert.ok(await page.locator('.stream').count() > 3, 'data moves along what is lit'); await page.keyboard.press('Delete'); await page.waitForTimeout(700); let now = await xs(); const rest = parts.filter((p) => p !== 's4' && p !== 's3')
    for (const t of after) assert.ok(now[t] > now.s2, `${t} still comes after the web shop`); const swapped = rest.flatMap((a) => rest.filter((b) => first[a] < first[b] - 1 && now[a] > now[b] + 1).map((b) => `${a} ${first[a]}>${now[a]} / ${b} ${first[b]}>${now[b]}`)); assert.deepEqual(swapped, [], 'nothing changes sides')
    await saved(page); await page.reload(); await page.locator('.part').first().waitFor(); await page.waitForTimeout(600); assert.deepEqual(await xs(), now, 'also after opening it again')
    // A real connection counts for more than the remembered order, and undo brings all of it back.
    await at('s8').click({ button: 'right' }); if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS }); await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter'); await page.locator('.pickbar', { hasText: 'connects to' }).waitFor(); await at('s9').click(); await saved(page); assert.ok((await links()).includes('s8>s9')); assert.equal(await page.locator('.pickbar').count(), 0)
    await menu('s8', 'Connect to…'); await at('s9').click(); await page.locator('.toast', { hasText: 'already connected' }).waitFor()
    await menu('s8', 'Connect to…'); await page.keyboard.press('Escape'); assert.equal(await page.locator('.pickbar').count(), 0)
  }, 'flow'),
  'right-click: join, replace, mark, areas and connections': () => world(async ({ page, disk }) => {
    const at = (id) => page.locator(`.react-flow__node[data-id="${id}"]`), menu = async (id, text, role = 'menuitem') => { await at(id).click({ button: 'right' }); await page.locator('.rightmenu').getByRole(role, { name: text, exact: true }).click() }
    const f0 = await disk(), was = same(f0.board), edges = async () => (await disk()).board.edges.map((e) => `${e.source}>${e.target}`), into = f0.board.edges.filter((e) => e.target === 's4').map((e) => e.source), out = f0.board.edges.filter((e) => e.source === 's4').map((e) => e.target)
    await menu('s4', 'Remove, and join what is around it'); await saved(page); let e = await edges(); for (const a of into) for (const b of out) assert.ok(e.includes(`${a}>${b}`), `${a} to ${b}`); assert.equal(new Set(e).size, e.length)
    await page.keyboard.press('Control+z'); await saved(page); assert.equal(same((await disk()).board), was)
    // Search takes the place of Orders, with its connections.
    await menu('s6', 'Take the place of…'); await at('s4').click(); await saved(page); let f = await disk(); e = await edges(); assert.equal(find(f, 'Orders').filter((n) => projectOf(f, n) === 'Shop today').length, 0); for (const b of out.filter((x) => x !== 's6')) assert.ok(e.includes(`s6>${b}`)); assert.equal(new Set(e).size, e.length)
    await page.keyboard.press('Control+z'); await saved(page); assert.equal(same((await disk()).board), was)
    await menu('s6', 'Take the place of…'); await at('n5').click(); await page.locator('.toast', { hasText: 'same project' }).waitFor(); await page.keyboard.press('Escape')
    await menu('s4', 'Rework', 'menuitemradio'); await saved(page); assert.equal((await disk()).board.nodes.find((n) => n.id === 's4').data.status, 'rework')
    // A connection to an area is made in Boxes and stays visible in Flow, where removing it leaves what is inside alone.
    await page.locator('[data-view="boxes"]').click(); await page.waitForTimeout(700); const area = f0.board.nodes.find((n) => n.type === 'area' && n.parentId === f0.board.nodes.find((p) => p.data.label === 'Shop today').id && f0.board.nodes.some((m) => m.id === 's4' && m.parentId === n.id)).id, count = f0.board.nodes.length
    await menu('s1', 'Connect to…'); await at(area).locator('.boxhead').click(); await saved(page); assert.ok((await edges()).includes(`s1>${area}`))
    await page.locator('[data-view="flow"]').click(); await page.waitForTimeout(700); await at(area).locator('.part').waitFor(); await menu(area, 'Remove its connections'); await saved(page); f = await disk(); assert.equal(f.board.nodes.length, count); assert.equal(await at(area).count(), 0)
    // The empty board, and text fields, which keep the browser's own menu.
    const pane = await page.locator('.react-flow__pane').boundingBox(); await page.mouse.click(pane.x + pane.width / 2, pane.y + 8, { button: 'right' }); await page.locator('.rightmenu', { hasText: 'Show everything' }).waitFor(); await page.keyboard.press('Escape'); assert.equal(await page.locator('.rightmenu').count(), 0)
    assert.deepEqual(await page.evaluate(() => ['.find input', 'header'].map((q) => !document.querySelector(q).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })))), [false, true])
    // Zoomed out, the dots to drag from can still be hit.
    await at('s4').hover(); assert.ok((await at('s4').locator('.react-flow__handle').first().boundingBox()).width >= 7)
  }, 'flow'),
  'put a project back after something moved away': () => world(async ({ page, env, disk }) => {
    const at = (id) => page.locator(`.react-flow__node[data-id="${id}"]`), inside = (f, name) => f.board.nodes.filter((n) => n.type !== 'project' && projectOf(f, n) === name), edges = (f) => f.board.edges.map((e) => `${e.source}>${e.target}`).sort()
    const mine = (f, name) => { const ids = new Set(inside(f, name).map((n) => n.id)); return JSON.stringify(tidy([inside(f, name).map((n) => [n.id, n.parentId, n.position, { ...n.data, after: undefined }]).sort((a, b) => (a[0] < b[0] ? -1 : 1)), f.board.edges.filter((e) => ids.has(e.source) || ids.has(e.target)).map((e) => [e.source, e.target, e.data ?? {}]).sort()])) }
    const f0 = await disk(), today = mine(f0, 'Shop today'), next = mine(f0, 'Shop next')
    // Orders moves to the other project, and then the first project changes a little.
    const move = async () => { await take(page, 'move'); await drag(page, await middle(at('s4')), await middle(at('n5'))); await page.locator('.toast', { hasText: 'Moved Orders' }).waitFor(); await page.waitForTimeout(700) }
    await move(); await at('s2').click(); await page.locator('#d-name').fill('Web shop 2'); await saved(page); let f = await disk(); assert.notEqual(mine(f, 'Shop today'), today)
    // Bring it back from the component itself: the other project keeps a copy, and the later change stays.
    await at('s4').click(); await page.locator('[data-do="bring-back"]').click(); await page.locator('.states button[aria-pressed="true"]', { hasText: 'Before moving Orders to Shop next' }).waitFor(); assert.ok(await page.locator('.choice').evaluateAll((l) => l.length && l.every((c) => { const i = c.querySelector('input').getBoundingClientRect(), t = c.querySelector('b').getBoundingClientRect(); return i.width < 30 && t.left - i.right < 20 })), 'each choice sits beside its words'); if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS })
    await page.locator('[data-do="put-back"]').click(); await page.locator('.putback').waitFor({ state: 'detached' }); await saved(page); f = await disk()
    assert.equal(find(f, 'Orders').filter((n) => n.type === 'part' && n.data.kind === find(f0, 'Orders').find((x) => x.id === 's4').data.kind).length, 2); assert.equal(projectOf(f, f.board.nodes.find((n) => n.id === 's4')), 'Shop today'); assert.equal(f.board.nodes.find((n) => n.id === 's2').data.label, 'Web shop 2')
    f.board.nodes.find((n) => n.id === 's2').data.label = 'Web shop'; assert.equal(mine(f, 'Shop today'), today, 'as fresh as before, with its connections')
    const copy = inside(f, 'Shop next').find((n) => n.data.label === 'Orders' && n.data.from === 'Shop today'); assert.ok(copy && edges(f).includes(`n5>${copy.id}`), 'the copy keeps its place'); const old = new Set(inside(f, 'Shop today').map((n) => n.id)); assert.ok(!f.board.edges.some((e) => (e.source === copy.id && old.has(e.target)) || (e.target === copy.id && old.has(e.source))), 'and has nothing to do with the first project any more')
    await page.keyboard.press('Control+z'); await saved(page); f = await disk(); assert.equal(projectOf(f, f.board.nodes.find((n) => n.id === 's4')), 'Shop next')
    // Everything back, and out of the other project: both are as they were.
    await page.locator('.react-flow__node-project .boxhead', { hasText: 'Shop today' }).click(); await page.locator('[data-do="put-back-ask"]').click(); await page.locator('[data-state^="Before moving Orders"]').click(); await page.locator('[data-choose="all"]').check(); await page.locator('[data-choose="out"]').check(); await page.locator('[data-do="put-back"]').click(); await page.locator('.putback').waitFor({ state: 'detached' }); await saved(page)
    f = await disk(); assert.equal(mine(f, 'Shop today'), today); assert.equal(mine(f, 'Shop next'), next); assert.deepEqual(edges(f), edges(f0))
    // The same for Claude, which first gets the states to choose from.
    await move(); await saved(page); const c = await claude(env, 'shop', ['Example']), call = async (name, args) => { const r = await c.callTool({ name, arguments: args }); assert.ok(!r.isError, r.content[0].text); return JSON.parse(r.content[0].text) }
    try { const id = f.board.nodes.find((n) => n.data.label === 'Shop today').id, { choices } = await call('put_back_project', { project: id }), one = choices.find((x) => x.label.startsWith('Before moving Orders')); assert.deepEqual(one.missing_now, [{ name: 'Orders', now_in: 'Shop next' }]); assert.deepEqual((await call('put_back_project', { project: id, version: one.version, take_out: true })).brought_back, ['s4']) } finally { await c.close() }
    await saved(page); f = await disk(); assert.equal(mine(f, 'Shop today'), today); assert.equal(find(f, 'Orders').length, find(f0, 'Orders').length)
  }, 'flow'),
  'copy, move, bring back and put back from the right-click menu': () => world(async ({ page, disk }) => {
    const at = (id) => page.locator(`.react-flow__node[data-id="${id}"]`), where = (f, id) => projectOf(f, f.board.nodes.find((n) => n.id === id)), copies = (f) => f.board.nodes.filter((n) => n.type === 'part' && n.data.from === 'Shop today' && n.data.label === 'Orders' && projectOf(f, n) === 'Shop next').length, edges = (f) => f.board.edges.map((e) => `${e.source}>${e.target}`).sort()
    const menu = async (id, text) => { await at(id).click({ button: 'right' }); await page.locator('.rightmenu').getByRole('menuitem', { name: text, exact: true }).click() }, undo = async () => { await page.keyboard.press('Control+z'); await saved(page) }
    const f0 = await disk(), n0 = copies(f0); let f
    await menu('s4', 'Copy to Shop next'); await saved(page); f = await disk(); assert.equal(copies(f), n0 + 1); assert.equal(where(f, 's4'), 'Shop today'); await undo()
    await menu('s4', 'Move to Shop next'); await saved(page); f = await disk(); assert.equal(where(f, 's4'), 'Shop next'); await page.waitForTimeout(700)
    await at('s4').click({ button: 'right' }); await page.waitForTimeout(400); assert.ok(await page.locator('.rightmenu > button span').evaluateAll((l) => l.every((e) => e.scrollWidth <= e.clientWidth)), 'no words are cut off'); if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS }); await page.keyboard.press('Escape')
    await menu('s4', 'Bring back to Shop today, keep a copy here'); await page.locator('.toast', { hasText: 'Orders is back in Shop today, and a copy stays where it was' }).waitFor(); await saved(page); f = await disk(); assert.equal(where(f, 's4'), 'Shop today'); assert.equal(copies(f), n0 + 1); await undo()
    // Something else that left stays where it is.
    await menu('s2', 'Move to Shop next'); await saved(page); await page.waitForTimeout(700); await menu('s4', 'Bring back to Shop today, remove from here'); await page.locator('.toast', { hasText: 'Orders is back in Shop today' }).waitFor(); await saved(page); f = await disk(); assert.equal(where(f, 's4'), 'Shop today'); assert.equal(where(f, 's2'), 'Shop next'); assert.equal(copies(f), n0)
    await menu('s2', 'Bring back to Shop today, remove from here'); await page.locator('.toast', { hasText: 'is back in Shop today' }).waitFor(); await saved(page); assert.deepEqual(edges(await disk()), edges(f0))
    // From the empty space inside a project, and from any component in it.
    const spot = await page.evaluate(() => { const r = [...document.querySelectorAll('.react-flow__node-project')].find((e) => e.textContent.includes('Shop today')).getBoundingClientRect(); for (let y = r.top + 40; y < r.bottom; y += 7) for (let x = r.left + 9; x < r.right; x += 9) if (document.elementFromPoint(x, y)?.classList.contains('react-flow__pane')) return { x, y } }); assert.ok(spot, 'an empty spot in the project'); await page.mouse.click(spot.x, spot.y, { button: 'right' }); await page.locator('.rightmenu').getByRole('menuitem', { name: 'Put Shop today back to how it was…' }).click(); await page.locator('.putback h2', { hasText: 'Put Shop today back' }).waitFor(); await page.getByRole('button', { name: 'Cancel' }).click()
    await menu('s4', 'Put Shop today back to how it was…'); await page.locator('.putback').waitFor()
  }, 'flow'),
  'two windows, a project in each: they stay the same, and things are dragged across': () => world(async ({ url, env, disk, page }) => {
    await page.close()
    const w = await windows(url, ['/?file=Example&project=shop', '/?file=Example&project=next']), [a, b] = w.pages, at = (p, id) => p.locator(`.react-flow__node[data-id="${id}"]`), both = async () => { await saved(a); await saved(b) }
    const where = (f, id) => projectOf(f, f.board.nodes.find((n) => n.id === id)), orders = (f) => f.board.nodes.filter((n) => n.data.label === 'Orders' && n.data.from === 'Shop today' && projectOf(f, n) === 'Shop next'), view = (p) => p.locator('.react-flow__viewport').getAttribute('style')
    const pick = take
    try {
      assert.equal(await a.title(), 'Shop today – Architecture board'); assert.equal(await a.locator('.react-flow__node-project').count(), 1); assert.equal(await b.locator('.react-flow__node-project').count(), 1); assert.equal(await at(b, 's4').count(), 0)
      const f0 = await disk(), n0 = orders(f0).length; let f
      // A copy, dropped on a component there, comes after it. The view here did not run away.
      await pick(a, 'copy'); const v = await view(a)
      await w.across(a, await middle(at(a, 's4')), b, await middle(at(b, 'n5')), async () => { await b.locator('.held', { hasText: 'Copy Orders' }).waitFor(); assert.match(await b.locator('.held').textContent(), /To Shop next, after /); if (process.env.SHOTS) await b.screenshot({ path: process.env.SHOTS }) })
      await b.locator('.toast', { hasText: 'Copied Orders here from Shop today' }).waitFor(); assert.equal(await b.locator('.held').count(), 0); assert.equal(await view(a), v, 'the view stays'); await both(); f = await disk(); assert.equal(orders(f).length, n0 + 1); assert.ok(f.board.edges.some((e) => e.source === 'n5' && e.target === orders(f)[0].id), 'after the component'); assert.equal(where(f, 's4'), 'Shop today', 'the original stays')
      // Undo from the other window than the one that did it, and redo from the first.
      await b.keyboard.press('Control+z'); await both(); assert.equal(same((await disk()).board), same(f0.board)); await a.keyboard.press('Control+y'); await both(); assert.equal(orders(await disk()).length, n0 + 1); await a.keyboard.press('Control+z'); await both()
      // Changes right after each other in both windows are all kept.
      await at(b, 'n5').click(); await at(a, 's2').click(); for (const x of ['One', 'Two', 'Three']) { await a.locator('#d-name').fill(`Web ${x}`); await b.locator('#d-name').fill(`Gate ${x}`) } await both(); await a.waitForTimeout(900); await both()
      f = await disk(); assert.equal(f.board.nodes.find((n) => n.id === 's2').data.label, 'Web Three'); assert.equal(f.board.nodes.find((n) => n.id === 'n5').data.label, 'Gate Three'); for (const p of w.pages) assert.equal(await p.locator('.toast', { hasText: 'another window' }).count(), 0)
      // An undo that is not visible here is said.
      for (let i = 0; i < 9 && !(await a.locator('.toast', { hasText: 'Undid a change in Shop next' }).count()); i++) { await a.locator('.react-flow__pane').click({ position: { x: 8, y: 8 } }); await a.keyboard.press('Control+z'); await a.waitForTimeout(250) } await a.locator('.toast', { hasText: 'Undid a change in Shop next' }).waitFor({ timeout: 3000 })
      while (await a.locator('[data-do="undo"]').isEnabled()) await a.locator('[data-do="undo"]').click(); await both(); assert.equal(same((await disk()).board), same(f0.board))
      // Moving, from the second window to the first, over its empty space. Outside every window nothing happens.
      await pick(b, 'move'); for (const p of w.pages) { await p.locator('.react-flow__pane').click({ position: { x: 8, y: 8 } }); await p.locator('.react-flow__controls-fitview').click() } await a.waitForTimeout(400); const m = await middle(at(b, 'n8')); await b.mouse.move(m.x, m.y); await b.mouse.down(); await b.mouse.move(m.x, 2000, { steps: 8 }); await b.mouse.up(); await b.waitForTimeout(400); assert.equal(same((await disk()).board), same(f0.board))
      const pane = await a.locator('.react-flow__pane').boundingBox(); await w.across(b, await middle(at(b, 'n8')), a, { x: pane.x + 40, y: pane.y + 30 }); await both(); f = await disk(); assert.equal(where(f, 'n8'), 'Shop today', 'moved to the first window'); assert.equal(await at(b, 'n8').count(), 0); assert.equal(await at(a, 'n8').count(), 1); await b.keyboard.press('Control+z'); await both(); assert.equal(same((await disk()).board), same(f0.board))
      // In Boxes the part goes back to its place here and lands there.
      for (const p of w.pages) await p.locator('[data-view="boxes"]').click(); await a.waitForTimeout(900); await pick(a, 'copy'); await w.across(a, await middle(at(a, 's4')), b, await middle(at(b, 'n5'))); await both(); f = await disk(); assert.equal(orders(f).length, n0 + 1); assert.deepEqual(f.board.nodes.find((n) => n.id === 's4').position, f0.board.nodes.find((n) => n.id === 's4').position); await a.keyboard.press('Control+z'); await both(); assert.equal(same((await disk()).board), same(f0.board))
      // Dropped beside the project in Boxes, it stays in the project that is shown.
      const p0 = await a.locator('.react-flow__pane').boundingBox(); await drag(a, await middle(at(a, 's4')), { x: p0.x + p0.width - 30, y: p0.y + p0.height * 0.4 }); await both(); assert.equal(where(await disk(), 's4'), 'Shop today', 'stays in the project that is shown'); await a.keyboard.press('Control+z'); await both()
      // Claude works in the window that shows what it is about.
      const c = await claude(env, 'pair', ['Example']); try { for (const [id, name] of [['n5', 'By Claude'], ['s2', 'Also Claude']]) { const r = await c.callTool({ name: 'update', arguments: { id, name } }); assert.ok(!r.isError, r.content[0].text) } } finally { await c.close() }
      await both(); await at(a, 's2').filter({ hasText: 'Also Claude' }).waitFor(); await at(b, 'n5').filter({ hasText: 'By Claude' }).waitFor(); assert.equal(await a.locator('.react-flow__node-project').count(), 1); assert.equal(await b.locator('.react-flow__node-project').count(), 1)
      // Another browser changes the board: it is read again, and the window keeps its project.
      f = await disk(); f.board.nodes.find((n) => n.id === 'n5').data.label = 'From elsewhere'; const r = await fetch(`${url}/api/files/Example`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ rev: f.rev, board: f.board, by: 'You' }) }); assert.ok(r.ok, await r.text()); await at(b, 'n5').filter({ hasText: 'From elsewhere' }).waitFor(); assert.ok(b.url().includes('project=next')); assert.equal(await b.title(), 'Shop next – Architecture board')
      // The address keeps the project, and the whole board is one click away.
      await b.reload(); await b.locator('.part').first().waitFor(); assert.equal(await b.locator('.react-flow__node-project').count(), 1); await b.locator('[data-do="whole-board"]').click(); await b.locator('.react-flow__node-project').nth(1).waitFor(); assert.ok(!b.url().includes('project='))
      assert.deepEqual(w.errors, [])
    } finally { await w.context.close() }
  }, 'flow'),
  'drag to a window with another board': () => world(async ({ url, disk, page }) => {
    await page.locator('[data-do="files"]').click(); await page.getByRole('button', { name: 'New from the example' }).click(); await page.locator('[data-do="files"]', { hasText: 'Example 2' }).waitFor(); await saved(page); await page.close()
    const w = await windows(url, ['/?file=Example', '/?file=Example+2']), [a, b] = w.pages, at = (p, id) => p.locator(`.react-flow__node[data-id="${id}"]`)
    try {
      const f0 = await disk(), g0 = await disk('Example 2'), n = (f) => find(f, 'Orders').length
      await take(a, 'copy'); await w.across(a, await middle(at(a, 's4')), b, await middle(at(b, 'n5')), () => b.locator('.held', { hasText: 'after' }).waitFor()); await saved(b); let g = await disk('Example 2'); assert.equal(n(g), n(g0) + 1); assert.equal(same((await disk()).board), same(f0.board))
      const got = g.board.nodes.find((x) => !g0.board.nodes.some((y) => y.id === x.id) && x.data.label === 'Orders'); assert.ok(g.board.edges.some((e) => e.source === 'n5' && e.target === got.id))
      await take(a, 'move'); await w.across(a, await middle(at(a, 's4')), b, await middle(at(b, 'n5'))); await a.locator('.toast', { hasText: 'Moved Orders to the board Example 2' }).waitFor(); await saved(a); await saved(b); assert.equal(n(await disk()), n(f0) - 1); assert.equal(n(await disk('Example 2')), n(g0) + 2)
      await a.keyboard.press('Control+z'); await saved(a); assert.equal(same((await disk()).board), same(f0.board)); assert.deepEqual(w.errors, [])
    } finally { await w.context.close() }
  }, 'flow'),
  'hide projects': () => world(async ({ page, env, disk }) => {
    const was = same((await disk()).board), shown = () => page.locator('.react-flow__node-project').count(), head = (name) => page.locator('.react-flow__node-project .boxhead', { hasText: name }), menu = async (name, text) => { await head(name).click({ button: 'right' }); await page.getByRole('menuitem', { name: text }).click() }
    await menu('Shop today', 'Hide this project'); await page.waitForTimeout(500); assert.equal(await shown(), 1); await page.locator('[data-show="shop"]').waitFor(); if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS })
    await head('Shop next').click({ button: 'right' }); assert.ok(await page.getByRole('menuitem', { name: 'Hide this project' }).isDisabled(), 'one project always stays'); await page.keyboard.press('Escape')
    // Also in the other views, and after opening the app again.
    await page.locator('[data-view="services"]').click(); assert.equal(await page.locator('.services h2').count(), 1); await page.locator('[data-view="boxes"]').click(); await page.waitForTimeout(300); assert.equal(await shown(), 1); await page.locator('[data-view="flow"]').click()
    await page.reload(); await page.locator('.part').first().waitFor(); assert.equal(await shown(), 1); await page.keyboard.press('Control+a'); assert.equal(await page.locator('.details h2').textContent(), `${(await disk()).board.nodes.filter((n) => n.type === 'part' && n.id.startsWith('n')).length} selected`, 'nothing hidden is selected'); await page.keyboard.press('Escape')
    await page.locator('[data-show="shop"]').click(); await page.waitForTimeout(500); assert.equal(await shown(), 2); assert.equal(same((await disk()).board), was, 'nothing on the board changed')
    // What Claude works on is shown again.
    await menu('Shop today', 'Hide this project'); const c = await claude(env, 'hid', ['Example']); try { const r = await c.callTool({ name: 'update', arguments: { id: 's2', name: 'Seen' } }); assert.ok(!r.isError, r.content[0].text) } finally { await c.close() } assert.equal(await shown(), 2)
    // Both ways to open a project apart.
    await page.waitForTimeout(900)
    const [own] = await Promise.all([page.context().waitForEvent('page'), menu('Shop next', 'Open in its own window')]); await own.locator('.part').first().waitFor(); assert.equal(await own.locator('.react-flow__node-project').count(), 1); assert.equal(await own.title(), 'Shop next – Architecture board'); await own.close()
    await menu('Shop next', 'Show only this project here'); await page.waitForTimeout(400); assert.equal(await shown(), 1); assert.ok(page.url().includes('project=next'))
  }, 'flow'),
  'boards side by side, and a project on a board of its own': () => world(async ({ page, env, disk }) => {
    // Copy a project out. The board it was on stays the same.
    const was = same((await disk()).board); await page.locator('.react-flow__node-project .boxhead', { hasText: 'Shop next' }).click()
    const [own] = await Promise.all([page.context().waitForEvent('page'), page.locator('[data-do="own-board"]').click()]); await own.locator('.part').first().waitFor(); assert.equal(await own.title(), 'Shop next – Architecture board')
    const f = await disk('Shop next'), old = await disk(); assert.equal(same(old.board), was); assert.equal(f.board.nodes.filter((n) => n.type === 'project').length, 1); assert.equal(f.board.nodes.length, old.board.nodes.filter((n) => projectOf(old, n) === 'Shop next').length); assert.ok(f.board.nodes.some((n) => n.data.stages?.length), 'with its steps'); await own.close()
    await page.locator('[data-do="files"]').click(); await page.locator('[data-do="beside"]').click(); await page.locator('iframe').nth(1).waitFor()
    const left = page.frameLocator('iframe').nth(0), right = page.frameLocator('iframe').nth(1); await left.locator('.part').first().waitFor(); await right.locator('.part').first().waitFor(); await page.waitForTimeout(900)
    assert.equal(await page.title(), 'Example + Shop next – Architecture board'); assert.equal(await left.locator('.react-flow__node-project').count(), 2); assert.equal(await right.locator('.react-flow__node-project').count(), 1)
    if (process.env.SHOTS) { await right.locator('[data-do="files"]').click(); await page.screenshot({ path: process.env.SHOTS }); await right.locator('[data-do="files"]').click() }
    // The label with the number of steps stays a small label.
    const label = await right.locator('.inside').first().boundingBox(), its = await right.locator('.react-flow__node-part', { has: page.locator('.inside') }).first().boundingBox(); assert.ok(label.height < its.height * 0.5 && label.width < its.width * 0.8, 'label stays small')
    const versions = await right.getByRole('button', { name: 'Versions' }).boundingBox(); assert.ok(versions.x + versions.width <= 1500, 'the header fits')
    // Dragging from one half to the other.
    const count = async (n) => find(await disk(n), 'Orders').length, n1 = await count('Shop next'); await take(left, 'copy'); await drag(page, await middle(left.locator('.react-flow__node[data-id="s4"]')), await middle(right.locator('.react-flow__node-part', { hasText: 'Gateway' }).first())); await right.locator('.toast', { hasText: 'Pasted Orders into Shop next' }).waitFor(); await page.waitForTimeout(1200); assert.equal(await count('Shop next'), n1 + 1)
    // One session for both, each command in the right half.
    const c = await claude(env, 'both', ['Example', 'Shop next']); try { const r = await c.callTool({ name: 'add_project', arguments: { name: 'Third', board: 'Shop next' } }); assert.ok(!r.isError, r.content[0].text) } finally { await c.close() }
    assert.equal(await right.locator('.react-flow__node-project').count(), 2); assert.equal(await left.locator('.react-flow__node-project').count(), 2)
    await page.reload(); await right.locator('.part').first().waitFor(); assert.equal(await right.locator('[data-do="files"]').textContent(), 'Shop next')
    await right.locator('[data-do="files"]').click(); await right.locator('[data-do="alone"]').click(); await page.locator('[data-do="files"]', { hasText: 'Shop next' }).waitFor(); assert.equal(await page.locator('iframe').count(), 0)
  }),
  'decisions and uses stay through everything': () => world(async ({ page, url, home, env, disk }) => {
    const headers = { 'content-type': 'application/json' }, file = path.join(home, 'Example.board.json'), raw = async (n = 'Example') => JSON.parse(await readFile(path.join(home, `${n}.board.json`), 'utf8')), get = async (p) => (await fetch(`${url}/api/files/${p}`)).json()
    const put = async (board, p = page) => { const { rev } = await get('Example'), r = await fetch(`${url}/api/files/Example`, { method: 'PUT', headers, body: JSON.stringify({ rev, board, by: 'You' }) }); assert.ok(r.ok, await r.text()); await p.waitForTimeout(1800); await saved(p) }
    const said = (f) => (f.board.decisions ?? []).map((d) => [d.on ?? d.was ?? '', d.question ?? '', d.choices.map((c) => c.text + (c.id === d.picked ? '!' : '')).join('|')].join('/')).sort(), at = (id) => page.locator(`.react-flow__node[data-id="${id}"]`), rename = async (id, name) => { await at(id).click(); await page.locator('#d-name').fill(name); await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await saved(page) }
    // An older board opens and stays as it is on disk. Its questions and decisions are read whole, and one of 60 letters is not cut.
    const f0 = { format: 1, board: (await disk()).board }, long = 'One database for the shop, the till and the stock, from May.'; assert.equal(long.length, 60); for (const n of f0.board.nodes) delete n.data.tech
    f0.board.nodes.find((n) => n.id === 's5').data.pins = [{ id: 'p1', kind: 'cost', text: '€40 a month' }, { id: 'p2', kind: 'decision', text: long }, { id: 'p3', kind: 'question', text: 'Who counts the stock?' }]
    f0.board.nodes.find((n) => n.id === 's6').data.pins = [{ id: 'p2', kind: 'question', text: 'Search by meaning?' }]
    await writeFile(file, JSON.stringify(f0)); await page.reload(); await page.locator('.part').first().waitFor(); await page.waitForTimeout(1200); assert.deepEqual(await raw(), f0, 'opening changes nothing')
    await page.keyboard.press('Control+s'); await page.locator('.toast', { hasText: 'Version saved' }).waitFor()
    await rename('s7', 'Morning report'); let f = await disk(); const three = [`s5//${long}!`, 's5/Who counts the stock?/', 's6/Search by meaning?/'].sort()
    assert.deepEqual(said(f), three); assert.deepEqual(find(f, 'Stock')[0].data.pins.map((p) => p.kind), ['cost']); assert.equal((await raw()).format, 2); assert.ok(!(await raw()).board, 'an app from before decisions finds no board, and refuses the file')
    // Undo does not bring the notes back as notes.
    await page.keyboard.press('Control+z'); await saved(page); assert.deepEqual(said(await disk()), three); await page.keyboard.press('Control+y'); await saved(page)
    // Both are kept with the board, also when what saves it does not know them.
    f = await disk(); await put({ ...f.board, uses: { orders: 3000 } }); await put({ nodes: f.board.nodes, edges: f.board.edges }); f = await disk(); assert.deepEqual(said(f), three); assert.deepEqual(f.board.uses, { orders: 3000 })
    // Removing what they are about keeps them, with its name.
    await at('s6').click(); await page.keyboard.press('Delete'); await saved(page); f = await disk(); assert.equal(f.board.decisions.find((d) => d.on === 's6').was, 'Search'); await page.keyboard.press('Control+z'); await saved(page); assert.equal((await disk()).board.decisions.find((d) => d.on === 's6').was, undefined)
    // A copy in the same board brings none. A cut takes them along.
    await at('s5').click(); await page.keyboard.press('Control+d'); await saved(page); assert.deepEqual(said(await disk()), three); await page.keyboard.press('Control+z'); await saved(page)
    // Two windows: a change in one is in the other, and undo in the other takes it back.
    const two = await page.context().newPage(); await two.goto(`${url}/?file=Example`); await two.locator('.part').first().waitFor(); await two.waitForTimeout(700)
    await at('s6').click(); await page.keyboard.press('Delete'); await saved(page); await saved(two); await two.locator('.react-flow__pane').click({ position: { x: 5, y: 5 } }); await two.keyboard.press('Control+z'); await saved(two); await saved(page); f = await disk(); assert.deepEqual(said(f), three); assert.deepEqual(f.board.uses, { orders: 3000 }); assert.equal(f.board.decisions.find((d) => d.on === 's6').was, undefined); assert.equal(await page.locator('.toast', { hasText: 'another window' }).count(), 0); await two.close()
    // A project on a board of its own takes its own along, and this board keeps them.
    page.context().on('page', (p) => p.close().catch(() => {}))
    await page.locator('.react-flow__node-project .boxhead', { hasText: 'Shop today' }).click(); await page.locator('[data-do="own-board"]').click(); await page.locator('.toast', { hasText: 'board of its own' }).waitFor(); const own = await disk('Shop today')
    assert.equal(own.board.decisions.length, 3); assert.ok(own.board.decisions.every((d) => own.board.nodes.some((n) => n.id === d.on && ['Stock', 'Search'].includes(n.data.label)))); assert.deepEqual(own.board.uses, { orders: 3000 }); assert.deepEqual(said(await disk()), three)
    // A new project from this one starts without them, and nothing is lost.
    await page.locator('[data-do="begin-all"]').click(); await saved(page); assert.deepEqual(said(await disk()), three); await page.keyboard.press('Control+z'); await saved(page)
    // Out as a file and in again.
    const [down] = await Promise.all([page.waitForEvent('download'), page.evaluate(() => { document.querySelector('.menu').open = true; [...document.querySelectorAll('.menu button')].find((b) => b.textContent === 'Export a copy').click() })]), text = await readFile(await down.path(), 'utf8'); assert.ok(!JSON.parse(text).nodes && !JSON.parse(text).board)
    await page.locator('input[type=file]').setInputFiles({ name: 'Back again.board.json', mimeType: 'application/json', buffer: Buffer.from(text) }); await page.waitForFunction(() => document.querySelector('[data-do="files"]').textContent === 'Back again'); assert.deepEqual(said(await disk('Back again')), three); assert.deepEqual((await disk('Back again')).board.uses, { orders: 3000 })
    await page.goto(`${url}/?file=Example`); await page.locator('.part').first().waitFor(); await page.waitForTimeout(700)
    // Putting a project back leaves newer decisions alone. Going back to an old version brings its notes in the new form.
    f = await disk(); await put({ ...f.board, decisions: [...f.board.decisions, { id: 'late', on: 's4', choices: [{ id: 'a', text: 'Paid first' }], picked: 'a' }, { id: 'all', question: 'When do we open?', choices: [] }] }); const five = [...three, 's4//Paid first!', '/When do we open?/'].sort(); assert.deepEqual(said(await disk()), five)
    await at('s7').click(); await page.keyboard.press('Delete'); await saved(page); const c = await claude(env, 'shop', ['Example'])
    try {
      const call = async (name, args = {}) => { const r = await c.callTool({ name, arguments: args }); assert.ok(!r.isError, r.content[0].text); return JSON.parse(r.content[0].text) }
      const { choices } = await call('put_back_project', { project: 'shop' }), old = choices.find((x) => x.missing_now.length); await call('put_back_project', { project: 'shop', version: old.version, everything: true }); await saved(page); f = await disk(); assert.ok(f.board.nodes.some((n) => n.id === 's7')); assert.deepEqual(said(f), five)
      const first = (await call('list_versions')).versions.find((v) => v.label === 'Saved version'); await call('restore_version', { id: first.id }); await rename('s7', 'Evening report'); f = await disk(); assert.deepEqual(said(f), three); assert.ok(!f.board.uses)
      const again = (await call('list_versions')).versions.find((v) => v.label === 'Before going back'); await call('restore_version', { id: again.id }); f = await disk(); assert.deepEqual(said(f), five); assert.deepEqual(f.board.uses, { orders: 3000 })
    } finally { await c.close() }
    // A file from a later app is refused and stays as it is. With another board there, that one opens.
    const later = JSON.stringify({ app: 'architecture-board', format: 3, rev: 9, content: { nodes: [], edges: [], more: [1] } }); await writeFile(path.join(home, 'Later.board.json'), later)
    for (const [method, body] of [['GET'], ['PUT', { rev: 9, board: { nodes: [], edges: [] } }]]) { const r = await fetch(`${url}/api/files/Later`, { method, headers, body: body && JSON.stringify(body) }); assert.equal(r.status, 422); assert.match((await r.json()).error, /newer version/) }
    await page.goto(`${url}/?file=Later`); await page.locator('.part').first().waitFor(); await page.locator('.toast', { hasText: 'newer version' }).waitFor(); assert.notEqual(await page.locator('[data-do="files"]').textContent(), 'Later')
    assert.equal(await readFile(path.join(home, 'Later.board.json'), 'utf8'), later)
  }, 'flow'),
  'decisions: ask, choose, say why, see and list them': () => world(async ({ page, disk }) => {
    const at = (id) => page.locator(`.react-flow__node[data-id="${id}"]`), list = async () => { await saved(page); return (await disk()).board.decisions ?? [] }, pane = () => page.locator('.react-flow__pane').click({ position: { x: 5, y: 5 } })
    const write = async (kind, text, why) => { await page.locator(`.details [data-note="${kind}"]`).click(); await page.fill('#new-note', text); if (why) await page.fill('#new-why', why); await page.locator('#new-note').press('Enter') }, lines = (id) => at(id).locator('.pin').evaluateAll((l) => l.map((x) => x.textContent))
    // An answer with its reason stands under the component, the reason in grey.
    await at('s5').click(); await write('decision', 'Every hour, not live', 'Enough for 100 orders a day'); let d = await list(); assert.equal(d.length, 1); assert.match(d[0].date, /^\d{4}-\d\d-\d\d$/); assert.equal(d[0].on, 's5'); assert.equal(d[0].choices[0].yes, 'Enough for 100 orders a day'); assert.equal(await at('s5').locator('.pin small').textContent(), 'Enough for 100 orders a day')
    // A question first, then the choices, then one of them. All with the keys.
    await write('question', 'Move it to a database?'); assert.deepEqual(await lines('s5'), ['Move it to a database?', 'Every hour, not liveEnough for 100 orders a day'], 'open ones come first')
    await page.locator('.decline', { hasText: 'Move it' }).focus(); await page.keyboard.press('Enter'); await page.locator('.deciding h2', { hasText: 'Decision on Stock' }).waitFor()
    for (const c of ['Now', 'Not yet']) { await page.fill('#new-choice', c); await page.keyboard.press('Enter') }
    await page.getByLabel('Why not: Now').fill('A week of work'); await page.getByRole('button', { name: 'Choose Not yet' }).focus(); await page.keyboard.press('Enter'); d = (await list())[1]
    assert.equal(d.choices.find((c) => c.id === d.picked).text, 'Not yet'); assert.equal(d.choices[0].no, 'A week of work'); assert.equal(await page.getByLabel('Why yes: Now').count(), 0, 'after choosing, only why not is asked of the others'); assert.equal(await page.getByLabel('Choice', { exact: true }).first().getAttribute('maxlength'), '40')
    // Typing a reason is one step to undo.
    await page.getByLabel('Why yes: Not yet').pressSequentially('Busy until May'); await page.locator('.deciding h2').click(); await page.keyboard.press('Control+z'); d = (await list())[1]; assert.ok(d.picked); assert.equal(d.choices[1].yes, undefined); await page.keyboard.press('Control+y'); await page.keyboard.press('Escape'); assert.equal(await page.locator('.deciding').count(), 0, 'Esc goes back'); assert.equal(await page.locator('#d-name').inputValue(), 'Stock')
    // A status asks why, in one line, and the reason goes with that status.
    const mark = (s) => page.locator(`.details [data-status="${s}"]`).click(), why = page.locator('#d-why')
    await at('s6').click(); await why.fill('Nobody finds anything'); assert.deepEqual(await lines('s6'), ['Nobody finds anything']); await mark('keep'); assert.equal(await why.inputValue(), ''); assert.deepEqual(await lines('s6'), []); await mark('undecided'); assert.equal(await why.count(), 0)
    await page.locator('[data-do="notes"]').click(); await page.locator('[data-list="open"] [data-undecided="s6"]').waitFor(); await page.locator('[data-do="notes"]').click(); await mark('drop'); assert.equal(await why.inputValue(), 'Nobody finds anything', 'the reason came back')
    // At most four lines, and then how many more. Nothing covers anything.
    await at('s5').click(); await write('cost', '€40 a month'); await write('risk', 'The key expires'); assert.deepEqual(await lines('s5'), ['Every hour, not liveEnough for 100 orders a day', 'Not yetBusy until May', '+2more'])
    await page.waitForTimeout(700); assert.deepEqual(await page.evaluate(() => { const r = (e) => e.getBoundingClientRect(), all = [...document.querySelectorAll('.react-flow__node-part')]; return all.flatMap((a) => { const p = a.querySelector('.pins'); if (!p) return []; const x = r(p); return all.filter((b) => { const y = r(b); return b !== a && x.left < y.right && x.right > y.left && x.top < y.bottom && x.bottom > y.top }).map((b) => b.textContent) }) }), [])
    await saved(page); assert.ok(!JSON.stringify((await disk()).board).includes('"lines"'), 'the drawing is not saved'); await page.locator('[data-view="boxes"]').click(); assert.equal(await at('s5').locator('.pin').count(), 3); await page.locator('[data-view="services"]').click(); await page.locator('[data-service="s5"] .rownotes', { hasText: 'Enough for 100 orders a day' }).waitFor(); await page.locator('[data-view="flow"]').click(); await page.waitForTimeout(600)
    // About the whole board, with nothing selected. What was removed stays in the list.
    await pane(); await page.locator('[data-do="notes"]').click(); await page.locator('[data-do="about-board"]').click(); await write('question', 'When do we open?'); assert.equal((await list()).at(-1).on, undefined); await page.locator('[data-list="open"]', { hasText: 'When do we open?' }).waitFor()
    await at('s6').click(); await page.keyboard.press('Delete'); const decided = page.locator('[data-list="decided"] li'); await decided.filter({ hasText: 'Search (removed)' }).filter({ hasText: 'Nobody finds anything' }).waitFor(); await decided.filter({ hasText: 'Move it to a database?' }).filter({ hasText: 'Not chosen: Now' }).waitFor()
    await page.getByRole('button', { name: 'Decide: When do we open?' }).click(); await page.locator('#dec-question').fill('When do we open the shop?'); await page.locator('[data-do="close-decision"]').click(); assert.equal((await list()).at(-1).question, 'When do we open the shop?'); await page.locator('[data-do="notes"]').click()
    // A loose Branch card can become a question. Its other text goes to the background of what it is about.
    await page.locator('.react-flow__node-project .boxhead', { hasText: 'Shop today' }).click(); await page.locator('.library [data-kind="decision"]', { hasText: 'Branch' }).click(); await page.locator('#d-name').fill('Pay first?'); await page.locator('#d-detail').fill('Ask the bank'); await page.locator('[data-do="turn-into"]').click(); await page.locator('.deciding').waitFor(); d = (await list()).at(-1); assert.equal(d.question, 'Pay first?')
    const f = await disk(); assert.equal(find(f, 'Pay first?').length, 0); assert.match(f.board.nodes.find((n) => n.id === d.on).data.notes, /Ask the bank/)
  }, 'flow'),
  'looking back: how it turned out, deciding again, and a reminder': () => world(async ({ page, url, env, disk }) => {
    const at = (id) => page.locator(`.react-flow__node[data-id="${id}"]`), all = async () => { await saved(page); return (await disk()).board.decisions ?? [] }, one = async (id) => (await all()).find((d) => d.id === id), panel = page.locator('.deciding'), today = (iso) => page.clock.setFixedTime(new Date(iso)), list = (name) => page.locator(`[data-list="${name}"] li`)
    const open = async (id) => { if (await panel.count()) await page.locator('[data-do="close-decision"]').click(); if (!(await page.locator('.details.notes').count())) await page.locator('[data-do="notes"]').click(); await page.locator(`.declist [data-decision="${id}"]`).click(); await panel.waitFor() }
    await today('2026-11-30T10:00:00'); const f = await (await fetch(`${url}/api/files/Example`)).json(), d0 = { id: 'd1', on: 's8', question: 'Where do we keep addresses?', choices: [{ id: 'a', text: 'Spreadsheet', yes: 'Everyone knows it' }, { id: 'b', text: 'Database', no: 'A week of work' }], picked: 'a', date: '2026-01-14' }
    const r = await fetch(`${url}/api/files/Example`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ rev: f.rev, by: 'You', board: { ...f.board, decisions: [d0, { id: 'd2', question: 'When do we open?', choices: [] }] } }) }); assert.ok(r.ok); await page.reload(); await page.locator('.part').first().waitFor(); await page.waitForTimeout(700)
    // A reminder in three months: the last day of February, and not a day earlier. No pop-up.
    await open('d1'); assert.equal(await page.locator('[data-remind="never"]').getAttribute('aria-pressed'), 'true'); await page.locator('[data-remind="3"]').click(); assert.equal((await one('d1')).look_back, '2027-02-28'); await page.locator('[data-remind="12"]').click(); assert.equal((await one('d1')).look_back, '2027-11-30'); await page.locator('[data-remind="3"]').click(); await all()
    await today('2027-02-27T23:59:00'); await page.reload(); await page.locator('.part').first().waitFor(); await page.locator('[data-do="notes"]').click(); await list('decided').filter({ hasText: 'Spreadsheet' }).waitFor(); assert.equal(await list('back').count(), 0)
    await today('2027-02-28T00:01:00'); await page.evaluate(() => dispatchEvent(new Event('focus'))); await list('back').filter({ hasText: 'Spreadsheet' }).waitFor(); assert.equal(await list('decided').count(), 0); assert.equal(await page.locator('.toast div').count(), 0)
    // The day is the one on the user's own clock. At this moment it is the 28th in Auckland, and still the 27th in Honolulu.
    for (const [timezoneId, there] of [['Pacific/Auckland', 1], ['Pacific/Honolulu', 0]]) { const c = await browser.newContext({ timezoneId, viewport: { width: 1200, height: 800 } }); await c.addInitScript(() => localStorage.setItem('tours', '{"offer":"done"}')); const p = await c.newPage(); await p.clock.setFixedTime(new Date('2027-02-27T12:00:00Z')); await p.goto(`${url}/?file=Example`); await p.locator('.part').first().waitFor(); await p.locator('[data-do="notes"]').click(); await p.locator('.declist').first().waitFor(); assert.equal(await p.locator('[data-list="back"] li').count(), there, timezoneId); await c.close() }
    // Saying how it turned out takes it off that list. Typing is one step to undo, and pressing it again clears it.
    await page.getByRole('button', { name: 'Look back: Spreadsheet' }).click(); await page.locator('[data-turned="wrong"]').click(); const learned = page.getByLabel('What we learned: Spreadsheet'); assert.equal(await learned.getAttribute('maxlength'), '60'); await learned.pressSequentially('Two people saved over each other')
    let d = await one('d1'); assert.deepEqual([d.turned, d.learned, d.look_back], ['wrong', 'Two people saved over each other', undefined]); await panel.locator('h2').click(); await page.keyboard.press('Control+z'); d = await one('d1'); assert.deepEqual([d.turned, d.learned], ['wrong', undefined]); await page.keyboard.press('Control+y'); assert.equal((await one('d1')).learned, 'Two people saved over each other')
    // Decide again keeps the old answer, and is one step to undo.
    await page.locator('[data-do="decide-again"]').focus(); await page.keyboard.press('Enter'); const was = { answer: 'Spreadsheet', why: 'Everyone knows it', date: '2026-01-14', until: '2027-02-28', turned: 'wrong', learned: 'Two people saved over each other' }; d = await one('d1'); assert.ok(!d.picked && !d.turned && !d.learned); assert.equal(d.date, '2027-02-28'); assert.deepEqual(d.before, [was])
    await page.keyboard.press('Control+z'); assert.deepEqual([(await one('d1')).picked, (await one('d1')).before], ['a', undefined]); await page.keyboard.press('Control+y'); await page.locator('[data-before="Spreadsheet"]', { hasText: 'Jan 2026 to Feb 2027. Why: Everyone knows it' }).waitFor(); await page.getByRole('button', { name: 'Choose Database' }).click(); assert.deepEqual((await one('d1')).before, [was])
    await page.locator('[data-do="close-decision"]').click(); await list('decided').filter({ hasText: 'Database' }).filter({ hasText: 'Before this: Spreadsheet, turned out wrong' }).waitFor()
    // Another answer never takes over how the old one turned out. Taking back a slip leaves no trace.
    await open('d1'); await page.getByRole('button', { name: 'Choose Spreadsheet' }).click(); await page.getByRole('button', { name: 'Choose Database' }).click(); assert.deepEqual((await one('d1')).before, [was]); await panel.locator('fieldset [data-turned="partly"]').first().click(); await page.getByRole('button', { name: 'Choose Spreadsheet' }).click(); d = await one('d1'); assert.ok(!d.turned); assert.deepEqual(d.before.map((b) => [b.answer, b.turned]), [['Database', 'partly'], ['Spreadsheet', 'wrong']]); await page.keyboard.press('Control+z'); await saved(page)
    // Another window has it at once, and undo there takes it back.
    const two = await page.context().newPage(); await two.goto(`${url}/?file=Example`); await two.locator('.part').first().waitFor(); await two.waitForTimeout(700); await page.locator('[data-remind="12"]').click(); await saved(page); await saved(two); await two.keyboard.press('Control+z'); await saved(two); await saved(page); d = await one('d1'); assert.equal(d.look_back, undefined); assert.equal(d.turned, 'partly'); assert.deepEqual(d.before, [was]); await two.close()
    // Taking a place offers to write it down. Nothing is written without a click, and one undo takes both back.
    const swap = async (from, to) => { if (await panel.count()) await page.locator('[data-do="close-decision"]').click(); await at(from).click({ button: 'right' }); await page.locator('.rightmenu').getByRole('menuitem', { name: 'Take the place of…', exact: true }).click(); await at(to).click(); await page.locator('[data-do="keep-place"]').waitFor() }
    const had = await all(), nodes = (await disk()).board.nodes.length; await swap('s6', 's5'); assert.equal((await all()).length, had.length); await page.locator('[data-do="keep-place"]').click(); await panel.locator('h2', { hasText: 'Decision on Search' }).waitFor(); d = (await all()).at(-1); assert.deepEqual([d.on, d.choices.map((c) => c.text), d.picked, d.before], ['s6', ['Search'], 'a', [{ answer: 'Stock', until: await page.evaluate(() => new Date().toLocaleDateString('sv')) }]])
    await page.locator('[data-before="Stock"] summary').click(); await page.locator('[data-before="Stock"] [data-turned="partly"]').click(); assert.equal((await all()).at(-1).before[0].turned, 'partly'); await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z'); assert.deepEqual(await all(), had); assert.equal((await disk()).board.nodes.length, nodes)
    // Claude records what the user said, opens it again, and writes a replacement down.
    const c = await claude(env, 'shop', ['Example'])
    try {
      const call = async (name, args = {}) => { const r = await c.callTool({ name, arguments: args }); assert.ok(!r.isError, r.content[0].text); return JSON.parse(r.content[0].text) }
      for (const [args, why] of [[{ id: 'd2', turned: 'right' }, /still open/], [{ id: 'd1' }, /Say how/], [{ id: 'nope', turned: 'right' }, /no decision with that id/], [{ id: 'd1', before: 5, turned: 'right' }, /no such earlier/], [{ id: 'd1', learned: 'x'.repeat(61) }, /60 characters/]]) await assert.rejects(call('look_back', args), why)
      let q = await call('look_back', { id: 'd1', turned: 'right', learned: 'No lost changes since', remind: '1 year' }); assert.deepEqual([q.turned, q.learned, q.look_back, q.open], ['right', 'No lost changes since', '2028-02-28', false]); q = await call('look_back', { id: 'd1', before: 1, learned: '' }); assert.deepEqual([q.before[0].turned, q.before[0].learned], ['wrong', undefined])
      q = (await call('get_board')).decisions.find((x) => x.id === 'd1'); assert.deepEqual([q.turned, q.before[0].answer, q.look_back_now], ['right', 'Spreadsheet', undefined]); await today('2028-02-28T09:00:00'); assert.equal((await call('get_board')).decisions.find((x) => x.id === 'd1').look_back_now, true)
      q = await call('look_back', { id: 'd1', turned: 'partly', again: true }); assert.equal(q.open, true); assert.deepEqual(q.before.map((b) => [b.answer, b.turned, b.learned]), [['Database', 'partly', 'No lost changes since'], ['Spreadsheet', 'wrong', undefined]]); await call('undo'); assert.equal((await one('d1')).turned, 'right')
      // Putting the project back, and an older version, keep and bring back all of it.
      const kept = await one('d1'); await call('save_version', { label: 'With looking back' }); await call('decide', { id: 'd1', remove: true }); await at('s7').click(); await page.keyboard.press('Delete'); await saved(page); await call('restore_version', { id: (await call('list_versions')).versions.find((v) => v.label === 'With looking back').id }); assert.deepEqual(await one('d1'), kept)
      await at('s7').click(); await page.keyboard.press('Delete'); await saved(page); const { choices } = await call('put_back_project', { project: 'shop' }); await call('put_back_project', { project: 'shop', version: choices.find((x) => x.missing_now.length).version, everything: true }); assert.deepEqual(await one('d1'), kept)
      // A decision with the old one as its answer goes on, with the new one.
      await call('decide', { on: 's5', question: 'Who counts?', choices: [{ text: 'Stock', yes: 'Simple' }], pick: 'Stock' }); const got = await call('take_place', { id: 's6', of: 's5', decision: true }); assert.equal(got.decision.question, 'Who counts?'); assert.equal(got.decision.on, 's6'); assert.deepEqual(got.decision.choices.map((x) => [x.text, !!x.chosen]), [['Stock', false], ['Search', true]]); assert.equal(got.decision.before[0].answer, 'Stock'); await call('undo'); const n = await call('get_board'); assert.ok(n.components.some((x) => x.id === 's5')); assert.equal(n.decisions.find((x) => x.question === 'Who counts?').on, 's5')
    } finally { await c.close() }
    // Out as a file and in again.
    const kept = await one('d1'), [down] = await Promise.all([page.waitForEvent('download'), page.evaluate(() => { document.querySelector('.menu').open = true; [...document.querySelectorAll('.menu button')].find((b) => b.textContent === 'Export a copy').click() })])
    await page.locator('input[type=file]').setInputFiles({ name: 'Back again.board.json', mimeType: 'application/json', buffer: await readFile(await down.path()) }); await page.waitForFunction(() => document.querySelector('[data-do="files"]').textContent === 'Back again'); assert.deepEqual((await disk('Back again')).board.decisions.find((x) => x.id === 'd1'), kept)
  }, 'flow'),
  'options side by side: compare, choose, and what was not chosen goes out of sight': () => world(async ({ page, url, disk }) => {
    const shown = () => page.locator('.react-flow__node-project').count(), decision = async () => { await saved(page); return (await disk()).board.decisions?.find((d) => d.question === 'Which shop do we keep?') }, menu = async (name, text) => { await page.locator('.react-flow__node-project .boxhead', { hasText: name }).click({ button: 'right' }); await page.getByRole('menuitem', { name: text }).click() }
    const cell = (row, option) => page.locator(`.compare tr[data-row="${row}"] td[data-option="${option}"]`), are = async (n, why) => { await page.waitForFunction((k) => document.querySelectorAll('.react-flow__node-project').length === k, n, { timeout: 4000 }).catch(() => {}); assert.equal(await shown(), n, why) }
    await menu('Shop next', 'Compare as options'); assert.equal(await page.locator('.askcompare input:checked').count(), 2, 'with two projects it is clear which'); assert.ok(await page.locator('[data-do="start-compare"]').isDisabled(), 'the question is needed')
    await page.fill('#compare-question', 'Which shop do we keep?'); await page.fill('#compare-name', 'Close the shop'); await page.keyboard.press('Enter'); await page.fill('#compare-name', 'Sell it'); await page.keyboard.press('Enter'); assert.equal(await page.locator('#compare-name').count(), 0, 'four at most')
    await page.locator('[data-do="start-compare"]').click(); await page.locator('.compare').waitFor(); assert.equal(await page.locator('.compare thead th').count(), 4); assert.equal(await page.locator('.library, .details, .tools').count(), 0, 'the table has the room')
    assert.equal(await page.evaluate(() => document.activeElement.tagName), 'H2')
    // Written in place, with the keys only.
    const say = async (label, text) => { await page.getByLabel(label, { exact: true }).focus(); await page.keyboard.type(text); await page.keyboard.press('Enter') }
    await say('Why yes: Shop next', 'Fewer things to look after'); await say('Why not: Shop today', 'It stops at 100 orders a day')
    await cell('risks', 'Shop next').locator('.addfield').focus(); await page.keyboard.type('One person knows it'); await page.keyboard.press('Enter'); await cell('risks', 'Shop next').locator('textarea').waitFor()
    await cell('open', 'Shop next').locator('.addfield').focus(); await page.keyboard.type('Who builds it?'); await page.keyboard.press('Enter'); await cell('open', 'Shop next').getByRole('button', { name: 'Who builds it?' }).waitFor()
    assert.match(await cell('month', 'Shop next').textContent(), /^Not known0 of/); assert.match(await cell('month', 'Sell it').textContent(), /Not drawn yet/); assert.ok(!/cheap/i.test(await page.locator('.compare').textContent()))
    // Keys that work on the board do nothing behind the table.
    const count = (await disk()).board.nodes.length; await page.locator('.compare h2').first().focus(); await page.keyboard.press('Control+a'); await page.keyboard.press('Delete'); assert.equal((await disk()).board.nodes.length, count); assert.equal(await page.locator('.compare').count(), 1)
    await page.locator('th[data-option="Shop next"] [data-do="choose-option"]').click(); let d = await decision(); assert.equal(d.choices.find((c) => c.id === d.picked).project, 'next'); assert.ok(!d.choices.some((c) => c.shown)); assert.match(await page.locator('th.won .optionmark').textContent(), /^Chosen, /); assert.equal(await page.locator('.compare thead .m-not').count(), 3)
    await page.keyboard.press('Escape'); await page.locator('.compare').waitFor({ state: 'detached' }); await are(1, 'the other one is out of sight'); assert.equal(await page.locator('.off .sign').count(), 1); assert.equal(await page.evaluate(() => localStorage.getItem('hidden Example')), null, 'not a choice of this browser')
    assert.equal(await page.locator('.nameline .mark').textContent(), 'Chosen'); if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS })
    // In every window, also after opening it again, and in the other views.
    const other = await page.context().newPage(); await other.goto(url); await other.locator('.part').first().waitFor(); assert.equal(await other.locator('.react-flow__node-project').count(), 1)
    await page.locator('[data-view="services"]').click(); assert.equal(await page.locator('.services h2').count(), 1); await page.locator('[data-view="flow"]').click()
    // One click shows it again, in every window, and undo takes that back.
    await page.locator('[data-show="shop"]').click(); await are(2); await other.waitForFunction(() => document.querySelectorAll('.react-flow__node-project').length === 2); assert.equal((await decision()).choices.find((c) => c.project === 'shop').shown, true)
    await page.locator('[data-do="undo"]').click(); await are(1); await page.locator('[data-do="redo"]').click(); await are(2); assert.equal(await page.locator('.mark.m-not').count(), 1)
    await menu('Shop today', 'Hide it again'); await are(1); await other.waitForFunction(() => document.querySelectorAll('.react-flow__node-project').length === 1); await other.close()
    // A window with only that project still shows it.
    const apart = await page.context().newPage(); await apart.goto(`${url}/?project=shop`); await apart.locator('.part').first().waitFor(); assert.equal(await apart.locator('.react-flow__node-project').count(), 1); assert.equal(await apart.locator('.mark').textContent(), 'Not chosen'); await apart.close(); await page.evaluate(() => { const u = new URL(location.href); u.searchParams.delete('project'); history.replaceState(null, '', u) })
    // Hiding by hand is still for this window, and goes together with it.
    await page.locator('[data-show="shop"]').click(); await are(2); await menu('Shop next', 'Hide this project'); await are(1, 'something always stays in sight'); await page.locator('[data-show="next"]').click(); await are(2); await menu('Shop today', 'Hide it again'); await are(1)
    // A new name goes along, and so does taking the choice back.
    await page.locator('.nameline .mark').click(); await page.locator('.compare').waitFor(); await page.locator('[data-do="change-choice"]').click(); await page.keyboard.press('Escape'); await are(2, 'taking it back shows both'); assert.equal((await decision()).picked, undefined)
    await page.locator('.react-flow__node-project .boxhead', { hasText: 'Shop today' }).click(); await page.fill('#d-name', 'Old shop'); d = await decision(); assert.equal(d.choices.find((c) => c.project === 'shop').text, 'Old shop')
    // Draw something that was only a name.
    await page.locator('.details [data-do="open-compare"]').click(); await page.getByLabel('Draw Sell it').click(); await page.locator('.compare').waitFor({ state: 'detached' }); await are(3); d = await decision(); const made = d.choices.find((c) => c.text === 'Sell it').project; assert.ok(made)
    await page.waitForTimeout(500); await page.keyboard.press('Control+z'); await are(2, 'drawing it is one step'); assert.equal((await decision()).choices.find((c) => c.text === 'Sell it').project, undefined)
    // In the panel as well: choose, then Decide again.
    await page.locator('[data-do="notes"]').click(); await page.locator('.declist [data-decision]', { hasText: 'Which shop do we keep?' }).click(); await page.locator('[data-do="compare-details"]').click(); await page.locator('.deciding [data-choice="Shop next"] [data-do="choose"]').click(); await are(1); await page.locator('[data-do="decide-again"]').click(); await are(2); await page.locator('.deciding [data-choice="Shop next"] [data-do="choose"]').click(); await are(1)
    // Removing the one that was chosen never leaves an empty board, and its name stays in the decision.
    await page.locator('[data-do="close-decision"]').click(); await menu('Shop next', 'Remove the project'); await are(1); assert.equal(await page.locator('.react-flow__node-project .nameline').textContent().then((t) => t.startsWith('Old shop')), true); assert.equal((await decision()).choices.find((c) => c.project === 'next').text, 'Shop next')
  }, 'flow'),
  'options from Claude: link, open the table, and pictures of what is hidden': () => world(async ({ page, env, disk }) => {
    const c = await claude(env, 'shop', ['Example']), call = async (name, args = {}) => { const r = await c.callTool({ name, arguments: args }), t = r.content.find((x) => x.type === 'text')?.text; if (r.isError) throw new Error(t); return name === 'screenshot' ? r : JSON.parse(t) }, shown = () => page.locator('.react-flow__node-project').count(), state = async (id) => (await call('get_board')).projects.find((p) => p.id === id).choice
    try {
      const d = await call('decide', { question: 'Which shop do we keep?', choices: [{ project: 'shop', no: 'It stops at 100 orders a day' }, { project: 'next', yes: 'Fewer things to look after' }], suggest: 'Shop next' })
      assert.deepEqual(d.choices.map((x) => [x.text, x.project]), [['Shop today', 'shop'], ['Shop next', 'next']]); assert.equal(await page.locator('.mark.m-suggested').count(), 1); assert.equal((await state('next')).is, 'suggested'); assert.equal(await shown(), 2, 'a suggestion hides nothing')
      await assert.rejects(call('decide', { id: d.id, choices: [{ text: 'Another', project: 'shop' }, { text: 'Third', project: 'shop' }] }).then(() => { throw new Error('two choices with one project') }), /already|two choices/)
      await assert.rejects(call('decide', { question: 'X?', choices: [{ project: 's2' }] }), /id of a project/)
      await call('focus', { decision: d.id }); await page.locator('.compare').waitFor(); const table = await call('screenshot'); assert.ok(table.content.some((x) => x.type === 'image'))
      // Choosing while the table is open keeps it open. Work on something else closes it.
      await call('decide', { id: d.id, pick: 'Shop next' }); assert.equal(await page.locator('.compare th.won').count(), 1); assert.deepEqual(await state('shop'), { is: 'not chosen', decision: d.id, hidden: true })
      await call('focus', { ids: ['next'] }); assert.equal(await page.locator('.compare').count(), 0); assert.equal(await shown(), 1)
      // A picture of what is hidden, without showing it for good.
      assert.ok((await call('screenshot', { project: 'shop' })).content.some((x) => x.type === 'image')); await page.waitForTimeout(200); assert.equal(await shown(), 1)
      await call('decide', { id: d.id, choices: [{ project: 'shop', no: 'Too slow on Saturdays' }] }); assert.equal(await shown(), 1, 'writing about it does not show it'); assert.equal((await disk()).board.decisions.find((x) => x.id === d.id).choices.length, 2)
      // Working on it does, for now and only in this window.
      await call('update', { id: 's2', name: 'Seen' }); assert.equal(await shown(), 2); assert.ok(!(await disk()).board.decisions.find((x) => x.id === d.id).choices.some((x) => x.shown)); await page.reload(); await page.locator('.part').first().waitFor(); assert.equal(await shown(), 1)
      await call('decide', { id: d.id, pick: '' }); assert.equal(await shown(), 2); assert.equal((await state('shop')), undefined)
      // In two decisions at once: chosen in one of them, so it stays.
      const e = await call('decide', { question: 'Which one gets the new name?', choices: [{ project: 'shop' }, { project: 'next' }], pick: 'Shop today' }); assert.equal(await shown(), 2, 'the other question is still open'); await call('decide', { id: d.id, pick: 'Shop next' }); assert.equal(await shown(), 2); assert.equal((await state('next')).is, 'chosen'); await call('decide', { id: e.id, remove: true }); assert.equal(await shown(), 1)
      // On a board of its own, an option that was not chosen is in sight.
      await page.locator('[data-show="shop"]').click(); await page.locator('.react-flow__node-project .boxhead', { hasText: 'Shop today' }).click(); const [own] = await Promise.all([page.context().waitForEvent('page'), page.locator('[data-do="own-board"]').click()]); await own.locator('.part').first().waitFor(); assert.equal(await own.locator('.react-flow__node-project').count(), 1); const f = await disk('Shop today'); assert.equal(f.board.decisions.length, 1); assert.ok(f.board.nodes.some((n) => n.id === f.board.decisions[0].choices[0].project)); assert.equal(f.board.decisions[0].choices[1].project, undefined)
    } finally { await c.close() }
  }, 'flow'),
  'header, details, keys and a narrow window': () => world(async ({ page, url, disk }) => {
    const at = (id) => page.locator(`.react-flow__node[data-id="${id}"]`), box = (l) => l.boundingBox(), before = same((await disk()).board), inside = async (l) => { const b = await box(l), s = await box(page.locator('.react-flow')); return b.x >= s.x && b.y >= s.y && b.x + b.width <= s.x + s.width && b.y + b.height <= s.y + s.height }
    // The buttons say what is chosen, and close by themselves, with Esc, and with a click elsewhere.
    const drag = page.locator('[data-do="drag-options"]'); assert.match(await drag.textContent(), /Drag to copy$/); await take(page, 'move'); await take(page, 'follow'); assert.match(await drag.textContent(), /Drag to move with what follows/); assert.equal(await page.locator('.drop[open]').count(), 0); await take(page, 'copy'); await take(page, 'one')
    await at('s4').click(); await drag.click(); await page.keyboard.press('Escape'); assert.equal(await page.locator('.drop[open]').count(), 0); assert.ok(await drag.evaluate((e) => e === document.activeElement), 'the focus goes back'); assert.equal(await page.locator('#d-name').inputValue(), 'Orders', 'Esc closed only that')
    await drag.click(); await page.locator('.library .tiny').click(); assert.equal(await page.locator('.drop[open]').count(), 0)
    // The menu from a button, for one component and for a project. Remove is always in sight.
    await page.locator('.details [data-do="more"]').click(); await page.locator('.rightmenu .menutitle', { hasText: 'Orders' }).waitFor(); await page.keyboard.press('Escape'); assert.equal(await page.locator('.rightmenu').count(), 0); assert.equal(await page.locator('#d-name').inputValue(), 'Orders'); const foot = await box(page.locator('[data-do="remove"]')); assert.ok(foot.y + foot.height <= 950)
    await page.keyboard.press('Escape'); await page.locator('.details').waitFor({ state: 'detached' }); await page.locator('.tab', { hasText: 'Shop today' }).hover(); await page.locator('.tab', { hasText: 'Shop today' }).locator('[data-do="more"]').click(); await page.getByRole('menuitem', { name: 'Hide this project' }).click(); await page.locator('[data-show="shop"]').click(); await at('s4').waitFor()
    await page.locator('.react-flow__node-project .boxhead', { hasText: 'Shop next' }).click(); await page.locator('.details [data-do="hide"]').click(); await page.locator('[data-show="next"]').click(); await at('n5').waitFor(); await page.waitForTimeout(700); await at('n5').click(); await page.locator('[data-do="close-details"]').click(); await page.locator('.details').waitFor({ state: 'detached' })
    // Finding with the keys only.
    await page.keyboard.press('Control+f'); await page.keyboard.type('shop'); await page.locator('.find li').nth(1).waitFor(); const second = await page.locator('.find li b').nth(1).textContent(); await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter'); assert.equal(await page.locator('#d-name').inputValue(), second); await page.waitForTimeout(600); await page.keyboard.press('Escape'); assert.equal(await page.locator('.details').count(), 0)
    await page.keyboard.press('?'); await page.locator('dialog.keys').waitFor(); await page.keyboard.press('Escape'); await page.locator('dialog.keys').waitFor({ state: 'detached' })
    // Half a screen: the header is two rows and nothing in it is cut off; the board has the room; what is selected stays in sight.
    await page.setViewportSize({ width: 960, height: 1000 }); await page.reload(); await page.locator('.part').first().waitFor(); await page.waitForTimeout(700); assert.equal(await page.locator('.library').count(), 0)
    for (const q of ['[data-do="files"]', '[data-view="boxes"]', '#find-board', '[data-do="undo"]', '[data-do="versions"]', 'header > [data-do="tours"]']) { const b = await box(page.locator(q)); assert.ok(b.y < 45 && b.x >= 0 && b.x + b.width <= 960, `${q} is in the first row`) }
    for (const q of ['[data-do="add-project"]', '[data-take="structure"]', '[data-do="patterns"]', '[data-do="drag-options"]']) { const b = await box(page.locator(q)); assert.ok(b.y > 45 && b.y < 95 && b.x + b.width <= 960, `${q} is in the second row`) }
    await at('s11').click(); await page.waitForTimeout(500); assert.ok(await inside(at('s11')), 'not behind the details'); await page.locator('.details .links button', { hasText: 'Orders' }).click(); await page.waitForTimeout(500); assert.ok(await inside(at('s4')))
    await page.locator('[data-tour="shelf"]').click(); await page.locator('.library').waitFor(); await page.reload(); await page.locator('.library').waitFor(); await page.locator('[data-tour="shelf"]').click()
    assert.equal(same((await disk()).board), before, 'nothing on the board changed')
    // An empty board offers ways to begin, and shows the components once there is somewhere to put them.
    await page.evaluate(() => fetch('/api/files', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Blank', board: { nodes: [], edges: [] } }) })); await page.goto(`${url}/?file=Blank`); await page.locator('[data-do="begin-library"]').click(); await page.locator('dialog.libraries').waitFor(); await page.keyboard.press('Escape'); await page.locator('[data-do="begin-project"]').click(); await page.locator('.library').waitFor(); await page.locator('.react-flow__node-project').waitFor(); assert.equal(await page.locator('.blank').count(), 0)
  }, 'flow'),
  'other websites and wrong tokens are kept out': () => world(async ({ url, home }) => {
    const code = async (p, o) => (await fetch(url + p, o)).status
    assert.equal(await code('/api/files', { headers: { origin: 'https://example.com' } }), 403)
    assert.equal(await code('/api/files', { method: 'POST', body: '{}', headers: { 'content-type': 'text/plain' } }), 415)
    assert.equal(await code('/api/open-window', { method: 'POST' }), 403)
    assert.equal(await code('/api/files/' + encodeURIComponent('../../x')), 400)
    assert.equal(await code('/..%2f..%2fpackage.json'), 404)
    const ws = (q, origin) => new Promise((r) => { const s = new WebSocket(url.replace('http', 'ws') + '/ws?' + q, origin ? { origin } : {}); s.on('open', () => { s.close(); r('open') }); s.on('error', () => r('refused')) })
    assert.equal(await ws('role=controller&token=wrong'), 'refused'); assert.equal(await ws('role=app&window=x', 'https://example.com'), 'refused')
    const { token } = JSON.parse(await readFile(path.join(home, '.server.json'), 'utf8')); assert.equal(await ws(`role=controller&token=${token}`), 'open')
  }),
  'flow: copy and move to another project, with what follows': () => world(async ({ page, disk }) => {
    const at = (id) => page.locator(`.react-flow__node[data-id="${id}"]`), inNext = (f) => f.board.nodes.filter((n) => n.type === 'part' && projectOf(f, n) === 'Shop next'), names = (l) => l.map((n) => n.data.label).sort()
    const all = async () => { await page.getByRole('button', { name: 'All', exact: true }).click(); await page.waitForTimeout(700) }
    let f = await disk(); const before = f.board, was = names(inNext(f)), first = new Set(before.nodes.filter((n) => n.id.startsWith('s')).map((n) => n.id)), place = (b) => b.nodes.filter((n) => first.has(n.id)).map((n) => [n.id, n.position, n.parentId])
    // Copying is the default, and dropping on a component connects it there.
    await drag(page, await middle(at('s8')), await middle(at('n5'))); await page.locator('.toast', { hasText: 'Copied Order emails to Shop next, after Order service' }).waitFor(); await saved(page)
    f = await disk(); assert.deepEqual(names(inNext(f)), [...was, 'Order emails'].sort()); assert.deepEqual(place(f.board), place(before), 'the first project is as it was')
    const mail = inNext(f).find((n) => n.data.label === 'Order emails'); assert.equal(mail.data.from, 'Shop today'); assert.ok(f.board.edges.some((e) => e.source === 'n5' && e.target === mail.id))
    await page.keyboard.press('Control+z')
    // With what follows: Orders brings stock, the database, emails and payments.
    await take(page, 'follow'); await drag(page, await middle(at('s4')), await middle(at('n5'))); await saved(page)
    f = await disk(); assert.deepEqual(names(inNext(f)), [...was, 'Orders', 'Stock', 'Shop database', 'Order emails', 'Card payments'].sort())
    const of = (l) => inNext(f).find((n) => n.data.label === l && n.data.from).id; for (const [a, b] of [['Orders', 'Stock'], ['Stock', 'Shop database'], ['Orders', 'Card payments']]) assert.ok(f.board.edges.some((e) => e.source === of(a) && e.target === of(b)), `${a} to ${b}`)
    // Again: what is already there is used, not doubled.
    await all(); await drag(page, await middle(at('s5')), await middle(at('n9'))); await page.locator('.toast', { hasText: 'already there' }).waitFor(); await saved(page)
    f = await disk(); assert.equal(inNext(f).filter((n) => n.data.label === 'Shop database').length, 1); await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z')
    // Moving leaves behind what others still use.
    await take(page, 'move'); await all(); await drag(page, await middle(at('s7')), await middle(at('n9'))); await saved(page)
    f = await disk(); assert.equal(projectOf(f, find(f, 'Nightly report')[0]), 'Shop next'); assert.deepEqual(find(f, 'Shop database').map((n) => projectOf(f, n)).sort(), ['Shop next', 'Shop today'])
    // Dropping it nowhere changes nothing.
    const now = JSON.stringify(f.board); await all(); await drag(page, await middle(at('s5')), await middle(at('s2'))); await page.waitForTimeout(300); assert.equal(await page.locator('.held').count(), 0); await saved(page); assert.equal(JSON.stringify((await disk()).board), now)
  }, 'flow'),
  'structure only, and a new project from another': () => world(async ({ page, disk }) => {
    const before = JSON.stringify((await disk()).board), labels = async () => (await page.locator('.react-flow__node-part .words b').allTextContents()).sort()
    await page.locator('[data-take="structure"]').click(); await part(page, 'One big application').waitFor()
    const seen = await labels(); for (const no of ['Orders ', 'Stock', 'Search', 'Nightly report']) assert.ok(!seen.includes(no), `${no} is left out`)
    assert.ok(seen.includes('Shop database') && seen.includes('Web shop')); assert.equal(await page.locator('.react-flow__node-part small, .react-flow__node-part .pattern').count(), 0, 'no details')
    assert.equal(JSON.stringify((await disk()).board), before, 'looking changes nothing')
    await page.locator('.react-flow__node-project .boxhead', { hasText: 'Shop today' }).click(); await page.locator('[data-do="begin-structure"]').click(); await page.locator('.toast', { hasText: 'Started New Shop today' }).waitFor(); await saved(page)
    let f = await disk(); const mine = (name) => f.board.nodes.filter((n) => n.type === 'part' && projectOf(f, n) === name)
    assert.deepEqual(mine('New Shop today').map((n) => n.data.label).sort(), ['Card payments', 'Customer', 'Customer login', 'One big application', 'Order emails', 'Product photos', 'Shop database', 'Web shop'])
    const id = (l) => mine('New Shop today').find((n) => n.data.label === l).id; assert.ok(f.board.edges.some((e) => e.source === id('Web shop') && e.target === id('One big application'))); assert.ok(f.board.edges.some((e) => e.source === id('One big application') && e.target === id('Shop database')))
    // One resource with the tools inside it.
    await take(page, 'tools'); await take(page, 'one'); await drag(page, await middle(page.locator('.react-flow__node[data-id="shop-run"]')), await middle(page.locator('.react-flow__node[data-id="n9"]'))); await saved(page)
    f = await disk(); for (const l of ['Orders', 'Stock', 'Nightly report']) assert.ok(mine('Shop next').some((n) => n.data.label === l), `${l} came along`); assert.ok(f.board.nodes.some((n) => n.type === 'area' && n.data.label === 'One big application' && projectOf(f, n) === 'Shop next'))
    await page.locator('[data-take="everything"]').click(); await page.waitForTimeout(600); await page.locator('.react-flow__node-project .boxhead', { hasText: 'Shop next' }).first().click(); await page.locator('[data-do="begin-all"]').click(); await saved(page)
    f = await disk(); const old = mine('Shop next'), copy = mine('New Shop next'); assert.equal(copy.length, old.length)
    const tool = copy.find((n) => n.data.label === 'Tool server'); assert.ok(tool.data.stages.flatMap((g) => g.steps).flatMap((s) => s.uses ?? []).every((u) => copy.some((n) => n.id === u.id)), 'the steps use the copies')
  }, 'flow'),
  'keys in Flow: select several, copy, cut, paste, undo': () => inTurn(() => world(async ({ page, disk }) => {
    const at = (id) => page.locator(`.react-flow__node[data-id="${id}"]`), on = async () => (await page.locator('.react-flow__node.selected').evaluateAll((l) => l.map((n) => n.getAttribute('data-id')))).sort()
    const mine = (f, name) => f.board.nodes.filter((n) => n.type === 'part' && projectOf(f, n) === name).map((n) => n.data.label).sort(), toast = (t) => page.locator('.toast', { hasText: t }).waitFor(), text = async (f) => same(f.board)
    let f = await disk(); const first = await text(f), next = mine(f, 'Shop next'), today = mine(f, 'Shop today')
    // Shift adds and takes away, also when the hand moves a little.
    await at('s4').click(); await at('s5').click({ modifiers: ['Shift'] }); await at('s8').click({ modifiers: ['Control'] }); assert.deepEqual(await on(), ['s4', 's5', 's8'])
    await at('s8').click({ modifiers: ['Shift'] }); assert.deepEqual(await on(), ['s4', 's5'])
    const m = await middle(at('s8')); await page.keyboard.down('Shift'); await page.mouse.move(m.x, m.y); await page.mouse.down(); await page.mouse.move(m.x + 2, m.y + 1); await page.mouse.up(); await page.keyboard.up('Shift'); assert.deepEqual(await on(), ['s4', 's5', 's8'], 'a shaky click')
    // Copy into the project under the pointer, with the connections between them.
    await page.keyboard.press('Control+c'); await toast('Copied 3 components'); const n5 = await middle(at('n5')); await page.mouse.move(n5.x, n5.y); await page.keyboard.press('Control+v'); await toast('Pasted 3 components into Shop next'); await saved(page)
    f = await disk(); assert.deepEqual(mine(f, 'Shop next'), [...next, 'Orders', 'Stock', 'Order emails'].sort()); assert.deepEqual(mine(f, 'Shop today'), today)
    const of = (l) => f.board.nodes.find((n) => n.data.label === l && projectOf(f, n) === 'Shop next' && n.data.from === 'Shop today').id; for (const l of ['Stock', 'Order emails']) assert.ok(f.board.edges.some((e) => e.source === of('Orders') && e.target === of(l)), `Orders to ${l}`)
    await page.keyboard.press('Control+z'); await saved(page); assert.equal(await text(await disk()), first, 'undo'); await page.keyboard.press('Control+Shift+z'); await saved(page); assert.equal(mine(await disk(), 'Shop next').length, next.length + 3, 'redo'); await page.keyboard.press('Control+z')
    // Cut, then paste into a project that was clicked.
    await at('s8').click(); await page.keyboard.press('Control+x'); await toast('Cut Order emails'); await saved(page); assert.ok(!mine(await disk(), 'Shop today').includes('Order emails'))
    await page.locator('.react-flow__node-project .boxhead', { hasText: 'Shop next' }).click(); await page.mouse.move(5, 5); await page.keyboard.press('Control+v'); await toast('Pasted Order emails into Shop next'); await saved(page); assert.ok(mine(await disk(), 'Shop next').includes('Order emails'))
    await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z'); await saved(page); assert.equal(await text(await disk()), first)
    // Text fields keep their own keys, and a list gives Ctrl keys back.
    await at('s8').click(); await page.locator('#d-name').click(); await page.keyboard.press('Control+a'); await page.keyboard.press('Control+c'); await page.keyboard.press('End'); await page.keyboard.press('Control+v'); assert.equal(await page.locator('#d-name').inputValue(), 'Order emailsOrder emails')
    await at('s4').click(); await page.keyboard.press('Control+z'); await saved(page); assert.equal(await text(await disk()), first, 'undo after typing')
    await at('s8').click(); await page.locator('#d-kind').selectOption('queue'); await page.locator('#d-kind').focus(); await page.keyboard.press('Control+z'); await saved(page); assert.equal(await text(await disk()), first, 'undo after a list')
    // A project becomes a new project, with its steps pointing at its own parts.
    await page.locator('.react-flow__node-project .boxhead', { hasText: 'Shop next' }).click(); await page.keyboard.press('Control+c'); await page.keyboard.press('Control+v'); await toast('Pasted Shop next copy'); await saved(page)
    f = await disk(); assert.deepEqual(mine(f, 'Shop next copy'), next); assert.equal(mine(f, 'Shop next').length, next.length)
    const copies = new Set(f.board.nodes.filter((n) => projectOf(f, n) === 'Shop next copy').map((n) => n.id)), uses = f.board.nodes.filter((n) => copies.has(n.id)).flatMap((n) => n.data.stages ?? []).flatMap((g) => g.steps).flatMap((s) => s.uses ?? []); assert.ok(uses.length && uses.every((u) => copies.has(u.id)))
    // Into another board.
    await page.locator('[data-do="files"]').click(); await page.getByRole('button', { name: 'New from the example' }).click(); await page.waitForFunction(() => document.querySelector('[data-do="files"]').textContent !== 'Example'); const second = await page.locator('[data-do="files"]').textContent(); await page.waitForTimeout(600)
    await page.mouse.move(5, 5); await page.keyboard.press('Control+v'); await toast('Pasted Shop next copy'); await saved(page); assert.deepEqual(mine(await disk(second), 'Shop next copy'), next)
  }, 'flow')),
  'keys: structure only, Services and Boxes': () => inTurn(() => world(async ({ page, disk }) => {
    const at = (id) => page.locator(`.react-flow__node[data-id="${id}"]`), text = async () => same((await disk()).board), count = () => page.locator('.react-flow__node.selected').count(), mine = (f, name) => f.board.nodes.filter((n) => n.type === 'part' && projectOf(f, n) === name)
    const first = await text(), next = mine(await disk(), 'Shop next').length
    // Selecting all takes only what is shown. In Services there is nothing to select or remove.
    await page.locator('[data-view="services"]').click(); await page.locator('section.services').waitFor(); await page.keyboard.press('Control+a'); await page.keyboard.press('Delete'); await page.waitForTimeout(300); await saved(page); assert.equal(await text(), first, 'nothing removed in Services')
    await page.locator('[data-view="flow"]').click(); await page.locator('[data-take="structure"]').click(); await part(page, 'One big application').waitFor(); await page.keyboard.press('Control+a'); await page.waitForTimeout(200); assert.equal(await count(), await page.locator('.react-flow__node-part').count())
    // Copying there takes the resources, not the tools inside.
    await page.keyboard.press('Escape'); assert.equal(await count(), 0); await at('shop-run').click(); await at('s2').click({ modifiers: ['Shift'] }); await page.keyboard.press('Control+c'); await page.locator('.react-flow__node-project .boxhead', { hasText: 'Shop next' }).click(); await page.keyboard.press('Control+v'); await saved(page)
    let f = await disk(); assert.equal(mine(f, 'Shop next').length, next + 2); assert.ok(mine(f, 'Shop next').some((n) => n.data.label === 'One big application')); await page.keyboard.press('Control+z'); await page.locator('[data-take="everything"]').click()
    // Boxes: a box drawn with Shift adds components only, and they move together with one undo.
    await page.locator('[data-view="boxes"]').click(); await page.waitForTimeout(700); await at('s1').click(); const a = await at('s4').boundingBox(), b = await at('s5').boundingBox(), x = Math.min(a.x, b.x) - 6, y = Math.min(a.y, b.y) - 6
    await page.keyboard.down('Shift'); await drag(page, { x, y }, { x: Math.max(a.x + a.width, b.x + b.width) + 4, y: Math.max(a.y + a.height, b.y + b.height) + 4 }); await page.keyboard.up('Shift')
    const picked = await page.locator('.react-flow__node.selected').evaluateAll((l) => l.map((n) => [n.getAttribute('data-id'), n.className.includes('node-part')])); for (const id of ['s1', 's4', 's5']) assert.ok(picked.some((p) => p[0] === id), id); assert.ok(picked.every((p) => p[1]), 'components only'); assert.equal(await page.locator('.link.on').count(), 0)
    const spot = async (id) => find({ board: (await disk()).board }, (await disk()).board.nodes.find((n) => n.id === id).data.label)[0].position, p4 = await spot('s4'), p5 = await spot('s5')
    const c = await middle(at('s4')); await drag(page, c, { x: c.x + 30, y: c.y + 20 }); await saved(page); const q4 = await spot('s4'), q5 = await spot('s5'); assert.ok(q4.x > p4.x); assert.equal(Math.round(q4.x - p4.x), Math.round(q5.x - p5.x), 'move together')
    await page.keyboard.press('Control+z'); await saved(page); assert.equal(await text(), first, 'one undo')
    await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight'); await saved(page); assert.equal((await spot('s4')).x, p4.x + 20); await page.keyboard.press('Control+z'); await saved(page); assert.equal(await text(), first, 'arrows undo at once')
    // Pasting lands at the pointer.
    await at('s8').click(); await page.keyboard.press('Control+c'); const box = await page.locator('.react-flow__node-project').nth(1).boundingBox(), to = { x: box.x + box.width / 2, y: box.y + box.height * 0.86 }; await page.mouse.move(to.x, to.y); await page.keyboard.press('Control+v'); await page.waitForTimeout(300)
    const got = await middle(page.locator('.react-flow__node.selected')); assert.ok(Math.hypot(got.x - to.x, got.y - to.y) < 36, 'at the pointer, or just beside a component that is exactly there'); await page.keyboard.press('Control+v'); await saved(page); f = await disk(); assert.equal(find(f, 'Order emails').filter((n) => projectOf(f, n) === 'Shop next').length, 2)
  })),
  'libraries: every one is complete, and can be added': () => world(async ({ page, disk }) => {
    const open = () => page.locator('[data-do="libraries"]').click(); await open(); const ids = await page.locator('[data-library]').evaluateAll((l) => l.map((b) => b.dataset.library)); assert.ok(ids.length >= 7); await page.getByRole('button', { name: 'Cancel' }).click()
    // A component with a type that does not exist would quietly get another one.
    const known = new Set(await page.locator('.library [data-kind]').evaluateAll((l) => l.map((b) => b.dataset.kind))), source = await readFile(path.join(root, 'src/libraries.ts'), 'utf8')
    const kinds = source.split('\n').filter((l) => /rows:|^ {10,}\[\[/.test(l)).flatMap((l) => [...l.matchAll(/\['[a-z]+', '([a-z]+)', '/g)].map((m) => m[1])); assert.ok(kinds.length > 80); for (const k of kinds) assert.ok(known.has(k), `${k} is a type`)
    for (const id of ids) { await open(); await page.locator(`[data-library="${id}"]`).click(); const name = await page.locator(`[data-library="${id}"] b`).textContent(); await page.locator('.runs', { hasText: 'Outside services' }).waitFor(); await page.locator('[data-do="add-library"]').click(); await page.locator('.toast', { hasText: `Added ${name}` }).waitFor() }
    await saved(page); const f = await disk(), by = new Map(f.board.nodes.map((n) => [n.id, n]))
    for (const p of f.board.nodes.filter((n) => n.type === 'project' && !n.data.label.startsWith('Shop'))) {
      const parts = f.board.nodes.filter((n) => n.type === 'part' && projectOf(f, n) === p.data.label), mine = new Set(parts.map((n) => n.id)); assert.ok(parts.length > 9, p.data.label)
      for (const n of parts) { assert.ok(f.board.edges.some((e) => e.source === n.id || e.target === n.id), `${p.data.label}: ${n.data.label} is connected`); assert.equal(by.get(n.parentId).type, 'area'); assert.ok(!n.data.from) }
      const steps = parts.flatMap((n) => n.data.stages ?? []).flatMap((g) => g.steps); assert.ok(steps.length > 5); for (const u of steps.flatMap((s) => s.uses ?? [])) assert.ok(mine.has(u.id), `${p.data.label}: step uses ${u.id}`)
    }
    await open(); await page.locator('[data-library="langgraph"]').click(); await page.locator('[data-do="add-library"]').click(); await saved(page); assert.equal((await disk()).board.nodes.filter((n) => n.data.label === 'LangGraph copy').length, 1); await page.keyboard.press('Control+z')
    // Only the resources: the queue worker is one container.
    await page.locator('[data-take="structure"]').click(); await part(page, 'Queue worker').click()
    assert.deepEqual((await page.locator('.inside-it b').allTextContents()).sort(), ['Nodes', 'Prompts', 'Queue loop', 'State', 'Tools', 'Your graph']); await page.locator('.inside-it button', { hasText: 'Your graph' }).click()
    await page.locator('[data-do="runs-in"]', { hasText: 'Queue worker' }).waitFor(); assert.equal(await page.locator('[data-take="everything"]').getAttribute('aria-pressed'), 'true', 'shows what was hidden')
  }, 'flow'),
  'flow: order of the projects, stacked and side by side': () => world(async ({ page, disk }) => {
    const box = async (id) => page.locator(`.react-flow__node[data-id="${id}"]`).boundingBox(), head = (id) => page.locator(`.react-flow__node[data-id="${id}"] .boxhead`), nav = async () => (await page.locator('header nav button').allTextContents()).filter((t) => t.startsWith('Shop')), places = async () => { const f = await disk(); return JSON.stringify(f.board.nodes.map((n) => [n.id, n.position, n.width])) }
    const before = await places(); assert.ok((await box('shop')).y < (await box('next')).y); assert.deepEqual(await nav(), ['Shop today', 'Shop next'])
    // Dragging it a little changes nothing.
    let m = await middle(head('next')); await drag(page, m, { x: m.x + 30, y: m.y + 20 }); assert.ok((await box('shop')).y < (await box('next')).y); assert.equal(await page.locator('.held').count(), 0)
    const top = await box('shop'); m = await middle(head('next')); await page.mouse.move(m.x, m.y); await page.mouse.down(); await page.mouse.move(m.x, m.y - 40, { steps: 4 }); await page.mouse.move(top.x + 200, top.y + 30, { steps: 8 })
    await page.locator('.held', { hasText: 'Before Shop today' }).waitFor(); assert.equal(await page.locator('.slot-before').count(), 1); if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS }); await page.mouse.up(); await page.waitForTimeout(300)
    assert.ok((await box('next')).y < (await box('shop')).y); assert.deepEqual(await nav(), ['Shop next', 'Shop today']); await saved(page); assert.equal(await places(), before, 'Boxes keeps its places')
    // Kept after a reload, together with side by side.
    await page.locator('[data-take="across"]').click(); await page.waitForTimeout(700); await page.reload(); await page.locator('.part').first().waitFor(); await page.waitForTimeout(700)
    let a = await box('next'), b = await box('shop'); assert.ok(a.x + a.width < b.x && Math.abs(a.y - b.y) < 2 && Math.abs(a.height - b.height) < 2, 'side by side, equally high')
    // Every connection starts and ends at its components there too.
    const off = await page.evaluate(() => [...document.querySelectorAll('.react-flow__edge')].filter((e) => { const p = e.querySelector('.link'), m = p.getScreenCTM(), ends = [p.getPointAtLength(0), p.getPointAtLength(p.getTotalLength())].map((q) => q.matrixTransform(m)); return !ends.every((q) => [...document.querySelectorAll('.react-flow__node-part')].some((n) => { const r = n.getBoundingClientRect(); return q.x > r.x - 6 && q.x < r.right + 6 && q.y > r.y - 6 && q.y < r.bottom + 6 })) }).length); assert.equal(off, 0, 'connections meet their components')
    m = await middle(head('next')); b = await box('shop'); await drag(page, m, { x: b.x + b.width - 30, y: b.y + 60 }); await page.waitForTimeout(300); assert.ok((await box('shop')).x < (await box('next')).x); assert.deepEqual(await nav(), ['Shop today', 'Shop next'])
    await head('next').click(); await page.locator('[data-do="earlier"]', { hasText: 'Move left' }).click(); await page.waitForTimeout(300); assert.deepEqual(await nav(), ['Shop next', 'Shop today']); assert.ok(await page.locator('[data-do="earlier"]').isDisabled())
    await page.keyboard.press('Control+z'); await page.waitForTimeout(300); assert.deepEqual(await nav(), ['Shop today', 'Shop next'])
    // Taking a part to another project works there as well.
    // Only once the cards stand still, or the drag begins where one was.
    const spots = () => page.evaluate(() => JSON.stringify([...document.querySelectorAll('.react-flow__node')].map((n) => { const r = n.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y)] })))
    for (let last, now = await spots(), i = 0; now !== last && i < 40; i++) { last = now; await page.waitForTimeout(250); now = await spots() }
    await drag(page, await middle(page.locator('.react-flow__node[data-id="s8"]')), await middle(page.locator('.react-flow__node[data-id="n5"]'))); await page.locator('.toast', { hasText: 'Copied Order emails to Shop next' }).waitFor()
    await page.locator('[data-take="stacked"]').click(); await page.waitForTimeout(600); assert.ok((await box('shop')).y < (await box('next')).y)
  }, 'flow'),
  'services: overview, filter, open steps and come back': () => world(async ({ page, disk }) => {
    const before = JSON.stringify((await disk()).board)
    await page.locator('[data-view="services"]').click(); const row = page.locator('[data-service]').filter({ has: page.locator('th button', { hasText: 'Tool server' }) })
    for (const t of ['From Gateway', 'warm jacket', 'Understand the request', 'Product search', 'order number', '5 steps']) await row.filter({ hasText: t }).waitFor()
    assert.ok(!(await page.locator('[data-service] th button').allTextContents()).includes('Shop database'), 'a database is not a service')
    await page.locator('[data-sort="timed"]').click(); assert.deepEqual(await page.locator('[data-service] th button').allTextContents(), ['Nightly report'])
    await page.locator('.filters button').first().click(); await row.getByRole('button').click(); await page.locator('.steps').waitFor(); await page.waitForTimeout(700)
    await page.getByRole('button', { name: 'Back to services' }).click(); await row.waitFor(); await page.locator('.steps').waitFor({ state: 'detached' })
    await page.locator('[data-service] th').getByRole('button', { name: 'Stock', exact: true }).click(); await page.locator('#d-name').waitFor(); assert.equal(await page.locator('#d-name').inputValue(), 'Stock')
    await page.waitForTimeout(400); assert.equal(JSON.stringify((await disk()).board), before, 'looking changes nothing')
  }, 'flow'),
  'short notes: write, see, list, and keep them short': () => world(async ({ page, env, disk }) => {
    const node = (id) => page.locator(`.react-flow__node[data-id="${id}"]`), box = (id) => node(id).boundingBox(), pins = (f, name) => find(f, name)[0].data.pins?.map((p) => `${p.kind}: ${p.text}`)
    await node('s5').click(); const under = await box('s7')
    for (const [kind, text] of [['cost', 'About €40 a month'], ['risk', 'Stops when the key expires']]) { await page.locator(`.details [data-note="${kind}"]`).click(); await page.fill('#new-note', text); await page.keyboard.press('Enter') }
    await page.keyboard.press('Escape'); await saved(page); assert.deepEqual(pins(await disk(), 'Stock'), ['cost: About €40 a month', 'risk: Stops when the key expires'])
    // Nothing covers a note, and it covers nothing.
    const clash = () => page.evaluate(() => { const r = (e) => e.getBoundingClientRect(), all = [...document.querySelectorAll('.react-flow__node-part')]; return all.flatMap((a) => { const p = a.querySelector('.pins'); if (!p) return []; const x = r(p); return all.filter((b) => { const y = r(b); return b !== a && x.left < y.right && x.right > y.left && x.top < y.bottom && x.bottom > y.top }).map((b) => b.textContent) }) })
    await page.getByRole('button', { name: 'Shop today' }).first().click(); await page.waitForTimeout(800); assert.deepEqual(await clash(), [])
    // Adding is one step to undo each, and typing in one is a single step.
    await page.locator('.react-flow__pane').click({ position: { x: 5, y: 5 } }); await page.keyboard.press('Control+z'); await saved(page); assert.equal(pins(await disk(), 'Stock').length, 1); await page.keyboard.press('Control+y')
    await node('s5').click(); const line = page.locator('.noteline textarea').first(); await line.fill('About €55 a month'); await line.press('Enter'); await saved(page); assert.equal(pins(await disk(), 'Stock')[0], 'cost: About €55 a month')
    for (const [k, most] of [['cost', '60'], ['question', '60'], ['decision', '40']]) { await page.locator(`.details [data-note="${k}"]`).click(); assert.equal(await page.locator('#new-note').getAttribute('maxlength'), most) }
    // The list goes to what a note is on, also in a project that is hidden.
    await page.locator('[data-do="notes"]').click(); await page.locator('.notefilter button', { hasText: 'Costs 1' }).click(); assert.equal(await page.locator('.notelist li').count(), 1)
    await page.locator('.react-flow__pane').click({ position: { x: 5, y: 5 } }); await page.locator('.notelist button').click(); await page.waitForTimeout(600); assert.equal(await page.locator('.react-flow__node.selected').getAttribute('data-id'), 's5')
    // Claude writes them too, and long ones are refused with what to do instead.
    const c = await claude(env, 'shop', ['Example']), call = async (name, args = {}) => { const r = await c.callTool({ name, arguments: args }), t = r.content.find((x) => x.type === 'text')?.text; if (r.isError) throw new Error(t); return r.content.some((x) => x.type === 'image') ? r : JSON.parse(t) }
    try {
      const b = await call('get_board'), p = b.projects[0]; assert.equal(b.components.find((x) => x.id === 's5').short_notes.length, 2)
      const put = await call('add_note', { on: p.id, kind: 'cost', text: '€300 a month in all' }); assert.equal(put.on.name, p.name); await page.locator('.react-flow__node-project .pins.beside', { hasText: '€300' }).waitFor()
      await assert.rejects(call('add_note', { on: p.id, kind: 'cost', text: 'x'.repeat(61) }), /60/); await assert.rejects(call('add_note', { on: p.id, kind: 'cost', text: '€300 a month in all' }), /already says/)
      for (const t of ['One', 'Two']) await call('add_note', { on: 's5', kind: 'note', text: t }); await assert.rejects(call('add_note', { on: 's5', kind: 'note', text: 'Three' }), /the most/)
      assert.equal((await call('edit_note', { on: p.id, note: put.note, text: '€280 a month in all' })).all[0].text, '€280 a month in all'); assert.deepEqual((await call('edit_note', { on: p.id, note: put.note, text: '' })).all, [])
      // Decisions: suggesting leaves them open, and only what is said is changed.
      let q = await call('decide', { on: 's4', question: 'Who checks an order?', choices: [{ text: 'The till', yes: 'Already there' }, { text: 'A person', no: 'Slow in December' }], suggest: 'The till' }); assert.equal(q.open, true); assert.equal(q.choices[0].suggested, true); assert.ok(!q.choices.some((x) => x.chosen)); await node('s4').locator('.pin', { hasText: 'Who checks an order?' }).waitFor()
      for (const [args, why] of [[{ on: 's4', question: 'Who checks an order?' }, /already on the board/], [{ id: q.id, choices: [{ text: 'x'.repeat(41) }] }, /40 characters, and this is 41/], [{ id: q.id, choices: [{ text: 'A person', no: 'x'.repeat(61) }] }, /60 characters/], [{ id: q.id, pick: 'Nobody' }, /one of the choices: The till, A person/], [{ id: q.id, choices: ['B', 'C', 'D', 'E'].map((text) => ({ text })) }, /at most 5/], [{ id: 'nope', pick: '' }, /no decision with that id/]]) await assert.rejects(call('decide', args), why)
      q = await call('decide', { id: q.id, pick: 'A person', choices: [{ text: 'a person', yes: 'Finds mistakes' }] }); assert.equal(q.open, false); assert.deepEqual(q.choices.map((x) => [x.text, x.yes, x.no, x.chosen]), [['The till', 'Already there', undefined, undefined], ['A person', 'Finds mistakes', 'Slow in December', true]]); await assert.rejects(call('decide', { id: q.id, choices: [{ text: 'A person', remove: true }] }), /Ask them first/)
      await call('update', { id: 's4', status: 'rework', why: 'Too slow on Mondays' }); await assert.rejects(call('update', { id: 's4', status: '', why: 'No' }), /why says why/); const again = await call('get_board'); assert.equal(again.components.find((x) => x.id === 's4').status_why, 'Too slow on Mondays'); assert.deepEqual(again.decisions.map((x) => x.about), ['Orders', 'Orders']); assert.deepEqual(again.uses, {})
      await call('decide', { question: 'When do we open?' }); await page.locator('.toast', { hasText: 'Still open: When do we open?' }).waitFor(); await call('undo'); assert.equal((await call('get_board')).decisions.length, 2)
    } finally { await c.close() }
  }, 'flow'),
  'costs add up: understood, corrected, and never more than is known': () => world(async ({ page, url, home, disk }) => {
    const node = (id) => page.locator(`.react-flow__node[data-id="${id}"]`), pins = (f, name) => find(f, name)[0].data.pins, total = page.locator('.react-flow__node[data-id="shop"] [data-do="costs"]'), pill = () => total.innerText().then((t) => t.replace(/\s+/g, ' ').trim()), chip = (n) => page.locator(`.details [data-chip="${n}"]`)
    const open = async (id) => { await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await node(id).click(); await page.locator('#new-note').waitFor() }, note = async (text) => { await page.locator('.details [data-note="cost"]').click(); await page.fill('#new-note', text); await page.keyboard.press('Enter') }
    assert.equal(await page.locator('[data-do="costs"]').count(), 0, 'without costs there is nothing to see')
    // What is typed is shown back before and after it is added, and the text stays as it was typed.
    await open('s5'); await page.locator('.details [data-note="cost"]').click(); await page.fill('#new-note', 'about €15 to €30 a month'); assert.equal(await page.locator('.newcost').innerText(), 'Understood: €15 to €30 a month, an estimate'); await page.keyboard.press('Enter')
    assert.equal(await chip('amount').innerText(), '€15 to €30'); assert.equal(await chip('per').inputValue(), 'month'); assert.equal(await chip('estimate').getAttribute('aria-pressed'), 'true'); await saved(page)
    const { id, date, ...rest } = pins(await disk(), 'Stock')[0]; assert.deepEqual(rest, { kind: 'cost', text: 'about €15 to €30 a month', amount: 15, to: 30, unit: 'EUR', per: 'month', estimate: true }); assert.match(date, /^\d{4}-\d\d-\d\d$/); assert.equal((await disk()).format, 2, 'an older app would lose the amounts')
    assert.match(await pill(), /^About €15 to €30 a month 1 of \d+ parts$/)
    // Corrected with the keyboard only. Each correction is one step to undo.
    await chip('estimate').focus(); await page.keyboard.press('Space'); assert.match(await pill(), /^€15 to €30 a month/); await chip('amount').focus(); await page.keyboard.press('Enter'); await page.keyboard.press('Control+a'); await page.keyboard.type('nothing'); await page.keyboard.press('Enter'); await page.locator('.understood .bad').waitFor(); await page.keyboard.press('Control+a'); await page.keyboard.type('45'); await page.keyboard.press('Enter'); assert.match(await pill(), /^€45 a month/); await chip('per').selectOption('year'); assert.match(await pill(), /^€3.75 a month/)
    await saved(page); assert.equal(pins(await disk(), 'Stock')[0].text, 'about €15 to €30 a month'); assert.equal(await node('s5').locator('.pin').textContent(), '€45 a year', 'the note says what counts'); assert.equal(await page.locator('.details .noteline textarea').inputValue(), '€45 a year'); await page.locator('[data-do="undo"]').click(); assert.match(await pill(), /^€45 a month/); await chip('out').click(); assert.equal(await page.locator('[data-do="costs"]').count(), 0); await chip('in').click(); assert.match(await pill(), /^€45 a month/, 'what the text says no longer matters')
    // A number that can mean two things is asked, and money for each order needs the number of orders, once for the board.
    await open('s6'); await note('1.200 € a year'); assert.match(await page.locator('.understood .hintline').innerText(), /€1,200 or €1.20/); await page.locator('[data-amount="1200"]').click(); await saved(page); assert.equal(pins(await disk(), 'Search')[0].amount, 1200)
    await open('s11'); await note('€0.30 per order'); await saved(page); assert.equal((await disk()).board.uses, undefined); assert.match(await pill(), /^€45 a month/, 'Search is marked Drop, and the orders are not known')
    await page.locator('.details #uses-orders').fill('3000'); await page.keyboard.press('Enter'); await saved(page); assert.deepEqual((await disk()).board.uses, { orders: 3000 }); assert.match(await pill(), /^€945 a month 2 of/)
    await open('s8'); await note('8 days, once'); await note('Cheap'); assert.match(await pill(), /€945 a month 8 days, once 3 of \d+ parts, 1 not added/)
    // How it is made: every line, what is missing, and what was left out.
    await page.keyboard.press('Escape'); await total.focus(); await page.keyboard.press('Enter'); const made = page.locator('dialog.costs'); await made.waitFor(); const said = (await made.innerText()).replace(/\s+/g, ' ')
    for (const t of ['€0.30 per order × 3,000', '€900', '€945', '8 days', 'Cheap', 'There is no amount in it', 'Drop: Search', 'No cost noted on:', '3 of']) assert.ok(said.includes(t), `${t} in ${said}`); assert.ok(!/No cost noted on:[^.]*Customer,/.test(said), 'people cost nothing')
    await made.locator('#uses-orders').fill('1000'); await page.keyboard.press('Enter'); await made.locator('caption', { hasText: '€345' }).waitFor(); await page.keyboard.press('Escape'); await made.waitFor({ state: 'detached' }); assert.match(await pill(), /^€345/); await saved(page)
    // Notes from before count only after a yes, so a total written by hand is not counted twice.
    const f = JSON.parse(await readFile(path.join(home, 'Example.board.json'), 'utf8')), at = (id) => f.content.nodes.find((n) => n.id === id).data; at('next').pins = [{ id: 'sum', kind: 'cost', text: '€300 a month in all' }]; at('n5').pins = [{ id: 'old', kind: 'cost', text: '€300 a month' }]
    await writeFile(path.join(home, 'Example.board.json'), JSON.stringify(f)); await page.reload(); await page.locator('.part').first().waitFor(); await page.waitForTimeout(1000)
    const next = page.locator('.react-flow__node[data-id="next"] [data-do="costs"]'); assert.equal((await next.innerText()).trim(), 'Add up 1 cost'); await next.click(); await made.locator('li', { hasText: 'Order service' }).getByRole('button', { name: 'Add it' }).click(); await made.locator('caption', { hasText: '€300' }).waitFor(); assert.ok((await made.locator('li', { hasText: 'in all' }).innerText()).includes('total')); assert.equal(await made.getByRole('button', { name: 'Add it' }).count(), 0)
    await page.keyboard.press('Escape'); assert.match((await next.innerText()).replace(/\s+/g, ' '), /^\s*€300 a month 1 of/)
    // Two windows, and a copy of the project.
    const two = await page.context().newPage(); await two.goto(`${url}/?file=Example`); await two.locator('.react-flow__node[data-id="shop"] [data-do="costs"]').waitFor(); await open('s5'); await chip('estimate').click(); await saved(page); await two.locator('.react-flow__node[data-id="shop"] .onscreen', { hasText: 'About €345' }).waitFor({ timeout: 8000 })
    // In Boxes, side by side: the whole total can be read, beside the name or under it, and never over the next project.
    for (const w of [960, 1280, 1440]) { await page.setViewportSize({ width: w, height: 860 }); await page.locator('[data-view="boxes"]').click(); await page.waitForTimeout(1500); const bad = await page.evaluate(() => [...document.querySelectorAll('.react-flow__node-project')].filter((p) => { const t = p.querySelector('.total.onscreen'); return t && (!/€\d.* of \d+ parts/s.test(t.innerText) || [...t.querySelectorAll('b, small')].some((x) => x.scrollWidth > x.clientWidth + 1 && x.clientWidth) || t.getBoundingClientRect().right > p.getBoundingClientRect().right + 1) }).map((p) => p.innerText.slice(0, 80))); assert.deepEqual(bad, [], `at ${w}`) }
  }, 'flow'),
  'beside a name and under a component: at most what can be read, and then how many more': () => world(async ({ page, home, disk }) => {
    const f = await disk(), at = (id) => f.board.nodes.find((n) => n.id === id).data, cost = { kind: 'cost', amount: 45, unit: 'EUR', per: 'month' }, ask = (id, on, question) => ({ id, on, question, choices: [] })
    at('shop').pins = [{ id: 'r1', kind: 'risk', text: 'Prices can go up each year, says the contract' }, { id: 'r2', kind: 'risk', text: 'Nobody knows the old till any more' }, { id: 'r3', kind: 'note', text: 'Moves to the new shop in the month of March' }]
    at('s5').pins = [{ ...cost, id: 'c1', text: '€40 a month' }, { id: 'n1', kind: 'risk', text: 'Slow' }, { id: 'n2', kind: 'note', text: 'Moves' }]
    await writeFile(path.join(home, 'Example.board.json'), JSON.stringify({ app: 'architecture-board', rev: 50, format: 2, content: { nodes: f.board.nodes, edges: f.board.edges, decisions: [ask('d1', 's5', 'Which stock list is right?'), ask('d2', 's5', 'Who counts it?'), ask('d3', 'shop', 'When do we stop using it?')] } }))
    for (const w of [960, 1280, 1440]) {
      await page.setViewportSize({ width: w, height: 860 }); await page.reload(); await page.locator('.part').first().waitFor(); await page.waitForTimeout(1200)
      const under = await page.locator('.react-flow__node[data-id="s5"] .pin').allTextContents(); assert.deepEqual(under, ['Which stock list is right?', 'Who counts it?', '€45 a month', 'Slow', '+1more'])
      for (const panel of [false, true]) {
      if (panel) { await page.locator('.react-flow__node[data-id="s5"]').click(); await page.locator('#new-note').waitFor(); await page.waitForTimeout(500) }
      const got = await page.evaluate(() => { const p = document.querySelector('.react-flow__node[data-id="shop"]'), box = p.getBoundingClientRect(), l = [...p.querySelectorAll('.beside > li')].filter((x) => x.offsetWidth); return { over: l.filter((x) => { const r = x.getBoundingClientRect(); return r.right > box.right + 1 || r.right > document.querySelector('.stage').getBoundingClientRect().right }).length, cut: l.filter((x) => [...x.querySelectorAll('span')].some((s) => s.scrollWidth > s.clientWidth + 1 && s.clientWidth)).length, notes: l.filter((x) => !x.matches('.total, .rest')).length, more: Number(l.find((x) => x.matches('.rest'))?.innerText.match(/\d+/)[0] ?? 0) } })
      assert.equal(got.over, 0, `nothing past the project or the window at ${w}`); assert.equal(got.cut, 0, `read whole at ${w}`); assert.equal(got.notes + got.more, 4, `none left out at ${w}`) }
    }
  }, 'flow'),
  'costs from Claude: amounts, estimates and totals': () => world(async ({ page, env, disk }) => {
    const c = await claude(env, 'shop', ['Example']), call = async (name, args = {}) => { const r = await c.callTool({ name, arguments: args }), t = r.content.find((x) => x.type === 'text')?.text; if (r.isError) throw new Error(t); return JSON.parse(t) }, total = async (id) => (await call('get_board')).projects.find((p) => p.id === id).total
    try {
      assert.equal(await total('shop'), undefined)
      const a = await call('add_note', { on: 's5', kind: 'cost', text: '€40 a month', amount: 40, unit: 'EUR', per: 'month' }); assert.equal(a.all[0].estimate, true, 'a price that was found is an estimate'); assert.match(a.project_total, /^About €40 a month\. 1 of/); await page.locator('.pin', { hasText: '€40 a month (estimate)' }).waitFor()
      assert.equal((await call('edit_note', { on: 's5', note: a.note, estimate: false })).all[0].estimate, false); assert.equal((await call('edit_note', { on: 's5', note: a.note, amount: 42 })).all[0].text, '€42 a month (estimate)', 'only the amount: the text follows, and it is an estimate again'); await page.locator('li.pin', { hasText: '€42 a month' }).waitFor(); await call('edit_note', { on: 's5', note: a.note, amount: 40, estimate: false }); assert.equal((await call('get_board')).components.find((x) => x.id === 's5').short_notes[0].text, '€40 a month'); assert.match((await total('shop')).each_month, /^€40 a month$/)
      const b = await call('add_note', { on: 's11', kind: 'cost', text: '€0.30 per order', amount: 0.3, unit: 'EUR', per: 'order', estimate: false }); let t = await total('shop'); assert.equal(t.each_month, '€40 a month'); assert.match(t.not_added[0].why, /How many orders/)
      await call('edit_note', { on: 's11', note: b.note, uses_a_month: 3000 }); t = await total('shop'); assert.equal(t.each_month, '€940 a month'); assert.equal(t.once, 'not known'); assert.match(t.missing, /^2 of \d+ parts/); assert.equal(t.sums[0].made_of.find((x) => x.on === 's11').how, '€0.30 per order × 3,000'); assert.deepEqual((await call('get_board')).uses, { orders: 3000 })
      // The text and the amount say the same, and nobody writes totals by hand.
      for (const [args, why] of [[{ text: '€50 a month', amount: 40, unit: 'EUR', per: 'month' }, /not the same/], [{ text: 'Hosting', amount: 40, unit: 'EUR' }, /needs per/], [{ text: 'Hosting', amount: 40, unit: 'EUR', per: 'week' }, /per must be/], [{ text: 'Hosting', amount: 40, unit: 'coins', per: 'month' }, /unit must be/], [{ text: '€40 a month in all', amount: 40, unit: 'EUR', per: 'month' }, /adds up/], [{ text: 'Hosting', amount: 40, to: 30, unit: 'EUR', per: 'month' }, /higher/], [{ kind: 'risk', text: 'Slow', amount: 4 }, /only for a note of kind cost/], [{ text: '€40 a month', uses_a_month: 5 }, /only for a cost that is paid for each use/]]) await assert.rejects(call('add_note', { on: 's8', kind: 'cost', ...args }), why)
      assert.equal(find(await disk(), 'Order emails')[0].data.pins, undefined)
      const plan = await call('add_many', { projects: [{ ref: 'p', name: 'Till' }], components: [{ ref: 'a', kind: 'function', name: 'Till app', in: 'p', short_notes: [{ kind: 'cost', text: '3 to 5 days to build', amount: 3, to: 5, unit: 'days', per: 'once' }, { kind: 'cost', text: '$1,200 a year' }, { kind: 'cost', text: 'Price on request' }] }] }), p = plan.made.find((m) => m.ref === 'p').id; t = await total(p)
      assert.equal(t.each_month, 'About $100 a month'); assert.equal(t.once, 'About 3 to 5 days, once'); assert.equal(t.missing, '1 of 1 part has a cost'); assert.equal(t.not_added.length, 1)
    } finally { await c.close() }
  }, 'flow'),
  'many at once, tidy up, and pictures up close': () => world(async ({ page, env, disk }) => {
    const c = await claude(env, 'shop', ['Example']), call = async (name, args = {}) => { const r = await c.callTool({ name, arguments: args }), t = r.content.filter((x) => x.type === 'text').at(-1)?.text; if (r.isError) throw new Error(t); return JSON.parse(t) }
    try {
      const before = same((await disk()).board), parts = [...Array(24)].map((_, i) => ({ ref: `c${i}`, kind: ['function', 'db', 'timer', 'outsideapi'][i % 4], name: `Part ${i}`, in: `a${i % 6}` })), links = parts.slice(1).map((p, i) => ({ from: `c${Math.floor(i / 2)}`, to: p.ref }))
      const plan = { projects: [{ ref: 'p', name: 'Big one', short_notes: [{ kind: 'cost', text: '€90 a month' }] }], areas: [...Array(6)].map((_, i) => ({ ref: `a${i}`, kind: 'zone', name: `Group ${i}`, in: 'p' })), components: parts, connections: links }
      // One mistake, and nothing is added.
      await assert.rejects(call('add_many', { ...plan, connections: [...links, { from: 'c1', to: 'nope' }] }), /“nope”.*Nothing was added/); await saved(page); assert.equal(same((await disk()).board), before)
      const r = await call('add_many', plan), id = (ref) => r.made.find((m) => m.ref === ref).id; assert.equal(r.made.length, 31); assert.deepEqual(r.made.find((m) => m.ref === 'c5'), { ref: 'c5', id: id('c5'), name: 'Part 5', kind: 'db' }); assert.equal(r.connections[0].from, 'Part 0')
      await saved(page); let f = await disk(); const p = find(f, 'Big one')[0]; assert.ok(p.width > p.height * 1.1, `wider than tall: ${p.width} x ${p.height}`); assert.equal(projectOf(f, find(f, 'Part 7')[0]), 'Big one')
      // Nothing in Boxes lies on top of something else.
      const overlaps = (g) => g.board.nodes.flatMap((a) => g.board.nodes.filter((b) => a.id < b.id && a.parentId === b.parentId && a.position.x < b.position.x + b.width && b.position.x < a.position.x + a.width && a.position.y < b.position.y + b.height && b.position.y < a.position.y + a.height).map((b) => `${a.data.label} and ${b.data.label}`))
      assert.deepEqual(overlaps(f), [])
      await call('undo'); await saved(page); assert.equal(same((await disk()).board), before, 'one step to undo'); await call('redo')
      // Adding one thing is one step to undo, with its name and all.
      const was = same((await disk()).board); await call('add_component', { kind: 'cache', name: 'Quick copy', detail: 'x', in: id('a0') }); await call('undo'); await saved(page); assert.equal(same((await disk()).board), was); await call('connect', { from: id('c20'), to: id('c21'), label: 'asks' }); await call('undo'); await saved(page); assert.equal(same((await disk()).board), was)
      // One at a time, a project also grows to the side.
      const one = await call('add_project', { name: 'Step by step' }); for (let i = 0; i < 5; i++) await call('add_area', { kind: 'zone', name: `Side ${i}`, in: one.id }); await saved(page); f = await disk(); const q = find(f, 'Step by step')[0]; assert.ok(q.width > q.height, `${q.width} x ${q.height}`)
      await call('tidy'); await saved(page); f = await disk(); assert.deepEqual(overlaps(f), []); assert.deepEqual(f.board.nodes.filter((n) => n.type === 'project').sort((a, b) => a.position.x - b.position.x).map((n) => n.data.label), ['Shop today', 'Shop next', 'Big one', 'Step by step'])
      await call('set_view', { view: 'flow' }); const close = await call('screenshot', { ids: [id('c1')] }), all = await call('screenshot'); assert.ok(close.width < 700 && all.width > 700, `${close.width} and ${all.width}`)
      await assert.rejects(call('screenshot', { ids: ['nope'] }), /nothing on the board/)
    } finally { await c.close() }
    // No name or short line runs out of its shape.
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.part')].flatMap((p) => { const w = p.querySelector('.words'), s = getComputedStyle(w), used = [...w.children].reduce((t, x) => t + x.offsetHeight + parseFloat(getComputedStyle(x).marginTop), 0); return used > w.clientHeight - parseFloat(s.paddingTop) - parseFloat(s.paddingBottom) + 1.5 ? [p.textContent] : [] })), [])
  }),
  'a picture is right when the window never finishes a movement': () => world(async ({ page }) => {
    // Behind other windows, a browser stops all movement. The cards then stayed where they came from, away from their lines.
    const cdp = await page.context().newCDPSession(page); await cdp.send('Animation.enable'); await cdp.send('Animation.setPlaybackRate', { playbackRate: 0 })
    await page.locator('.react-flow__node[data-id="s7"]').click(); await page.keyboard.press('Delete'); await page.waitForTimeout(900)
    const off = () => page.evaluate(() => [...document.querySelectorAll('.react-flow__node-part')].filter((e) => { const m = new DOMMatrix(getComputedStyle(e).transform), s = new DOMMatrix(e.style.transform); return Math.abs(m.e - s.e) + Math.abs(m.f - s.f) > 2 }).length)
    assert.ok((await off()) > 0, 'the cards are stuck on screen, as they are in a window behind others')
    const [stuck] = await Promise.all([page.waitForEvent('download'), page.evaluate(() => { document.querySelector('.menu').open = true; [...document.querySelectorAll('.menu button')].find((b) => b.textContent === 'Save as a picture').click() })])
    await cdp.send('Animation.setPlaybackRate', { playbackRate: 1 }); await page.reload(); await page.locator('.part').first().waitFor(); await page.waitForTimeout(900)
    const [right] = await Promise.all([page.waitForEvent('download'), page.evaluate(() => { document.querySelector('.menu').open = true; [...document.querySelectorAll('.menu button')].find((b) => b.textContent === 'Save as a picture').click() })])
    const [a, b] = await Promise.all([stuck, right].map(async (d) => 'data:image/png;base64,' + (await readFile(await d.path())).toString('base64')))
    const differ = await page.evaluate(async ([a, b]) => { const px = async (u) => { const i = new Image(); i.src = u; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const x = c.getContext('2d'); x.drawImage(i, 0, 0); return x.getImageData(0, 0, c.width, c.height).data }, [p, q] = [await px(a), await px(b)]; if (p.length !== q.length) return 1; let n = 0; for (let i = 0; i < p.length; i += 4) if (Math.abs(p[i] - q[i]) + Math.abs(p[i + 1] - q[i + 1]) > 60) n++; return n / (p.length / 4) }, [a, b])
    assert.ok(differ < 0.004, `the pictures differ in ${(differ * 100).toFixed(2)}%`)
  }, 'flow'),
  'Claude works on the board through the MCP': () => world(async ({ page, env, disk }) => {
    const c = await claude(env, 'shop', ['Example'])
    const call = async (name, args = {}) => { const r = await c.callTool({ name, arguments: args }), t = r.content.find((x) => x.type === 'text')?.text; if (r.isError) throw new Error(t); return t && !r.content.some((x) => x.type === 'image') ? JSON.parse(t) : r }
    try {
      const b = await call('get_board'), next = b.projects.find((p) => p.name === 'Shop next'), db = b.components.find((x) => x.name === 'Shop database'), area = b.areas.find((x) => x.in === next.id)
      await call('say', { text: 'Adding a cache in front of the orders.' }); await page.locator('.bubble').waitFor()
      const { id } = await call('add_component', { kind: 'cache', name: 'Order cache', status: 'new', pattern: 'cache', importance: 'main', in: area.id })
      assert.ok(await page.locator('.cursor .tag').isVisible(), 'the cursor shows')
      if (existsSync(path.join(root, 'tests/shots'))) await page.screenshot({ path: path.join(root, 'tests/shots/claude.png') })
      const extra = await call('new_project_from', { id: next.id, name: 'Plan', structure_only: true }); assert.ok((await call('get_board', { project: extra.id })).components.length > 5); await call('undo'); await call('set_view', { view: 'flow', structure_only: true }); await part(page, 'One big application').waitFor(); await call('set_view', { view: 'boxes' })
      assert.ok((await call('list_kinds')).libraries.some((l) => l.library === 'langgraph')); await assert.rejects(call('add_library', { library: 'nope' }), /must be one of/); const lib = await call('add_library', { library: 'langgraph', name: 'My graph' }); assert.ok((await call('get_board', { project: lib.id })).components.some((c) => c.name === 'Queue loop')); await call('undo'); const order = b.projects.map((p) => p.id); assert.deepEqual((await call('move_project', { id: order[1], before: order[0] })).order, [order[1], order[0]]); await call('undo'); const [s4, s6] = ['Orders', 'Search'].map((x) => b.components.find((c) => c.name === x && c.project === b.projects.find((p) => p.name === 'Shop today').id).id); assert.ok((await call('take_place', { id: s6, of: s4 })).connections > 3); await call('undo'); await call('set_view', { view: 'flow', side_by_side: true }); assert.equal(await page.locator('.stage.across').count(), 1); await call('set_view', { view: 'flow', side_by_side: false }); await call('set_view', { view: 'boxes' })
      await assert.rejects(call('move', { ids: [db.id], to: next.id, after: db.id }), /after must be/)
      const moved = await call('move', { ids: [db.id], to: next.id, copy: true }); await call('connect', { from: id, to: moved.ids[0], label: 'reads' })
      await saved(page); let f = await disk(); assert.equal(find(f, 'Order cache')[0].data.status, 'new'); assert.equal(find(f, 'Order cache')[0].data.pattern, 'cache'); assert.equal(find(f, 'Order cache')[0].data.level, 'main'); assert.equal(find(f, 'Shop database').length, 2); assert.ok(f.board.edges.some((e) => e.data.label === 'reads'))
      await assert.rejects(call('connect', { from: id, to: 'nope' }), /no.*id|nothing on the board/i)
      const pic = await call('screenshot'); const img = pic.content.find((x) => x.type === 'image'); assert.ok(img.data.length > 20000)
      if (existsSync(path.join(root, 'tests/shots'))) await writeFile(path.join(root, 'tests/shots/mcp-picture.png'), Buffer.from(img.data, 'base64'))
      // Steps inside a component
      await assert.rejects(call('set_steps', { id, stages: [{ name: 'A', steps: [{ id: 'a', name: 'Start', kind: 'trigger', next: [{ to: 'zz' }] }] }] }), /does not exist/)
      await call('set_steps', { id, stages: [{ name: 'Look', steps: [{ id: 'a', name: 'Asked for an order', kind: 'trigger' }, { id: 'b', name: 'In the cache?', kind: 'decision', next: [{ to: 'd', label: 'yes' }, { to: 'c', label: 'no' }] }, { id: 'c', name: 'Read the order', kind: 'data', uses: [{ id: moved.ids[0], label: 'reads' }] }] }, { name: 'Answer', loop: 'next one', steps: [{ id: 'd', name: 'Give it back', kind: 'end', warn: 'May be old' }] }] })
      await call('show_steps', { id }); assert.equal(await page.locator('.step').count(), 4); assert.equal(await page.locator('.part:not(.dim)').count(), 1, 'only what it uses stays bright')
      await page.locator('[data-step="c"]').click(); await page.locator('.details', { hasText: 'Works with' }).waitFor(); assert.ok(await page.locator('.wire.lit').count() >= 1)
      assert.ok((await call('screenshot')).content.some((x) => x.type === 'image'))
      await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await page.locator('.steps').waitFor({ state: 'detached' })
      await page.locator('[data-view="flow"]').click(); await page.waitForTimeout(700); await page.locator(`.react-flow__node[data-id="${id}"]`).click(); await page.locator('.steps').waitFor(); await page.waitForTimeout(700); await page.locator('.steps').getByRole('button', { name: 'Close' }).click({ timeout: 5000 }); await page.locator('.steps').waitFor({ state: 'detached' })
      await saved(page); f = await disk(); assert.equal(find(f, 'Order cache')[0].data.stages.length, 2); assert.ok(!JSON.stringify(f.board).includes('panel'))
      await call('set_view', { view: 'services' }); await page.locator('[data-service]').first().waitFor(); assert.ok((await call('screenshot')).content.some((x) => x.type === 'image')); await call('focus', { ids: [id] }); assert.equal(await page.locator('.services').count(), 0, 'pointing at the board shows the board')
      const v = await call('save_version', { label: 'With the cache' }); await call('remove', { ids: [id] }); f = await disk(); assert.equal(find(f, 'Order cache').length, 0)
      await call('restore_version', { id: v.id }); f = await disk(); assert.equal(find(f, 'Order cache').length, 1)
      assert.ok((await call('list_versions')).versions.some((x) => x.by === 'Claude'))
      await page.getByRole('button', { name: 'Stop' }).click(); await assert.rejects(call('add_project', { name: 'No' }), /Stop/); await page.getByRole('button', { name: 'Resume' }).click()
    } finally { await c.close() }
  }),
}
if (process.env.SHOTS) await mkdir(path.join(root, 'tests/shots'), { recursive: true })
const todo = Object.entries(tests).filter(([n]) => !only || n.includes(only))
/** A few at a time: with all of them at once, a slow computer fails tests that are fine. */
const free = [...Array(7)].map(() => Promise.resolve()), next = async () => { const i = await Promise.race(free.map((p, k) => p.then(() => k))); let done; free[i] = new Promise((r) => { done = r }); return done }
let line = Promise.resolve()
const results = await Promise.all(todo.map(async ([name, run]) => { const slot = line.then(next); line = slot; const done = await slot, t = Date.now(); try { await run(); return `ok    ${name} (${((Date.now() - t) / 1000).toFixed(1)} s)` } catch (e) { process.exitCode = 1; return `FAIL  ${name}\n      ${String(e.stack ?? e).split('\n').slice(0, 12).join('\n      ')}` } finally { done() } }))
console.log(results.join('\n'))
await browser.close()
