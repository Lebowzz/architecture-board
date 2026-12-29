import { draw } from './draw'
import { headRoom } from './costview'
import { pinsTall } from './fit'
import { opened, shown } from './flow'
import { abs, size, useBoard } from './store'
import { NOT_HERE, practising } from './practice/boundary'

/** A picture of the whole board, or of one project, whatever is on screen right now. */
export async function picture(projectId?: string, max = 3200, ids?: string[]) {
  const list = document.querySelector<HTMLElement>('.sheetof')
  if (list && !projectId && !ids) {
    const w = list.offsetWidth, h = list.offsetHeight, k = Math.min(1.5, max / w, max / h), width = Math.round(w * k), height = Math.round(h * k)
    return { url: await draw(list, { width, height, background: getComputedStyle(document.querySelector('.services')!).backgroundColor, style: { margin: '0', width: `${w}px`, height: `${h}px`, transform: `scale(${k})`, transformOrigin: '0 0' } }), width, height }
  }
  const { nodes } = shown(), open = projectId ? undefined : opened(useBoard.getState())?.id, tops = nodes.filter((n) => (ids ? ids.includes(n.id) : projectId || open ? n.id === (projectId ?? open) : !n.parentId))
  if (!tops.length) throw new Error(ids ? 'None of these are in the view that is open now. Areas are only in boxes.' : 'There is nothing on the board to picture.')
  const pad = 40, up = ids ? 60 : 110
  const r = tops.map((n) => ({ ...abs(nodes, n), ...size(n) })).map((r, i) => (tops[i].type === 'part' ? { ...r, h: r.h + pinsTall(tops[i].data) * (tops[i].data.big ?? 1) } : { ...r, y: r.y - 40, h: r.h + 40 }))
  // One below the other, what stands beside a project's name may reach further than the project.
  const { view: seen, across } = useBoard.getState(), wide = (i: number) => (seen === 'flow' && !across && tops[i].type === 'project' ? Math.max(r[i].w, headRoom(tops[i]) * 1.6) : r[i].w)
  const x = Math.min(...r.map((n) => n.x)) - pad, y = Math.min(...r.map((n) => n.y)) - up
  const w = Math.max(...r.map((n, i) => n.x + wide(i))) + pad - x, h = Math.max(...r.map((n) => n.y + n.h)) + pad - y
  const k = Math.min(ids ? 2 : 1.5, max / w, max / h), width = Math.round(w * k), height = Math.round(h * k)
  const view = document.querySelector<HTMLElement>('.react-flow__viewport')!, shell = document.querySelector<HTMLElement>('.stage')!
  const url = await draw(view, { width, height, background: getComputedStyle(shell).backgroundColor, extra: 'shooting', without: ['gliding'], style: { width: `${width}px`, height: `${height}px`, transform: `translate(${-x * k}px, ${-y * k}px) scale(${k})` } })
  return { url, width, height }
}
export function download(url: string, name: string) { if (practising) throw new Error(NOT_HERE); const a = document.createElement('a'); a.href = url; a.download = name; a.click() }
