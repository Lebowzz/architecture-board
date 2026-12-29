// How words fit in a small space. Worked out from the number of letters, so it is the same in a window that is not drawn.
/** Words, and the parts a long name like get_query_guide may break into. `gap` says a space comes before it. */
const pieces = (text: string) => text.trim().split(/\s+/).flatMap((word) => word.split(/(?<=[_/.-])/).map((t, i) => ({ n: t.length, gap: i ? 0 : 1 })))
/** How many lines a text takes at this size. Infinity when one word alone is too wide. */
export function lines(text: string, width: number, font: number, em = 0.57): number {
  const most = width / (font * em)
  let n = 1, used = 0
  for (const p of pieces(text)) {
    if (p.n > most) return Infinity
    if (used && used + p.gap + p.n > most) { n++; used = p.n } else used += (used ? p.gap : 0) + p.n
  }
  return n
}
const LINE = 1.12, SMALL = 1.15
export type Fit = { near: number; small: number; rows: number; far: number }
/** The biggest size at which a name is whole, with as much of the short line under it as there is room for. */
export function fitWords(name: string, detail: string | undefined, w: number, h: number): Fit {
  const tall = (f: number) => lines(name, w, f) * f * LINE
  let far = 21
  while (far > 9 && tall(far) > h) far -= 0.5
  if (detail) for (const small of [12, 11, 10.5]) for (let near = Math.min(15, small + 3); near >= 11.5; near -= 0.5) {
    const rows = lines(detail, w, small, 0.53)
    if (tall(near) + 3 + rows * small * SMALL <= h) return { near, small, rows, far }
  }
  let near = 15
  while (near > 8 && tall(near) > h - (detail && near > 11.5 ? 3 + 11 * SMALL : 0)) near -= 0.5
  return { near, small: 11, rows: detail ? Math.max(0, Math.floor((h - tall(near) - 3) / (11 * SMALL))) : 0, far }
}

/** Decisions and short notes under a component: how wide they are, where they start, and how tall each one is. */
export const PINW = 196
type Pinned = { lines?: { kind: string; text: string; why?: string }[]; pattern?: string; from?: string }
export const pinRows = (text: string) => Math.min(4, lines(text, PINW - 36, 13, 0.53))
export const pinTop = (d: Pinned) => 24 + (d.pattern ? 14 : 0) + (d.from ? 20 : 0)
const whyRows = (text: string) => Math.min(4, lines(text, PINW - 36, 12, 0.53))
const pinTall = (l: { kind: string; text: string; why?: string }) => (l.kind === 'more' ? 20 : pinRows(l.text) * 16 + (l.why ? whyRows(l.why) * 15 + 1 : 0) + 8)
export const pinsTall = (d: Pinned) => (d.lines?.length ? pinTop(d) + d.lines.reduce((t, l) => t + pinTall(l) + 4, 0) : 0)
