# How the app, the local server and the MCP talk

Everything runs on this computer. Nothing is sent anywhere else.

```
Claude --stdio--> mcp/index.mjs --WebSocket--> server/index.mjs --WebSocket--> the open app window
                                                    |
                                              files on disk
```

## Finding the server

- Data folder: `ARCHBOARD_HOME`, or `<user home>/ArchitectureBoard`.
- While running, the server keeps `<data folder>/.server.json`: `{ "port": 4777, "token": "...", "pid": 123, "version": "1.0.0" }`. A leftover file may point to a server that is gone, so always test the connection.
- Health check: `GET http://127.0.0.1:<port>/api/health` returns `{ "app": "architecture-board", "version", "windows": <open app windows>, "pid" }`.
- Start: `node server/index.mjs` (add `--open` to open an app window too). It picks another port if 4777 is taken. If a server already runs for the same data folder, it does not start a second one: with `--open` it opens a window on the running one, then exits. The shortcuts run `node server/start.mjs`, which does this in the background and shows a console only when it fails.
- Open a window on a running server: `POST /api/open-window` with header `x-token: <token>`, and as JSON `{ "boards": ["name"] }` for certain boards. Several open side by side. When starting the server, use `--open --board=<name>`.
- The health check also gives `boards`: the names of the boards on screen.
- `<data folder>/.folders.json` says which boards the Claude sessions of a folder work with: `{ "<folder>": ["<board>"] }`. The MCP reads its folder from `CLAUDE_PROJECT_DIR`, or else uses the folder it was started in. `GET` and `PUT /api/folders` read and change it for the app.

- Updates: `GET /api/update` says whether `main` on GitHub is newer (`/api/update/now` skips the 10-minute memory). `POST /api/update` installs it and starts the server again on the same port. On connecting, each window gets `{ "event": "hello", "build" }`, and loads again when the build has changed.

## Board files

A board is `{ nodes, edges, decisions?, uses? }`. In the app that whole is the type `Full` in `src/store.ts`; whatever saves, undoes, copies or compares a whole board uses it.

- `decisions`: a list. Each has `id`, `on?` (id of a component, area or project), `was?` (its name, once it is gone), `status?` (`true`: this says why the component has its status), `question?`, `choices` (`{ id, text, yes?, no?, project?, shown? }`), `picked?` and `suggested?` (ids of a choice), `date?` (`2026-09-14`). See `src/decisions.ts`.
- Looking back: `turned?` (`right`, `partly`, `wrong`) and `learned?` are about the answer in `picked`. `look_back?` is the day to look at it again, on the user's own calendar. `before?` lists earlier answers, the latest first: `{ answer, why?, date?, until?, turned?, learned? }`. When `picked` changes, what was said about the old answer goes to `before` with it.
- `uses`: how many a month, by name, such as `{ "orders": 3000 }`. A cost `per` "order" uses `orders`.
- A note of kind `cost` has besides `id`, `kind` and `text`: `amount`, `to?` (the higher end of a range), `unit` (a currency code, or `days`), `per` (`month`, `year`, `once`, or what it is paid for in the singular), `estimate?` and `date?` (`2026-11-12`). Without `amount` it is an older note, or one that could not be read: it is shown, but in no total until the person confirms it. `out: true` means the person left it out. A board with amounts is saved as format 2 too.
- A choice with `project` is drawn by that project, and its `text` follows the name of the project. When one of the choices is picked, the projects of the others are hidden in every window. That is worked out from the decisions and not saved, except `shown: true` on a choice that is in sight anyway. A project stays in sight when it is picked in another decision, when it is a choice in one that is still open, or when nothing else would be left. See `src/options.ts`.
- A file is `{ app, format: 1, rev, board }`. With decisions or uses it is `{ app, format: 2, rev, content }`, and the same for versions and exported copies. An app refuses a file with a higher `format` than it knows, and leaves it as it is. Version 1.12.2 and older do not look at `format`. They find no `board` in a format 2 file, say "This is not an architecture board" and do not touch it. Raise `FORMAT` in `server/files.mjs` and `src/store.ts` when an older app would lose something.
- A board saved without the key `decisions` or `uses` keeps the ones it has. Send `[]` or `{}` to empty them.
- Notes of the kinds `question` and `decision` in older boards are read as decisions, whole. The file changes only with the next edit.

## Controller socket

`ws://127.0.0.1:<port>/ws?role=controller&token=<token>&name=Claude`

Send `{ "id": "1", "cmd": "add_component", "board": "Shop", "args": { ... } }`. The command goes to the window last used among those that show that board. If there is none, the answer is `no_window` and nothing happened. Without `board` it works only while a single board is open.
Get `{ "id": "1", "ok": true, "result": { ... } }` or `{ "id": "1", "ok": false, "error": "plain sentence", "code": "no_window" }`.
`code` is `no_window` (no app window is open), `bad_args`, `not_found`, `timeout` or `failed`. Commands for one window run one at a time, in order. Different windows do not wait for each other. Each takes about a second because the person sees a cursor do it. The server gives up after 60 s.

## Commands

Ids are strings from `get_board`. "Box" means a project or an area. Statuses: `keep`, `rework`, `drop`, `new`, `undecided`, or `""` to clear.

| cmd | args | result |
|---|---|---|
| `get_board` | `project?` (id) | `{ file, projects:[{id,name,color,short_notes,total?,choice?:{is,decision,hidden?}}] (`is`: `chosen`, `suggested` or `not chosen`), areas:[{id,name,kind,in}], components:[{id,name,kind,detail,notes,short_notes:[{id,kind,text,…cost}],status,status_why,pattern,built_with:[{is,name,version?}],importance,steps,in,project,from}], connections:[{id,from,to,label,dashed}], decisions:[{id,on,about,why_status?,question,open,date,turned,learned,look_back,look_back_now?,before,choices:[{id,text,yes,no,project,chosen?,suggested?}]}], uses }`. `about` is a name; `on` is left out when it is gone. The text of a cost is the one on the board, so it says the amount that counts |
| `list_kinds` | | `{ components:[{kind,name,category,hint}], areas:[{kind,name,hint}], patterns:[{pattern,name,hint}] }` |
| `add_component` | `kind, name, detail?, notes?, status?, pattern?, built_with?, importance?, in?` (box id) | `{ id, name, kind }` |
| `add_area` | `kind, name, in?` | `{ id }` |
| `add_project` | `name, color?` (`#rrggbb`) | `{ id }` |
| `update` | `id, name?, detail?, notes?, status?, why?, pattern?, built_with?, importance?, kind?, color?` (`built_with`: up to 8 of `{name, is?, version?}`, where `is` is `language`, `framework`, `library` or `product` and can be left out for well-known names; `[]` clears it. `why`: up to 60 characters, why it has this status) | `{ id }` |
| `move` | `ids[], to` (box id), `copy?, follow?, after?` (component id) | `{ ids[] }` (new ids when copied) |
| `move_project` | `id`, `before?` (projects; without it, last) | `{ order }` |
| `add_library` | `library` (from `list_kinds`), `name?` | `{ id }` (project) |
| `new_project_from` | `id` (project), `name?, structure_only?` | `{ id }` |
| `add_many` | `projects?, areas?, components?, connections?`: lists with the arguments of the single commands, `ref` for a name of your own, `short_notes?:[{kind,text,…cost}]`; `in`, `from` and `to` take a ref or an id | `{ made:[{ref,id,name,kind}], connections:[{id,from,to}] }`. All or nothing, one step to undo |
| `decide` | `id?` (to change one), `on?` (id; empty for the whole board), `question?` (up to 60 characters), `choices?:[{id?,text,yes?,no?,project?,remove?}]` (text up to 40, or only `project`, and then it has the name of that project; reasons up to 60, at most 5; matched by id, text or project, others stay), `suggest?`, `pick?` (text or id of a choice, empty clears it; `pick` only after the user said so), `remove?` | the decision, as in `get_board` |
| `look_back` | `id`, `turned?` (`right`, `partly`, `wrong`, empty clears it), `learned?` (up to 60 characters), `before?` (1 is the latest earlier answer: then this is about that one), `remind?` (`3 months`, `1 year`, empty for never), `again?` (opens the question again). `turned` and `learned` only after the user said so | the decision, as in `get_board` |
| `add_note` | `on` (id), `kind` (`cost`, `risk`, `note`; `question` and `decision` from older versions become decisions), `text` (up to 60 characters; at most 4 on one thing). For a cost also `amount?, to?, unit?, per?, estimate?, uses_a_month?` | `{ note, on, all, project_total? }` |
| `edit_note` | `on`, `note` (id), `kind?`, `text?` (empty removes it), and the same for a cost | `{ on, all, project_total? }` |
| `tidy` | `project?` | `{}` (arranges the boxes view) |
| `connect` | `from, to, label?, dashed?` | `{ id, from, to }` (each end with id, name and kind) |
| `update_connection` | `id, label?, dashed?, flip?` | `{ id }` |
| `remove` | `join?` (one component: connects what was around it), `ids[]` (components, boxes or connections; a box takes its contents along) | `{ removed }` |
| `take_place` | `id`, `of` (components of one project; `of` is removed), `decision?` (`true`: also write down that `id` is the answer now and `of` was before it, as one step to undo) | `{ id, connections, decision? }` |
| `focus` | `ids?[]` (empty = whole board) or `decision?` (id: opens the table with its choices side by side) | `{}`, or `{ showing }` with the question |
| `set_view` | `view` (`flow`, `services` or `boxes`), `structure_only?`, `side_by_side?` (flow) | `{ view, structure_only }` |
| `get_steps` | `id` | `{ stages }` |
| `set_steps` | `id, stages:[{name, loop?, steps:[{id,name,kind,detail?,warn?,next?:[{to,label?}],uses?:[{id,label?}]}]}]` | `{ id }` |
| `show_steps` | `id?` (none closes it) | `{ id }` |
| `say` | `text` (shown beside the cursor) | `{}` |
| `undo`, `redo` | | `{ done: boolean }` |
| `screenshot` | `project?` (id) or `ids?[]` (only these, enlarged). A project that was not chosen is shown only for the picture. While the table of a decision is open, a picture without either shows that table | `{ png: "<base64>", width, height }` |
| `list_files` | | `{ current, folder, files:[{name,modified}] }` |
| `open_file` | `name` | `{ name }` |
| `new_file` | `name, example?` (boolean) | `{ name }` |
| `fill_example` | (only on an empty board) | `{}` |
| `save_version` | `label` | `{ id }` |
| `list_versions` | | `{ versions:[{id,time,label,kind,by}] }` (`kind`: `auto`, `named`, `safety`) |
| `put_back_project` | `project`, `version?`, `everything?`, `take_out?` | without `version`: `{ choices }`; otherwise `{ project, brought_back }` |
| `restore_version` | `id` | `{ restored }` (the current state is kept as a version first) |

## Details

- Costs: `src/costs.ts` reads an amount and adds up a project, without the rest of the app. `addUp(nodes, project, uses)` gives the totals, the lines they are made of, and everything that is missing.
  - Each month and once are never added together, and neither are two currencies, or money and days. A cost each year counts for a twelfth each month. One estimate makes that total an estimate.
  - Parts marked `drop`, and what is in an area marked so, are left out. People and loose notes are not counted as parts without a cost.
  - `1,200` is read as 1200. `1.200` can be 1200 or 1.2, so it is never read by itself: the app asks. Other numbers with one separator are decimals (`1.20`, `0,30`, `0.125`), and with both kinds the last one is the decimal point (`1.200,50`).
  - What is not certain is not read: more than one amount, "from", "up to", "plus", a week or a quarter, or words such as "in all" that say it is a total.
- For a cost from Claude, `estimate` is `true` unless it is given as `false`, which is only for a price the user confirmed. The text and the amount must say the same. Without an amount, a new text that can be read counts as an estimate; an older note stays out. `uses_a_month` sets the number for the whole board, and must come from the user.
- `total` of a project is `{ each_month, once, missing, no_cost_on, not_added:[{on,name,note,text,why}], left_out_drop, sums:[{unit,per,amount,to?,estimate,made_of}] }`. What nobody noted is "not known", never 0.
- `importance` is `main`, `normal`, `supporting`, or `""` to let the kind decide.
- Without `in`, a new component or area goes on the open canvas, to the right of everything.
- `undo` steps back through all changes made in the window, the person's as well as Claude's.
- `new_file` opens the new board and refuses a name that is taken.
- `from` on a component is the project it came from, if it was moved or copied from another one.
- Every command needs an open window. When the person presses Stop, commands fail with `failed` until they press Resume.
