const TRIM_CAP = 4
const WRAP_HEIGHT_RATIO = 2.2

function elide(ink, text, width) {
  const chars = Array.from(text)
  let lo = 0, hi = chars.length
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2)
    if (ink.measureText(chars.slice(0, mid).join('') + '…').width <= width) lo = mid
    else hi = mid - 1
  }
  return chars.slice(0, lo).join('').trimEnd() + '…'
}

export function paintText(ink, { text, x, y, w, h, size, align, flags }, scale) {
  const left = x + align * w / 2
  const line = (s, mid) => ink.fillText(s, left, Math.round(mid * scale) / scale)
  if (ink.measureText(text).width <= w) return line(text, y + h / 2)
  if (flags & TRIM_CAP || h <= size * WRAP_HEIGHT_RATIO) return line(elide(ink, text, w), y + h / 2)
  const lines = []
  let current = ''
  for (const word of text.split(' ')) {
    const next = current ? current + ' ' + word : word
    if (current && ink.measureText(next).width > w) {
      lines.push(current)
      current = word
    } else current = next
  }
  lines.push(current)
  const step = Math.min(size * 1.25, h / lines.length)
  const first = y + (h - step * (lines.length - 1)) / 2
  lines.forEach((s, i) => line(s, first + i * step))
}
