// Ready-made architectures of popular AI libraries: which resource each piece runs in, and what is inside it.
// Written from each library's own documentation (`docs`), last checked in December 2026.
import { layout, type Band, type Link } from './layout'
import type { Stage, Step, StepKind } from './steps'
import { techOf } from './tech'

type Plan = { bands: Band[]; links: Link[]; patterns: Record<string, string>; /** Only what the documentation names */ builtWith: Record<string, string>; main: string[]; steps: Record<string, Stage[]> }
export type Library = { id: string; name: string; what: string; docs: string; color: string; plan: Plan }

const step = (id: string, kind: StepKind, name: string, detail?: string, more: Partial<Step> = {}): Step => ({ id, kind, name, detail, ...more })
const use = (id: string, label?: string) => ({ id, label })
const to = (id: string, label?: string) => ({ to: id, label })

export const libraries: Library[] = [
  {
    id: 'langchain', name: 'LangChain', color: '#0b7a53', docs: 'https://docs.langchain.com/oss/python/langchain/agents',
    what: 'One agent with tools and search in your documents, inside your own app',
    plan: {
      bands: [
        { id: 'people', kind: 'zone', label: 'People', rows: [[['user', 'person', 'User', 'Asks a question'], ['page', 'webapp', 'Chat page', 'Your own front end']]] },
        { id: 'app', kind: 'host', label: 'Agent app', rows: [
          [['agent', 'agent', 'Agent', 'create_agent', undefined, 'create_agent returns a compiled LangGraph graph, so it runs inside your own process.'], ['prompt', 'prompt', 'System prompt', 'What it should do'], ['middleware', 'rule', 'Middleware', 'Limits, approval, retries', undefined, 'Hooks before and after each model and tool call. Built in: summarizing, human approval, limits, retries, fallbacks and hiding personal data.']],
          [['tools', 'tool', 'Your tools', 'Python functions', undefined, 'Functions marked with @tool.'], ['search', 'tool', 'Search documents', 'Retriever as a tool'], ['retriever', 'function', 'Retriever', 'Finds matching chunks']],
        ] },
        { id: 'job', kind: 'host', label: 'Document loading job', rows: [[['ingest', 'timer', 'Load documents', 'Loaders, splitter, embeddings', undefined, 'Runs apart from the agent, whenever the documents change.']]] },
        { id: 'data', kind: 'cloud', label: 'Storage', rows: [[['docs', 'blob', 'Source documents', 'Files, wiki, drive'], ['vectors', 'vector', 'Vector store', 'Chunks, by meaning'], ['memory', 'db', 'Checkpointer', 'Conversation memory', undefined, 'Keeps each conversation under its thread_id. In memory while developing, a database in production.']]] },
        { id: 'out', kind: 'zone', label: 'Outside services', rows: [
          [['model', 'model', 'Chat model', 'Any provider'], ['embed', 'model', 'Embedding model', 'Turns text into numbers'], ['systems', 'external', 'Your systems', 'What the tools call']],
          [['trace', 'monitor', 'LangSmith', 'Traces, optional'], null, null],
        ] },
      ],
      links: [['user', 'page', 'asks'], ['page', 'agent', 'sends'], ['agent', 'prompt', 'follows'], ['agent', 'middleware', 'goes through'], ['agent', 'model', 'thinks with'], ['agent', 'tools', 'calls'], ['agent', 'search', 'calls'], ['search', 'retriever'], ['retriever', 'embed', 'embeds question'], ['retriever', 'vectors', 'searches'], ['tools', 'systems'], ['agent', 'memory', 'saves state'], ['agent', 'trace', 'traces', 'dashed'], ['ingest', 'docs', 'reads'], ['ingest', 'embed', 'embeds chunks'], ['ingest', 'vectors', 'writes']],
      builtWith: { agent: 'Python, LangChain', tools: 'Python', retriever: 'LangChain' },
      patterns: { agent: 'orchestrator', middleware: 'policy', search: 'adapter', ingest: 'pipeline' }, main: ['agent'],
      steps: {
        agent: [
          { name: 'Start', steps: [step('in', 'trigger', 'A message comes in', 'With a thread_id'), step('load', 'data', 'Load the conversation', undefined, { uses: [use('memory', 'reads')] })] },
          { name: 'Think and act', loop: 'until it calls no more tools', steps: [step('before', 'action', 'Middleware before', 'Summarize, check limits', { uses: [use('middleware')] }), step('think', 'ai', 'Call the model', undefined, { uses: [use('model', 'thinks with'), use('prompt', 'follows')] }), step('more', 'decision', 'Any tool calls?', undefined, { next: [to('run', 'yes'), to('answer', 'no')] }), step('run', 'action', 'Run the tools', 'Some can wait for approval', { uses: [use('tools', 'calls'), use('search', 'calls')], next: [to('before')] })] },
          { name: 'Finish', steps: [step('answer', 'end', 'Answer', 'Text or a fixed format')] },
        ],
        ingest: [{ name: 'Load the documents', steps: [step('read', 'data', 'Document loaders', 'Read files and sites', { uses: [use('docs', 'reads')] }), step('split', 'action', 'Text splitter', 'Cuts into chunks'), step('vec', 'ai', 'Embeddings', undefined, { uses: [use('embed', 'embeds')] }), step('store', 'end', 'Store the chunks', undefined, { uses: [use('vectors', 'writes')] })] }],
      },
    },
  },
  {
    id: 'langgraph', name: 'LangGraph', color: '#2456d6', docs: 'https://docs.langchain.com/langsmith/agent-server',
    what: 'A graph of steps on the Agent Server, with memory, a queue and human review',
    plan: {
      bands: [
        { id: 'people', kind: 'zone', label: 'People', rows: [[['user', 'person', 'User', 'Asks and approves'], ['page', 'webapp', 'Your app', 'Starts runs, shows the stream']]] },
        { id: 'api', kind: 'host', label: 'API server', rows: [[['server', 'api', 'Agent Server API', 'Assistants, threads, runs', undefined, 'Takes requests and streams results. It does not run your graph when the queue runs apart, as drawn here. On a single host, one container does both.']]] },
        { id: 'worker', kind: 'host', label: 'Queue worker', rows: [
          [['queue', 'function', 'Queue loop', 'Picks up waiting runs'], ['graph', 'workflow', 'Your graph', 'StateGraph, compiled', undefined, 'Listed in langgraph.json. The API server and the worker are built from the same image, with your code in it.'], ['state', 'function', 'State', 'What the steps share', undefined, 'A typed schema. Every node reads it and returns changes to it.']],
          [['nodes', 'function', 'Nodes', 'Do the work'], ['prompt', 'prompt', 'Prompts', 'One per model step'], ['tools', 'tool', 'Tools', 'What the graph can do']],
        ] },
        { id: 'pg', kind: 'cloud', label: 'PostgreSQL', rows: [[['runs', 'table', 'Threads and runs', 'Also assistants, cron jobs'], ['checks', 'table', 'Checkpoints', 'Short-term memory', undefined, 'The state after each step. A stopped run goes on from here.'], ['store', 'table', 'Store', 'Long-term memory', undefined, 'Facts and preferences, kept across conversations.']]] },
        { id: 'redis', kind: 'cloud', label: 'Redis', rows: [[['wake', 'cache', 'Signals and stream', 'Nothing is kept here']]] },
        { id: 'out', kind: 'zone', label: 'Outside services', rows: [[['model', 'model', 'Chat model', 'Any provider'], ['systems', 'external', 'Your systems', 'What the tools call'], ['trace', 'monitor', 'LangSmith', 'Traces and deployment']]] },
      ],
      links: [['user', 'page', 'asks'], ['page', 'server', 'starts a run'], ['server', 'runs', 'creates the run'], ['server', 'wake', 'signals'], ['wake', 'queue', 'wakes'], ['queue', 'runs', 'claims next run'], ['queue', 'graph', 'runs'], ['graph', 'state', 'reads and updates'], ['graph', 'nodes', 'runs'], ['nodes', 'prompt', 'follows'], ['nodes', 'model', 'thinks with'], ['nodes', 'tools', 'calls'], ['tools', 'systems'], ['graph', 'checks', 'saves each step'], ['nodes', 'store', 'remembers'], ['graph', 'trace', 'traces', 'dashed']],
      builtWith: { graph: 'Python, LangGraph', nodes: 'Python', runs: 'PostgreSQL', checks: 'PostgreSQL', store: 'PostgreSQL', wake: 'Redis' },
      patterns: { server: 'facade', queue: 'worker', graph: 'state', wake: 'pubsub' }, main: ['graph'],
      steps: {
        graph: [
          { name: 'Start', steps: [step('start', 'trigger', 'START', 'The input goes into the state', { uses: [use('state', 'fills')] }), step('sort', 'ai', 'Understand the request', 'A node', { uses: [use('model', 'thinks with')] })] },
          { name: 'Think and act', loop: 'until no more tool calls', steps: [step('think', 'ai', 'Call the model', 'A node', { uses: [use('model', 'thinks with'), use('prompt', 'follows')] }), step('route', 'decision', 'Conditional edge', 'What comes next?', { next: [to('review', 'risky tool'), to('act', 'safe tool'), to('end', 'done')] }), step('review', 'message', 'Human review', 'interrupt() waits for a person', { next: [to('act', 'approved')] }), step('act', 'action', 'Run the tools', 'A node', { uses: [use('tools', 'calls'), use('checks', 'saves')], next: [to('think')] })] },
          { name: 'Finish', steps: [step('end', 'end', 'END', 'The final state')] },
        ],
      },
    },
  },
  {
    id: 'llamaindex', name: 'LlamaIndex', color: '#7a35c9', docs: 'https://developers.llamaindex.ai/python/framework/understanding/rag/',
    what: 'Answers from your own documents, with an agent and an event-driven workflow',
    plan: {
      bands: [
        { id: 'people', kind: 'zone', label: 'People', rows: [[['user', 'person', 'User', 'Asks a question'], ['page', 'webapp', 'Your app', 'Calls the server']]] },
        { id: 'app', kind: 'host', label: 'Workflow server', rows: [
          [['server', 'api', 'WorkflowServer', 'Workflows over HTTP', undefined, 'From the package llama-agents-server. Port 8080 unless you change it, with a debugging page built in.'], ['flow', 'workflow', 'Your workflow', 'Steps that pass events', undefined, 'A step receives an event, does its work and returns the next event.'], ['agent', 'agent', 'FunctionAgent', 'Picks tools']],
          [['tool', 'tool', 'Query engine tool', 'Search as a tool'], ['tools', 'tool', 'Your tools', 'Python functions'], ['retriever', 'function', 'Retriever', 'Finds matching nodes']],
          [['post', 'function', 'Node postprocessor', 'Filters and ranks again'], ['synth', 'function', 'Response synthesizer', 'Writes from what was found'], null],
        ] },
        { id: 'job', kind: 'host', label: 'Indexing job', rows: [[['ingest', 'timer', 'IngestionPipeline', 'Read, split, embed, store', undefined, 'Runs apart from the server, whenever the documents change.']]] },
        { id: 'data', kind: 'cloud', label: 'Storage', rows: [[['docs', 'blob', 'Source documents', 'PDF, sites, databases'], ['vectors', 'vector', 'Vector store', 'Nodes, by meaning'], null]] },
        { id: 'out', kind: 'zone', label: 'Outside services', rows: [
          [['model', 'model', 'LLM', 'Any provider'], ['embed', 'model', 'Embedding model', 'Same one for both sides', undefined, 'Questions and documents must use the same model, or nothing matches.'], ['parse', 'external', 'LlamaParse', 'Reads hard PDFs, optional']],
          [['systems', 'external', 'Your systems', 'What the tools call'], null, null],
        ] },
      ],
      links: [['user', 'page', 'asks'], ['page', 'server', 'runs a workflow'], ['server', 'flow', 'starts'], ['flow', 'agent', 'asks'], ['agent', 'model', 'thinks with'], ['agent', 'tool', 'calls'], ['agent', 'tools', 'calls'], ['tools', 'systems'], ['tool', 'retriever', 'first'], ['retriever', 'embed', 'embeds question'], ['retriever', 'vectors', 'searches'], ['retriever', 'post', 'nodes'], ['post', 'synth', 'best nodes'], ['synth', 'model', 'writes with'], ['ingest', 'docs', 'reads'], ['ingest', 'parse', 'parses', 'dashed'], ['ingest', 'embed', 'embeds nodes'], ['ingest', 'vectors', 'writes']],
      builtWith: { flow: 'Python, LlamaIndex', agent: 'Python, LlamaIndex', tools: 'Python', retriever: 'LlamaIndex', ingest: 'Python, LlamaIndex' },
      patterns: { server: 'facade', flow: 'orchestrator', tool: 'facade', ingest: 'pipeline' }, main: ['flow', 'agent'],
      steps: {
        flow: [
          { name: 'Start', steps: [step('start', 'trigger', 'StartEvent', 'The question'), step('prep', 'action', 'Prepare', 'A step: checks the question')] },
          { name: 'Answer', loop: 'until the answer is good enough', steps: [step('ask', 'ai', 'Ask the agent', 'A step', { uses: [use('agent', 'asks')] }), step('good', 'decision', 'Good enough?', 'Returns one event or another', { next: [to('stop', 'yes'), to('ask', 'try again')] })] },
          { name: 'Finish', steps: [step('stop', 'end', 'StopEvent', 'The answer')] },
        ],
        tool: [{ name: 'Answer from the documents', steps: [step('q', 'trigger', 'The agent asks'), step('find', 'data', 'Retrieve', undefined, { uses: [use('retriever')] }), step('rank', 'action', 'Filter and rank', undefined, { uses: [use('post')] }), step('write', 'end', 'Write the answer', undefined, { uses: [use('synth')] })] }],
        ingest: [{ name: 'Index the documents', steps: [step('read', 'data', 'Reader', 'Makes Documents', { uses: [use('docs', 'reads'), use('parse', 'parses')] }), step('split', 'action', 'Node parser', 'Splits into Nodes'), step('vec', 'ai', 'Embed', undefined, { uses: [use('embed', 'embeds')] }), step('store', 'end', 'Store the nodes', undefined, { uses: [use('vectors', 'writes')] })] }],
      },
    },
  },
  {
    id: 'crewai', name: 'CrewAI', color: '#d2460c', docs: 'https://docs.crewai.com/en/concepts/flows',
    what: 'A flow that hands work to a crew of agents, each with a role and tasks',
    plan: {
      bands: [
        { id: 'people', kind: 'zone', label: 'People', rows: [[['user', 'person', 'User', 'Gives the assignment'], ['page', 'webapp', 'Your app', 'Calls kickoff']]] },
        { id: 'app', kind: 'host', label: 'Crew app', rows: [
          [['flow', 'workflow', 'Flow', '@start, @listen, @router', undefined, 'Decides what runs when, and keeps the state between steps.'], ['crew', 'function', 'Crew', 'Sequential or hierarchical', undefined, 'Sequential runs the tasks in order. Hierarchical adds a manager that hands them out.'], ['tasks', 'function', 'Tasks', 'What to do, what to expect']],
          [['research', 'agent', 'Researcher', 'Role, goal, backstory'], ['writer', 'agent', 'Writer', 'Role, goal, backstory'], ['tools', 'tool', 'Tools', 'Search, files, your own']],
        ] },
        { id: 'disk', kind: 'cloud', label: 'Storage', rows: [[['memory', 'vector', 'Memory', 'Shared by the crew', undefined, 'LanceDB in a local folder by default (CREWAI_STORAGE_DIR). Give it a lasting disk when the app runs in a container.'], ['know', 'vector', 'Knowledge', 'Your documents', undefined, 'Qdrant on the local disk by default.'], ['state', 'db', 'Flow state', '@persist, SQLite by default']]] },
        { id: 'out', kind: 'zone', label: 'Outside services', rows: [[['model', 'model', 'LLM', 'Each agent can have its own'], ['embed', 'model', 'Embedding model', 'For memory and knowledge'], ['systems', 'external', 'Web and your systems', 'What the tools call']]] },
      ],
      links: [['user', 'page', 'asks'], ['page', 'flow', 'kickoff'], ['flow', 'crew', 'starts'], ['flow', 'state', 'saves'], ['crew', 'tasks', 'runs in order'], ['tasks', 'research', 'first'], ['tasks', 'writer', 'then'], ['research', 'tools', 'uses'], ['research', 'model', 'thinks with'], ['writer', 'model', 'thinks with'], ['tools', 'systems'], ['crew', 'memory', 'remembers'], ['crew', 'know', 'looks up'], ['memory', 'embed', 'embeds'], ['know', 'embed', 'embeds']],
      builtWith: { flow: 'Python, CrewAI', crew: 'Python, CrewAI', memory: 'LanceDB', know: 'Qdrant', state: 'SQLite' },
      patterns: { flow: 'orchestrator', crew: 'facade' }, main: ['flow', 'crew'],
      steps: {
        flow: [
          { name: 'Start', steps: [step('start', 'trigger', '@start', 'Takes the input'), step('keep', 'data', 'Save the state', undefined, { uses: [use('state', 'saves')] })] },
          { name: 'Do the work', loop: 'until it is approved', steps: [step('run', 'ai', '@listen: run the crew', undefined, { uses: [use('crew', 'kickoff')] }), step('route', 'decision', '@router', 'Is the result good?', { next: [to('done', 'approved'), to('run', 'again')] })] },
          { name: 'Finish', steps: [step('done', 'end', '@listen: finish', 'Returns the result')] },
        ],
        crew: [{ name: 'Sequential process', steps: [step('kick', 'trigger', 'kickoff'), step('one', 'ai', 'Research task', undefined, { uses: [use('research', 'does it'), use('know', 'looks up')] }), step('two', 'ai', 'Writing task', 'Gets the first result', { uses: [use('writer', 'does it')] }), step('mem', 'data', 'Remember', undefined, { uses: [use('memory', 'saves')] }), step('out', 'end', 'CrewOutput')] }],
      },
    },
  },
  {
    id: 'openai-agents', name: 'OpenAI Agents SDK', color: '#0a7286', docs: 'https://openai.github.io/openai-agents-python/',
    what: 'A first agent that hands over to specialists, with guardrails',
    plan: {
      bands: [
        { id: 'people', kind: 'zone', label: 'People', rows: [[['user', 'person', 'User', 'Asks a question'], ['page', 'webapp', 'Chat page', 'Your own front end']]] },
        { id: 'app', kind: 'host', label: 'Agent app', rows: [
          [['runner', 'function', 'Runner', 'Runs the agent loop'], ['guard', 'rule', 'Guardrails', 'Check input and output', undefined, 'Input checks run for the first agent, output checks for the one that answers. Use tool guardrails to check every tool call.'], ['triage', 'agent', 'Triage agent', 'Decides who should answer']],
          [['billing', 'agent', 'Specialist A', 'Takes over by handoff'], ['support', 'agent', 'Specialist B', 'Takes over by handoff'], ['tools', 'tool', 'Function tools', 'Python functions']],
        ] },
        { id: 'mcpbox', kind: 'host', label: 'MCP server', rows: [[['mcp', 'mcp', 'MCP server', 'Tools from elsewhere, optional']]] },
        { id: 'data', kind: 'cloud', label: 'Storage', rows: [[['session', 'db', 'Session', 'Conversation history', undefined, 'SQLiteSession for simple apps. Use a shared database when more than one copy of the app runs.']]] },
        { id: 'out', kind: 'zone', label: 'Outside services', rows: [[['model', 'model', 'OpenAI model', 'Responses API by default'], ['trace', 'monitor', 'Traces dashboard', 'On by default', undefined, 'Set OPENAI_AGENTS_DISABLE_TRACING=1 to turn it off.'], ['systems', 'external', 'Your systems', 'What the tools call']]] },
      ],
      links: [['user', 'page', 'asks'], ['page', 'runner', 'Runner.run'], ['runner', 'guard', 'checks with'], ['runner', 'session', 'loads and saves'], ['runner', 'triage', 'starts'], ['triage', 'billing', 'hands over'], ['triage', 'support', 'hands over'], ['triage', 'model', 'thinks with'], ['billing', 'model', 'thinks with'], ['support', 'model', 'thinks with'], ['billing', 'tools', 'calls'], ['support', 'mcp', 'calls'], ['tools', 'systems'], ['mcp', 'systems'], ['runner', 'trace', 'traces', 'dashed']],
      builtWith: { runner: 'Python, OpenAI Agents SDK', triage: 'OpenAI Agents SDK', tools: 'Python', session: 'SQLite' },
      patterns: { runner: 'orchestrator', guard: 'policy', triage: 'strategy', mcp: 'adapter' }, main: ['runner', 'triage'],
      steps: {
        runner: [
          { name: 'Start', steps: [step('in', 'trigger', 'Runner.run', 'First agent and input'), step('hist', 'data', 'Load the history', undefined, { uses: [use('session', 'reads')] }), step('gin', 'action', 'Input guardrails', 'Can stop the run', { uses: [use('guard')] })] },
          { name: 'Agent loop', loop: 'until there is a final answer', steps: [step('think', 'ai', 'Call the model', 'For the current agent', { uses: [use('triage', 'first agent'), use('model', 'thinks with')] }), step('what', 'decision', 'What did it return?', undefined, { next: [to('call', 'tool call'), to('hand', 'handoff'), to('gout', 'final answer')] }), step('call', 'action', 'Run the tools', undefined, { uses: [use('tools', 'calls'), use('mcp', 'calls')], next: [to('think')] }), step('hand', 'action', 'Switch agent', undefined, { uses: [use('billing'), use('support')], next: [to('think')] })] },
          { name: 'Finish', steps: [step('gout', 'action', 'Output guardrails', undefined, { uses: [use('guard')] }), step('save', 'data', 'Save the history', undefined, { uses: [use('session', 'writes')] }), step('out', 'end', 'final_output')] },
        ],
      },
    },
  },
  {
    id: 'claude-agent', name: 'Claude Agent SDK', color: '#b3174d', docs: 'https://code.claude.com/docs/en/agent-sdk/hosting',
    what: 'An agent with its own shell and files, one process for each session',
    plan: {
      bands: [
        { id: 'people', kind: 'zone', label: 'People', rows: [[['user', 'person', 'User', 'Gives a task'], ['page', 'webapp', 'Your front end', 'Sends tasks, shows progress']]] },
        { id: 'app', kind: 'host', label: 'Agent container', rows: [
          [['server', 'function', 'Your app', 'Calls query()', undefined, 'Starts one claude process for each session and talks to it over stdio.'], ['agent', 'agent', 'Claude process', 'Runs the agent loop', undefined, 'A long-lived process with its own shell and working folder. Size the container for the number of sessions at once.'], ['perm', 'rule', 'Permissions and hooks', 'Allow, ask or block']],
          [['built', 'tool', 'Built-in tools', 'Read, edit, search, run'], ['sub', 'agent', 'Subagents', 'Own context, own task'], ['work', 'blob', 'Working folder', 'Lost when it restarts', undefined, 'Also holds CLAUDE.md and the session transcripts on local disk. None of it survives a restart by itself.']],
        ] },
        { id: 'mcpbox', kind: 'host', label: 'MCP server', rows: [[['mcp', 'mcp', 'Your MCP server', 'Your own tools and data']]] },
        { id: 'data', kind: 'cloud', label: 'Storage', rows: [[['store', 'db', 'SessionStore', 'Transcripts that last', undefined, 'An adapter you connect to an object store, key-value store or database. It keeps transcripts only, not the working folder.'], ['keys', 'vault', 'Secret manager', 'The API key']]] },
        { id: 'out', kind: 'zone', label: 'Outside services', rows: [[['model', 'model', 'Claude', 'API, Bedrock or Google Cloud'], ['trace', 'monitor', 'OpenTelemetry', 'Traces, costs, logs'], ['systems', 'external', 'Your systems', 'What the tools call']]] },
      ],
      links: [['user', 'page', 'asks'], ['page', 'server', 'sends the task'], ['server', 'agent', 'starts'], ['server', 'keys', 'gets the key'], ['agent', 'perm', 'asks first'], ['agent', 'model', 'thinks with'], ['agent', 'built', 'uses'], ['agent', 'sub', 'hands work to'], ['agent', 'mcp', 'calls'], ['sub', 'model', 'thinks with'], ['built', 'work', 'reads and writes'], ['mcp', 'systems'], ['agent', 'store', 'mirrors transcript'], ['agent', 'trace', 'traces', 'dashed']],
      builtWith: { server: 'Claude Agent SDK', agent: 'Claude Agent SDK' },
      patterns: { server: 'facade', agent: 'orchestrator', perm: 'policy', mcp: 'adapter' }, main: ['agent'],
      steps: {
        agent: [
          { name: 'Start', steps: [step('in', 'trigger', 'query()', 'A new or resumed session'), step('load', 'data', 'Load the session', 'And CLAUDE.md', { uses: [use('store', 'restores'), use('work', 'reads')] })] },
          { name: 'Agent loop', loop: 'until it calls no more tools', steps: [step('think', 'ai', 'Claude decides', undefined, { uses: [use('model', 'thinks with')] }), step('more', 'decision', 'Any tool calls?', undefined, { next: [to('ok', 'yes'), to('out', 'no')] }), step('ok', 'action', 'Check permission', 'Hooks can change or block it', { uses: [use('perm')] }), step('run', 'action', 'Run the tool', undefined, { uses: [use('built', 'uses'), use('sub', 'hands work to'), use('mcp', 'calls')], next: [to('think')] })] },
          { name: 'Finish', steps: [step('out', 'end', 'Result message', 'Answer, cost and session id')] },
        ],
      },
    },
  },
  {
    id: 'microsoft-agent-framework', name: 'Microsoft Agent Framework', color: '#7c5a00', docs: 'https://learn.microsoft.com/en-us/agent-framework/overview/',
    what: 'Agents in a workflow of executors, for Python and .NET, with checkpoints',
    plan: {
      bands: [
        { id: 'people', kind: 'zone', label: 'People', rows: [[['user', 'person', 'User', 'Asks and approves'], ['page', 'webapp', 'Your app', 'Web page, Teams or other']]] },
        { id: 'app', kind: 'host', label: 'Agent host', rows: [
          [['server', 'api', 'Agent endpoint', 'Responses API, for example', undefined, 'Host it yourself, or let Microsoft run it as a Foundry Hosted Agent. Foundry then looks after the containers, scaling, sessions and an Entra identity for each agent.'], ['flow', 'workflow', 'Workflow', 'Executors and edges', undefined, 'Use a workflow when the steps are known, and an agent alone when the task is open. Ready-made patterns: sequential, concurrent, handoff, group chat and Magentic.'], ['code', 'function', 'Code executors', 'Your own logic']],
          [['agent', 'agent', 'Agent', 'Also works as an executor'], ['middleware', 'rule', 'Middleware', 'Around runs, tools, model', undefined, 'Three kinds: around the whole agent run, around each function call, and around each model call.'], ['context', 'function', 'Context providers', 'History and memory', undefined, 'Add the chat history and other context before the model is called.']],
          [['tools', 'tool', 'Function tools', 'Python or .NET functions'], null, null],
        ] },
        { id: 'mcpbox', kind: 'host', label: 'MCP server', rows: [[['mcp', 'mcp', 'MCP server', 'Tools from elsewhere, optional']]] },
        { id: 'data', kind: 'cloud', label: 'Storage', rows: [[['session', 'db', 'Sessions and history', 'AgentSession, saved', undefined, 'In memory unless you connect a store or the model service keeps the history. Check who owns a session before you accept its id from a client.'], ['checks', 'db', 'Checkpoints', 'Workflow progress', undefined, 'Saved after each round of executors (a superstep). In Python: in memory, in files or in Azure Cosmos DB.']]] },
        { id: 'out', kind: 'zone', label: 'Outside services', rows: [
          [['model', 'model', 'Chat model', 'Foundry, OpenAI, Anthropic'], ['identity', 'identity', 'Microsoft Entra ID', 'Signs in to Azure services', undefined, 'In production, use a specific credential such as a managed identity instead of DefaultAzureCredential.'], ['systems', 'external', 'Your systems', 'What the tools call']],
          [['trace', 'monitor', 'OpenTelemetry', 'Azure Monitor, for example'], null, null],
        ] },
      ],
      links: [['user', 'page', 'asks'], ['page', 'server', 'sends'], ['server', 'flow', 'runs'], ['server', 'session', 'keeps the session'], ['server', 'identity', 'signs in', 'dashed'], ['flow', 'code', 'runs'], ['flow', 'agent', 'runs'], ['flow', 'checks', 'saves each round'], ['agent', 'middleware', 'goes through'], ['agent', 'context', 'gets context'], ['context', 'session', 'reads and writes'], ['agent', 'model', 'thinks with'], ['agent', 'tools', 'calls'], ['agent', 'mcp', 'calls'], ['tools', 'systems'], ['mcp', 'systems'], ['flow', 'trace', 'traces', 'dashed']],
      builtWith: { flow: 'Microsoft Agent Framework', agent: 'Microsoft Agent Framework' },
      patterns: { server: 'facade', flow: 'orchestrator', middleware: 'policy', mcp: 'adapter' }, main: ['flow', 'agent'],
      steps: {
        flow: [
          { name: 'Start', steps: [step('in', 'trigger', 'Start executor', 'Receives the message'), step('prep', 'action', 'Prepare', 'A code executor', { uses: [use('code', 'runs')] })] },
          { name: 'Do the work', loop: 'until it is approved', steps: [step('ask', 'ai', 'Agent executor', undefined, { uses: [use('agent', 'runs')] }), step('save', 'data', 'End of the round', 'A checkpoint is saved', { uses: [use('checks', 'saves')] }), step('route', 'decision', 'Conditional edge', 'Does a person need to look?', { next: [to('person', 'yes'), to('out', 'no')] }), step('person', 'message', 'Ask a person', 'The workflow waits for the reply', { next: [to('out', 'approved'), to('ask', 'change it')] })] },
          { name: 'Finish', steps: [step('out', 'end', 'Workflow output')] },
        ],
        agent: [
          { name: 'Start', steps: [step('run', 'trigger', 'run()', 'With an AgentSession'), step('mw', 'action', 'Agent middleware', undefined, { uses: [use('middleware')] }), step('ctx', 'data', 'Add the context', 'History and memory', { uses: [use('context', 'gets')] })] },
          { name: 'Think and act', loop: 'until no more tool calls', steps: [step('think', 'ai', 'Call the model', undefined, { uses: [use('model', 'thinks with')] }), step('more', 'decision', 'Any tool calls?', undefined, { next: [to('call', 'yes'), to('answer', 'no')] }), step('call', 'action', 'Run the tools', undefined, { uses: [use('tools', 'calls'), use('mcp', 'calls')], next: [to('think')] })] },
          { name: 'Finish', steps: [step('answer', 'end', 'Answer', 'And save the history', { uses: [use('context', 'saves')] })] },
        ],
      },
    },
  },
]

/** The library as a board with one project on it. */
export function libraryBoard(l: Library, label = l.name) {
  const p = l.plan, b = layout([{ id: l.id, label, color: l.color, bands: p.bands, links: p.links }], 3)
  return { ...b, nodes: b.nodes.map((n) => ({ ...n, data: { ...n.data, pattern: p.patterns[n.id], tech: techOf(p.builtWith[n.id]), stages: p.steps[n.id], ...(p.main.includes(n.id) && { level: 'main' as const }), ...(n.type === 'project' && { notes: `${l.what}.\nDocumentation: ${l.docs}` }) } })) }
}
