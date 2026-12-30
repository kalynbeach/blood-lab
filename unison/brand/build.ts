import { mkdtempSync, mkdirSync, rmSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core@1.58.2'

const signal = 'oklch(0.88 0.15 146)'
const tau = 2 * Math.PI
const petals = 6
const pluck = 0.23
const age = 1.2
const partials = [1, 1, -1, -1, 1].map((sign, i) =>
  sign * Math.abs(Math.sin((i + 1) * Math.PI * pluck)) / (i + 1) ** 1.2 * Math.exp(-0.3 * i * age)
)

function contour(base: number, swing: number, steps: number, harmonics: number) {
  const amplitudes = partials.slice(0, harmonics)
  function wave(angle: number) {
    return amplitudes.reduce((sum, amplitude, i) => sum + amplitude * Math.cos((i + 1) * angle), 0)
  }

  const samples = Array.from({ length: 256 }, (_, i) => wave(tau * i / 256))
  const high = Math.max(...samples)
  const low = Math.min(...samples)

  const points = Array.from({ length: petals * steps }, (_, i) => {
    const angle = tau * i / (petals * steps)
    const level = 2 * (wave(petals * angle) - low) / (high - low) - 1
    const r = base + swing * level
    return [Math.round(r * Math.sin(angle) * 10) / 10, Math.round(-r * Math.cos(angle) * 10) / 10].join(',')
  })
  return 'M' + points.join(' ') + 'Z'
}

function drawing(size: number) {
  if (size <= 16) return { rings: 1, weight: 69, steps: 20, harmonics: 1 }
  if (size <= 32) return { rings: 2, weight: 32, steps: 32, harmonics: 2 }
  if (size <= 64) return { rings: 3, weight: 20, steps: 48, harmonics: 3 }
  if (size <= 128) return { rings: 4, weight: 14, steps: 64, harmonics: 5 }
  return { rings: 6, weight: 9, steps: 128, harmonics: 5 }
}

type Surface = 'mac' | 'web' | 'touch' | 'maskable' | 'favicon'

function icon(size: number, surface: Surface) {
  const { rings, weight, steps, harmonics } = drawing(size)
  const tile = surface === 'mac' ? 2 * Math.round(size * 412 / 1024) : size
  const inset = (size - tile) / 2
  const radius = tile * (surface === 'maskable' ? 0.38 : size <= 32 ? 0.435 : 0.414)
  const scale = radius / (259 + weight / 2)
  const backdrop = surface === 'touch' || surface === 'maskable'
    ? '<rect width="100%" height="100%"/>'
    : `<path transform="translate(${inset} ${inset}) scale(${tile / 100})" d="M35 0H65C78 0 84 0 90 4S100 14 100 35V65C100 86 96 92 90 96S78 100 65 100H35C22 100 16 100 10 96S0 86 0 65V35C0 14 4 8 10 4S22 0 35 0Z"/>`
  const traces = Array.from({ length: rings }, (_, i) => {
    const t = i / rings
    const path = contour(222 - 130 * t, 37 - 28 * t, steps, harmonics)
    return `<path stroke-width="${weight * (1 - 0.24 * t)}" d="${path}"/>`
  })
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  ${backdrop}
  <g transform="translate(${size / 2} ${size / 2}) scale(${scale})" fill="${signal}">
    <path d="${contour(92, 9, steps, harmonics)}"/>
    <g fill="none" stroke="${signal}" stroke-linejoin="round">
      ${traces.join('\n      ')}
    </g>
  </g>
</svg>
`
}

const dir = import.meta.dir
const work = mkdtempSync(join(tmpdir(), 'unison-'))
const iconset = join(work, 'Unison.iconset')
const evidence = join(dir, '../.evidence/brand')
const executablePath = Bun.env.CHROME_BIN ?? join(homedir(),
  'Library/Caches/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-mac-arm64/chrome-headless-shell')
const browser = await chromium.launch({ executablePath })
try {
  mkdirSync(iconset)
  mkdirSync(evidence, { recursive: true })
  const page = await browser.newPage()
  const proofs: { label: string, src: string, size: number }[] = []
  async function proof(label: string, path: string, size: number) {
    const bytes = Buffer.from(await Bun.file(path).arrayBuffer())
    const mime = path.endsWith('.svg') ? 'svg+xml' : 'png'
    proofs.push({ label, size, src: `data:image/${mime};base64,${bytes.toString('base64')}` })
  }

  async function render(size: number, surface: Surface) {
    const png = await page.evaluate(async ({ size, svg }) => {
      const image = new Image()
      image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = size
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('Canvas unavailable')
      ctx.drawImage(image, 0, 0)
      return canvas.toDataURL()
    }, { size, svg: icon(size, surface) })
    return Buffer.from(png.slice(png.indexOf(',') + 1), 'base64')
  }

  const favicon = join(dir, 'favicon.svg')
  await Bun.write(favicon, icon(16, 'favicon'))
  await proof('Favicon', favicon, 16)
  const slots = new Map<number, string>()
  for (const points of [16, 32, 128, 256, 512]) {
    for (const density of [1, 2]) {
      const size = points * density
      const file = `icon_${points}x${points}${density === 2 ? '@2x' : ''}.png`
      await Bun.write(join(iconset, file), await render(size, 'mac'))
      slots.set(size, file)
    }
  }
  const icns = join(dir, 'Unison.icns')
  const unpacked = join(work, 'Proof.iconset')
  for (const args of [['icns', iconset, '-o', icns], ['iconset', icns, '-o', unpacked]]) {
    const result = Bun.spawnSync(['iconutil', '-c', ...args])
    if (result.exitCode) throw new Error(result.stderr.toString())
  }
  for (const [size, file] of slots) await proof('macOS', join(unpacked, file), size)
  for (const [surface, size, file] of [
    ['touch', 180, 'apple-touch-icon.png'],
    ['web', 192, 'icon-192.png'],
    ['web', 512, 'icon-512.png'],
    ['maskable', 512, 'icon-maskable-512.png'],
  ] as const) {
    const path = join(dir, file)
    await Bun.write(path, await render(size, surface))
    await proof(surface, path, size)
  }

  const sheets = await page.evaluate(async proofs => {
    const originals: string[] = []
    const canvas = document.createElement('canvas')
    canvas.width = 1024
    canvas.height = 208 * proofs.length
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas unavailable')
    ctx.font = '15px -apple-system, sans-serif'
    for (const [index, { src, label, size }] of proofs.entries()) {
      const image = new Image()
      image.src = src
      await image.decode()
      if (image.width !== size || image.height !== size) throw new Error(label + ' dimensions')
      const native = document.createElement('canvas')
      native.width = size * 2
      native.height = size
      const actual = native.getContext('2d')
      if (!actual) throw new Error('Canvas unavailable')
      const y = index * 208
      for (const x of [0, 512]) {
        ctx.fillStyle = x ? '#212125' : '#f4f4f5'
        ctx.fillRect(x, y, 512, 208)
        const left = x ? size : 0
        actual.fillStyle = ctx.fillStyle
        actual.fillRect(left, 0, size, size)
        actual.drawImage(image, left, 0)
        ctx.fillStyle = x ? '#eee' : '#111'
        ctx.fillText(label, x + 24, y + 98)
        ctx.fillText(size + ' px', x + 24, y + 120)
        const side = Math.min(size, 160)
        ctx.imageSmoothingEnabled = true
        ctx.imageSmoothingQuality = 'high'
        ctx.drawImage(image, x + 196 - side / 2, y + 104 - side / 2, side, side)
        ctx.imageSmoothingEnabled = false
        const crop = Math.min(size, 96)
        const top = Math.max(0, Math.round(size * (label === "macOS" ? 0.17 : 0.09) - crop / 5))
        ctx.drawImage(native, left + (size - crop) / 2, top, crop, crop, x + 304, y + 8, 192, 192)
      }
      originals.push(native.toDataURL())
    }
    return [canvas.toDataURL(), ...originals]
  }, proofs)
  for (const [index, data] of sheets.entries()) {
    const name = index === 0 ? 'sheet' : 'native-' + index
    await Bun.write(join(evidence, name + '.png'), Buffer.from(data.slice(data.indexOf(',') + 1), 'base64'))
  }
} finally {
  await browser.close()
  rmSync(work, { recursive: true, force: true })
}
