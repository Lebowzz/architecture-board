// What happens around something that goes away: the rest keeps its order, or gets joined, or something else takes its place.
import { backLinks, roleName } from './flow'
import { remap } from './carry'
import { uid, type BEdge, type Board } from './store'

/**
 * Flow places parts by their connections. When a part or a connection goes, what came after it would jump to the front.
 * So it remembers, in `after`, which parts it came after. Nothing is drawn for that.
 */
export function keepOrder({ nodes, edges }: Board, gone: Set<string>, cut: Set<string>): Board {
  type Was = { id: string; via?: string; lost: boolean }
  const back = backLinks(edges), before = new Map<string, Was[]>(), by = new Map(nodes.map((n) => [n.id, n]))
  const put = (id: string, b: string, lost: boolean, via?: string) => before.set(b, [...(before.get(b) ?? []), { id, via, lost: lost || gone.has(id) }])
  for (const e of edges) { const [a, b] = back.has(e.id) ? [e.target, e.source] : [e.source, e.target]; put(a, b, cut.has(e.id)) }
  for (const n of nodes) for (const a of n.data.after ?? []) put(a.id, n.id, false, a.via)
  const left = nodes.filter((n) => !gone.has(n.id)), is = new Set(left.map((n) => n.id))
  return {
    edges: edges.filter((e) => !cut.has(e.id) && is.has(e.source) && is.has(e.target)),
    nodes: left.map((n) => {
      const lost = (before.get(n.id) ?? []).filter((x) => x.lost)
      if (!lost.length) return n
      const after = new Map((n.data.after ?? []).filter((a) => is.has(a.id)).map((a) => [a.id, a])), seen = new Set<string>(), todo = lost.map((x) => ({ id: x.id, via: x.via }))
      while (todo.length) {
        const x = todo.shift()!
        if (seen.has(x.id) || x.id === n.id) continue
        seen.add(x.id)
        if (is.has(x.id)) { if (!after.has(x.id)) after.set(x.id, x); continue }
        const via = x.via ?? roleName(by.get(x.id)!.data)
        todo.push(...(before.get(x.id) ?? []).map((y) => ({ id: y.id, via })))
      }
      return { ...n, data: { ...n.data, after: after.size ? [...after.values()] : undefined } }
    }),
  }
}

/** The connections that would close the gap: from everything before a part to everything after it. */
export function joins({ edges }: Board, id: string): [string, string][] {
  const from = [...new Set(edges.filter((e) => e.target === id && e.source !== id).map((e) => e.source))], to = [...new Set(edges.filter((e) => e.source === id && e.target !== id).map((e) => e.target))]
  return from.flatMap((a) => to.filter((b) => a !== b && !edges.some((e) => e.source === a && e.target === b)).map((b): [string, string] => [a, b]))
}
export const joined = (b: Board, pairs: [string, string][]): Board => ({ ...b, edges: [...b.edges, ...pairs.map(([source, target]): BEdge => ({ id: uid(), type: 'link', source, target, zIndex: 5, data: {} }))] })

/** Puts one part where another was: it takes over the connections, and the other one goes. */
export function takeOver({ nodes, edges }: Board, id: string, old: string): Board {
  const to = new Map([[old, id]]), have = new Set<string>(), was = nodes.find((n) => n.id === old)!
  // Its own connections come first, so their words are kept when both had the same one.
  const moved = [...edges.filter((e) => e.source !== old && e.target !== old), ...edges.filter((e) => e.source === old || e.target === old)].flatMap((e) => {
    const source = to.get(e.source) ?? e.source, target = to.get(e.target) ?? e.target, key = `${source}>${target}`
    if (source === target || have.has(key)) return []
    have.add(key); return [{ ...e, source, target }]
  })
  return { edges: moved, nodes: nodes.filter((n) => n.id !== old).map((n) => { const m = remap(n, to); return m.id === id ? { ...m, data: { ...m.data, after: was.data.after?.filter((a) => a.id !== id) } } : m }) }
}
