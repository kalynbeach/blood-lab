import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { capture } from './capture.ts'

const visuals = ['Veil', 'Trace', 'Filament', 'Orb', 'Ripple', 'Phase', 'Lattice']
const rows = 32
const sounds = {
  full: () => 1,
  comb: (row: number, i: number) => (row + i) % 2,
  quiet: () => 0.2,
}
const windows = [
  { w: 480, h: 360, scale: 1 },
  { w: 1180, h: 760, scale: 1 },
  { w: 1180, h: 760, scale: 2 },
  { w: 1920, h: 1080, scale: 1 },
]
const color = (r: number, g: number, b: number) => ({ r, g, b })
const wave = Array.from({ length: 128 }, (_, i) => Math.sin(i*2.4))

const out = resolve(process.argv[2] ?? '.')
mkdirSync(out, { recursive: true })
const names: string[] = []
for (const visual of visuals) for (const [sound, band] of Object.entries(sounds)) for (const { w, h, scale } of windows) {
  const panel = (x: number, y: number, width: number, height: number, glass: string) => ({ at: { x: x*w, y: y*h, w: width*w, h: height*h }, radius: 18, glass, bend: 26, strip: 0 })
  const level = sound === 'quiet' ? 0.2 : 1
  const name = `${visual.toLowerCase()}-${sound}-${w}-${scale}x`
  names.push(name)
  await Bun.write(`${out}/${name}.json`, JSON.stringify({
    scale,
    sound: { bands: Array.from({ length: rows*16 }, (_, i) => band(i >> 4, i & 15)), step: 0.5, wave: wave.map(v => v*level), level, bass: level, mid: level, high: level, clock: 4 },
    scene: {
      w, h, dark: true, ink: color(0.36, 0.56, 1), ink2: color(1, 0.6, 0.22), lens0: color(0.05, 0.08, 0.17), lens1: color(0.02, 0.03, 0.08),
      visual, bed: false, show: 1, pointer_x: w*0.3, pointer_y: h*0.5, orb_x: w*0.5, orb_y: h*0.45, orb_r: h*0.28, dials: [], seek: null, icons: [],
      panels: [panel(0.02, 0.05, 0.3, 0.6, 'Sheet'), panel(0.35, 0.05, 0.3, 0.6, 'Clear'), panel(0.68, 0.05, 0.3, 0.6, 'Sheet'), panel(0.02, 0.7, 0.6, 0.28, 'Deep'), panel(0.64, 0.7, 0.34, 0.28, 'Clear')],
    },
  }))
}
const shots = await capture(out, names)
for (const visual of visuals) {
  const [name, loops] = names.filter(n => n.startsWith(visual.toLowerCase() + '-')).map(n => [n, shots[n]!.loops] as const).sort((a, b) => b[1] - a[1])[0]!
  console.log(`${visual.padEnd(9)} worst pixel ${String(loops).padStart(3)} of 256 loop steps  (${name})`)
}
console.log('hosts apart at most ' + Math.max(...names.map(n => shots[n]!.apart)) + '/255')
