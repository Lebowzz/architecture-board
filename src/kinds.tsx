import type { ReactNode } from 'react'

/** Every shape is drawn in a 168 x 92 box. f = fill, l = line, t = darker tint (set by the category in CSS). */
export const W = 168
export const H = 92

export type Category = 'people' | 'ai' | 'compute' | 'data' | 'messaging' | 'connect' | 'security' | 'operate' | 'notes'
export type Kind = {
  id: string
  name: string
  cat: Category
  hint: string
  /** Where the text goes: top, right, bottom, left */
  pad: [number, number, number, number]
  align?: 'left'
  draw: ReactNode
}

const f = { fill: 'var(--f)', stroke: 'var(--l)', strokeWidth: 2, strokeLinejoin: 'round' as const }
const t = { fill: 'var(--t)', stroke: 'var(--l)', strokeWidth: 2, strokeLinejoin: 'round' as const }
const line = { fill: 'none', stroke: 'var(--l)', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }
const solid = { fill: 'var(--l)' }
const white = { fill: '#fff', stroke: 'var(--l)', strokeWidth: 2, strokeLinejoin: 'round' as const }

export const categories: { id: Category; name: string }[] = [
  { id: 'people', name: 'People' },
  { id: 'ai', name: 'AI' },
  { id: 'compute', name: 'Apps and code' },
  { id: 'data', name: 'Data' },
  { id: 'messaging', name: 'Messages' },
  { id: 'connect', name: 'Connections' },
  { id: 'security', name: 'Security' },
  { id: 'operate', name: 'Operations' },
  { id: 'notes', name: 'Notes' },
]

export const kinds: Kind[] = [
  {
    id: 'person', name: 'Person', cat: 'people', hint: 'A user or role', pad: [14, 14, 14, 67], align: 'left',
    draw: <><rect x="2" y="12" width="164" height="68" rx="34" {...f} /><circle cx="35" cy="46" r="26" {...white} /><circle cx="35" cy="39" r="8" {...solid} /><path d="M20 62c2-10 8-13 15-13s13 3 15 13a26 26 0 0 1-30 0z" {...solid} /></>,
  },
  {
    id: 'team', name: 'Team', cat: 'people', hint: 'A group of people', pad: [14, 10, 14, 68], align: 'left',
    draw: <><rect x="2" y="12" width="164" height="68" rx="16" {...f} /><g {...solid}><circle cx="24" cy="38" r="7" /><circle cx="48" cy="38" r="7" /><path d="M11 62c1-10 6-14 13-14s12 4 13 14zM35 62c1-10 6-14 13-14s12 4 13 14z" /></g><circle cx="36" cy="44" r="8" {...white} /><path d="M21 69c1-11 7-15 15-15s14 4 15 15z" {...white} /></>,
  },
  {
    id: 'agent', name: 'AI agent', cat: 'ai', hint: 'Talks to people, picks tools', pad: [8, 12, 20, 50], align: 'left',
    draw: <><path d="M16 2h136a14 14 0 0 1 14 14v44a14 14 0 0 1-14 14H56L36 90V74H16A14 14 0 0 1 2 60V16A14 14 0 0 1 16 2z" {...f} /><rect x="13" y="24" width="30" height="25" rx="8" {...white} /><path d="M28 24v-8" {...line} /><circle cx="28" cy="14" r="3" {...solid} /><circle cx="22" cy="36" r="3" {...solid} /><circle cx="34" cy="36" r="3" {...solid} /></>,
  },
  {
    id: 'model', name: 'AI model', cat: 'ai', hint: 'An LLM, OCR or other model', pad: [8, 22, 8, 62], align: 'left',
    draw: <><path d="M26 2h116l24 44-24 44H26L2 46z" {...f} /><path d="M24 34l16-12M24 34l16 12M24 34l16 24M24 58l16-36M24 58L40 46M24 58l16 12M40 22l14 24M40 46h14M40 70l14-24" {...line} strokeWidth={1.4} /><g {...white}><circle cx="24" cy="34" r="5" /><circle cx="24" cy="58" r="5" /><circle cx="40" cy="22" r="5" /><circle cx="40" cy="46" r="5" /><circle cx="40" cy="70" r="5" /></g><circle cx="54" cy="46" r="5" {...solid} /></>,
  },
  {
    id: 'prompt', name: 'Prompt', cat: 'ai', hint: 'Instructions given to a model', pad: [22, 14, 8, 14],
    draw: <><path d="M12 2h122l32 26v52a10 10 0 0 1-10 10H12A10 10 0 0 1 2 80V12A10 10 0 0 1 12 2z" {...f} /><path d="M134 2v26h32z" {...t} /><path d="M14 13l6 5-6 5M26 23h14" {...line} /></>,
  },
  {
    id: 'vector', name: 'Vector index', cat: 'ai', hint: 'Search by meaning', pad: [8, 10, 8, 60], align: 'left',
    draw: <><rect x="2" y="4" width="164" height="84" rx="12" {...f} /><path d="M14 76V18M14 76h42M14 76l34-40" {...line} /><g {...solid}><circle cx="26" cy="32" r="3.5" /><circle cx="36" cy="26" r="3.5" /><circle cx="48" cy="36" r="4.5" /><circle cx="28" cy="56" r="3.5" /><circle cx="44" cy="62" r="3.5" /></g></>,
  },
  {
    id: 'container', name: 'Container', cat: 'compute', hint: 'A running container', pad: [22, 26, 20, 26],
    draw: <><rect x="2" y="10" width="164" height="72" rx="3" {...f} /><rect x="2" y="10" width="164" height="10" {...t} /><rect x="2" y="74" width="164" height="8" {...t} /><path d="M12 24v46M20 24v46M148 24v46M156 24v46" {...line} /><path d="M8 82v8h16v-8M144 82v8h16v-8M70 10l14-8 14 8" {...line} /></>,
  },
  {
    id: 'server', name: 'Server', cat: 'compute', hint: 'A service that is always on', pad: [28, 10, 4, 10],
    draw: <><rect x="2" y="2" width="164" height="88" rx="6" {...f} /><path d="M2 26h164" {...line} /><rect x="2" y="2" width="164" height="24" rx="6" {...t} /><circle cx="15" cy="14" r="3.5" {...solid} /><circle cx="27" cy="14" r="3.5" fill="#fff" /><path d="M104 14h50M104 9h50M104 19h50" {...line} strokeWidth={1.5} /></>,
  },
  {
    id: 'webapp', name: 'Web app', cat: 'compute', hint: 'A page people open', pad: [24, 10, 6, 10],
    draw: <><rect x="2" y="2" width="164" height="88" rx="9" {...white} /><path d="M11 2h146a9 9 0 0 1 9 9v11H2V11a9 9 0 0 1 9-9z" {...f} /><g {...solid}><circle cx="13" cy="12" r="3" /><circle cx="23" cy="12" r="3" /><circle cx="33" cy="12" r="3" /></g><rect x="46" y="7" width="108" height="10" rx="5" fill="#fff" stroke="var(--l)" strokeWidth="1.4" /></>,
  },
  {
    id: 'function', name: 'Code module', cat: 'compute', hint: 'A function or class', pad: [10, 10, 10, 50], align: 'left',
    draw: <><rect x="2" y="8" width="164" height="76" rx="8" {...f} /><path d="M10 8h32v76H10a8 8 0 0 1-8-8V16a8 8 0 0 1 8-8z" {...t} /><path d="M31 28c-7-3-9 1-10 7l-4 25c-1 5-3 7-8 5M14 43h15" {...line} strokeWidth={2.6} /></>,
  },
  {
    id: 'workflow', name: 'Workflow', cat: 'compute', hint: 'Steps that run in order', pad: [6, 26, 22, 26],
    draw: <><path d="M2 4h142l22 42-22 42H2l20-42z" {...f} /><path d="M52 76h64" {...line} /><circle cx="52" cy="76" r="5" {...white} /><circle cx="84" cy="76" r="5" {...white} /><circle cx="116" cy="76" r="5" {...solid} /></>,
  },
  {
    id: 'mcp', name: 'MCP server', cat: 'compute', hint: 'Offers tools to an agent', pad: [8, 26, 8, 26],
    draw: <><rect x="16" y="4" width="136" height="84" rx="14" {...f} /><g {...t}><rect x="2" y="18" width="14" height="14" rx="3" /><rect x="2" y="39" width="14" height="14" rx="3" /><rect x="2" y="60" width="14" height="14" rx="3" /><rect x="152" y="18" width="14" height="14" rx="3" /><rect x="152" y="39" width="14" height="14" rx="3" /><rect x="152" y="60" width="14" height="14" rx="3" /></g></>,
  },
  {
    id: 'tool', name: 'Tool', cat: 'compute', hint: 'One action an agent can call', pad: [12, 12, 12, 44], align: 'left',
    draw: <><path d="M28 10h130a8 8 0 0 1 8 8v56a8 8 0 0 1-8 8H28L2 46z" {...f} /><path d="M36 37a7 7 0 1 0-9 9l-1 1 10 10 3-3-7-8a7 7 0 0 0 4-9z" {...solid} /></>,
  },
  {
    id: 'timer', name: 'Timer job', cat: 'compute', hint: 'Runs on a schedule', pad: [16, 10, 16, 72], align: 'left',
    draw: <><path d="M36 14h118a12 12 0 0 1 12 12v40a12 12 0 0 1-12 12H36z" {...f} /><circle cx="35" cy="46" r="32" {...white} /><path d="M35 26v20l13 9" {...line} strokeWidth={3} /><path d="M35 16v4M35 72v4M5 46h4M61 46h4" {...line} /></>,
  },
  {
    id: 'db', name: 'Database', cat: 'data', hint: 'Structured records', pad: [29, 10, 8, 10],
    draw: <><path d="M2 15v62c0 7 37 13 82 13s82-6 82-13V15" {...f} /><ellipse cx="84" cy="15" rx="82" ry="13" {...t} /></>,
  },
  {
    id: 'table', name: 'Table', cat: 'data', hint: 'Rows and columns', pad: [24, 8, 4, 34],
    draw: <><rect x="2" y="2" width="164" height="88" rx="6" {...white} /><path d="M8 2h152a6 6 0 0 1 6 6v14H2V8a6 6 0 0 1 6-6z" {...t} /><path d="M2 22h26v68H8a6 6 0 0 1-6-6z" {...f} /><path d="M28 2v88M2 45h26M2 67h26M75 2v20M121 2v20" {...line} strokeWidth={1.6} /></>,
  },
  {
    id: 'blob', name: 'File storage', cat: 'data', hint: 'Blobs, buckets, folders', pad: [28, 24, 8, 24],
    draw: <><path d="M4 16l15 66c1 5 30 8 65 8s64-3 65-8l15-66" {...f} /><ellipse cx="84" cy="15" rx="80" ry="12" {...t} /></>,
  },
  {
    id: 'file', name: 'Document', cat: 'data', hint: 'Word, PDF or other files', pad: [12, 8, 12, 52], align: 'left',
    draw: <><rect x="10" y="10" width="156" height="72" rx="8" {...f} /><path d="M8 2h26l14 14v72H8z" {...white} /><path d="M34 2v14h14" {...line} /><path d="M16 32h22M16 42h22M16 52h22M16 62h14" {...line} /></>,
  },
  {
    id: 'cache', name: 'Cache', cat: 'data', hint: 'Fast, short-lived copy', pad: [14, 10, 14, 50], align: 'left',
    draw: <><rect x="2" y="12" width="164" height="68" rx="10" {...f} strokeDasharray="7 5" /><path d="M32 18L14 50h14l-4 25 20-34H29z" {...solid} /></>,
  },
  {
    id: 'dataflow', name: 'Data pipeline', cat: 'data', hint: 'Loads and reshapes data', pad: [25, 30, 25, 34],
    draw: <><path d="M2 6l34 18h96l34-18v80l-34-18H36L2 86z" {...f} /><path d="M10 34h14M10 46h18M10 58h14M142 46h14M150 40l7 6-7 6" {...line} /></>,
  },
  {
    id: 'queue', name: 'Queue', cat: 'messaging', hint: 'Work waiting its turn', pad: [8, 22, 36, 14],
    draw: <><path d="M16 4h136c8 0 14 19 14 42s-6 42-14 42H16C8 88 2 69 2 46S8 4 16 4z" {...f} /><ellipse cx="152" cy="46" rx="14" ry="42" {...t} /><g {...white}><rect x="20" y="60" width="22" height="16" rx="3" /><rect x="48" y="60" width="22" height="16" rx="3" /><rect x="76" y="60" width="22" height="16" rx="3" /></g><path d="M106 68h18M118 62l7 6-7 6" {...line} /></>,
  },
  {
    id: 'topic', name: 'Event stream', cat: 'messaging', hint: 'One message, many listeners', pad: [10, 22, 10, 62], align: 'left',
    draw: <><rect x="2" y="6" width="164" height="80" rx="40" {...f} /><circle cx="30" cy="46" r="6" {...solid} /><path d="M40 34a17 17 0 0 1 0 24M48 26a28 28 0 0 1 0 40M20 34a17 17 0 0 0 0 24" {...line} strokeWidth={2.6} /></>,
  },
  {
    id: 'email', name: 'Email', cat: 'messaging', hint: 'A mailbox or message', pad: [36, 12, 4, 12],
    draw: <><rect x="2" y="4" width="164" height="84" rx="7" {...f} /><path d="M4 7l72 32c5 2 11 2 16 0l72-32" {...t} /></>,
  },
  {
    id: 'api', name: 'API', cat: 'connect', hint: 'An address other code calls', pad: [10, 28, 10, 28],
    draw: <><rect x="12" y="8" width="144" height="76" rx="4" fill="var(--f)" /><path d="M24 2C10 2 14 18 14 30S10 46 3 46c7 0 11 4 11 16S10 90 24 90M144 2c14 0 10 16 10 28s4 16 11 16c-7 0-11 4-11 16s4 28-10 28" {...line} stroke="light-dark(var(--l), var(--t))" strokeWidth={4} /></>,
  },
  {
    id: 'gateway', name: 'Gateway', cat: 'connect', hint: 'The door traffic goes through', pad: [30, 32, 4, 32],
    draw: <><path d="M2 90V46C2 20 38 2 84 2s82 18 82 44v44h-24V52c0-14-24-24-58-24S26 38 26 52v38z" {...t} /><path d="M26 90V52c0-14 24-24 58-24s58 10 58 24v38z" {...f} /></>,
  },
  {
    id: 'external', name: 'Outside system', cat: 'connect', hint: 'CRM, SaaS, someone else’s service', pad: [12, 8, 12, 58], align: 'left',
    draw: <><rect x="10" y="10" width="156" height="72" rx="8" {...f} /><path d="M6 90V20l22-16 22 16v70z" {...white} /><g {...solid}><rect x="15" y="28" width="8" height="9" /><rect x="33" y="28" width="8" height="9" /><rect x="15" y="46" width="8" height="9" /><rect x="33" y="46" width="8" height="9" /><path d="M22 90V68h12v22z" /></g></>,
  },
  {
    id: 'outsideapi', name: 'Outside API', cat: 'connect', hint: 'An API that someone else runs', pad: [10, 22, 10, 58], align: 'left',
    draw: <><rect x="10" y="10" width="146" height="72" rx="4" fill="var(--f)" /><path d="M20 2C8 2 11 18 11 30S8 46 3 46c5 0 8 4 8 16S8 90 20 90M148 2c12 0 9 16 9 28s3 16 8 16c-5 0-8 4-8 16s3 28-9 28" {...line} stroke="light-dark(var(--l), var(--t))" strokeWidth={4} /><circle cx="36" cy="46" r="17" {...white} /><path d="M19 46h34M36 29c-11 10-11 24 0 34M36 29c11 10 11 24 0 34" {...line} strokeWidth={1.8} /></>,
  },
  {
    id: 'identity', name: 'Sign-in', cat: 'security', hint: 'Who someone is', pad: [22, 10, 6, 54], align: 'left',
    draw: <><rect x="2" y="8" width="164" height="82" rx="10" {...f} /><rect x="66" y="2" width="36" height="13" rx="6" {...white} /><rect x="12" y="28" width="34" height="42" rx="4" {...white} /><circle cx="29" cy="42" r="6" {...solid} /><path d="M17 66c1-10 5-14 12-14s11 4 12 14z" {...solid} /></>,
  },
  {
    id: 'vault', name: 'Secrets vault', cat: 'security', hint: 'Keys and passwords', pad: [8, 12, 12, 66], align: 'left',
    draw: <><rect x="2" y="2" width="164" height="80" rx="8" {...f} /><path d="M14 82v8h18v-8M136 82v8h18v-8" {...t} /><circle cx="35" cy="42" r="24" {...white} /><circle cx="35" cy="42" r="8" {...solid} /><path d="M35 18v14M35 52v14M11 42h14M45 42h14" {...line} strokeWidth={3} /></>,
  },
  {
    id: 'rule', name: 'Access rule', cat: 'security', hint: 'Who may see or do what', pad: [14, 8, 14, 60], align: 'left',
    draw: <><rect x="14" y="12" width="152" height="68" rx="8" {...f} /><path d="M28 2l25 9v27c0 24-10 40-25 50C13 78 3 62 3 38V11z" {...white} /><path d="M17 44l9 10 15-20" {...line} strokeWidth={4} /></>,
  },
  {
    id: 'licence', name: 'Licence', cat: 'security', hint: 'Plans and seats', pad: [12, 14, 12, 54], align: 'left',
    draw: <><path d="M8 10h152a6 6 0 0 1 6 6v18a12 12 0 0 0 0 24v18a6 6 0 0 1-6 6H8a6 6 0 0 1-6-6V58a12 12 0 0 0 0-24V16a6 6 0 0 1 6-6z" {...f} /><path d="M46 14v64" {...line} strokeDasharray="5 6" /><path d="M30 34l3 7 8 1-6 5 2 8-7-4-7 4 2-8-6-5 8-1z" {...solid} /></>,
  },
  {
    id: 'monitor', name: 'Monitoring', cat: 'operate', hint: 'Logs, health, alerts', pad: [6, 8, 18, 62], align: 'left',
    draw: <><rect x="2" y="2" width="164" height="74" rx="8" {...f} /><path d="M62 76l-5 14h54l-5-14" {...t} /><rect x="10" y="14" width="46" height="48" rx="4" {...white} /><path d="M15 44h8l5-18 7 28 6-14h10" {...line} strokeWidth={2.6} /></>,
  },
  {
    id: 'registry', name: 'Package registry', cat: 'operate', hint: 'Images and releases', pad: [36, 10, 4, 10],
    draw: <><path d="M2 34l82-16 82 16v50a6 6 0 0 1-6 6H8a6 6 0 0 1-6-6z" {...f} /><path d="M2 26L84 10l82 16-82 14z" {...t} /><path d="M12 14L84 2l72 12-72 13z" {...white} /></>,
  },
  {
    id: 'note', name: 'Note', cat: 'notes', hint: 'A loose comment. To say something about one component, give it a note instead', pad: [8, 12, 20, 12], align: 'left',
    draw: <><path d="M2 2h164v64l-24 24H2z" {...f} strokeWidth={1.4} /><path d="M166 66h-24v24z" {...t} strokeWidth={1.4} /></>,
  },
  {
    id: 'decision', name: 'Branch', cat: 'notes', hint: 'Where the software goes one way or another while it runs', pad: [10, 8, 10, 62], align: 'left',
    draw: <><path d="M30 8h126a10 10 0 0 1 10 10v56a10 10 0 0 1-10 10H30z" {...f} /><path d="M30 16l28 30-28 30L2 46z" {...white} /><path d="M24 41c0-9 13-9 13-1 0 5-7 5-7 10M30 57v.5" {...line} strokeWidth={3.4} /></>,
  },
]

export const kindOf = (id: string): Kind => kinds.find((k) => k.id === id) ?? kinds.find((k) => k.id === 'external')!

/** Areas hold other components. */
export const areas = [
  { id: 'cloud', name: 'Cloud', hint: 'Azure, AWS or a tenant' },
  { id: 'host', name: 'Container host', hint: 'Things that run together' },
  { id: 'zone', name: 'Area', hint: 'Any group of parts' },
  { id: 'network', name: 'Private network', hint: 'Closed off from outside' },
]

export function Shape({ kind }: { kind: Kind }) {
  return <svg className={`shape c-${kind.cat}`} viewBox={`0 0 ${W} ${H}`} aria-hidden="true">{kind.draw}</svg>
}

export function AreaIcon({ id }: { id: string }) {
  return (
    <svg className="areaicon" viewBox="0 0 36 28" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round">
      {id === 'cloud' && <path d="M10 24a7 7 0 0 1-1-14 10 10 0 0 1 19-1 7.500 7.500 0 0 1 0 15z" fill="var(--panel)" />}
      {id === 'host' && <><rect x="3" y="5" width="30" height="18" /><path d="M9 9v10M15 9v10M21 9v10M27 9v10" /></>}
      {id === 'zone' && <rect x="3" y="4" width="30" height="20" rx="4" strokeDasharray="4 4" />}
      {id === 'network' && <><rect x="3" y="4" width="30" height="20" rx="4" strokeDasharray="1 4" /><rect x="13" y="13" width="10" height="7" fill="currentColor" /><path d="M15 13v-2a3 3 0 0 1 6 0v2" /></>}
    </svg>
  )
}
