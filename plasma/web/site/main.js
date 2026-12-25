import { start } from './host.js'
import { EV } from './abi.js'
import { bridge } from './bridge.js'
import { lighting } from './light.js'
import { library } from './files.js'
import { media } from './media.js'
import { playback } from './playback.js'
import { rows } from './rows.js'
import { storage } from './storage.js'

const dark = matchMedia('(prefers-color-scheme: dark)')
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const video = document.querySelector('video')
const error = document.querySelector('#error')
const surface = document.querySelector('#surface')

let stopped = false
function warning(text, label, run) {
  if (stopped) return
  error.hidden = !text
  error.textContent = text
  if (run) {
    const button = document.createElement('button')
    button.textContent = label
    button.onclick = run
    error.append(button)
  }
}

function failed() {
  warning('Plasma stopped responding. Reload the page to continue.', 'Reload', () => location.reload())
  stopped = true
}

function keys(send) {
  const special = { ArrowUp: 63232, ArrowDown: 63233, ArrowLeft: 63234, ArrowRight: 63235, Delete: 63272, Backspace: 127, Enter: 13 }
  window.addEventListener('keydown', e => {
    if (e.defaultPrevented || e.isComposing || e.altKey || e.target.isContentEditable) return
    const edit = e.target.matches?.('input,textarea,select')
    if (e.ctrlKey || e.metaKey) {
      if (!edit && !e.shiftKey && e.key.toLowerCase() === 'a') {
        e.preventDefault()
        if (e.target.role === 'listbox') send(EV.key, 1, 97)
      }
      return
    }
    if (edit) {
      if (!e.target.isComposing?.() && (e.key === 'Enter' || (e.key === 'ArrowDown' && /search/i.test(e.target.ariaLabel)))) {
        e.preventDefault()
        send(EV.key, 0, special[e.key])
      }
      return
    }
    if (e.target.matches?.('button') && !surface.contains(e.target)) return
    if (e.shiftKey && /^Digit[123]$/.test(e.code)) {
      e.preventDefault()
      if (!e.repeat) send(EV.key, 2, '!@#'.charCodeAt(e.code.at(-1) - 1))
    } else if (e.key === '/' && !e.shiftKey) {
      e.preventDefault()
      const focus = send(EV.key, 0, 47)?.focus
      if (focus) document.querySelector(`#access input[data-id="${focus.toString(16).padStart(16, '0')}"]`)?.focus()
    } else if (e.key === ' ' && e.target.matches?.('button')) {
      e.preventDefault()
      if (!e.repeat) e.target.click()
    } else if (e.shiftKey && e.code === 'KeyV') {
      e.preventDefault()
      if (!e.repeat) send(EV.key, 2, 118)
    } else if (Object.hasOwn(special, e.key)) {
      e.preventDefault()
      send(EV.key, e.shiftKey ? 2 : 0, special[e.key])
    } else if (e.key === ' ' && !e.target.matches?.('[role="slider"]')) {
      e.preventDefault()
      if (!e.repeat) send(EV.key, 0, 32)
    }
  }, true)
}

async function fullScreen() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  } catch {
    warning('Full screen is unavailable in this browser.')
  }
}

let paint, synced
async function open({ wasm, handle }, send, resize) {
  const { write, read, json } = bridge(wasm)
  let ready = false, pending = false, closed = false
  window.addEventListener('pagehide', e => { if (!e.persisted) closed = true })
  function invalidate() {
    if (!ready || pending || document.hidden) return
    pending = true
    queueMicrotask(() => {
      pending = false
      if (!closed) send()
    })
  }
  function notify(event) {
    if (closed || stopped) return
    if (!wasm.plasma_event(handle, performance.now() / 1000, BigInt(Date.now()), ...write(JSON.stringify(event)))) {
      throw Error('Invalid player event ' + event.type)
    }
    if (event.type === 'Position') store.progress()
    if (ready) drain(event.type === 'Access')
    invalidate()
  }
  const store = await storage({
    restore: text => !!wasm.plasma_restore(handle, ...write(text)),
    snapshot: () => read(wasm.plasma_save(handle)), notify, warning,
  })
  const files = library({
    roots: json(wasm.plasma_roots(handle)), ...store, notify, warning,
    lookup(root, { path, bytes, modified }) {
      const facts = wasm.plasma_known(handle, BigInt(root), BigInt(bytes), BigInt(modified), ...write(path))
      return facts ? json(facts) : null
    },
  })
  const audio = playback({ resolve: files.resolve, notify, warning, video })
  const display = media({
    video, notify, resolve: files.resolve,
    size(slot, w, h) {
      if (closed) return
      wasm.plasma_size(handle, slot, w, h)
      invalidate()
    },
  })
  const light = lighting({ wasm, handle, read, copyHeard: audio.copyHeard, limiting: audio.limiting, refresh: invalidate })
  function drain(permissionOnly = false) {
    const batch = wasm.plasma_commands(handle)
    if (!batch) return
    for (const command of json(batch)) {
      switch (command.type) {
        case 'ChooseFolder': files.choose(); break
        case 'ChooseFiles': files.files(); break
        case 'Reconnect': files.reconnect(command.root); break
        case 'CancelScan': files.cancel(); break
        case 'Save': if (!permissionOnly) store.save(); break
        case 'Metadata': display.metadata(command); break
        case 'Clear': display.metadata(null); break
        case 'Mode': surface.dataset.mode = command.mode; break
        case 'FullScreen': fullScreen(); break
        default: audio.run(command)
      }
    }
  }
  function preferences() {
    wasm.plasma_environment(handle, Number(dark.matches) + 2 * Number(reduced.matches), performance.now() / 1000, BigInt(Date.now()))
    invalidate()
  }
  function watchScale() {
    matchMedia(`(resolution: ${devicePixelRatio}dppx)`).addEventListener('change', () => {
      resize()
      watchScale()
    }, { once: true })
  }
  paint = (frame, scale) => {
    drain()
    const flags = wasm.plasma_state(handle)
    document.body.dataset.theme = flags & 2 ? 'dark' : 'light'
    document.body.dataset.motion = flags & 4 ? 'reduced' : 'full'
    document.body.dataset.film = flags & 8 ? 'on' : 'off'
    display.paint(frame.surfaces, flags)
    light(scale)
  }
  synced = rows({ wasm, handle, json, send })
  surface.dataset.mode = 'Library'
  preferences()
  dark.onchange = reduced.onchange = preferences
  document.addEventListener('fullscreenchange', () => notify({ type: 'Filled', on: !!document.fullscreenElement }))
  watchScale()
  keys(send)
  surface.addEventListener('contextmenu', e => {
    if (e.target.matches?.('input')) return
    e.preventDefault()
    const box = surface.getBoundingClientRect()
    notify({ type: 'Menu', x: e.clientX - box.left, y: e.clientY - box.top })
  })
  ready = true
  drain()
  files.check()
}

await document.fonts.load('11px "Departure Mono"').catch(() => {})
start({ open, paint: (frame, scale) => paint(frame, scale), synced: () => synced(), failed }).catch(err => warning(err.message))
navigator.serviceWorker?.register('./offline.js').catch(() => warning('Offline playback will be available after a successful online visit.'))
