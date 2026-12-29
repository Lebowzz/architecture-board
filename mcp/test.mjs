// Run with: node mcp/test.mjs
// Tests mcp/index.mjs against a fake board server, in a temp folder. Never opens the real app.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { WebSocketServer } from 'ws';

const SELF = fileURLToPath(import.meta.url);

// Stand-in for the launch command: tells the test it was launched, then exits.
if (process.argv[2] === '--launch-stub') {
  const res = await fetch(process.argv[3], { method: 'POST', body: JSON.stringify(process.argv.slice(4)) }).catch(() => null);
  process.exit(res?.ok ? 0 : 1);
}

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const home = mkdtempSync(join(tmpdir(), 'archboard-mcp-test-'));
const folder = join(home, 'some-project');
const boardFile = (name) => writeFileSync(join(home, `${name}.board.json`), JSON.stringify({ rev: 1, board: { nodes: [], edges: [] } }));
const links = () => JSON.parse(readFileSync(join(home, '.folders.json'), 'utf8'));
for (const n of ['Shop', 'Bank', 'Private']) boardFile(n);
const tokens = [];
const listen = (http) => new Promise((resolve) => http.listen(0, '127.0.0.1', () => resolve(http.address().port)));

/** A board server that follows PROTOCOL.md, with canned answers. */
async function startFake({ windows = 1 } = {}) {
  const token = randomUUID();
  tokens.push(token);
  const fake = { windows, boards: ['Shop'], received: [], to: [] };
  const http = createServer((req, res) => {
    if (req.url !== '/api/health') return res.writeHead(404).end();
    const count = fake.windows;
    res.end(JSON.stringify({ app: 'architecture-board', version: '1.0.0', windows: count, boards: count ? fake.boards : [] }));
  });
  const wss = new WebSocketServer({ noServer: true });
  http.on('upgrade', (req, sock, head) => {
    const { pathname, searchParams: q } = new URL(req.url, 'http://x');
    if (pathname !== '/ws' || q.get('role') !== 'controller' || q.get('token') !== token || q.get('name') !== 'Claude') {
      return sock.end('HTTP/1.1 401 Unauthorized\r\n\r\n');
    }
    wss.handleUpgrade(req, sock, head, (ws) => ws.on('message', (data) => answer(ws, JSON.parse(data))));
  });

  function answer(ws, { id, cmd, args, board }) {
    fake.received.push({ cmd, args });
    fake.to.push(board);
    const ok = (result) => ws.send(JSON.stringify({ id, ok: true, result }));
    const fail = (code, error) => ws.send(JSON.stringify({ id, ok: false, code, error }));
    if (!fake.windows || (!fake.boards.includes(board) && cmd !== 'list_kinds')) return fail('no_window', 'No app window is open.');
    if (cmd === 'add_component') return ok({ id: 'c1' });
    if (cmd === 'screenshot') return ok({ png: PNG, width: 1, height: 1 });
    if (cmd === 'update') return fail('not_found', 'There is nothing with the id "gone".');
    if (cmd === 'connect') return ws.terminate(); // drops midway
    return ok({});
  }

  const port = await listen(http);
  writeFileSync(join(home, '.server.json'), JSON.stringify({ port, token, pid: process.pid, version: '1.0.0' }));
  // Leaves .server.json behind, like a server that crashed.
  fake.stop = () => {
    for (const ws of wss.clients) ws.terminate();
    http.closeAllConnections();
    return new Promise((resolve) => http.close(resolve));
  };
  return fake;
}

// The stub calls this address; each test decides what a launch does.
let launches = 0;
let onLaunch = () => {};
let launched = []; // the arguments added to the launch command
const control = createServer(async (req, res) => {
  launches++;
  launched = JSON.parse(Buffer.concat(await Array.fromAsync(req)).toString() || '[]');
  try {
    await onLaunch();
    res.end();
  } catch {
    res.writeHead(500).end();
  }
});
const controlPort = await listen(control);

const transport = new StdioClientTransport({
  command: process.execPath,
  args: [fileURLToPath(new URL('./index.mjs', import.meta.url))],
  env: {
    ...process.env,
    ARCHBOARD_HOME: home,
    CLAUDE_PROJECT_DIR: folder,
    ARCHBOARD_LAUNCH: JSON.stringify([process.execPath, SELF, '--launch-stub', `http://127.0.0.1:${controlPort}/`]),
  },
  stderr: 'pipe',
});
let output = ''; // everything the MCP server said, to check that no token leaks
transport.stderr.on('data', (chunk) => (output += chunk));

process.on('exit', () => {
  try {
    if (transport.pid) process.kill(transport.pid);
  } catch {}
  rmSync(home, { recursive: true, force: true, maxRetries: 5 });
});
setTimeout(() => {
  console.error('FAILED: the test took more than 50 seconds.');
  process.exit(1);
}, 50_000).unref();

const client = new Client({ name: 'test', version: '1.0.0' });
async function call(name, args = {}) {
  const result = await client.callTool({ name, arguments: args });
  output += JSON.stringify(result);
  return { ...result, text: result.content.find((c) => c.type === 'text')?.text };
}

let failures = 0;
async function test(title, body) {
  launches = 0;
  onLaunch = () => {
    throw new Error('unexpected launch');
  };
  try {
    await body();
    console.log(`ok    ${title}`);
  } catch (error) {
    failures++;
    console.log(`FAIL  ${title}\n${error.stack}`);
  }
}

let fake = await startFake();
await client.connect(transport);

await test('lists every tool, with annotations', async () => {
  const { tools } = await client.listTools();
  assert.deepEqual(
    tools.map((t) => t.name).sort(),
    ('open_app get_board list_kinds decide look_back add_note edit_note add_many tidy add_component add_area add_project update move new_project_from add_library move_project take_place connect update_connection remove focus set_view get_steps set_steps show_steps say ' +
      'undo redo screenshot list_files use_boards new_file save_version list_versions put_back_project restore_version').split(' ').sort(),
  );
  const get = (name) => tools.find((t) => t.name === name);
  assert.equal(get('get_board').annotations.readOnlyHint, true);
  assert.equal(get('remove').annotations.destructiveHint, true);
  assert.deepEqual(get('add_component').inputSchema.required, ['kind', 'name']);
  assert.deepEqual(get('update').inputSchema.properties.status.enum, ['keep', 'rework', 'drop', 'new', 'undecided', '']);
  assert.deepEqual(['amount', 'to', 'unit', 'per', 'estimate', 'uses_a_month'].filter((k) => !get('add_note').inputSchema.properties[k] || !get('edit_note').inputSchema.properties[k]), []);
  assert.match(get('add_note').description, /never write a total yourself/);
  assert.match(client.getInstructions(), /get_board/);
  // Claude suggests; the user chooses.
  assert.match(get('decide').description, /ONLY after the user said/);
  // Options side by side: linked projects and suggest, never a mark in a name.
  assert.deepEqual(Object.keys(get('focus').inputSchema.properties).sort(), ['board', 'decision', 'ids']); assert.equal(get('focus').inputSchema.required, undefined);
  assert.match(client.getInstructions(), /Never put "\(recommended\)" in a project's name/);
  assert.match(get('look_back').description, /ONLY after the user said so/);
  assert.match(client.getInstructions(), /\(pick\) only after the user said/);
  assert.doesNotMatch(client.getInstructions() + JSON.stringify(tools), /no reasons/i);
});

await test('a folder without a board does nothing until the user chose one', async () => {
  const result = await call('get_board');
  assert.equal(result.isError, true);
  assert.match(result.text, /no board yet/);
  assert.match(result.text, /some-project/);
  assert.equal(fake.received.length, 0);
  assert.ok(!(await call('list_kinds')).isError, 'the kinds do not depend on a board');
  assert.equal(fake.received.pop().cmd, 'list_kinds');
  assert.equal(fake.to.pop(), undefined);
  assert.equal((await call('add_note', { on: 'c1', kind: 'cost', text: 'x'.repeat(61) })).isError, true, 'notes stay short');
  for (const bad of [{ amount: '40' }, { amount: -1 }, { estimate: 'yes' }, { price: 40 }]) assert.equal((await call('add_note', { on: 'c1', kind: 'cost', text: '€40 a month', ...bad })).isError, true, JSON.stringify(bad));
  for (const bad of [{ question: 'x'.repeat(61) }, { choices: [{ text: 'x'.repeat(61) }] }, { choices: [{ text: 'A', yes: 'x'.repeat(61) }] }]) assert.match((await call('decide', bad)).text, /Shorten it/);
  assert.match((await call('look_back', { id: 'd1', learned: 'x'.repeat(61) })).text, /Shorten it/);
  assert.equal((await call('look_back', { id: 'd1', turned: 'great' })).isError, true);
  assert.equal((await call('add_note', { on: 'c1', kind: 'decision', text: 'x' })).isError, true, 'decisions have their own tool');
  assert.equal(fake.received.length, 0);
  assert.equal((await call('use_boards', { names: ['Nope'] })).isError, true);
  assert.deepEqual(JSON.parse((await call('use_boards', { names: ['shop'] })).text).boards, ['Shop']);
  assert.deepEqual(links(), { [folder]: ['Shop'] });
});

await test('sends a command and returns compact JSON', async () => {
  const args = { kind: 'service', name: 'Orders', status: 'new', in: 'p1' };
  const result = await call('add_component', args);
  assert.ok(!result.isError);
  assert.equal(result.text, '{"id":"c1"}');
  assert.deepEqual(fake.received, [{ cmd: 'add_component', args }]);
  assert.deepEqual(fake.to, ['Shop']);
});

await test('refuses bad arguments without sending them', async () => {
  const before = fake.received.length;
  assert.equal((await call('add_component', { kind: 'service', name: 'X', status: 'maybe' })).isError, true);
  assert.equal((await call('update', { id: 'c1', titel: 'typo' })).isError, true);
  assert.equal(fake.received.length, before);
});

await test('passes on the plain error sentence', async () => {
  const result = await call('update', { id: 'gone', name: 'X' });
  assert.equal(result.isError, true);
  assert.equal(result.text, 'There is nothing with the id "gone".');
});

await test('returns a screenshot as an image', async () => {
  const { content } = await call('screenshot');
  assert.deepEqual(content[0], { type: 'image', data: PNG, mimeType: 'image/png' });
  assert.equal(content[1].text, '{"width":1,"height":1}');
});

await test('open_app does not open a second window', async () => {
  assert.equal((await call('open_app')).text, '{"open":true,"alreadyOpen":true,"boards":["Shop"]}');
  assert.equal(launches, 0);
});

await test('does not resend a command whose connection dropped midway', async () => {
  const result = await call('connect', { from: 'a', to: 'b' });
  assert.equal(result.isError, true);
  assert.match(result.text, /may or may not have happened/);
  assert.ok(!(await call('say', { text: 'still here' })).isError); // the next call reconnects
  assert.equal(fake.received.filter((r) => r.cmd === 'connect').length, 1);
});

await test('reconnects after a restart with a new port and token', async () => {
  await fake.stop();
  fake = await startFake();
  assert.ok(!(await call('say', { text: 'hello again' })).isError);
  assert.equal(fake.received.length, 1);
  assert.equal(launches, 0);
});

await test('no window: opens one window for parallel calls, and each command runs once', async () => {
  fake.windows = 0;
  fake.received.length = 0;
  onLaunch = () => (fake.windows = 1);
  const results = await Promise.all([call('undo'), call('redo')]);
  assert.ok(results.every((r) => !r.isError));
  assert.equal(launches, 1);
  assert.deepEqual(fake.received.map((r) => r.cmd), ['undo', 'undo', 'redo']); // the first undo was refused
});

await test('no window after opening one: gives up instead of looping', async () => {
  fake.windows = 0;
  fake.received.length = 0;
  // The window connects, then is gone again by the time the command is retried.
  onLaunch = () => {
    let first = true;
    Object.defineProperty(fake, 'windows', {
      configurable: true,
      get: () => (first ? ((first = false), 1) : 0),
      set: (value) => Object.defineProperty(fake, 'windows', { value, writable: true, configurable: true }),
    });
  };
  const result = await call('undo');
  assert.equal(result.text, 'No app window is open.');
  assert.equal(result.isError, true);
  assert.equal(launches, 1);
  assert.equal(fake.received.length, 2);
});

await test('reports a launch that fails', async () => {
  fake.windows = 0;
  const result = await call('undo');
  assert.equal(result.isError, true);
  assert.match(result.text, /could not be started/);
  assert.equal(launches, 1);
});

await test('starts the app when only a leftover .server.json is there', async () => {
  await fake.stop();
  onLaunch = async () => (fake = await startFake());
  assert.ok(!(await call('say', { text: 'cold start' })).isError);
  assert.equal(launches, 1);
  assert.equal(fake.received.length, 1);
});

await test('reaches only its own boards, and says which when there are several', async () => {
  fake.received.length = 0;
  fake.to.length = 0;
  const other = await call('get_board', { board: 'Private' });
  assert.equal(other.isError, true);
  assert.match(other.text, /only with "Shop"/);
  await call('use_boards', { names: ['Shop', 'Bank'], only_this_session: true });
  assert.deepEqual(links(), { [folder]: ['Shop'] }, 'the folder keeps its board');
  assert.match((await call('add_project', { name: 'X' })).text, /Say which one with board/);
  assert.equal(fake.received.length, 0);
  // Shop is on screen already, so only Bank opens.
  onLaunch = () => fake.boards.push('Bank');
  assert.ok(!(await call('get_board', { board: 'bank' })).isError);
  assert.deepEqual(launched, ['--board=Bank']);
  assert.ok(!(await call('get_board', { board: 'Shop' })).isError);
  assert.deepEqual(fake.to, ['Bank', 'Bank', 'Shop']);
  assert.deepEqual(fake.received.at(-1).args, {});
  // With neither on screen, both open side by side.
  fake.boards = ['Private'];
  onLaunch = () => fake.boards.push('Shop', 'Bank');
  assert.ok(!(await call('open_app')).isError);
  assert.deepEqual(launched, ['--board=Shop', '--board=Bank']);
});

await test('a new board belongs to the folder', async () => {
  await call('use_boards', { names: ['Shop'] });
  onLaunch = () => fake.boards.push('Plans');
  assert.deepEqual(JSON.parse((await call('new_file', { name: 'Plans' })).text), { name: 'Plans', boards: ['Shop', 'Plans'] });
  assert.deepEqual(links(), { [folder]: ['Shop', 'Plans'] });
  assert.equal((await call('new_file', { name: 'Private' })).isError, true, 'never replaces a board');
});

await test('never shows a token', async () => {
  assert.equal(tokens.length, 3);
  for (const token of tokens) assert.ok(!output.includes(token));
});

await test('exits when Claude disconnects', async () => {
  const { pid } = transport;
  const started = Date.now();
  await client.close();
  assert.ok(Date.now() - started < 1500, 'had to be killed'); // the SDK waits 2 s before killing
  assert.throws(() => process.kill(pid, 0));
});

await fake.stop();
control.closeAllConnections();
control.close();
console.log(failures ? `\n${failures} failed` : '\nAll passed');
process.exit(failures ? 1 : 0);
