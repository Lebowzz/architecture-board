import { toPng } from 'html-to-image'
import { opened, shown } from './flow'
import { abs, size, useBoard } from './store'
import { NOT_HERE, practising } from './practice/boundary'

/** A picture of the whole board, or of one project, whatever is on screen right now. */
export async function picture(projectId?: string, max = 3200) {
  const list = document.querySelector<HTMLElement>('.sheetof')
  if (list && !projectId) {
    const w = list.offsetWidth, h = list.offsetHeight, k = Math.min(1.5, max / w, max / h), width = Math.round(w * k), height = Math.round(h * k)
    return { url: await toPng(list, { width, height, pixelRatio: 1, backgroundColor: getComputedStyle(document.querySelector('.services')!).backgroundColor, style: { margin: '0', width: `${w}px`, height: `${h}px`, transform: `scale(${k})`, transformOrigin: '0 0' } }), width, height }
  }
  const { nodes } = shown(), open = projectId ? undefined : opened(useBoard.getState())?.id, tops = nodes.filter((n) => (projectId || open ? n.id === (projectId ?? open) : !n.parentId))
  if (!tops.length) throw new Error('There is nothing on the board to picture.')
  const pad = 40, up = 110
  const r = tops.map((n) => ({ ...abs(nodes, n), ...size(n) }))
  const x = Math.min(...r.map((n) => n.x)) - pad, y = Math.min(...r.map((n) => n.y)) - up
  const w = Math.max(...r.map((n) => n.x + n.w)) + pad - x, h = Math.max(...r.map((n) => n.y + n.h)) + pad - y
  const k = Math.min(1.5, max / w, max / h), width = Math.round(w * k), height = Math.round(h * k)
  const view = document.querySelector<HTMLElement>('.react-flow__viewport')!, shell = document.querySelector<HTMLElement>('.stage')!
  shell.classList.add('shooting')
  try {
    const url = await toPng(view, { width, height, pixelRatio: 1, backgroundColor: getComputedStyle(shell).backgroundColor, style: { width: `${width}px`, height: `${height}px`, transform: `translate(${-x * k}px, ${-y * k}px) scale(${k})` } })
    return { url, width, height }
  } finally { shell.classList.remove('shooting') }
}
export function download(url: string, name: string) { if (practising) throw new Error(NOT_HERE); const a = document.createElement('a'); a.href = url; a.download = name; a.click() }
