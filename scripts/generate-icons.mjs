// Generates the PWA PNG icons with zero dependencies (pure Node + zlib).
// Run with: npm run icons
//
// We draw a calm teal background with a soft off-white rounded square mark,
// matching the app's palette. Maskable variant keeps the mark inside the
// safe zone so launchers can crop it to any shape.

import { deflateSync } from 'node:zlib'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const OUT_DIR = resolve(__dirname, '..', 'public', 'icons')

const BG = [13, 148, 136] // #0d9488 teal
const MARK = [240, 253, 250] // #f0fdfa near-white

// --- minimal PNG encoder -----------------------------------------------------
const crcTable = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
})()

function crc32(buf) {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function chunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii')
  const lenBuf = Buffer.alloc(4)
  lenBuf.writeUInt32BE(data.length, 0)
  const crcBuf = Buffer.alloc(4)
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0)
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf])
}

function encodePng(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 6 // color type RGBA
  // 10,11,12 = compression, filter, interlace = 0

  // Filter byte (0) prepended to each scanline.
  const stride = width * 4
  const raw = Buffer.alloc((stride + 1) * height)
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, y * stride + stride)
  }

  return Buffer.concat([
    sig,
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

// --- drawing -----------------------------------------------------------------
function roundedSquareIcon(size, markRatio) {
  const rgba = Buffer.alloc(size * size * 4)
  const inset = (size * (1 - markRatio)) / 2
  const markSize = size * markRatio
  const radius = markSize * 0.28
  const x0 = inset
  const y0 = inset
  const x1 = size - inset
  const y1 = size - inset

  const insideRounded = (px, py) => {
    if (px < x0 || px > x1 || py < y0 || py > y1) return false
    // Corner rounding
    const cx = px < x0 + radius ? x0 + radius : px > x1 - radius ? x1 - radius : px
    const cy = py < y0 + radius ? y0 + radius : py > y1 - radius ? y1 - radius : py
    const dx = px - cx
    const dy = py - cy
    return dx * dx + dy * dy <= radius * radius
  }

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4
      const px = x + 0.5
      const py = y + 0.5
      const color = insideRounded(px, py) ? MARK : BG
      rgba[i] = color[0]
      rgba[i + 1] = color[1]
      rgba[i + 2] = color[2]
      rgba[i + 3] = 255
    }
  }
  return encodePng(size, size, rgba)
}

mkdirSync(OUT_DIR, { recursive: true })

const targets = [
  { name: 'pwa-192.png', size: 192, ratio: 0.62 },
  { name: 'pwa-512.png', size: 512, ratio: 0.62 },
  // Maskable: smaller mark so it survives aggressive cropping.
  { name: 'pwa-maskable-512.png', size: 512, ratio: 0.5 },
  { name: 'apple-touch-icon.png', size: 180, ratio: 0.66 },
]

for (const t of targets) {
  const png = roundedSquareIcon(t.size, t.ratio)
  writeFileSync(resolve(OUT_DIR, t.name), png)
  console.log(`wrote icons/${t.name} (${png.length} bytes)`)
}
