// Copy, cut and paste. The copy goes on the computer's clipboard, so it also works between boards and windows.
import { structure } from './structure'
import { remap } from './carry'
import { abs, boardText, boxAt, colors, freeSpot, isBox, make, parseBoard, projectOf, settle, size, top, uid, withInside, type BNode, type Full } from './store'
import { bring, taken } from './decisions'
import { practising } from './practice/boundary'

/** Practice has its own kind, so nothing from it can be pasted into a real board, or the other way round. */
export const CLIP = `application/x-architecture-board${practising ? '-practice' : ''}`
/** `nodes` also holds the areas and project around what was copied, to know where it came from. */
export type Clip = Full & { tops: string[]; home?: string }

/** `plain` is set in the structure view: copy only the resources, or also the tools they stand for. */
export function clipOf(board: Full, ids: string[], plain?: 'only' | 'tools'): { text: string; names: string[]; ids: string[] } | undefined {
  const src = plain === 'only' ? structure(board) : board
  if (plain === 'tools') { const { stands } = structure(board); ids = [...new Set(ids.flatMap((id) => stands.get(id) ?? [id]))] }
  const chosen = src.nodes.filter((n) => ids.includes(n.id)), picked = new Set(chosen.map((n) => n.id)), by = new Map(src.nodes.map((n) => [n.id, n]))
  const under = (n: BNode) => { for (let p = by.get(n.parentId ?? ''); p; p = by.get(p.parentId ?? '')) if (picked.has(p.id)) return true; return false }
  const tops = chosen.filter((n) => !under(n))
  if (!tops.length) return undefined
  const all = withInside(src.nodes, tops.map((n) => n.id)), name = new Map([...all].map((id, i) => [id, `clip-${i}`]))
  const around = new Set<string>()
  for (const n of tops) for (let p = board.nodes.find((m) => m.id === n.parentId); p; p = board.nodes.find((m) => m.id === p!.parentId)) around.add(p.id)
  // Inside a resource drawn as one part, the next box out is the parent.
  const parent = (n: BNode) => { let p = by.get(n.parentId ?? ''); while (p && !isBox(p)) p = by.get(p.parentId ?? ''); return p && all.has(p.id) ? name.get(p.id) : n.parentId && around.has(n.parentId) ? `around-${n.parentId}` : undefined }
  const nodes = [
    ...board.nodes.filter((n) => around.has(n.id)).map((n) => ({ ...n, id: `around-${n.id}`, parentId: n.parentId && `around-${n.parentId}` })),
    ...src.nodes.filter((n) => all.has(n.id)).map((n) => {
      const was = projectOf(board.nodes, n.id), leaves = was && !all.has(was.id)
      return { ...remap(n, name), id: name.get(n.id)!, parentId: parent(n), data: { ...remap(n, name).data, ...(leaves && { from: n.data.from ?? was.data.label, fromColor: n.data.from ? n.data.fromColor : was.data.color }) } }
    }),
  ]
  const edges = src.edges.filter((e) => all.has(e.source) && all.has(e.target)).map((e) => ({ ...e, source: name.get(e.source)!, target: name.get(e.target)! }))
  const text = JSON.stringify({ ...JSON.parse(boardText({ nodes, edges, decisions: taken(board.decisions, name), uses: tops.some((n) => n.type === 'project') ? board.uses : {} })), tops: tops.map((n) => name.get(n.id)), home: projectOf(board.nodes, tops[0].id)?.id })
  return { text, names: tops.map((n) => n.data.label), ids: tops.map((n) => n.id) }
}

/** The clipboard can hold anything, so it is read as carefully as a file. */
export function readClip(text: string): Clip | undefined {
  try {
    const raw = JSON.parse(text), board = parseBoard(text)
    const tops = board.nodes.map((n) => n.id).filter((id) => Array.isArray(raw.tops) && raw.tops.includes(id))
    return tops.length ? { ...board, tops, home: typeof raw.home === 'string' ? raw.home : undefined } : undefined
  } catch { return undefined }
}

/** Puts a copy at a point, or in a project wherever there is room. A copied project becomes a new project. */
export function paste(board: Full, clip: Clip, o: { at?: { x: number; y: number }; to?: string }): Full & { ids: string[]; where?: string } {
  const all = withInside(clip.nodes, clip.tops), map = new Map([...all].map((id) => [id, uid()])), chosen = new Set(clip.tops), was = (id: string) => clip.nodes.find((n) => n.id === id)!
  const loose = clip.tops.filter((id) => was(id).type !== 'project'), right = () => Math.max(0, ...nodes.filter((n) => !n.parentId && !fresh.has(n.id)).map((n) => n.position.x + size(n).w + 60))
  const fresh = new Set(map.values()), goal = o.at ? boxAt(board.nodes, o.at) : board.nodes.find((n) => n.id === o.to), into = projectOf(board.nodes, goal?.id)
  let nodes: BNode[] = board.nodes.map((n) => (n.selected ? { ...n, selected: false } : n))
  const roots = nodes.filter((n) => n.type === 'project'), names = new Set(roots.map((r) => r.data.label)), used = new Set(roots.map((r) => r.data.color))
  nodes = [...nodes, ...clip.nodes.filter((n) => all.has(n.id)).map((n) => {
    const data = { ...remap(n, map).data }
    if (into && data.from === into.data.label) { data.from = undefined; data.fromColor = undefined }
    return { ...n, data, id: map.get(n.id)!, parentId: chosen.has(n.id) ? undefined : map.get(n.parentId ?? ''), selected: chosen.has(n.id) }
  })]
  for (const id of clip.tops.filter((t) => was(t).type === 'project')) {
    const old = was(id).data, x = right(); let label = old.label
    for (let i = 1; names.has(label); i++) label = `${old.label} copy${i > 1 ? ` ${i}` : ''}`
    const color = used.has(old.color) ? colors.find((c) => !used.has(c)) ?? old.color : old.color
    names.add(label); used.add(color); fresh.delete(map.get(id)!)
    nodes = nodes.map((n) => (n.id === map.get(id) ? { ...n, position: { x, y: 0 }, data: { ...n.data, order: undefined, label, color } } : n))
  }
  if (loose.length && (o.at || !goal)) {
    // Kept in the arrangement it had, clear of what is already exactly there.
    const spots = loose.map((id) => ({ id: map.get(id)!, ...abs(clip.nodes, was(id)), ...size(was(id)) })), x = Math.min(...spots.map((s) => s.x)), y = Math.min(...spots.map((s) => s.y))
    const w = Math.max(...spots.map((s) => s.x + s.w)) - x, h = Math.max(...spots.map((s) => s.y + s.h)) - y, box = goal && abs(board.nodes, goal)
    let to = o.at ? { x: o.at.x - w / 2, y: o.at.y - h / 2 } : { x: right(), y: 0 }
    if (box) to = { x: Math.max(box.x + 12, to.x), y: Math.max(box.y + top(goal!), to.y) }
    const taken = board.nodes.filter((n) => !isBox(n)).map((n) => abs(board.nodes, n))
    while (spots.some((s) => taken.some((t) => Math.abs(t.x - (s.x - x + to.x)) < 14 && Math.abs(t.y - (s.y - y + to.y)) < 14))) to = { x: to.x + 28, y: to.y + 28 }
    nodes = settle(nodes, new Map(spots.map((s) => [s.id, { x: s.x - x + to.x, y: s.y - y + to.y }])), goal)
  } else for (const id of loose) {
    const n = was(id), s = size(n), area = clip.nodes.find((m) => m.id === n.parentId && m.type === 'area'), pasted = map.get(id)!
    const put = (one: string, box: BNode, w: number, h: number) => { const o2 = abs(nodes, box), spot = freeSpot(nodes, box, w, h); nodes = settle(nodes, new Map([[one, { x: o2.x + spot.x, y: o2.y + spot.y }]]), box) }
    let box = area && nodes.find((m) => m.type === 'area' && m.data.label === area.data.label && projectOf(nodes, m.id)?.id === into?.id)
    if (!box && area && loose.length > 1) {
      const made = make('area', { kind: area.data.kind, label: area.data.label }, { x: 0, y: 0 })
      nodes = [...nodes, made]; put(made.id, nodes.find((m) => m.id === goal!.id)!, 400, 240); box = nodes.find((m) => m.id === made.id)
    }
    put(pasted, box ?? nodes.find((m) => m.id === goal!.id)!, s.w, s.h)
  }
  const edges = [...board.edges.map((e) => (e.selected ? { ...e, selected: false } : e)), ...clip.edges.filter((e) => all.has(e.source) && all.has(e.target)).map((e) => ({ ...e, id: uid(), source: map.get(e.source)!, target: map.get(e.target)! }))]
  const decisions = clip.decisions.length ? bring(board.decisions, taken(clip.decisions, map), (id) => board.nodes.some((n) => n.id === id)) : board.decisions
  return { nodes: settle(nodes, new Map(), undefined), edges, decisions, uses: Object.keys(clip.uses).some((k) => !Object.hasOwn(board.uses, k)) ? { ...clip.uses, ...board.uses } : board.uses, ids: clip.tops.map((t) => map.get(t)!), where: loose.length ? into?.data.label ?? goal?.data.label : undefined }
}
