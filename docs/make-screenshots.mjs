// Takes the pictures in docs/images from the running app, on a temporary folder with the made-up example shop:
//   npm run build && node docs/make-screenshots.mjs
// It never opens a window and never touches real boards.
import { chromium } from 'playwright-core'
import { spawn } from 'node:child_process'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'

const root = path.resolve(import.meta.dirname, '..'), out = path.join(root, 'docs/images'), home = await mkdtemp(path.join(os.tmpdir(), 'archboard-pictures-'))
await mkdir(out, { recursive: true })
const env = { ...process.env, ARCHBOARD_HOME: home, ARCHBOARD_PORT: '0', ARCHBOARD_UPDATES: 'off' }
const server = spawn(process.execPath, [path.join(root, 'server/index.mjs')], { env, stdio: ['ignore', 'pipe', 'inherit'] })
const url = await new Promise((ok) => server.stdout.on('data', (d) => { const m = /http:\/\/127\.0\.0\.1:\d+/.exec(d); if (m) ok(m[0]) }))
const browser = await chromium.launch({ channel: 'msedge' }).catch(() => chromium.launch({ channel: 'chrome' }))
let claude
try {
  /** A window of the app. Pictures are sharper than their size, for good screens. */
  const open = async (width, height, address = url) => {
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1.5, colorScheme: 'light' }), page = await context.newPage()
    await context.addInitScript(() => localStorage.setItem('tours', '{"offer":"done"}'))
    await page.goto(address); await page.waitForTimeout(1500)
    return page
  }
  const shoot = async (page, name) => { await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(900); await page.screenshot({ path: path.join(out, `${name}.png`) }); console.log(name) }
  const board = await open(1360, 850)
  await board.locator('.part').first().waitFor()
  await board.locator('[data-view="flow"]').click()
  const pick = async (name) => { await board.locator('.react-flow__node-part', { hasText: name }).first().click(); await board.locator('.react-flow__controls-fitview').click(); await board.mouse.move(5, 5) }
  await pick('Orders')
  await shoot(board, 'flow')

  await board.keyboard.press('Escape')
  await board.locator('.react-flow__node-part', { hasText: 'Stock' }).first().click({ button: 'right' }); await board.locator('.rightmenu').waitFor()
  await shoot(board, 'menu')
  await board.keyboard.press('Escape')

  await board.locator('header [data-do="tours"].icon').click(); await board.locator('.tourlist').waitFor()
  await shoot(board, 'tours')
  await board.locator('[data-do="not-now"]').click(); await board.keyboard.press('Escape')

  await board.locator('.react-flow__node-part', { hasText: 'Tool server' }).click(); await board.locator('.steps').waitFor()
  await shoot(board, 'steps')
  await board.keyboard.press('Escape'); await board.keyboard.press('Escape')

  await board.locator('[data-view="services"]').click(); await board.locator('[data-service]').first().waitFor()
  await board.locator('.services h2', { hasText: 'Shop next' }).evaluate((h) => { const s = h.closest('.services'); s.scrollTop += h.getBoundingClientRect().top - s.getBoundingClientRect().top - 24 })
  await shoot(board, 'services')

  await board.locator('[data-view="boxes"]').click()
  await shoot(board, 'boxes')

  // Claude, through the real MCP server, on the board of its folder. It must never open a real window.
  await board.locator('[data-view="flow"]').click(); await board.waitForTimeout(800)
  claude = new Client({ name: 'pictures', version: '1' })
  await claude.connect(new StdioClientTransport({ command: process.execPath, args: [path.join(root, 'mcp/index.mjs')], env: { ...env, CLAUDE_PROJECT_DIR: path.join(home, 'shop'), ARCHBOARD_LAUNCH: JSON.stringify([process.execPath, '-e', 'process.exit(1)']) } }))
  const call = async (name, args = {}) => { const r = await claude.callTool({ name, arguments: args }); if (r.isError) throw new Error(r.content[0].text); return JSON.parse(r.content.at(-1).text) }
  await call('use_boards', { names: ['Example'] })
  const now = await call('get_board'), next = now.projects.find((p) => p.name === 'Shop next'), orders = now.components.find((c) => c.name === 'Order service')
  const cache = await call('add_component', { kind: 'cache', name: 'Order cache', detail: 'Recent orders', status: 'new', in: next.id })
  await call('connect', { from: orders.id, to: cache.id, label: 'looks up' })
  await call('focus', { ids: [next.id] })
  await call('update', { id: cache.id, detail: 'Orders of today' })
  await call('say', { text: 'I added a cache, so the order service answers faster.' })
  await board.screenshot({ path: path.join(out, 'claude.png') }); console.log('claude')

  // Decisions and short notes, and the list of them.
  const part = (name) => now.components.find((c) => c.name === name).id
  await call('add_note', { on: part('Shop database'), kind: 'cost', text: '€55 a month' })
  await call('decide', { on: part('Stock'), question: 'Count per shop, or in all?', choices: [{ text: 'Per shop', yes: 'Each shop sees its own shelves' }, { text: 'In all' }], suggest: 'Per shop' })
  await call('add_note', { on: next.id, kind: 'cost', text: 'About €210 a month' })
  await call('decide', { on: next.id, question: 'Where do the orders go?', choices: [{ text: 'Keep the orders database', yes: 'It works, and it is paid for' }, { text: 'A new one', no: 'A month of moving' }], pick: 'Keep the orders database' })
  await board.reload(); await board.locator('.part').first().waitFor(); await board.waitForTimeout(1500); await board.locator('[data-do="notes"]').click(); await board.waitForTimeout(300); await board.locator('.react-flow__controls-fitview').click(); await board.mouse.move(5, 5)
  await shoot(board, 'notes')

  // The two shops as options, with the new one chosen.
  const today = now.projects.find((p) => p.name === 'Shop today'), cost = (on, text, amount, more = {}) => call('add_note', { on, kind: 'cost', text, amount, unit: 'EUR', per: 'month', ...more })
  await cost(orders.id, '€0.02 per order', 0.02, { per: 'order', uses_a_month: 3000 }); await cost(cache.id, 'About 4 days, once', 4, { unit: 'days', per: 'once' }); await cost(today.id, '€120 a month', 120)
  await call('add_note', { on: today.id, kind: 'risk', text: 'Only one person knows how it works' }); await call('add_note', { on: next.id, kind: 'risk', text: 'Prices can go up each year' })
  const which = await call('decide', { question: 'Which shop do we go on with?', choices: [{ project: today.id, yes: 'It works, and everyone knows it', no: 'Too slow on Saturdays' }, { project: next.id, yes: 'One assistant for questions and orders', no: 'A few weeks of work' }, { text: 'Sell on a marketplace', no: 'It takes 15% of every order' }], pick: 'Shop next' })
  await board.reload(); await board.locator('.part').first().waitFor(); await board.waitForTimeout(1500); await board.locator('.mark').first().click(); await board.mouse.move(5, 5); await board.evaluate(() => document.activeElement?.blur())
  await shoot(board, 'compare')
  await call('decide', { id: which.id, remove: true })

  // Two boards next to each other: the shop, and one made from a ready-made library.
  await call('new_file', { name: 'Assistant' }).catch(() => {}) // made, but there is no window to open it in yet
  const both = await open(1700, 850, `${url}/?file=Example&file=Assistant`)
  const right = both.frameLocator('iframe').nth(1), left = both.frameLocator('iframe').nth(0)
  await right.getByRole('button', { name: 'Start from a library' }).first().click(); await right.locator('[data-library="langgraph"]').click(); await right.locator('[data-do="add-library"]').click()
  await both.waitForTimeout(6000)
  for (const f of [left, right]) { const shelf = f.locator('[aria-label="Show or hide components"]'); if (await shelf.getAttribute('aria-pressed') === 'true') await shelf.click(); await f.locator('.react-flow__pane').click({ position: { x: 8, y: 8 } }); await f.getByRole('button', { name: 'All', exact: true }).click() }
  await shoot(both, 'side-by-side')
} finally {
  await claude?.close(); await browser.close()
  const gone = new Promise((r) => server.on('exit', r)); server.kill(); await gone
  await rm(home, { recursive: true, force: true, maxRetries: 5 })
}
