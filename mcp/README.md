# Architecture board for Claude

This MCP server lets Claude work in the open Architecture board window. You see a cursor named "Claude" move and do each action, one at a time. If the app is closed, it opens by itself.

Each folder you start Claude in is paired with its own board or boards. [Which board Claude works on](../README.md#which-board-claude-works-on) explains how. After an update of the app, restart Claude sessions that were already open.

## Add it to Claude Code

The [installer](../README.md#install) offers to do this for you. To do it by hand, replace `<path>` with the folder that holds the app. On Windows, the installer puts it in `C:/Users/<your name>/AppData/Local/Programs/architecture-board`.

```
claude mcp add --scope user architecture-board -- node "<path>/mcp/index.mjs"
```

This adds it for all your projects. Leave out `--scope user` to add it only for the current one.

## Add it to Claude Desktop

Open Settings, Developer, Edit Config, and add this. Then restart Claude Desktop.

```json
{
  "mcpServers": {
    "architecture-board": {
      "command": "node",
      "args": ["<path>/mcp/index.mjs"]
    }
  }
}
```

On Windows, write the path with forward slashes (`C:/tools/architecture-board`) or double backslashes.

If you keep your boards in another folder with `ARCHBOARD_HOME`, set the same variable for this server: `"env": { "ARCHBOARD_HOME": "<folder>" }`.

## Tools

| Tool | What it does |
|---|---|
| `open_app` | Shows the board of this folder. Several open side by side |
| `get_board` | Reads the projects, areas, components and connections, and what each project costs |
| `list_kinds` | Lists the kinds of components and areas |
| `add_component`, `add_area`, `add_project` | Add something to the board |
| `add_many` | Adds many components and connections in one call, as one step to undo |
| `decide` | Write down a decision or an open question, with choices and short reasons, or change one. Claude marks a choice as chosen only after you said so. Until then it suggests. When the choices are projects on the board, it links them, so you can compare them side by side |
| `look_back` | Write down how a decision turned out and what was learned, set a reminder, or open the question again. Claude records an outcome only after you said so |
| `add_note`, `edit_note` | Write, change or remove a short note, such as a cost or a risk. A cost also takes `amount`, `to`, `unit`, `per` and `estimate`, so the app can add it up. Prices Claude finds are estimates. Only you can say that a price is certain, or how many orders there are a month (`uses_a_month`) |
| `update` | Changes a component, area or project |
| `move` | Moves or copies things into another box, alone or with everything that follows them |
| `move_project` | Changes the order of the projects |
| `add_library` | Adds a ready-made architecture, such as LangGraph or LlamaIndex, as a new project |
| `new_project_from` | Starts a new project from another one, with everything or only its structure |
| `connect`, `update_connection` | Draw or change a connection |
| `tidy` | Puts everything in Boxes neatly next to each other |
| `remove` | Deletes things; a box takes its contents along |
| `take_place` | Puts one component in the place of another, with its connections |
| `focus` | Moves your view to certain things, or opens a decision as a table with its choices side by side |
| `set_view` | Switches between the Flow, Services and Boxes views |
| `get_steps`, `set_steps`, `show_steps` | Read, write or open the steps inside a component |
| `say` | Shows a message beside Claude's cursor |
| `undo`, `redo` | Step back or forward |
| `screenshot` | Takes a picture of the board, of one project, or of a few components up close. While a decision is open side by side, it takes a picture of that table |
| `list_files` | Lists the boards of this folder, and the names of the others |
| `use_boards` | Chooses which boards this folder, or only this session, works with |
| `new_file` | Makes a new board for this folder |
| `put_back_project` | Puts one project back to how it was, and leaves the others |
| `save_version`, `list_versions`, `restore_version` | Save the board and go back to an earlier version |

## Privacy

This server only connects to your own computer. But what Claude reads from a board, including screenshots, becomes part of your conversation with Claude. See [what stays on your computer, and what does not](../README.md#what-stays-on-your-computer-and-what-does-not).

## Test

```
node mcp/test.mjs
```

It uses a fake board and a temporary folder. It does not open the app or touch your boards.
