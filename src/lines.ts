export type P = { x: number; y: number }

/** A line of straight pieces with round corners. */
export function bent(p: P[]): string {
  let d = `M${p[0].x} ${p[0].y}`
  for (let i = 1; i < p.length - 1; i++) {
    const [a, b, c] = [p[i - 1], p[i], p[i + 1]], la = Math.hypot(b.x - a.x, b.y - a.y), lc = Math.hypot(c.x - b.x, c.y - b.y), r = Math.min(10, la / 2, lc / 2)
    if (la < 1 || lc < 1) continue
    d += `L${b.x + ((a.x - b.x) / la) * r} ${b.y + ((a.y - b.y) / la) * r}Q${b.x} ${b.y} ${b.x + ((c.x - b.x) / lc) * r} ${b.y + ((c.y - b.y) / lc) * r}`
  }
  return d + `L${p.at(-1)!.x} ${p.at(-1)!.y}`
}
