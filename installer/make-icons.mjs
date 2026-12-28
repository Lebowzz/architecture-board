// Makes the icons of the shortcuts from the picture in index.html. Run it again when that picture changes:
//   node installer/make-icons.mjs
import { chromium } from 'playwright-core'
import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

const here = import.meta.dirname
const svg = decodeURIComponent(/href="data:image\/svg\+xml,([^"]+)"/.exec(await readFile(path.join(here, '../index.html'), 'utf8'))[1])
const browser = await chromium.launch({ channel: 'msedge' }).catch(() => chromium.launch({ channel: 'chrome' }))
const page = await browser.newPage(), png = {}
for (const size of [16, 24, 32, 48, 64, 128, 256, 512]) {
  await page.setViewportSize({ width: size, height: size })
  await page.setContent(`<style>*{margin:0}svg{display:block;width:100vw;height:100vh}</style>${svg}`)
  png[size] = await page.screenshot({ omitBackground: true })
}
await browser.close()

// Windows: a list of pictures, then the pictures.
const sizes = [16, 24, 32, 48, 64, 128, 256], head = Buffer.alloc(6 + 16 * sizes.length)
head.writeUInt16LE(1, 2); head.writeUInt16LE(sizes.length, 4)
let at = head.length
sizes.forEach((s, i) => {
  const o = 6 + 16 * i
  head.writeUInt8(s % 256, o); head.writeUInt8(s % 256, o + 1); head.writeUInt16LE(1, o + 4); head.writeUInt16LE(32, o + 6)
  head.writeUInt32LE(png[s].length, o + 8); head.writeUInt32LE(at, o + 12); at += png[s].length
})
await writeFile(path.join(here, 'icon.ico'), Buffer.concat([head, ...sizes.map((s) => png[s])]))

// macOS: each picture with its name and length in front.
const block = (name, data) => { const b = Buffer.alloc(8); b.write(name, 'ascii'); b.writeUInt32BE(data.length + 8, 4); return Buffer.concat([b, data]) }
await writeFile(path.join(here, 'icon.icns'), block('icns', Buffer.concat([block('ic07', png[128]), block('ic08', png[256]), block('ic09', png[512])])))
await writeFile(path.join(here, 'icon.png'), png[256])
