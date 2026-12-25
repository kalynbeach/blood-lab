import { CLIP, NO_CLIP, QUAD, QUAD_KIND, QUAD_OVERLAY, STRIDE } from './abi.js'
import { decodeHalf } from './render.js'

const ROUND = 1, DASH = 16, ARC = 2, BAND = 0xff00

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

function bend([x0, y0, cx, cy, x1, y1], from, to) {
  const at = t => [(1 - t) ** 2 * x0 + 2 * (1 - t) * t * cx + t * t * x1, (1 - t) ** 2 * y0 + 2 * (1 - t) * t * cy + t * t * y1]
  const mix = (a, b, t) => a + (b - a) * t
  return [...at(from), mix(mix(x0, cx, from), mix(cx, x1, from), to), mix(mix(y0, cy, from), mix(cy, y1, from), to), ...at(to)]
}

const like = (data, a, b, words) => words.every(i => data.getUint32(a + i, true) === data.getUint32(b + i, true))

function strokes(data, i, count, begin) {
  const near = (a, b) => Math.abs(a - b) < 0.001
  while (i < count) {
    const at = i * STRIDE.stroke, f = k => data.getFloat32(at + k * 4, true), ctx = begin(at)
    const [from, to, , period] = [32, 34, 36, 38].map(k => decodeHalf(data.getUint16(at + k, true)))
    const duty = data.getUint32(at + 52, true) / 255, caps = data.getUint32(at + 56, true), dashed = caps & DASH && period > 0.01
    if (data.getUint32(at + 60, true) === ARC) {
      const start = f(2), sweep = f(3) - start
      ctx.arc(f(0), f(1), f(4), start + sweep * from, start + sweep * to, sweep < 0)
      i++
    } else {
      let [x0, y0, cx, cy, x1, y1] = bend([0, 1, 2, 3, 4, 5].map(f), from, to)
      const first = [x0, y0]
      ctx.moveTo(x0, y0)
      ctx.quadraticCurveTo(cx, cy, x1, y1)
      for (i++; i < count && !dashed && from === 0 && to === 1; i++) {
        const next = i * STRIDE.stroke, g = k => data.getFloat32(next + k * 4, true)
        if (!like(data, at, next, [24, 32, 36, 40, 44, 48, 52, 56, 60]) || !near(g(0), x1) || !near(g(1), y1)) break
        ctx.quadraticCurveTo(g(2), g(3), x1 = g(4), y1 = g(5))
      }
      if (near(x1, first[0]) && near(y1, first[1])) ctx.closePath()
    }
    ctx.lineWidth = 2 * f(6)
    ctx.lineCap = caps & ROUND ? 'round' : 'butt'
    ctx.setLineDash(dashed ? [period * duty, period * (1 - duty)] : [])
    ctx.lineDashOffset = dashed ? from * f(7) : 0
    ctx.strokeStyle = color(data, at + 40)
    ctx.stroke()
  }
}

function triangles(data, i, count, begin) {
  while (i < count) {
    const at = i * STRIDE.tri, ctx = begin(at)
    do {
      const f = k => data.getFloat32(i * STRIDE.tri + k * 4, true)
      ctx.moveTo(f(0), f(1))
      ctx.lineTo(f(2), f(3))
      ctx.lineTo(f(4), f(5))
      ctx.closePath()
      i++
    } while (i < count && like(data, at, i * STRIDE.tri, [24, 28, 48, 52]))
    ctx.fillStyle = color(data, at + 24)
    ctx.fill()
  }
}

const plans = new WeakMap()
let warned = false

function plan(frame) {
  if (plans.has(frame)) return plans.get(frame)
  if (!warned && (frame.iconCount || frame.glyphCount || frame.imageCount)) {
    warned = true
    console.error('The browser does not draw icons, glyph atlases or images from the panel.')
  }
  const runs = []
  for (const [bytes, count, stride, flags, paint] of [[frame.tris, frame.triCount, STRIDE.tri, 52, triangles], [frame.strokes, frame.strokeCount, STRIDE.stroke, 56, strokes]]) {
    if (!count) continue
    const data = viewOf(bytes)
    for (let i = 0; i < count; i++) {
      const word = data.getUint32(i * stride + flags, true), band = (word & BAND) >>> 8, over = !!(word & QUAD_OVERLAY), last = runs.at(-1)
      if (last?.paint === paint && last.band === band && last.over === over) last.to = i + 1
      else runs.push({ paint, data, band, over, from: i, to: i + 1 })
    }
  }
  plans.set(frame, runs)
  return runs
}

export const topBand = (frame, over) => plan(frame).reduce((top, run) => run.over === over ? Math.max(top, run.band) : top, 0)

export function paintVectors(ctx, frame, band, over, scale) {
  for (const { paint, data, from, to, ...run } of plan(frame)) {
    if (run.band !== band || run.over !== over) continue
    ctx.save()
    paint(data, from, to, at => {
      ctx.restore()
      ctx.save()
      ctx.setTransform(scale, 0, 0, scale, 0, 0)
      clip(ctx, frame, data.getUint32(at + 48, true))
      ctx.beginPath()
      return ctx
    })
    ctx.restore()
  }
}
