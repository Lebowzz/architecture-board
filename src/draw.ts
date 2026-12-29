// Draws a part of the page as a PNG. The page's own styles go into the picture once, instead of being copied to every
// element, so it stays quick on a large board. It draws a copy, so nothing on screen changes, and it does not wait for
// anything that moves: a window behind others never finishes a movement.
const asData = async (url: string) => { const b = await (await fetch(url)).blob(); return new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = no; r.readAsDataURL(b) }) }

let css: Promise<string> | undefined
async function styles() {
  let all = ''
  for (const sheet of document.styleSheets) for (const rule of sheet.cssRules) {
    let text = rule.cssText
    if (rule instanceof CSSFontFaceRule) for (const [whole, url] of [...text.matchAll(/url\("?([^")]+)"?\)/g)]) if (!url.startsWith('data:')) text = text.replace(whole, `url("${await asData(new URL(url, sheet.href ?? location.href).href)}")`)
    all += text + '\n'
  }
  return all
}

/** `style` places the copy in the picture. `extra` are classes for the stage around it. */
export async function draw(el: HTMLElement, o: { width: number; height: number; background: string; style: Partial<CSSStyleDeclaration>; extra?: string; without?: string[] }) {
  css ??= styles().catch((e) => { css = undefined; throw e })
  const body = getComputedStyle(document.body), copy = el.cloneNode(true) as HTMLElement
  // A copy does not take along what was typed.
  const typed = el.querySelectorAll('textarea'); copy.querySelectorAll('textarea').forEach((t, i) => { t.textContent = typed[i].value })
  Object.assign(copy.style, o.style)
  let whole: HTMLElement = copy
  // The boxes around it, only for the styles that depend on them.
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
    const d = document.createElement('div'); d.className = p.className; d.style.cssText = p.style.cssText
    if (p.classList.contains('stage')) { d.classList.add(...(o.extra?.split(' ') ?? [])); d.classList.remove(...(o.without ?? [])) }
    Object.assign(d.style, { position: 'absolute', inset: '0', display: 'block', width: `${o.width}px`, height: `${o.height}px`, maxWidth: 'none', minWidth: '0', margin: '0', padding: '0', border: '0', overflow: 'visible', transform: 'none', background: 'none' })
    d.append(whole); whole = d
  }
  const page = document.createElement('div'), sheet = document.createElement('style'), dark = matchMedia('(prefers-color-scheme: dark)').matches
  sheet.textContent = await css
  Object.assign(page.style, { position: 'relative', width: `${o.width}px`, height: `${o.height}px`, overflow: 'hidden', font: body.font, color: body.color, background: o.background, colorScheme: dark ? 'dark' : 'light' })
  page.append(sheet, whole)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${o.width}" height="${o.height}"><foreignObject width="100%" height="100%">${new XMLSerializer().serializeToString(page)}</foreignObject></svg>`
  const img = new Image(), canvas = document.createElement('canvas'), pen = canvas.getContext('2d')!
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
  await img.decode()
  canvas.width = o.width; canvas.height = o.height
  // The first time, the letters may only be ready after the picture is.
  pen.drawImage(img, 0, 0)
  await new Promise((r) => setTimeout(r, 60))
  pen.drawImage(img, 0, 0)
  return canvas.toDataURL('image/png')
}
