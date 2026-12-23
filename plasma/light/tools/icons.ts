import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { capture, rgba } from './capture.ts'
import { canvas, paste, png } from './image.ts'

const glyphs = ['Play', 'Pause', 'Previous', 'Next', 'Stop', 'Shuffle', 'Repeat', 'RepeatOne', 'Volume', 'Muted', 'Equalizer', 'Queue', 'Browser', 'Fullscreen', 'Search', 'Plus', 'Close', 'More', 'Star', 'StarEmpty', 'Chevron', 'Gear']
const sizes = [11, 14, 17, 20]
const cell = 30
const color = (r: number, g: number, b: number) => ({ r, g, b })

const shot = (dark: boolean, scale: number, part: string[]) => ({
  scale,
  sound: { bands: Array(512).fill(0), step: 0, wave: Array(128).fill(0), level: 0, bass: 0, mid: 0, high: 0, clock: 0 },
  scene: {
    w: cell*5, h: cell*sizes.length, dark, ink: color(0.36, 0.56, 1), ink2: color(1, 0.6, 0.22), lens0: color(0.05, 0.08, 0.17), lens1: color(0.02, 0.03, 0.08),
    visual: 'None', bed: false, show: 1, pointer_x: -999, pointer_y: -999, orb_x: 0, orb_y: 0, orb_r: 0, panels: [], dials: [], seek: null,
    icons: sizes.flatMap((size, row) => part.map((glyph, i) => ({ glyph, x: cell*(i + 0.5), y: cell*(row + 0.5), size, alpha: 1, ink: dark ? (row === 2 ? color(0.68, 0.83, 1) : color(0.92, 0.93, 0.95)) : color(0.08, 0.1, 0.16) }))),
  },
})

const out = resolve(process.argv[2] ?? '.')
mkdirSync(out, { recursive: true })
const zoom: Record<number, number> = { 1: 6, 2: 3, 3: 2 }
const names: string[] = []
for (const dark of [true, false]) for (const scale of [1, 2, 3]) for (let i = 0; i < glyphs.length; i += 5) {
  const name = `icons-${dark ? 'dark' : 'light'}-${scale}x-${i/5}`
  names.push(name)
  await Bun.write(`${out}/${name}.json`, JSON.stringify(shot(dark, scale, glyphs.slice(i, i + 5))))
}
const shots = await capture(out, names)
for (const theme of ['dark', 'light']) for (const scale of [1, 2, 3]) {
  const sheet = canvas(cell*5*6*5, cell*sizes.length*6)
  for (let i = 0; i < 5; i++) {
    const data = await rgba(out, `icons-${theme}-${scale}x-${i}`, 'metal')
    paste(sheet, { w: cell*5*scale, h: cell*sizes.length*scale, data }, i*cell*5*6, 0, undefined, zoom[scale]!)
  }
  await png(`${out}/icons-${theme}-${scale}x.png`, sheet)
}
console.log('hosts apart at most ' + Math.max(...names.map(n => shots[n]!.apart)) + '/255')
