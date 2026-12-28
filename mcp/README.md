# Architecture board for Claude

This MCP server lets Claude work in the open Architecture board window. You see a cursor named "Claude" move and do each action, one at a time. If the app is closed, it opens by itself.

You need Node.js and the app itself, installed as described in the main README. Replace `<path>` below with the folder that holds this repository.

## Add it to Claude Code

```
claude mcp add architecture-board -- node <path>/mcp/index.mjs
```

This adds it for the current project. Put `--scope user` after `add` to have it in all your projects.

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
| `open_app` | Opens the app window if none is open |
| `get_board` | Reads the projects, areas, components and connections |
| `list_kinds` | Lists the kinds of components and areas |
| `add_component`, `add_area`, `add_project` | Add something to the board |
| `update` | Changes a component, area or project |
| `move` | Moves or copies things into another box, alone or with everything that follows them |
| `move_project` | Changes the order of the projects |
| `add_library` | Adds a ready-made architecture, such as LangGraph or LlamaIndex, as a new project |
| `new_project_from` | Starts a new project from another one, with everything or only its structure |
| `connect`, `update_connection` | Draw or change a connection |
| `remove` | Deletes things; a box takes its contents along |
| `focus` | Moves your view to certain things |
| `set_view` | Switches between the Flow, Services and Boxes views |
| `get_steps`, `set_steps`, `show_steps` | Read, write or open the steps inside a component |
| `say` | Shows a message beside Claude's cursor |
| `undo`, `redo` | Step back or forward |
| `screenshot` | Takes a picture of the board |
| `list_files`, `open_file`, `new_file` | Work with board files |
| `save_version`, `list_versions`, `restore_version` | Save the board and go back to an earlier version |

## Privacy

The app, its files and this server all stay on your computer, and this server only connects to your own machine. But what Claude reads from a board, including screenshots, becomes part of your conversation with Claude, like anything you type there. If a board must not leave your computer, do not ask Claude to work on it.

## Test

```
node mcp/test.mjs
```

It uses a fake board and a temporary folder. It does not open the app or touch your boards.
