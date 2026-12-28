# Architecture board

A drag-and-drop board for software architecture. Put several projects side by side, drag components from one to another, and see what connects to what.

It is a local program, like Blender: you install it, and your files stay on your computer. No account, no cloud, no tracking. It only contacts GitHub, to look for updates. Your boards are never part of this repository.

## Install

You need [Node.js](https://nodejs.org) 22 or newer, and Edge or Chrome.

```
git clone <this repository>
cd architecture-board
npm ci
npm start
```

On Windows you can double-click `Architecture board.cmd` instead of the last two lines.

## Updates

The app looks on GitHub for a newer version when a window opens, every hour after that, and when you come back to it. When there is one, a message tells you, and **Update ready** stays at the top. Click either to see what changed and to install it. If you choose **Later**, it reminds you the next day. You can also look yourself: open the menu with your board's name and choose **Check for updates**.

- Only what is on the `main` branch counts.
- Your boards are not touched. If an update fails, the version you had comes back.
- It uses git and the GitHub sign-in on your computer. Nothing about you or your boards is sent.
- To switch this off, set `ARCHBOARD_UPDATES=off`. You can then update with `git pull` and `npm ci`.

## Use

| To do this | Do that |
|---|---|
| Learn by doing | Press the question mark at the top right and choose a guided tour. You practise on a made-up board, and your own boards are not touched |
| Add a component | Drag it from the left, or click it |
| See what comes before what | Choose Flow at the top. Each project reads from left to right, worked out from the connections |
| Get an overview of every service: tools, APIs, workflows, jobs and code | Choose Services at the top. Each row says what starts it, what it does, what it works with and what it gives back. Click one to see its steps |
| See where things run, and arrange them | Choose Boxes at the top. In any view, click a component to see what it **runs in**, or a resource to see what is **inside it** |
| Copy it to another project | Drag it onto that project. Drop it on a component there to connect it after that one. Hold Alt, or choose Move at the top, to take the original out instead |
| Take everything that follows it too | In Flow, choose **With what follows** at the top, then drag. What the other project already has, under the same name and type, is used again. When you move, anything others still use is copied, so nothing breaks |
| Change the order of the projects | In Flow, drag a project by its name, or click the name and use the buttons on the right. Boxes keeps its own places |
| See projects next to each other | In Flow, choose **Side by side** at the top, or **Stacked** for one below the other |
| See only the structure | In Flow, choose **Structure only**. Tools, code and details are left out. What runs inside a host or cloud is shown as that one resource |
| Start from a popular library | Choose **Start from a library** on the left. LangChain, LangGraph, LlamaIndex, CrewAI, OpenAI Agents SDK, Claude Agent SDK and Microsoft Agent Framework are ready, with what runs in which resource and what is inside |
| Start a new architecture from an old one | Click the project's name, then choose **Structure only** or **Everything** under Start a new project from this one |
| Connect two components | Point at one, then drag from a blue dot to the other |
| See what something touches | Click it. Everything else fades. In Flow, everything before and after it stays bright, and moving dots show which way things go. Click a project's name to see that for all of it |
| Do something with one thing | Right-click a component, a connection, a project or the empty board |
| Connect without dragging | Right-click a component, choose **Connect to…**, then click the other one |
| Replace a component | Right-click the new one, choose **Take the place of…**, then click the old one. It takes over the connections, and the old one goes |
| Remove a component in the middle | Delete keeps the rest in order. Right-click and choose **Remove, and join what is around it** to connect the two sides as well |
| Edit, mark as Keep, Rework, Drop or New | Click it and use the panel on the right |
| Make main software stand out | Click the component and choose Main, Normal or Supporting. In Flow, main ones are bigger, and supporting ones move below |
| See the steps inside a workflow | In Flow, click a component that says how many steps it has. Click a step for details, and Esc to go back. Claude can add the steps |
| Mark a design pattern, such as Adapter | Click the component and choose it under Design pattern |
| See where a pattern is used | Click it in the Patterns bar at the top |
| Select several | Hold Shift (or Ctrl) and click them, or hold Shift and drag a box around them. Ctrl+A selects all, Esc none |
| Copy, cut, paste | Ctrl+C, Ctrl+X, Ctrl+V. In Boxes it lands at the pointer. In Flow it goes into the project you clicked, or else the one under the pointer. It also works between boards and windows |
| Duplicate, remove | Ctrl+D, Delete |
| Undo, redo | Ctrl+Z, and Ctrl+Y or Ctrl+Shift+Z |
| Move a little | Arrow keys in Boxes, with Shift for bigger steps |
| Keep projects apart | Give each its own board: open the menu with the board's name and choose **New board**. Or click a project's name and choose **Copy to a board of its own** |
| Open several boards | In the same menu, use the buttons beside a board: one opens it in another window, the other shows it **side by side** with this one. In a normal browser it opens as a tab |
| Save a named version | Ctrl+S, or Versions |

## Your files

Boards are saved in `ArchitectureBoard` in your user folder (set `ARCHBOARD_HOME` to use another place).

- **Autosave:** every change is saved within a second.
- **Versions:** while you work, an older state is kept every 5 minutes (the latest 100). Versions you name are kept for good. Open Versions, click one to look at it, and go back if you want. Going back first keeps the current state, so nothing is lost.
- **Deleting** a board moves it to the `.trash` folder.
- **Sharing:** Export a copy, and the other person imports it.

## Let Claude work on it

The [MCP server](mcp/README.md) lets Claude read and change the open board while you watch its cursor. You can press Stop at any time. What Claude reads becomes part of your conversation with Claude.

Each project folder has its own board. The first time you ask Claude in a folder about the board, it asks which board belongs there, and remembers it. From then on, Claude in that folder works only on that board, whichever window is in front, so sessions in different projects do not get mixed up. When one session needs several boards, tell it which ones. The menu with the board's name shows which folders use the board, and can remove them.

## For developers

New work goes on the `sit` branch and is tested there. It is merged into `main` when it is approved, and everyone's app then offers it as an update. Raise `version` in `package.json` with each release.

Keep `sit` in its own folder, so the copy you use stays on `main`:

```
git worktree add ../architecture-board-sit sit
cd ../architecture-board-sit
npm ci
npm run start:test
```

`start:test` uses its own boards folder (`ArchitectureBoard-test`) and port, and shows **Test version** at the top.

- `src/`: the app (React, React Flow). Component shapes are in `src/kinds.tsx`.
- `server/`: the local server, which keeps the files. It only listens on this computer.
- `mcp/`: the MCP server. [PROTOCOL.md](PROTOCOL.md) describes how the three talk.
- `src/practice/`: the guided tours. Practice runs in a frame of its own over the app. `boundary.ts` answers its requests from memory, keeps its settings in memory and keeps Claude out. To add a tour, add its steps to `tours.ts`; `tests/tours.test.mjs` then walks it when you add its name to `TOURS`.
- `npm test` builds the app and tests it in a real browser with a temporary folder.
