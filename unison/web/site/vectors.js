import { CLIP, NO_CLIP, QUAD, QUAD_KIND, QUAD_OVERLAY, STRIDE } from './abi.js'
import { decodeHalf } from './render.js'

const ROUND = 1, DASH = 16, ARC = 2

const byte = c => Math.round(255 * Math.min(1, Math.max(0, c < 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055)))

function color(data, at) {
  const [r, g, b, a] = [0, 2, 4, 6].map(i => decodeHalf(data.getUint16(at + i, true)))
  return a > 0 ? `rgba(${byte(r / a)},${byte(g / a)},${byte(b / a)},${Math.min(1, a)})` : 'transparent'
}

const viewOf = bytes => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)

export function ground(frame, width, height) {
  if (!frame.count) return null
  const data = viewOf(frame.quads), [x, y, w, h] = [0, 4, 8, 12].map(i => data.getFloat32(QUAD.rect + i, true))
  if (data.getUint32(QUAD.kind, true) !== QUAD_KIND.rect || x > 0 || y > 0 || x + w < width || y + h < height) return null
  return decodeHalf(data.getUint16(QUAD.fill + 6, true)) >= 1 ? color(data, QUAD.fill) : null
}

function clip(ctx, frame, slot) {
  if (slot === NO_CLIP || (slot & 0xffff) >= frame.clipCount) return
  const data = viewOf(frame.clips), at = (slot & 0xffff) * STRIDE.clip
  const [x, y, w, h] = [0, 4, 8, 12].map(i => data.getFloat32(at + CLIP.rect + i, true))
  const radii = [0, 4, 8, 12].map(i => Math.max(0, data.getFloat32(at + CLIP.radii + i, true)))
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, radii)
  ctx.clip()
}

function curve(ctx, [x0, y0, cx, cy, x1, y1], from, to) {
  const at = t => [(1 - t) ** 2 * x0 + 2 * (1 - t) * t * cx + t * t * x1, (1 - t) ** 2 * y0 + 2 * (1 - t) * t * cy + t * t * y1]
  const mix = (a, b, t) => a + (b - a) * t
  const bend = [mix(mix(x0, cx, from), mix(cx, x1, from), to), mix(mix(y0, cy, from), mix(cy, y1, from), to)]
  ctx.moveTo(...at(from))
  ctx.quadraticCurveTo(...bend, ...at(to))
}

function stroke(ctx, data, at) {
  const f = i => data.getFloat32(at + i * 4, true)
  const [from, to, , period] = [32, 34, 36, 38].map(i => decodeHalf(data.getUint16(at + i, true)))
  const duty = data.getUint32(at + 52, true) / 255, caps = data.getUint32(at + 56, true)
  ctx.beginPath()
  if (data.getUint32(at + 60, true) === ARC) {
    const start = f(2), sweep = f(3) - start
    ctx.arc(f(0), f(1), f(4), start + sweep * from, start + sweep * to, sweep < 0)
  } else curve(ctx, [f(0), f(1), f(2), f(3), f(4), f(5)], from, to)
  ctx.lineWidth = 2 * f(6)
  ctx.lineCap = caps & ROUND ? 'round' : 'butt'
  if (caps & DASH && period > 0.01) {
    ctx.setLineDash([period * duty, period * (1 - duty)])
    ctx.lineDashOffset = from * f(7)
  }
  ctx.strokeStyle = color(data, at + 40)
  ctx.stroke()
}

function triangle(ctx, data, at) {
  const f = i => data.getFloat32(at + i * 4, true)
  ctx.beginPath()
  ctx.moveTo(f(0), f(1))
  ctx.lineTo(f(2), f(3))
  ctx.lineTo(f(4), f(5))
  ctx.closePath()
  ctx.fillStyle = color(data, at + 24)
  ctx.fill()
}

export function vectors(base, overlay) {
  let warned = false
  return (frame, scale) => {
    if (!warned && (frame.iconCount || frame.glyphCount || frame.imageCount)) {
      warned = true
      console.error('The browser does not draw icons, glyph atlases or images from the panel.')
    }
    for (const [bytes, count, stride, flags, slot, draw] of [
      [frame.tris, frame.triCount, STRIDE.tri, 52, 48, triangle],
      [frame.strokes, frame.strokeCount, STRIDE.stroke, 56, 48, stroke],
    ]) {
      if (!count) continue
      const data = viewOf(bytes)
      for (let i = 0; i < count; i++) {
        const at = i * stride, ctx = data.getUint32(at + flags, true) & QUAD_OVERLAY ? overlay : base
        ctx.save()
        ctx.setTransform(scale, 0, 0, scale, 0, 0)
        clip(ctx, frame, data.getUint32(at + slot, true))
        draw(ctx, data, at)
        ctx.restore()
      }
    }
  }
}
