// Puts what is in a box neatly next to each other, wider than tall, so a project can be seen as a whole in Boxes.
import { isBox, size, top, type BNode } from './store'

type Item = { w: number; h: number }
const GAP = 28, EDGE = 24, SHAPE = 1.7, MARK = 16

/** Rows of items in their own order, in the width that comes closest to the shape of a screen. */
function rows(items: Item[], gap: number) {
  const place = (most: number) => {
    let x = 0, y = 0, tall = 0, w = 0
    const at = items.map((i) => { if (x && x + i.w > most) { x = 0; y += tall + gap; tall = 0 } const p = { x, y }; x += i.w + gap; tall = Math.max(tall, i.h); w = Math.max(w, x - gap); return p })
    return { at, w, h: y + tall }
  }
  const tries = items.map((_, i) => place(items.slice(0, i + 1).reduce((t, x) => t + x.w + gap, -gap)))
  // Little empty room, and close to the shape of a screen.
  const cost = (r: Item) => Math.max(r.w, r.h * SHAPE) ** 2 / SHAPE + r.w * r.h
  return tries.sort((a, b) => cost(a) - cost(b))[0]
}

export function tidy(nodes: BNode[], only?: string): BNode[] {
  const next = new Map(nodes.map((n) => [n.id, n]))
  const kids = (id: string) => nodes.filter((n) => n.parentId === id).sort((a, b) => Math.round((a.position.y - b.position.y) / 60) || a.position.x - b.position.x)
  const put = (id: string, x: number, y: number) => next.set(id, { ...next.get(id)!, position: { x, y } })
  const box = (id: string) => {
    const b = nodes.find((n) => n.id === id)!, inside = kids(id), areas = inside.filter(isBox), parts = inside.filter((n) => !isBox(n)), y0 = top(b), up = b.type === 'project' ? EDGE : 0
    if (!inside.length) return
    areas.forEach((a) => box(a.id))
    // Loose components stay together as one block. The gap leaves room for the tags on their edges.
    const loose = parts.length ? rows(parts.map(size), GAP) : undefined, all = [...(loose ? [loose] : []), ...areas.map((a) => size(next.get(a.id)!))], done = rows(all, GAP)
    if (loose) parts.forEach((p, i) => put(p.id, EDGE + done.at[0].x + loose.at[i].x, y0 + up + done.at[0].y + loose.at[i].y))
    areas.forEach((a, i) => { const p = done.at[i + (loose ? 1 : 0)]; put(a.id, EDGE + p.x, y0 + up + p.y) })
    next.set(id, { ...next.get(id)!, width: Math.max(b.type === 'project' ? 420 : 230, done.w + 2 * EDGE), height: Math.max(110, y0 + up + done.h + EDGE + MARK) })
  }
  const roots = nodes.filter((n) => n.type === 'project' && !n.parentId).sort((a, b) => a.position.x - b.position.x || a.position.y - b.position.y)
  for (const p of roots) if (!only || p.id === only) box(p.id)
  if (!only) { let x = 0; for (const p of roots) { put(p.id, x, 0); x += size(next.get(p.id)!).w + 60 } }
  else {
    // The projects beside it keep their distance.
    const was = roots.find((p) => p.id === only), grown = was ? size(next.get(only)!).w - size(was).w : 0
    if (was && grown > 0) for (const p of roots) if (p.id !== only && p.position.x >= was.position.x + size(was).w) put(p.id, p.position.x + grown, p.position.y)
  }
  return nodes.map((n) => next.get(n.id)!)
}
