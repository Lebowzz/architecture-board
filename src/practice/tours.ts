// The guided tours: what each one is for, its steps, what to point at, and what the guide says.
// A step is done when the board shows that it happened, never by pressing a Next button. To add a tour, add it here.
import type { useBoard } from '../store'
import type { useDisk } from '../disk'
import { kindOf } from '../kinds'
import { HOME, OLD } from './names'

/** What the person made on the way, so the next steps point at that and only that counts. */
export type Made = { part?: string; project?: string; board?: string }
export type Now = { b: ReturnType<typeof useBoard.getState>; d: ReturnType<typeof useDisk.getState>; made: Made; /** Ids that were on the board when the tour began */ first: Set<string>; /** Enter was pressed, or the field was left */ typed: boolean }
/** The first one on screen is lit. `to` is where to drop what is dragged. */
export type Target = { on: string; say: string; side?: 'right' | 'below' | 'above' | 'left'; to?: string; toSay?: string }
export type Step = {
  id: string; title: string; why: string
  /** What just happened, said once it is done */
  recap: string | ((n: Now) => string)
  /** Shown in full when the step begins */
  see?: string
  /** True, or what was made */
  done(n: Now): boolean | Made
  at(n: Now): Target[]
  /** Only looking at something: it counts from the moment the step is shown, not before */
  look?: boolean
  /** Without this, there is nothing to do here, so the step is passed over */
  needs?: keyof Made
}
export type Tour = { id: string; group: string; title: string; what: string; end: string; steps: Step[] }

export const node = (id = '') => `.react-flow__node[data-id="${id}"]`
const doing = (id: string) => `[data-do="${id}"]`, take = (id: string) => `[data-take="${id}"]`
const homeOf = (n: Now, id?: string) => { let m = n.b.nodes.find((x) => x.id === id); while (m && m.type !== 'project') m = n.b.nodes.find((x) => x.id === m!.parentId); return m?.id }
const picked = (n: Now, id?: string) => !!n.b.nodes.find((x) => x.id === id)?.selected
const fresh = (n: Now, type: string) => n.b.nodes.filter((x) => x.type === type && !n.first.has(x.id))
const REMINDER = 'Return reminder', QUESTION = 'Which plan do we build?', REASON = 'Riders book in seconds'
/** When the table was closed, the way back to it. */
const table: Target[] = [{ on: '.mark', say: 'Open the table again', side: 'below' }, { on: '.declist [data-decision]', say: 'Open it again', side: 'left' }, { on: '[data-do="notes"]', say: 'Open the decisions', side: 'below' }]

export const tours: Tour[] = [
  {
    id: 'basics', group: 'Start here', title: 'First steps', what: 'Add a component, connect it, and see what depends on what.',
    end: 'You added a component, named it, connected it, saw what it depends on, and marked what should happen to it. That is most of what you do every day.',
    steps: [
      {
        id: 'add', see: 'today', title: 'Add an Email component', why: 'The bike rental wants to remind riders to bring the bike back. On the left, under Messages, click “Email”, or drag it onto Rentals today.',
        recap: (n) => (homeOf(n, n.made.part) ? 'Added. It stands at the bottom, because nothing is connected to it yet.' : 'Added, beside the projects. In your own work, drag it onto a project to put it there.'),
        done: (n) => { const p = fresh(n, 'part')[0]; return !!p && { part: p.id } },
        at: () => [{ on: '[data-kind="email"][data-area="false"]', say: 'Click “Email”, or drag it onto the project', side: 'right' }, { on: '[data-tour="shelf"]', say: 'Show the components first' }],
      },
      {
        id: 'name', needs: 'part', title: 'Give it a name', why: `At the top of the panel on the right, change the name to ${REMINDER}, then press Enter.`,
        recap: 'Named, and saved. Every change is saved by itself, so there is no Save button to remember.',
        done: (n) => { const d = n.b.nodes.find((x) => x.id === n.made.part)?.data, l = d?.label.trim(); return !!d && !!l && (l.toLowerCase() === REMINDER.toLowerCase() || (n.typed && l !== kindOf(d.kind).name)) },
        at: (n) => [...(picked(n, n.made.part) ? [{ on: '#d-name', say: `Type “${REMINDER}”, then press Enter`, side: 'left' as const }] : []), { on: node(n.made.part), say: 'Click your new component' }],
      },
      {
        id: 'connect', needs: 'part', title: 'Connect it after Bookings', why: 'A booking starts the reminder. Point at “Bookings”, then drag from the blue dot at its right edge onto your new component.',
        recap: (n) => (homeOf(n, n.made.part) === 'today' ? 'Connected. It moved to its place after Bookings by itself: Flow works out the order from the connections.' : 'Connected. The arrow shows what comes first.'),
        done: (n) => n.b.edges.some((e) => e.target === n.made.part),
        at: (n) => { const from = homeOf(n, n.made.part) === 'next' ? 'service' : 'bookings'; return [{ on: `${node(from)} .react-flow__handle-right`, say: 'Drag from this blue dot', side: 'above', to: node(n.made.part), toSay: 'Drop it here' }] },
      },
      {
        id: 'read', look: true, title: 'See what depends on the database', why: 'Before you change something, look at what touches it. Click “Bike database” in Rentals today.',
        recap: 'What stays bright leads to the bike database. Those are the parts to check before you change it.',
        done: (n) => picked(n, 'bikes'), at: () => [{ on: node('bikes'), say: 'Click “Bike database”' }],
      },
      {
        id: 'mark', title: 'Mark what should happen to it', why: 'Keep “Bike database” selected. On the right, under “What happens to it”, choose “Rework”.',
        recap: 'Marked. The label shows on the board, so everyone sees the plan.',
        done: (n) => !!n.b.nodes.find((x) => x.id === 'bikes')?.data.status,
        at: (n) => [...(picked(n, 'bikes') ? [{ on: '[data-status="rework"]', say: 'Choose “Rework”', side: 'left' as const }] : []), { on: node('bikes'), say: 'Click “Bike database” first' }],
      },
    ],
  },
  {
    id: 'library', group: 'Plan something new', title: 'Start from a library', what: 'Add a ready-made architecture and look at the steps inside a component.',
    end: 'You added a ready-made architecture and looked inside one of its components. Claude can add steps like these to your own components.',
    steps: [
      {
        id: 'pick', title: 'Add LangGraph', why: 'Popular AI libraries are ready to use. Press “Start from a library” on the left, choose “LangGraph”, then press “Add LangGraph”.',
        recap: 'Added as a new project. You can change every part of it.',
        done: (n) => { const p = fresh(n, 'project')[0]; return !!p && { project: p.id } },
        at: () => [
          { on: '[data-library="langgraph"][aria-pressed="false"]', say: 'Choose “LangGraph”', side: 'right' }, { on: doing('add-library'), say: 'Add it to the board', side: 'above' },
          { on: doing('libraries'), say: 'Start here', side: 'right' }, { on: '[data-tour="shelf"]', say: 'Show the components first' },
        ],
      },
      {
        id: 'open', needs: 'project', look: true, title: 'Open the steps inside it', why: 'A label such as “7 steps” means you can look inside. In the new project, click the component with that label.',
        recap: 'These are its steps, in order. Lines go to the components each step works with.',
        done: (n) => !!n.b.open && homeOf(n, n.b.open) === n.made.project,
        at: (n) => { const p = n.b.nodes.find((x) => x.data.stages?.length && homeOf(n, x.id) === n.made.project); return p ? [{ on: node(p.id), say: `Click “${p.data.label}”` }] : [] },
      },
      {
        id: 'step', needs: 'project', look: true, title: 'Look at one step', why: 'Click a step to read what it does and what it works with.',
        recap: 'The panel on the right says what the step does. Its lines are bright, the others fade.',
        done: (n) => !!n.b.step,
        at: (n) => { const p = n.b.nodes.find((x) => x.data.stages?.length && homeOf(n, x.id) === n.made.project), s = p?.data.stages!.flatMap((g) => g.steps).find((x) => (x.uses?.length ?? 0) > 1); return [{ on: `[data-step="${s?.id}"]`, say: `Click “${s?.name}”` }, ...(p ? [{ on: node(p.id), say: 'Open its steps again' }] : [])] },
      },
      {
        id: 'close', needs: 'project', title: 'Go back to the board', why: 'Press “Close” at the top of the steps, or press Esc.',
        recap: 'Back on the board, where you were.',
        done: (n) => !n.b.open, at: () => [{ on: doing('close-steps'), say: 'Close the steps', side: 'below' }],
      },
    ],
  },
  {
    id: 'take', group: 'Plan something new', title: 'Reuse parts in another project', what: 'Copy a component to another project, with everything that follows it.',
    end: 'You took part of one project into another, with everything it needs, and compared the two. The first project did not change.',
    steps: [
      {
        id: 'follow', title: 'Take what follows, too', why: 'Bookings needs prices, a database and payments. At the top, open “Drag to copy” and choose “With what follows”, so they come along when you drag it.',
        recap: 'Chosen. “Copy” is on as well, so the original stays where it is.',
        done: (n) => n.b.follow, at: () => [{ on: take('follow'), say: 'Choose “With what follows”', side: 'left' }, { on: doing('drag-options'), say: 'Open this first', side: 'below' }],
      },
      {
        id: 'drag', title: 'Drag Bookings to the new plan', why: 'Drag “Bookings” from Rentals today, and drop it on “Booking service” in Rentals next. It is then connected after that one.',
        recap: 'Copied, with what follows it. Card payments was already in Rentals next, so that one was used again.',
        done: (n) => { const p = fresh(n, 'part').find((x) => homeOf(n, x.id) === 'next'); return !!p && { part: p.id } },
        at: () => [{ on: node('bookings'), say: 'Drag “Bookings”', side: 'above', to: node('service'), toSay: 'Drop it on “Booking service”' }],
      },
      {
        id: 'across', title: 'Compare the two', why: 'At the top, choose “Side by side” to see both projects next to each other.',
        recap: 'Now you can compare them. “Stacked” puts one below the other again.',
        done: (n) => n.b.across, at: () => [{ on: take('across'), say: 'Choose “Side by side”', side: 'below' }],
      },
    ],
  },
  {
    id: 'structure', group: 'Plan something new', title: 'Start a plan from what you have', what: 'See only the structure, and begin a new project from it.',
    end: 'You reduced a project to its structure and started a new one from it. The old project is still there to compare with.',
    steps: [
      {
        id: 'plain', title: 'See only the structure', why: 'At the top, choose “Structure only”. Tools, code and details are left out.',
        recap: 'The three code parts of the rental app are now one component. Nothing on the board changed, only what you see.',
        done: (n) => n.b.plain, at: () => [{ on: take('structure'), say: 'Choose “Structure only”', side: 'below' }],
      },
      {
        id: 'project', look: true, title: 'Choose the project', why: 'Click the name “Rentals today” on the board, above its frame.',
        recap: 'The panel on the right is now about the whole project.',
        done: (n) => picked(n, 'today'), at: () => [{ on: `${node('today')} .boxhead`, say: 'Click the project’s name', side: 'below' }],
      },
      {
        id: 'begin', title: 'Start a new project from it', why: 'On the right, under “Start a new project from this one”, press “From its structure”.',
        recap: 'There it is: a new project with the same structure, ready for your changes.',
        done: (n) => { const p = fresh(n, 'project')[0]; return !!p && { project: p.id } },
        at: (n) => [...(picked(n, 'today') ? [{ on: doing('begin-structure'), say: 'Press “From its structure”', side: 'left' as const }] : []), { on: `${node('today')} .boxhead`, say: 'Click the project’s name first', side: 'below' }],
      },
    ],
  },
  {
    id: 'decide', group: 'Plan something new', title: 'Make a decision', what: 'Put two plans side by side, say why, and choose one.',
    end: 'You compared two plans, wrote down why, and chose one. Later, “Decisions and notes” at the top still says what you chose and why.',
    steps: [
      {
        id: 'compare', title: 'Compare the two plans', why: `Click the name “Rentals next” on the board. On the right, press “Compare as options…”. Then type what you have to choose, such as ${QUESTION}, and press Enter.`,
        recap: 'There they are, side by side. Costs, risks and open questions come from the board by themselves.',
        done: (n) => n.b.decisions.some((d) => d.choices.length > 1),
        at: (n) => [{ on: '#compare-question', say: `Type “${QUESTION}”, then press Enter`, side: 'below' }, ...(picked(n, 'next') ? [{ on: doing('compare'), say: 'Press “Compare as options…”', side: 'left' as const }] : []), { on: `${node('next')} .boxhead`, say: 'Click the project’s name', side: 'below' }],
      },
      {
        id: 'reason', title: 'Say why', why: `In the row “Why yes”, under Rentals next, type a few words such as ${REASON}, then press Enter.`,
        recap: 'Written down. A few words now save a long talk later.',
        done: (n) => n.typed && n.b.decisions.some((d) => d.choices.some((c) => c.yes || c.no)),
        at: () => [{ on: '.compare tr[data-row="yes"] td[data-option="Rentals next"] textarea', say: `Type “${REASON}”, then press Enter`, side: 'below' }, ...table],
      },
      {
        id: 'choose', title: 'Choose one', why: 'Under the name Rentals next, press “Choose this”.',
        recap: 'Chosen. The other plan is out of sight now, but it is not gone: its name is at the top, in grey with a cross.',
        done: (n) => n.b.decisions.some((d) => !!d.picked),
        at: () => [{ on: 'th[data-option="Rentals next"] [data-do="choose-option"]', say: 'Press “Choose this”', side: 'below' }, ...table],
      },
      {
        id: 'show', title: 'Look at the other one again', why: 'At the top, click the grey name with the cross.',
        recap: 'It is back on the board, marked “Not chosen”. The plan you chose is marked “Chosen”.',
        done: (n) => n.b.decisions.some((d) => d.choices.some((c) => c.shown)),
        at: () => [{ on: 'header [data-show]', say: 'Click the name of the other plan', side: 'below' }],
      },
    ],
  },
  {
    id: 'back', group: 'Look after your boards', title: 'Undo, and go back in time', what: 'Remove something, undo it, save a version and go back to an old one.',
    end: 'You undid a change, saved a version and went back to an older one. You can try things out: there is always a way back.',
    steps: [
      {
        id: 'remove', title: 'Remove something', why: 'Click “Card payments” in Rentals today, then press “Remove”, the last button in the panel on the right.',
        recap: 'Removed, together with its connections.',
        done: (n) => !n.b.nodes.some((x) => x.id === 'card'),
        at: (n) => [...(picked(n, 'card') ? [{ on: doing('remove'), say: 'Press “Remove”', side: 'left' as const }] : []), { on: node('card'), say: 'Click “Card payments”' }],
      },
      {
        id: 'undo', title: 'Undo it', why: 'Press the Undo arrow at the top, or Ctrl+Z.',
        recap: 'It is back, with its connections.',
        done: (n) => n.b.nodes.some((x) => x.id === 'card'), at: () => [{ on: doing('undo'), say: 'Press Undo', side: 'below' }],
      },
      {
        id: 'keep', title: 'Save a version', why: 'Before a big change, save a version. Press “Versions” at the top, type a name such as Before the summer, then press “Save version”.',
        recap: 'Saved. Versions with a name are kept for good. The app also keeps older states by itself.',
        done: (n) => n.d.versions.some((v) => v.kind === 'named' && v.label !== OLD),
        at: (n) => [...(n.typed ? [] : [{ on: '#version-name', say: 'Type a name, then press Enter', side: 'left' as const }]), { on: doing('keep'), say: 'Press “Save version”', side: 'left' }, { on: doing('versions'), say: 'Open “Versions”', side: 'below' }],
      },
      {
        id: 'look', look: true, title: 'Look at an old version', why: `In the list of versions, click “${OLD}”.`,
        recap: 'This is how the board was. You are only looking: nothing has changed yet.',
        done: (n) => !!n.d.looking, at: () => [{ on: `[data-version="${OLD}"]`, say: 'Click this version', side: 'left' }, { on: doing('versions'), say: 'Open “Versions”', side: 'below' }],
      },
      {
        id: 'restore', title: 'Go back to it', why: 'At the top of the board, press “Go back to this version”.',
        recap: 'You went back. The newer state is in the list too, as “Before going back”, so nothing is lost.',
        done: (n) => n.d.versions.some((v) => v.kind === 'safety'),
        at: () => [{ on: doing('go-back'), say: 'Press this to go back', side: 'below' }, { on: `[data-version="${OLD}"]`, say: 'Click this version', side: 'left' }, { on: doing('versions'), say: 'Open “Versions”', side: 'below' }],
      },
    ],
  },
  {
    id: 'boards', group: 'Look after your boards', title: 'A board for each project', what: 'Copy a project to its own board, and see which Claude folder works on it.',
    end: 'You gave a project its own board and saw where Claude’s folders are listed. In the real app, the buttons beside a board in that menu open it in another window, or side by side with this one.',
    steps: [
      {
        id: 'own', title: 'Copy a project to its own board', why: 'Click the name “Rentals next” on the board, then press “Copy to a board of its own” on the right.',
        recap: 'Copied. The project here stays as it was. In the real app the new board opens in its own window.',
        done: (n) => { const f = n.d.files.find((x) => x.name !== HOME); return !!f && { board: f.name } },
        at: (n) => [...(picked(n, 'next') ? [{ on: doing('own-board'), say: 'Press “Copy to a board of its own”', side: 'left' as const }] : []), { on: `${node('next')} .boxhead`, say: 'Click the project’s name', side: 'below' }],
      },
      {
        id: 'switch', needs: 'board', title: 'Open the new board', why: 'The menu at the top left has the name of the board you are on. Open it, and click “Rentals next”.',
        recap: 'You are on the new board, with only that project on it.',
        done: (n) => n.d.name === n.made.board,
        at: (n) => [{ on: `[data-board="${n.made.board}"]`, say: 'Click the new board', side: 'right' }, { on: doing('files'), say: 'Open this menu', side: 'below' }],
      },
      {
        id: 'folders', needs: 'board', look: true, title: 'See which Claude folder works on it', why: 'Open the same menu again, and read “Claude works on this board from”.',
        recap: 'No folder works on this board yet. To choose one, start Claude in a project folder and mention the board: it asks which board belongs there.',
        done: () => !!document.querySelector('details.menu[open] [data-tour="folders"]'),
        at: () => [{ on: doing('files'), say: 'Open this menu', side: 'below' }],
      },
    ],
  },
]
export const tourOf = (id: string) => tours.find((t) => t.id === id) ?? tours[0]

/** What each page is for, in one line. Shown once in a tour, before the first task there. */
export const pages: Record<string, { name: string; say: string }> = {
  flow: { name: 'Flow', say: 'Each project reads from left to right: what starts things comes first, what they end in comes last. The order comes from the connections.' },
  structure: { name: 'Flow, structure only', say: 'Only the resources a system runs on, and how they connect. Code inside one host is shown as that host.' },
  services: { name: 'Services', say: 'A list of everything that does work: what starts it, what it does and what it gives back.' },
  boxes: { name: 'Boxes', say: 'Shows where each part runs. Here you arrange things yourself.' },
  libraries: { name: 'Start from a library', say: 'Ready-made architectures of popular AI libraries. Choose one on the left, and see on the right what runs where.' },
  steps: { name: 'Steps inside a component', say: 'What this component does, step by step, in numbered stages.' },
  compare: { name: 'Options side by side', say: 'One column for each option: why yes, why not, what it costs, its risks, and what is still open. You can write in it.' },
  versions: { name: 'Versions', say: 'Older states of this board: the ones you named, and the ones the app kept by itself.' },
  boards: { name: 'Boards menu', say: 'All your boards, which Claude folders work on this one, and import, export and more.' },
}
export const WELCOME = { title: 'Welcome to practice', say: 'This is the real app with a made-up bike rental on it. Try anything: your own boards are not here. Each project reads from left to right, and the lines show what leads to what.' }
/** The main controls, shown once before the first tour. */
export const tips: { on: string[]; title: string; say: string }[] = [
  { on: ['[data-do="files"]'], title: 'Your boards', say: 'The name of the board you are on. Open it to switch, make, import or export boards.' },
  { on: ['[data-tour="components"]', '[data-tour="shelf"]'], title: 'Components', say: 'Everything you can add. Click one, or drag it onto a project. The first button at the top left shows or hides them.' },
  { on: ['[data-tour="views"]'], title: 'Three ways to look', say: 'Flow shows what comes before what. Services lists everything that does work. Boxes shows where each part runs.' },
  { on: ['[data-do="undo"]'], title: 'Undo', say: 'Takes back your last change. Ctrl+Z does the same.' },
  { on: ['header > [data-do="tours"]'], title: 'Guided tours', say: 'Press this at any time to do this tour again, or another one.' },
]
