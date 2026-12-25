import { start } from './host.js'
import { EV } from './abi.js'
import { audio } from './audio.js'
import { bridge } from './bridge.js'
import { microphone } from './microphone.js'
import { tone } from './tone.js'
import { sheets } from './sheets.js'
import { ground } from './vectors.js'

const SETTINGS = 'unison'
const BACKLOG = 48
const KEYS = {
  ArrowUp: 63232, ArrowDown: 63233, ArrowLeft: 63234, ArrowRight: 63235,
  Delete: 63272, Backspace: 127, Home: 63273, End: 63275,
}

const root = document.documentElement
const surface = document.querySelector('#surface')
const error = document.querySelector('#error')
const themeColor = document.querySelector('meta[name="theme-color"]')
const dark = matchMedia('(prefers-color-scheme: dark)')
const reduced = matchMedia('(prefers-reduced-motion: reduce)')

let hear = () => {}, painted = () => {}, stop = () => {}

function failed(err) {
  console.error(err)
  stop()
  surface.inert = true
  error.hidden = false
}

function store(change) {
  try {
    return change(localStorage)
  } catch {
    return null
  }
}

function keys(send) {
  window.addEventListener('keydown', e => {
    if (e.defaultPrevented || e.isComposing || e.altKey || e.ctrlKey || e.metaKey) return
    if (!Object.hasOwn(KEYS, e.key) || e.target.matches?.('input,textarea,select')) return
    e.preventDefault()
    send(EV.key, e.shiftKey ? 2 : 0, KEYS[e.key])
  }, true)
}

function open({ wasm, handle }, send, resize, scroll) {
  const updateSheets = sheets(scroll)
  const live = document.querySelector('#blood-ui-live-polite')
  const { text, floats, readText, pluck } = bridge(wasm)
  const seconds = () => performance.now() / 1000
  let closed = false, pending = false, blocks = [], shade = ''
  window.addEventListener('pagehide', e => { if (!e.persisted) closed = true })

  function refresh() {
    if (closed || pending) return
    pending = true
    queueMicrotask(() => {
      pending = false
      if (!closed) send()
    })
  }

  function report(event) {
    if (closed) return
    if (!wasm.unison_event(handle, seconds(), ...text(JSON.stringify(event)))) throw Error('Refused event ' + event.type)
    refresh()
  }

  const output = audio()
  const mic = microphone({
    input: output, report,
    tap: SINGLE ? 'data:text/javascript,' + encodeURIComponent(TAP) : URL.createObjectURL(new Blob([TAP], { type: 'text/javascript' })),
    tune(rate) {
      blocks = []
      if (!closed) wasm.unison_tune(handle, rate)
    },
    heard(block) {
      if (blocks.length === BACKLOG || blocks[0]?.channels !== block.channels) blocks = []
      blocks.push(block)
    },
  })
  const string = tone({ output, pluck, ended: id => report({ type: 'ToneEnded', id }) })

  function run(command) {
    switch (command.type) {
      case 'Listen': mic.listen(command.device); break
      case 'Rest': mic.rest(); break
      case 'Sound': string.sound(command.id, command.hz); break
      case 'Hush': string.hush(); break
      case 'Save': {
        const saved = readText(wasm.unison_save(handle))
        store(s => s.setItem(SETTINGS, saved))
        break
      }
      case 'Privacy': break
      default: throw Error('Unknown command ' + command.type)
    }
  }

  stop = () => {
    closed = true
    mic.rest()
    string.hush()
  }

  hear = now => {
    if (!blocks.length) return
    const { channels } = blocks[0], heard = blocks.map(b => b.block)
    blocks = []
    wasm.unison_hear(handle, now / 1000, channels, ...floats(heard, heard.reduce((n, b) => n + b.length, 0)))
  }

  painted = frame => {
    const scheme = wasm.unison_dark(handle) ? 'dark' : 'light'
    if (root.dataset.theme !== scheme) root.dataset.theme = scheme
    const next = ground(frame, surface.clientWidth, surface.clientHeight)
    if (next && next !== shade) root.style.background = themeColor.content = shade = next
    updateSheets(frame)
    const spoken = wasm.unison_spoken(handle)
    if (spoken) live.textContent = readText(spoken)
    const batch = wasm.unison_commands(handle)
    if (batch) JSON.parse(readText(batch)).forEach(run)
  }

  function preferences() {
    wasm.unison_environment(handle, Number(dark.matches) + 2 * Number(reduced.matches))
    refresh()
  }

  function watchScale() {
    matchMedia(`(resolution: ${devicePixelRatio}dppx)`).addEventListener('change', () => {
      resize()
      watchScale()
    }, { once: true })
  }

  const saved = store(s => s.getItem(SETTINGS))
  if (saved) wasm.unison_restore(handle, ...text(saved))
  const demo = new URLSearchParams(location.hash.slice(1)).get('demo')
  if (demo) wasm.unison_demo(handle, ...text(demo))
  preferences()
  dark.onchange = reduced.onchange = preferences
  watchScale()
  keys(send)
  surface.addEventListener('contextmenu', e => { if (!e.target.matches?.('input')) e.preventDefault() })
}

await document.fonts.load('11px "Departure Mono"').catch(() => {})
const wasm = fetch(SURFACE).then(response => {
  if (!response.ok) throw Error(`Unison could not load: HTTP ${response.status}`)
  return response.arrayBuffer()
})
start({ wasm, open, hear: now => hear(now), painted: (frame, scale) => painted(frame, scale), failed }).catch(failed)
if (!SINGLE) navigator.serviceWorker?.register('./offline.js').catch(() => {})
