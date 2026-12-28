// Starts the app with its own folder and port, so testing a new version never touches real boards.
import os from 'node:os'
import path from 'node:path'
process.env.ARCHBOARD_HOME ??= path.join(os.homedir(), 'ArchitectureBoard-test')
process.env.ARCHBOARD_PORT ??= '4787'
await import('./index.mjs')
