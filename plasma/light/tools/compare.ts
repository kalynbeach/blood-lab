import { existsSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { capture } from './capture.ts'
import { prototype, type Case } from './prototype.ts'

const visuals = ['veil', 'trace', 'filament', 'orb', 'ripple', 'phase', 'lattice']
const colors = ['blue', 'astral', 'phosphor', 'flame', 'magenta', 'gold']
const themes = ['dark', 'light']

const sets: Record<string, Case[]> = {
  stage: themes.flatMap(theme => visuals.map((viz): Case => ({ name: `${viz}-${theme}`, mode: 'stage', query: `theme=${theme}&viz=${viz}&eq&queue` }))),
  bare: visuals.map((viz): Case => ({ name: `${viz}-bare`, mode: 'stage', query: `theme=dark&viz=${viz}` })),
  paused: themes.flatMap(theme => visuals.map((viz): Case => ({ name: `${viz}-${theme}-paused`, mode: 'stage', query: `theme=${theme}&viz=${viz}&paused` }))),
  colors: themes.flatMap(theme => visuals.flatMap(viz => colors.slice(1).map((color): Case => ({ name: `${viz}-${theme}-${color}`, mode: 'stage', query: `theme=${theme}&viz=${viz}&color=${color}`, scale: 1 })))),
  window: themes.flatMap((theme): Case[] => [
    { name: `library-${theme}`, mode: 'library', query: `theme=${theme}` },
    { name: `library-eq-${theme}`, mode: 'library', query: `theme=${theme}&eq&queue` },
    { name: `compact-${theme}`, mode: 'compact', query: `theme=${theme}` },
    { name: `press-${theme}`, mode: 'library', query: `theme=${theme}`, setup: 'ptr[0] = 48; ptr[1] = 70; L.dials[0].hot = 1; L.dials[1].press = 1; L.dials[2].hot = 1; L.dials[2].press = 1' },
    { name: `first-${theme}`, mode: 'library', query: `theme=${theme}&state=first` },
  ]),
}

const [folder, samples, ...picked] = process.argv.slice(2)
const cases = picked.flatMap(p => sets[p] ?? Object.values(sets).flat().filter(c => c.name === p))
if (!folder || !cases.length) {
  console.error('bun compare.ts FOLDER SAMPLES SET|NAME...   sets: ' + Object.keys(sets).join(', '))
  process.exit(2)
}
const out = resolve(folder)
mkdirSync(out, { recursive: true })
await prototype(out, cases.filter(c => !existsSync(`${out}/${c.name}.prototype`)))
const shots = await capture(out, cases.map(c => c.name), Number(samples))
const crew = Array.from({ length: Math.min(6, cases.length) }, () => new Worker(import.meta.dir + '/sheet.ts'))
const queue = cases.map(c => c.name)
const gaps: Record<string, { mean: number, over: number }> = {}
await Promise.all(crew.map(worker => new Promise<void>((done, fail) => {
  const next = () => {
    const name = queue.shift()
    if (name) worker.postMessage({ folder: out, name })
    else { worker.terminate(); done() }
  }
  worker.onmessage = ({ data }) => { gaps[data.name] = data; next() }
  worker.onerror = e => fail(new Error(e.message))
  next()
})))
for (const { name } of cases) {
  const s = shots[name]!, g = gaps[name]!
  console.log(`${name.padEnd(24)} mean gap ${g.mean.toFixed(3)}  over 4: ${g.over.toFixed(2)}%  metal ${s.metal.median.toFixed(2)}/${s.metal.p95.toFixed(2)}  webgpu ${s.webgpu.median.toFixed(2)}/${s.webgpu.p95.toFixed(2)}  apart ${s.apart} (${s.differing})  loops ${s.loops}`)
}
