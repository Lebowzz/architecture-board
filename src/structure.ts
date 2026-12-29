// Structure only: the resources a system runs on and how they connect, without the tools and code inside them.
// Worked out from the board. Nothing on the board changes.
import { make, type BEdge, type BNode, type Board } from './store'

/** What runs inside a resource. It is left out, and the resource it runs in stands for it. */
const code = new Set(['tool', 'function', 'rule', 'licence', 'workflow', 'timer', 'prompt', 'note', 'decision'])
const runs = new Set(['mcp', 'server', 'container', 'webapp'])
/** Runs by itself, so beside servers in the same place it counts as one of them. */
const alone = new Set(['timer', 'workflow'])
export type Structure = Board & {
  /** For what stands for others: the parts it stands for, with itself when it is a part */
  stands: Map<string, string[]>
}

let kept: { nodes?: BNode[]; edges?: BEdge[]; out?: Structure } = {}
export function structure({ nodes, edges }: Board): Structure {
  if (kept.out && kept.nodes === nodes && kept.edges === edges) return kept.out
  const by = new Map(nodes.map((n) => [n.id, n])), stands = new Map<string, string[]>(), rep = new Map<string, string | undefined>()
  for (const n of nodes) {
    if (n.type !== 'part') continue
    let to: string | undefined = n.id
    if (code.has(n.data.kind)) {
      const area = by.get(n.parentId ?? '')
      // A host or cloud is drawn as one resource, or as what runs in it, never both. With one server in it, it is that server.
      const place = area?.type === 'area' && ['host', 'cloud'].includes(area.data.kind), inside = place ? nodes.filter((m) => m.parentId === area.id && runs.has(m.data.kind)) : []
      to = inside.length === 1 ? inside[0].id : inside.length ? (alone.has(n.data.kind) ? n.id : undefined) : place ? area.id : undefined
      if (to && to !== n.id) stands.set(to, [...(stands.get(to) ?? (to === area?.id ? [] : [to])), n.id])
    }
    rep.set(n.id, to)
  }
  const next = new Map<string, string[]>(), pairs = new Map<string, BEdge>()
  for (const e of edges) next.set(e.source, [...(next.get(e.source) ?? []), e.target])
  const join = (a: string, b: string) => { if (a !== b && !pairs.has(`${a}>${b}`)) pairs.set(`${a}>${b}`, { id: `${a}>${b}`, type: 'link', source: a, target: b, zIndex: 5, data: {} }) }
  for (const e of edges) {
    const a = rep.get(e.source); if (!a) continue
    // What is left out without a stand-in is passed through, so the resources on either side stay connected.
    const seen = new Set<string>(), todo = [e.target]
    while (todo.length) { const t = todo.pop()!; if (seen.has(t)) continue; seen.add(t); const b = rep.get(t); if (b) join(a, b); else todo.push(...(next.get(t) ?? [])) }
  }
  const out: Structure = {
    stands, edges: [...pairs.values()],
    nodes: nodes.flatMap((n): BNode[] => {
      const { label, color, level, from, fromColor, kind } = n.data
      if (n.type === 'part') return rep.get(n.id) === n.id ? [{ ...n, data: { kind, label, level, from, fromColor } }] : []
      if (n.type === 'area' && stands.has(n.id)) return [make('part', { kind: kind === 'host' ? 'container' : 'server', label: label.split(/:\s/)[0], color }, n.position, { id: n.id, parentId: n.parentId, selected: n.selected })]
      return [n]
    }),
  }
  kept = { nodes, edges, out }
  return out
}
