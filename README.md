<p align="center"><img src="installer/icon.png" width="96" alt=""></p>

# Architecture board

Architecture board is a drawing app for how software fits together. You drag components such as apps, databases and AI models onto a board, connect them, and see what depends on what.

<p align="center"><a href="https://github.com/Lebowzz/architecture-board/releases/latest/download/Architecture-board-Setup.exe"><img src="docs/download.svg" width="380" alt="Download Architecture-board-Setup.exe for Windows"></a></p>
<p align="center"><sub>Windows 10 or 11 · <a href="#macos-and-linux">macOS and Linux</a> · <a href="#install">Install steps</a> · <a href="https://github.com/Lebowzz/architecture-board/releases">All versions</a></sub></p>

![A board with two projects, Shop today and Shop next, each reading from left to right. The Orders component is selected: everything it depends on, and everything that depends on it, stays bright.](docs/images/flow.png)

**Who it is for:** anyone who has to understand, explain or change a software system. You do not need to write code to use it.

**What you can do with it:**

- Put the system you have beside the one you want, and drag parts from one to the other.
- See the same board in three ways: what comes after what, what each service does, and where things run.
- Mark what to keep, rework, drop or build new.
- Ask Claude to draw or change a board, and watch it work.

It runs on your own computer. There is no account and no tracking, and your boards are files in your user folder.

**[Install it](#install)** · [How it connects](#how-it-connects) · [How to use it](#how-to-use-it) · [Work on it with Claude](#work-on-it-with-claude)

## Install

It is free, and you do not need a GitHub account.

### Windows

1. **[Download Architecture-board-Setup.exe](https://github.com/Lebowzz/architecture-board/releases/latest/download/Architecture-board-Setup.exe)**.
2. Double-click it and answer the questions. If Windows says "Windows protected your PC", click **More info**, then **Run anyway** ([why?](#why-windows-warns-you)).
3. Press the Windows key, type **Architecture board** and press Enter.

That one file is all you need. The folders above are the source code.

The installer needs no administrator rights for the app itself. It checks for [Git](https://git-scm.com) and [Node.js](https://nodejs.org) 22 or newer. If one is missing, it tells you, and offers to get it with winget, the installer that comes with Windows. It then puts the app in the Start menu, and asks before it adds a desktop shortcut or connects Claude Code.

**To keep it on the taskbar,** search for it in Start, right-click it and choose **Pin to taskbar**. Pin it from Start, not from the open window: a pin made from the window only works while the app is already running.

#### Why Windows warns you

The installer is not signed yet, so Windows does not recognise it. If you would rather not trust a downloaded program, use the two lines below: they run the same installer from the source code. You can read it first in [install.ps1](installer/install.ps1). Each [release](https://github.com/Lebowzz/architecture-board/releases) also lists the file's SHA-256.

<details>
<summary>Install by pasting two lines instead</summary>

You need Git and Node.js for this. Open PowerShell and paste:

```powershell
git clone https://github.com/Lebowzz/architecture-board.git "$env:LOCALAPPDATA\Programs\architecture-board"
& "$env:LOCALAPPDATA\Programs\architecture-board\Install.cmd"
```

</details>

### macOS and Linux

You need Git, Node.js 22 or newer, and Chrome or Edge. Paste this in a terminal:

```sh
git clone https://github.com/Lebowzz/architecture-board.git ~/architecture-board
sh ~/architecture-board/installer/install.sh
```

The script adds the app to your apps menu, and asks before it connects Claude Code.

> [!NOTE]
> The script was tested on Ubuntu, without a desktop: the menu entry was made and started the app, but nobody has clicked it in a real menu yet. It has **not** been tried on a Mac.

### Repair or remove

- **Repair:** run the installer again (on Windows, `Architecture-board-Setup.exe`). It repairs the copy you have.
- **Remove on Windows:** search for **Uninstall Architecture board** in Start. It removes the app and its shortcuts, and asks before it removes the connection with Claude Code.
- **Remove on macOS and Linux:** run `sh ~/architecture-board/installer/install.sh --uninstall`.

Removing the app never deletes your boards. They stay in the `ArchitectureBoard` folder in your user folder.

## How it connects

```mermaid
flowchart TB
  subgraph pc["Your computer"]
    window["<b>App window</b><br/>where you draw"]
    server["<b>Local server</b><br/>a small program in the background"]
    files[("<b>Your boards</b><br/>ArchitectureBoard folder")]
    mcp["<b>MCP server</b><br/>gives Claude its tools"]
    claude["<b>Claude Code or<br/>Claude Desktop</b>"]
  end
  github["<b>GitHub</b>"]
  anthropic["<b>Claude service</b>"]

  window <--> server
  server <-->|reads and saves| files
  claude <-->|optional| mcp
  mcp <--> server
  server -.->|looks for updates| github
  claude -.->|your conversation| anthropic
```

- **The app window** is where you draw. It is an Edge or Chrome window without the browser's buttons.
- **The local server** starts with the app. It saves your boards and passes Claude's actions to the window. Other computers cannot reach it. After you close the window it stays in the background until you sign out or restart, so the app opens quickly.
- **Your boards** are ordinary files in the `ArchitectureBoard` folder.
- **The MCP server** is optional. It is the piece that lets Claude read and change a board. Claude starts it when it needs it.

### What stays on your computer, and what does not

| | Where it goes |
|---|---|
| Your boards, their versions and settings | They stay on your computer. The app never uploads them |
| Looking for updates | The app asks GitHub for the newest version. Nothing about you or your boards is sent |
| Installing an update | The new version comes from GitHub. Packages it needs come from npm, the public library of JavaScript packages |
| What Claude reads from a board, screenshots included | It becomes part of your conversation with Claude, like anything you type there. If a board must not leave your computer, do not ask Claude to work on it |

### Which board Claude works on

Each folder you start Claude in is paired with its own board. The first time you ask about the board in a folder, Claude asks which one belongs there, and remembers it. From then on, Claude in that folder works only on that board, whichever window is in front. Sessions in different projects do not get mixed up.

One session can also work with several boards, up to four. Tell it which ones, for example: "Also use the Shop board, only for this session."

## How to use it

### Learn by doing

The first time, the app offers you a guided tour. **First steps** is the one to begin with: you add a component, connect it, and see what depends on what. You do the real thing on the real screens, on a made-up practice board, so your own boards are not touched. To find the tours again, press the question mark at the top right.

![The list of guided tours. First steps comes first, followed by tours for planning something new and for looking after your boards.](docs/images/tours.png)

The app also starts with an example, a made-up shop. Try things on it: Ctrl+Z undoes them.

### Three ways to look at a board

**Flow** shows what comes after what. Each project reads from left to right, worked out from the connections. It is the picture at the top of this page.

**Services** lists everything that does work: tools, APIs, workflows, jobs and code. Each row says what starts it, what it does, what it works with and what it gives back.

![The Services view: a table with a row for each service. Tool server starts when the assistant calls a tool, works in three stages, and gives back products or an order number.](docs/images/services.png)

**Boxes** shows where things run. Here you arrange everything yourself.

![The Boxes view: the two projects next to each other, with components inside boxes such as Customers, Cloud services and Storage.](docs/images/boxes.png)

### Look inside a component

Some components have steps inside. In Flow, click one that says how many steps it has.

![Tool server opened in place. It shows three stages, Understand the request, Do it and Answer, with lines to the components each step uses.](docs/images/steps.png)

### Right-click for more

Right-click a component, a connection, a project or the empty board to see what you can do with it.

![The menu of the Stock component, with Connect to, Add a decision or note, Take the place of, Copy, Cut, Duplicate, what happens to it, an importance, and Remove.](docs/images/menu.png)

### Decisions and notes at a glance

Write down what you decided and why, right on what it is about. The board shows the answer, with the reason in grey under it. What is still open comes first. Costs, risks and other short notes stand there too. **Decisions and notes** at the top lists all of them.

Claude can write decisions down for you. It only suggests an answer, until you say which one you choose.

When two or more projects are different ways to do the same thing, compare them as options. A table puts them side by side: why yes, why not, what each costs, its risks, and what is still open. Choose one, and the others go out of sight. Their names stay at the top, in grey with a cross, and one click shows them again.

![The two shops and a marketplace side by side, one column each, with the reasons, costs and risks. Shop next is marked Chosen, and the others Not chosen.](docs/images/compare.png)

Later you can look back. Mark how it turned out, and choose **Decide again** when another answer is better. The old answer stays under **Before this**.

Costs add up by themselves. Beside each project's name, or under it, stands what it costs each month and once, and how many of its parts have a cost at all. A price that is a guess makes the total "About", currencies are kept apart, and a cost nobody noted is "not known", never zero. For a price per order, the app asks once how many orders there are a month.

![The panel Decisions and notes lists what is still open and what is decided. The same answers stand beside the project's name and under the components.](docs/images/notes.png)

### Everything you can do

**Draw**

| To do this | Do that |
|---|---|
| Add a component | Drag it from the left, or click it |
| Connect two components | Point at one, then drag from a blue dot to the other |
| Connect without dragging | Right-click a component, choose **Connect to…**, then click the other one |
| Replace a component | Right-click the new one, choose **Take the place of…**, then click the old one. It takes over the connections, and the old one goes |
| Remove a component in the middle | Delete keeps the rest in order. Right-click and choose **Remove, and join what is around it** to connect the two sides as well |
| Edit, mark as Keep, Rework, Drop or New | Click it and use the panel on the right |
| Make main software stand out | Click the component and choose Main, Normal or Supporting. In Flow, main ones are bigger, and supporting ones move below |
| Write down a decision | Click a component or a project, choose **Decision** under **Decisions and notes**, and type the answer (up to 40 characters) and why (up to 60). For the whole board, choose **Decisions and notes** at the top with nothing selected |
| Ask something first, and decide later | Choose **Question** instead. Click the question to add up to five choices, with a few words why yes and why not, and then **Choose this** |
| Say why something is Keep, Rework, Drop or New | Click the component, mark it, and fill in **Why?** under the marks |
| Note a cost or a risk | Click a component or a project, choose the kind under **Decisions and notes**, and type a few words. At most four on one thing |
| Add up what a project costs | Type a cost as you would say it: "about €15 to €30 a month", "€0.30 per order", "$1,200 a year" or "8 days, once". The app shows what it understood as small buttons, so you can correct it. The total stands beside the project's name. Click it to see how it was made and what is missing. If you correct it, the note on the board says the corrected amount |
| Count older cost notes | Click **Add up** beside the project's name, and choose **Add it** for each one that is right. Leave out totals you wrote by hand, or they would count twice |
| Compare projects as options | Right-click a project and choose **Compare as options**, type what you have to choose, and tick the projects. An option can also be only a name, for something you ruled out before you drew it. For a decision you already have, open it and choose **Compare side by side** |
| Fill in the comparison | Click in the table and type. Costs, risks and open questions come from the projects. **Draw it** starts a project for an option that is only a name. At most four options stand side by side |
| Choose one of the options | Click **Choose this** under its name. Its project is marked **Chosen**, and the others are hidden in every window. Click a grey name with a cross to show that one again, or **Change** in the table to take the choice back |
| Say how a decision turned out | Open the decision and choose **Right**, **Partly** or **Wrong**. You can add what you learned, up to 60 characters. Nothing is counted, and you can leave it empty |
| Change your mind later | Open the decision and choose **Decide again**. The question is open again, and the old answer, its reason and how it turned out stay under **Before this** |
| Be reminded to look back | Open the decision and choose **In 3 months** or **In a year**. On that day it moves to **Look back** in the list. Nothing pops up |
| Remember what something replaced | After **Take the place of…**, choose **Write down why** in the message below. The new component becomes the answer, and the old one stays under **Before this** |
| See what is open and what is decided | Choose **Decisions and notes** at the top. Click a name to go there, or a decision to open it. A decision about something you removed stays in the list |
| See more than four lines | The board shows at most four lines under one thing, open questions first, and then how many more there are. Click it to see them all |
| Turn a loose Branch card into a decision | Right-click it and choose **Turn into a decision**. A Branch is for a choice the software makes while it runs |
| Write down the language, framework, library or product, such as which queue | Click the component and choose or type it under **Built with** |
| Mark a design pattern, such as Adapter | Click the component and choose it under **Pattern** |
| Start from a popular library | Choose **Start from a library** on the left. LangChain, LangGraph, LlamaIndex, CrewAI, OpenAI Agents SDK, Claude Agent SDK and Microsoft Agent Framework are ready, with what runs in which resource and what is inside |

**Look**

| To do this | Do that |
|---|---|
| Change the view | Choose Flow, Services or Boxes at the top |
| See what something touches | Click it. Everything else fades. In Flow, everything before and after it stays bright, and moving dots show which way things go. Click a project's name to see that for all of it |
| See the steps inside a workflow | In Flow, click a component that says how many steps it has. In Services, click a row. Click a step for details, and Esc to go back. Claude can add the steps |
| See where a component runs | Click it to see what it **runs in**, or click a resource to see what is **inside it** |
| See everything that uses Python, RabbitMQ or a pattern | Choose **Highlight** at the top, then what you look for |
| See only the structure | In Flow, choose **Structure only**. Tools, code and details are left out. What runs inside a host or cloud is shown as that one resource |
| See projects next to each other | In Flow, use the two buttons beside **Structure only**: one below the other, or side by side |
| Change the order of the projects | In Flow, drag a project by its name, or click the name and use the buttons on the right. Boxes keeps its own places |

**Take parts from one project to another**

| To do this | Do that |
|---|---|
| Copy a component to another project | Drag it onto that project. Drop it on a component there to connect it after that one. Hold Alt to take the original out instead, or choose **Move** under **Drag to copy** at the top |
| Take everything that follows it too | In Flow, choose **With what follows** under **Drag to copy** at the top, then drag. What the other project already has, under the same name and type, is used again. When you move, anything others still use is copied, so nothing breaks |
| Start a new architecture from an old one | Click the project's name, then choose **From its structure** or **From all of it** under Start a new project from this one |

**Select and undo**

| To do this | Do that |
|---|---|
| Select several | Hold Shift (or Ctrl) and click them, or hold Shift and drag a box around them. Ctrl+A selects all, Esc none |
| Copy, cut, paste | Ctrl+C, Ctrl+X, Ctrl+V. In Boxes it lands at the pointer. In Flow it goes into the project you clicked, or else the one under the pointer. It also works between boards and windows |
| Duplicate, remove | Ctrl+D, Delete |
| Put one project back to how it was | Right-click anywhere in the project and choose **Put … back to how it was…**. Pick an older state. If parts moved to another project, that project keeps its own copy, or gives them back. The rest of the board stays |
| Bring one moved component back | Right-click it and choose **Bring back to …**, and whether a copy stays |
| Copy or move to another project | Drag it there, or right-click it and pick the project under **Copy to** or **Move to** |
| Show one project in its own window | Right-click the project and choose **Open in its own window**. It is the same board, so every window shows each change at once, and undo works in all of them |
| Drag from one window to another | Drag a component past the edge of the window and drop it in the other one. On a component there, it comes after that one. This also works between windows with different boards |
| Hide projects | Right-click a project and choose **Hide this project**. It is hidden in this browser only, and stays on the board. Click its name at the top to show it again |
| Undo, redo | Ctrl+Z, and Ctrl+Y or Ctrl+Shift+Z |
| See all keys and mouse actions | Press **?** |
| Tidy up | In Boxes, choose **Tidy up**. Everything goes neatly next to each other, wider than tall |
| Move a little | Arrow keys in Boxes, with Shift for bigger steps |

**Work with several boards**

| To do this | Do that |
|---|---|
| Keep projects apart | Give each its own board: open the menu with the board's name and choose **New board**. Or click a project's name and choose **Copy to a board of its own** |
| Open several boards | In the same menu, use the buttons beside a board: one opens it in another window, the other shows it **side by side** with this one. In a normal browser it opens as a tab |

![One window with two boards side by side: the shop on the left, and a board started from the LangGraph library on the right.](docs/images/side-by-side.png)

## Work on it with Claude

Ask Claude in your own words, for example: "Draw how this project works on the board" or "Add a cache after the order service." A cursor named Claude does each action in the open window, one at a time. Press **Stop** whenever you want it to stop.

![Claude at work: its orange cursor is on a new component called Order cache, with a message beside it, and a Stop button at the bottom.](docs/images/claude.png)

The installer can connect Claude Code for you. To do it by hand, or to use Claude Desktop, see [Architecture board for Claude](mcp/README.md). It also lists everything Claude can do on a board.

The menu with the board's name shows which folders use the board, and can remove them.

## Your files

Boards are saved in `ArchitectureBoard` in your user folder. Set `ARCHBOARD_HOME` to use another place.

- **Autosave:** every change is saved within a second.
- **Versions:** while you work, an older state is kept every 5 minutes (the latest 100). Press Ctrl+S, or open **Versions**, to save one with a name. Named versions are kept for good. Click a version to look at it, and go back if you want. Going back first keeps the current state, so nothing is lost.
- **Deleting** a board moves it to the `.trash` folder.
- **Sharing:** Export a copy, and the other person imports it.

Boards are never part of this repository.

## Updates

The app looks on GitHub for a newer version when a window opens, every hour after that, and when you come back to it. When there is one, a message tells you, and **Update ready** stays at the top. Click either to see what changed and to install it. If you choose **Later**, it reminds you the next day. You can also look yourself: open the menu with your board's name and choose **Check for updates**.

- Only what is on the `main` branch counts.
- Your boards are not touched. If an update fails, the version you had comes back.
- Restart Claude sessions that were open during an update.
- To switch this off, set `ARCHBOARD_UPDATES=off`. You can then update with `git pull` and `npm ci`.

## If something goes wrong

| What you see | What to do |
|---|---|
| The app could not be downloaded | Check your internet connection, and that you can open this page in your browser. Then run the installer again |
| The app does not open | Run the installer again. If that does not help, open `Architecture board.cmd` in the app's folder: it shows what is wrong |
| GitHub could not be reached | Check your internet connection. The app tries again by itself |
| Two buttons on the Windows taskbar | The pin and the open window are made to share one button, but only in the first profile of Edge or Chrome. With another profile they stay apart. The app works the same |

On Windows, the installer puts the app in `%LOCALAPPDATA%\Programs\architecture-board`. If you run it from a copy you cloned with git yourself, it sets up that copy instead.

## For developers

To run it from a clone without the installer: `npm ci`, then `npm start`.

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
- `installer/`: the installers, and the icon. `Install.cmd` and `Uninstall.cmd` start the one for Windows from a clone. `make-setup.ps1` builds `release\Architecture-board-Setup.exe`. Add that file to every GitHub release: the download button takes it from the newest one. It always installs what is on `main`.
- `docs/`: the pictures on this page. `node docs/make-screenshots.mjs` takes them again.
- `npm test` builds the app and tests it in a real browser, and tests the installer, all in temporary folders. It takes a few minutes.

## License

Architecture board is licensed under the MIT license with the Commons Clause condition. See [LICENSE](LICENSE) for the full terms. In plain English:

- You may use, change and share Architecture board for free, including at work.
- You may not sell Architecture board, or a product or service whose value comes mainly from it. Paid hosting or paid support of Architecture board count as selling.

Because of that restriction, Architecture board is source-available, not "open source" as the OSI defines it. If you need different terms, contact the author on GitHub: [github.com/Lebowzz](https://github.com/Lebowzz).

Contributions are accepted under the same [LICENSE](LICENSE). Found a mistake, or have an idea? [Open an issue](https://github.com/Lebowzz/architecture-board/issues). For security problems, see [SECURITY.md](SECURITY.md).

The packages the app uses come from npm, under their own licenses. Architecture board is not made by Anthropic, or by the makers of the libraries it can draw. Their names belong to them.
