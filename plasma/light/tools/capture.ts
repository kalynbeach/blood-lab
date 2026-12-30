import { resolve } from 'node:path'
import { withChrome, type Page } from './chrome.ts'

export type Scene = { scene: { w: number, h: number }, scale: number }
export type Timing = { median: number, p95: number, samples: number }
export type Capture = { metal: Timing, webgpu: Timing, apart: number, differing: number, loops: number }

const tools = import.meta.dir
const warm = 30

export const rgba = async (folder: string, name: string, host: string) => new Uint8Array(await Bun.file(`${folder}/${name}.${host}`).arrayBuffer())

const timing = (times: number[]): Timing => {
  const kept = times.slice(Math.min(warm, times.length - 1)).sort((a, b) => a - b)
  return { median: kept[kept.length >> 1]!, p95: kept[Math.floor(kept.length*0.95)]!, samples: kept.length }
}

export function serve(folder: string) {
  return Bun.serve({
    hostname: '127.0.0.1', port: 0,
    async fetch(request) {
      const path = decodeURIComponent(new URL(request.url).pathname)
      if (path === '/') return new Response('<!doctype html><script src="gpu.js"></script>', { headers: { 'content-type': 'text/html' } })
      if (path === '/gpu.js') return new Response(Bun.file(tools + '/gpu.js'))
      if (!/^\/[\w.-]+$/.test(path)) return new Response(null, { status: 404 })
      if (request.method === 'POST') {
        await Bun.write(folder + path, await request.arrayBuffer())
        return new Response(null)
      }
      return new Response(Bun.file(folder + path))
    },
  })
}

export async function capture(folder: string, names: string[], samples = 0): Promise<Record<string, Capture>> {
  const total = samples ? warm + samples : 1
  await Bun.write(folder + '/light.wgsl', Bun.file(tools + '/../light.wgsl'))
  const binary = folder + '/light_metal'
  const build = Bun.spawnSync(['blood', 'build', 'light_metal.main', '-o', binary], { cwd: tools, stdout: 'inherit', stderr: 'inherit' })
  if (build.exitCode) throw new Error('light_metal did not build')
  const metal = Bun.spawnSync([binary, folder, String(total), ...names], { stdout: 'inherit', stderr: 'inherit' })
  if (metal.exitCode) throw new Error('light_metal failed with ' + metal.exitCode)
  const server = serve(folder)
  try {
    const web = await withChrome(async open => {
      const run = async (count: boolean) => {
        const page: Page = await open(server.url.href, 400, 300, 1)
        const out: Record<string, { times: number[], loops: number }> = {}
        for (const name of names) out[name] = await page.run(`draw(${JSON.stringify(name)}, ${count ? 1 : total}, ${count})`)
        await page.close()
        return out
      }
      return { frames: await run(false), counts: await run(true) }
    })
    const out: Record<string, Capture> = {}
    for (const name of names) {
      const [a, b] = await Promise.all([rgba(folder, name, 'metal'), rgba(folder, name, 'webgpu')])
      const frame = await Bun.file(`${folder}/${name}.frame`).arrayBuffer()
      const [w, h] = new Float32Array(frame)
      const expected = w * h * 4
      if (!expected || a.length !== expected || b.length !== expected) {
        throw new Error(`${name} expected ${expected} RGBA bytes, got ${a.length} from Metal and ${b.length} from WebGPU`)
      }
      let apart = 0, differing = 0
      for (let i = 0; i < a.length; i++) {
        const d = Math.abs(a[i]! - b[i]!)
        if (d > apart) apart = d
        if (d > 2) differing++
      }
      out[name] = { metal: timing(JSON.parse(await Bun.file(`${folder}/${name}.metal.times`).text())), webgpu: timing(web.frames[name]!.times), apart, differing, loops: web.counts[name]!.loops }
    }
    return out
  } finally {
    server.stop(true)
  }
}

if (import.meta.main) {
  const [folder, samples, ...names] = process.argv.slice(2)
  if (!folder || !names.length) {
    console.error('bun capture.ts FOLDER SAMPLES NAME...   reads FOLDER/NAME.json, writes NAME.metal and NAME.webgpu as RGBA bytes')
    process.exit(2)
  }
  const shots = await capture(resolve(folder), names, Number(samples))
  for (const [name, s] of Object.entries(shots)) {
    console.log(`${name}: metal ${s.metal.median.toFixed(2)}/${s.metal.p95.toFixed(2)} ms, webgpu ${s.webgpu.median.toFixed(2)}/${s.webgpu.p95.toFixed(2)} ms (median/p95 of ${s.metal.samples} warm), hosts apart ${s.apart}/255, ${s.differing} over 2, ${s.loops} loops`)
  }
}
