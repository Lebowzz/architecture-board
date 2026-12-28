import type { Board, BEdge, BNode, Status } from './store'

/** id, kind, name, detail, status, notes. `null` leaves an empty cell. */
export type Cell = [string, string, string, string?, Status?, string?] | null
export type Band = { id: string; kind: string; label: string; rows: Cell[][] }
export type Link = [string, string, string?, 'dashed'?]
export type Plan = { id: string; label: string; color: string; bands: Band[]; links: Link[] }

const CELL_W = 196, CELL_H = 124, PAD = 24, HEAD = 44

/** Turns a short written plan into a laid-out board, one project beside the other. */
export function layout(plans: Plan[], cols = 4): Board {
  const areaW = PAD * 2 + cols * CELL_W - (CELL_W - 168)
  const box = { style: { pointerEvents: 'none' as const }, dragHandle: '.boxhead' }
  const nodes: BNode[] = [], edges: BEdge[] = []
  const heights = plans.map((p) => p.bands.reduce((y, b) => y + HEAD + 16 + b.rows.length * CELL_H, 48))
  plans.forEach((p, i) => {
    let y = 28
    nodes.push({ id: p.id, type: 'project', position: { x: i * (areaW + PAD * 2 + 70), y: 0 }, width: areaW + PAD * 2, height: Math.max(...heights), zIndex: 0, data: { kind: 'project', label: p.label, color: p.color }, ...box })
    for (const b of p.bands) {
      const h = HEAD - 4 + b.rows.length * CELL_H
      nodes.push({ id: b.id, type: 'area', parentId: p.id, position: { x: PAD, y }, width: areaW, height: h, zIndex: 1, data: { kind: b.kind, label: b.label }, ...box })
      b.rows.forEach((row, r) => row.forEach((c, col) => c && nodes.push({
        id: c[0], type: 'part', parentId: b.id, position: { x: PAD + col * CELL_W, y: HEAD + 8 + r * CELL_H }, width: 168, height: 92, zIndex: 20,
        data: { kind: c[1], label: c[2], detail: c[3], status: c[4], notes: c[5] },
      })))
      y += h + 20
    }
    for (const [source, target, label, dashed] of p.links) edges.push({ id: `${source}>${target}`, type: 'link', source, target, zIndex: 5, data: { label, dashed: !!dashed } })
  })
  return { nodes, edges }
}
