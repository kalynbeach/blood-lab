import { withChrome } from './chrome.ts'

const page = import.meta.dir + '/../../../design/light/index.html'

export type Case = { name: string, query: string, mode: 'library' | 'compact' | 'stage', scale?: number, setup?: string }

const extract = `(() => {
  const names = { prev: 'Previous', play: 'Play', pause: 'Pause', next: 'Next', shuffle: 'Shuffle', repeat: 'Repeat', stop: 'Stop', eq: 'Equalizer', queue: 'Queue', browser: 'Browser', full: 'Fullscreen', vol: 'Volume' }
  const drawn = Object.fromEntries(Object.keys(I).map(k => { const d = document.createElement('div'); d.innerHTML = svg(k, 16); return [d.firstChild.innerHTML, names[k]] }))
  const seen = (name, k = 1) => { const v = g.getUniform(programs.window.pr, U(name)); return typeof v === 'number' ? v : Array.from(v) }
  const at = win.getBoundingClientRect()
  const [w, h] = seen('RES')
  const icons = [...win.querySelectorAll('svg')].map(s => {
    const b = s.getBoundingClientRect(), style = getComputedStyle(s)
    let alpha = 1
    for (let e = s; e !== win; e = e.parentElement) alpha *= +getComputedStyle(e).opacity
    return { glyph: drawn[s.innerHTML], x: b.x - at.x + b.width/2, y: b.y - at.y + b.height/2, size: b.width, ink: rgb(style.color), alpha }
  })
  const color = v => ({ r: v[0], g: v[1], b: v[2] })
  const seek = seen('SEEK')
  const scene = {
    w: win.w, h: win.h, dark: seen('DARK') > 0.5, ink: color(seen('INK')), ink2: color(seen('INK2')), lens0: color(seen('LENS0')), lens1: color(seen('LENS1')),
    visual: ['None', 'Veil', 'Trace', 'Filament', 'Orb', 'Ripple', 'Phase', 'Lattice'][seen('VIZ')], bed: seen('BED') > 0.5, show: seen('SHOW'),
    pointer_x: seen('PTR')[0], pointer_y: seen('PTR')[1], orb_x: seen('ORB')[0], orb_y: seen('ORB')[1], orb_r: seen('ORB')[2],
    seek: { x: seek[0], y: seek[1], w: seek[2], done: seek[3] },
    panels: L.panels.map(p => ({ at: { x: p[0], y: p[1], w: p[2], h: p[3] }, radius: p[4], glass: ['Clear', 'Deep', 'Sheet'][p[5]], bend: p[6], strip: p[7] })),
    dials: L.dials.map((_, i) => { const d = seen('D' + i), s = seen('H' + i); return { x: d[0], y: d[1], radius: d[2], cap: ['Metal', 'Clear', 'Play'][d[3] - 1], hot: s[0], press: s[1], lit: s[2], off: s[3] } }),
    icons: icons.map(i => ({ ...i, ink: color(i.ink) })),
  }
  const pixels = new Uint8Array(w*h*4), turned = new Uint8Array(w*h*4)
  g.readPixels(0, 0, w, h, g.RGBA, g.UNSIGNED_BYTE, pixels)
  for (let y = 0; y < h; y++) turned.set(pixels.subarray((h - 1 - y)*w*4, (h - y)*w*4), y*w*4)
  let text = ''
  for (let i = 0; i < turned.length; i += 32768) text += String.fromCharCode(...turned.subarray(i, i + 32768))
  const sound = { bands: Array.from(PAST), step: seen('STEP'), wave: Array(128).fill(0), level: seen('LEVEL'), bass: seen('BASS'), mid: seen('MID'), high: seen('HIGH'), clock: seen('TIME') }
  return { shot: { scene, sound, scale: devicePixelRatio }, pixels: btoa(text), clip: { x: at.x, y: at.y, width: win.w, height: win.h } }
})()`

export async function prototype(folder: string, cases: Case[]) {
  if (!cases.length) return
  await withChrome(async open => {
    for (const c of cases) {
      const view = await open(`file://${page}?t=4&${c.query}#${c.mode}`, 1300, 900, c.scale ?? 2)
      await view.run(`new Promise(done => { const wait = () => window.ready ? done() : setTimeout(wait, 20); wait() })`)
      if (c.setup) await view.run(`(() => { ${c.setup}; paint() })()`)
      const { shot, pixels, clip } = await view.run<{ shot: object, pixels: string, clip: { x: number, y: number, width: number, height: number } }>(extract)
      await Bun.write(`${folder}/${c.name}.json`, JSON.stringify(shot))
      await Bun.write(`${folder}/${c.name}.prototype`, Buffer.from(pixels, 'base64'))
      await view.shot(`${folder}/${c.name}.page.png`, clip)
      await view.close()
    }
  })
}
