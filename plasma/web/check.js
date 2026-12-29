import assert from 'node:assert/strict'
import { chmod, mkdir, mkdtemp, rm } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { serve } from './serve.ts'

const linux = process.platform === 'linux'
const shell = Bun.env.CHROMIUM_HEADLESS_SHELL ?? join(homedir(), linux
  ? '.cache/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-linux64/chrome-headless-shell'
  : 'Library/Caches/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-mac-arm64/chrome-headless-shell')
if (!await Bun.file(shell).exists()) throw Error('Set CHROMIUM_HEADLESS_SHELL to chrome-headless-shell')
const basic = Bun.argv.includes('--shell')
const profile = await mkdtemp(join(tmpdir(), 'plasma-headless-'))
const gpu = linux
  ? ['--enable-unsafe-webgpu', '--use-webgpu-adapter=opengles', '--force-webgpu-compat', '--use-gl=angle', '--use-angle=gl']
  : ['--use-angle=metal']
if (linux && Bun.env.GITHUB_ACTIONS) gpu.push('--no-sandbox')
const browser = Bun.spawn([shell, '--remote-debugging-port=0', '--mute-audio', ...gpu, '--enable-gpu',
  '--ignore-gpu-blocklist', '--window-size=1180,760', '--user-data-dir=' + profile, 'about:blank'], { stderr: 'pipe' })
const isolated = serve(0), plain = serve(0, false)
let another = true
const mixed = Bun.serve({
  hostname: '127.0.0.1', port: 0,
  async fetch(request) {
    const response = await isolated.fetch(request)
    return another && request.url.endsWith('/scan.js') ? new Response(await response.text() + '\n', { headers: response.headers }) : response
  },
})
const origins = [isolated.url.origin, plain.url.origin, mixed.url.origin]
const external = new Set(), errors = []
const film = await Bun.file(new URL('./fixtures/red-signal.mp4', import.meta.url)).bytes()
const timeout = setTimeout(() => browser.kill(), 55000)

async function connect() {
  let endpoint = ''
  for await (const bytes of browser.stderr) {
    endpoint += new TextDecoder().decode(bytes)
    if (/ws:\/\/\S+/.test(endpoint)) break
  }
  const url = endpoint.match(/ws:\/\/\S+/)?.[0]
  if (!url) throw Error('Chromium did not start: ' + endpoint)
  const port = new URL(url).port
  const pages = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json()
  const socket = new WebSocket(pages.find(page => page.type === 'page').webSocketDebuggerUrl)
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject })
  let serial = 0
  const requests = new Map()
  socket.onmessage = ({ data }) => {
    const { id, error, result, method, params } = JSON.parse(data)
    if (method === 'Runtime.exceptionThrown') errors.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text)
    if (method === 'Runtime.consoleAPICalled' && params.type === 'error') errors.push(params.args.map(x => x.description ?? x.value).join(' '))
    if (method === 'Network.requestWillBeSent') {
      const url = new URL(params.request.url)
      if (/^https?:/.test(url.protocol) && !origins.includes(url.origin)) external.add(url.origin)
    }
    if (error) requests.get(id)?.reject(Error(error.message))
    else requests.get(id)?.resolve(result)
    requests.delete(id)
  }
  socket.onclose = () => { for (const { reject } of requests.values()) reject(Error('Chromium exited')) }
  return (method, params = {}) => new Promise((resolve, reject) => {
    requests.set(++serial, { resolve, reject })
    socket.send(JSON.stringify({ id: serial, method, params }))
  })
}

function instrument(film) {
  window.framesDrawn = 0
  const frame = requestAnimationFrame
  window.requestAnimationFrame = cb => frame(time => { framesDrawn++; cb(time) })
  window.moves = ms => new Promise(done => {
    const end = performance.now() + ms
    let before = framesDrawn, streak = 0
    const look = () => {
      streak = framesDrawn > before ? streak + 1 : 0
      before = framesDrawn
      if (streak >= 12 || performance.now() > end) done(streak >= 12)
      else frame(look)
    }
    frame(look)
  })
  if (location.search.includes('still')) Object.defineProperty(navigator, 'gpu', { value: undefined })
  if (navigator.gpu) {
    window.submissions = 0
    const submit = GPUQueue.prototype.submit
    GPUQueue.prototype.submit = function (...args) {
      submit.apply(this, args)
      submissions++
    }
    const request = GPUAdapter.prototype.requestDevice
    GPUAdapter.prototype.requestDevice = async function (...args) {
      return window.device = await request.apply(this, args)
    }
  }
  window.events = []
  const instantiate = WebAssembly.instantiate
  WebAssembly.instantiate = async (...args) => {
    const result = await instantiate(...args)
    const e = result.instance?.exports
    if (!e?.plasma_event) return result
    const exports = {
      ...e,
      plasma_event(handle, time, now, ptr, len) {
        events.push(JSON.parse(new TextDecoder().decode(new Uint8Array(e.memory.buffer, ptr, len))))
        return e.plasma_event(handle, time, now, ptr, len)
      },
      step_surface(...args) {
        if (window.fault) throw new WebAssembly.RuntimeError('unreachable')
        return e.step_surface(...args)
      },
    }
    return { ...result, instance: { exports } }
  }
  window.wav = (seconds, extra = []) => {
    const audioBytes = 48000 * 4 * seconds
    const data = new Uint8Array(44 + audioBytes + extra.length)
    const view = new DataView(data.buffer)
    data.set(new TextEncoder().encode('RIFF    WAVEfmt                     data'))
    for (const [offset, value] of [[4, data.length-8], [16, 16], [24, 48000], [28, 192000], [40, audioBytes]]) view.setUint32(offset, value, true)
    for (const [offset, value] of [[20, 1], [22, 2], [32, 4], [34, 16]]) view.setUint16(offset, value, true)
    for (let i = 0; i < audioBytes / 2; i++) view.setInt16(44 + i * 2, 6000 * Math.sin((i >> 1) * .05), true)
    data.set(extra, 44 + audioBytes)
    return data
  }
  window.drop = (...files) => {
    const dataTransfer = new DataTransfer()
    for (const [name, seconds, lastModified] of files) {
      const bytes = name.endsWith('.mp4') ? new Uint8Array(film) : seconds ? wav(seconds) : new Uint8Array()
      dataTransfer.items.add(new File([bytes], name, { lastModified }))
    }
    dispatchEvent(new DragEvent('drop', { dataTransfer, cancelable: true }))
  }
  window.rows = list => [...document.querySelectorAll('[role="listbox"][aria-label="' + list + '"] [role="option"]')]
  window.btn = pattern => [...document.querySelectorAll('#surface button')].find(b => pattern.test(b.ariaLabel))
  window.showDirectoryPicker = async ({ title = 'Ivory Orbit' } = {}) => {
    const root = await navigator.storage.getDirectory()
    const dir = await root.getDirectoryHandle('Observatory', { create: true })
    const album = await dir.getDirectoryHandle('Satellite', { create: true })
    const file = await album.getFileHandle('Ivory Orbit.wav', { create: true })
    const stream = await file.createWritable()
    const canvas = new OffscreenCanvas(48, 48)
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#0088ff'
    ctx.fillRect(0, 0, 48, 48)
    const png = new Uint8Array(await (await canvas.convertToBlob()).arrayBuffer())
    const utf8 = text => [...new TextEncoder().encode(text)]
    const frame = (name, bytes) => [...utf8(name), 0, 0, bytes.length >> 8, bytes.length & 255, 0, 0, ...bytes]
    const tags = [
      ...frame('TIT2', [3, ...utf8(title)]),
      ...frame('TPE1', [3, ...utf8('Northern Glass')]),
      ...frame('APIC', [0, ...utf8('image/png'), 0, 3, 0, ...png]),
    ]
    const id3 = [...utf8('ID3'), 3, 0, 0, 0, 0, tags.length >> 7, tags.length & 127, ...tags]
    const chunk = [...utf8('id3 '), ...[0, 8, 16, 24].map(shift => id3.length >> shift & 255), ...id3, ...id3.length % 2 ? [0] : []]
    await stream.write(wav(8, chunk))
    await stream.close()
    const clip = await (await dir.getFileHandle('Red Signal.mp4', { create: true })).createWritable()
    await clip.write(new Uint8Array(film))
    await clip.close()
    await album.getFileHandle('Unreadable.wav', { create: true })
    await album.getFileHandle('Skip.txt', { create: true })
    return dir
  }
  FileSystemDirectoryHandle.prototype.queryPermission = async () => sessionStorage.ask ? 'prompt' : 'granted'
  FileSystemDirectoryHandle.prototype.requestPermission = async () => { sessionStorage.removeItem('ask'); return 'granted' }
  if (location.search === '?read-error') {
    const getAll = IDBObjectStore.prototype.getAll
    IDBObjectStore.prototype.getAll = function (...args) {
      const request = getAll.apply(this, args)
      if (this.name === 'library') this.transaction.abort()
      return request
    }
  }
  window.library = async change => {
    const db = await new Promise(resolve => { indexedDB.open('plasma').onsuccess = e => resolve(e.target.result) })
    const tx = db.transaction('library', 'readwrite')
    const store = tx.objectStore('library')
    const versions = store.getAllKeys(IDBKeyRange.bound([0], [Infinity]))
    versions.onsuccess = () => change(store, versions.result.map(([version]) => version))
    return new Promise((resolve, reject) => {
      tx.oncomplete = () => { db.close(); resolve() }
      tx.onabort = reject
    })
  }
}

try {
  const call = await connect()
  await call('Page.enable')
  await call('Runtime.enable')
  await call('Network.enable')
  await call('Page.addScriptToEvaluateOnNewDocument', { source: `(${instrument})(${JSON.stringify([...film])})` })
  const run = async expression => {
    const { result, exceptionDetails } = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true })
    if (exceptionDetails) throw Error(exceptionDetails.exception?.description ?? exceptionDetails.text)
    return result.value
  }
  async function until(condition) {
    for (let attempt = 0; attempt < 150; attempt++) {
      if (errors.length) throw Error(errors.join('\n'))
      if (await run('Boolean(' + condition + ')').catch(() => false)) return
      await Bun.sleep(40)
    }
    throw Error('Timed out waiting for ' + condition + ' ' + JSON.stringify(await run('[document.querySelector("#error")?.textContent, [...document.querySelectorAll("button")].map(b => b.ariaLabel),events.slice(-4)]')))
  }
  async function visit(url) {
    await call('Page.navigate', { url })
    await until(`location.href === ${JSON.stringify(url)} && document.body?.dataset.motion && navigator.serviceWorker.controller`)
  }
  async function key(key, code, modifiers = 0) {
    for (const type of ['keyDown', 'keyUp']) await call('Input.dispatchKeyEvent', { type, key, code, modifiers })
  }
  async function mode(n) {
    await key('!@#'[n-1], 'Digit' + n, 8)
    await until(`document.querySelector('#surface').dataset.mode === '${['Library', 'Compact', 'Stage'][n-1]}'`)
  }
  async function click(x, y, options = {}) {
    for (const type of ['mousePressed', 'mouseReleased']) await call('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1, ...options })
  }
  async function shade(x, y) {
    const { data } = await call('Page.captureScreenshot', { format: 'png' })
    return run(`(async () => {
      const bytes = Uint8Array.from(atob('${data}'), c => c.charCodeAt(0))
      const image = await createImageBitmap(new Blob([bytes]))
      const context = new OffscreenCanvas(image.width, image.height).getContext('2d')
      context.drawImage(image, 0, 0)
      return [...context.getImageData(image.width * ${x}, image.height * ${y}, 1, 1).data]
    })()`)
  }
  async function idle() {
    const deadline = performance.now() + 1500
    let count = await run('framesDrawn')
    while (performance.now() + 350 < deadline) {
      await Bun.sleep(350)
      const next = await run('framesDrawn')
      if (next === count) return
      count = next
    }
    await Bun.sleep(Math.max(0, deadline - performance.now()))
    count = await run('framesDrawn')
    await Bun.sleep(350)
    assert.equal(await run('framesDrawn'), count, 'idle frames')
  }
  await visit(isolated.url.href)
  assert.equal(await run('crossOriginIsolated'), true)
  await until('!document.querySelector("#light").hidden')
  await run('window.first = device; device.destroy()')
  await until('device !== first && !document.querySelector("#light").hidden')
  await call('Emulation.setDeviceMetricsOverride', { width: 940, height: 682, deviceScaleFactor: 2, mobile: false })
  await until('["back","light","labels"].every(id=>document.getElementById(id).width===1880)')
  await call('Emulation.setDeviceMetricsOverride', { width: 940, height: 682, deviceScaleFactor: 1, mobile: false })
  await until('document.getElementById("light").width===940')
  await call('Emulation.clearDeviceMetricsOverride')
  await call('Emulation.setEmulatedMedia', { features: [{name:'prefers-color-scheme',value:'dark'}, {name:'prefers-reduced-motion',value:'reduce'}] })
  await until('document.body.dataset.theme==="dark" && document.body.dataset.motion==="reduced"')
  await mode(2)
  await mode(3)
  await key('f', 'KeyF')
  await until('document.fullscreenElement && btn(/^exit full screen/i)')
  await key('f', 'KeyF')
  await until('!document.fullscreenElement && btn(/^enter full screen/i)')
  await run('btn(/^enter full screen/i).click()')
  await until('document.fullscreenElement && btn(/^exit full screen/i)')
  await run('document.exitFullscreen()')
  await until('!document.fullscreenElement && btn(/^enter full screen/i)')
  await run('document.documentElement.requestFullscreen = async () => { throw TypeError() }; btn(/full screen/i).click()')
  await until('document.querySelector("#error").textContent.includes("Full screen is unavailable")')
  await mode(1)
  await run('document.querySelector("#surface").focus(); btn(/^settings/i).click()')
  await until('document.activeElement.closest("#access-overlay")')
  await run('window.held = document.activeElement')
  await key('@', 'Digit2', 8)
  await key('/', 'Slash')
  assert.equal(await run('document.querySelector("#surface").dataset.mode === "Library" && document.activeElement === held'), true, 'shortcuts behind an open sheet')
  await key('Escape', 'Escape')
  await until('!document.querySelector("#access-overlay button")')
  assert.equal(await run(`dispatchEvent(new KeyboardEvent('keydown',{key:'r',ctrlKey:true,cancelable:true}))`), true)
  await idle()
  console.info('WebGPU recovery, resize, scale, appearance, reduced motion, three modes, full screen by key and button and when refused, shortcuts held behind a sheet, browser shortcut, 0 idle frames')
  let videoFacts
  if (!basic) {
    const { nodes } = await call('Accessibility.getFullAXTree')
    assert(nodes.some(n => n.role?.value === 'button' && /choose.*folder/i.test(n.name?.value)), 'Choose folder in accessibility tree')
    await run('btn(/choose.*folder/i).focus()')
    await key('Enter', 'Enter')
    await until('events.some(e => e.type === "Done" && e.unread === 1)')
    assert.deepEqual(await run('events.flatMap(e => e.files?.map(f => f.path) ?? []).sort()'), ['Red Signal.mp4', 'Satellite/Ivory Orbit.wav'])
    videoFacts = await run('events.flatMap(e => e.files ?? []).find(f => f.path === "Red Signal.mp4").facts')
    await run('document.querySelector("#surface").focus()')
    await key('c','KeyC')
    await until('navigator.mediaSession.metadata?.artist === "Northern Glass" && navigator.mediaSession.metadata.artwork.length === 1 && document.querySelector("#cover").width === 48')
    await until('navigator.mediaSession.playbackState === "playing" && events.some(e => e.type === "Position" && e.ms > 0)')
    await run('Object.defineProperty(document,"hidden",{configurable:true,value:true}); document.dispatchEvent(new Event("visibilitychange"))')
    await idle()
    await run('delete document.hidden; document.dispatchEvent(new Event("visibilitychange"));document.querySelector("#surface").focus()')
    await key(' ','Space')
    await until('navigator.mediaSession.playbackState === "paused"')
    assert.equal(await run('scrollY'), 0)
    await key('/', 'Slash')
    await until('document.activeElement.tagName === "INPUT"')
    await key('c','KeyC')
    await call('Input.insertText', { text:'ivory' })
    await until('document.activeElement.value.includes("ivory") && navigator.mediaSession.playbackState === "paused"')
    await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'a', code: 'KeyA', modifiers: 2, commands: ['selectAll'] })
    await call('Input.insertText', { text: 'red signal' })
    await until('document.activeElement.value === "red signal"')
    await until('rows("Tracks").length === 1')
    await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'a', code: 'KeyA', modifiers: 2, commands: ['selectAll'] })
    assert.equal(await run('rows("Tracks")[0].ariaSelected'), 'false', 'typing never selects rows')
    await click(400, 351, { button: 'right' })
    await until('btn(/play next/i)')
    await key('Escape', 'Escape')
    await until('!btn(/play next/i)')
    await click(400, 351)
    const opened = await run('events.length')
    await click(400, 351, { clickCount: 2 })
    await until('document.querySelector("video").videoWidth === 64')
    await mode(3)
    await until(`!document.querySelector("video").hidden && document.querySelector("video").currentTime > .5 && events.slice(${opened}).some(e => e.type === "Position" && e.ms > 500)`)
    const beforeFilm = await run('submissions')
    const [red, green, blue] = await shade(0.5, 0.4)
    assert(red > 200 && green < 60 && blue < 60, 'film on screen: ' + [red, green, blue])
    assert.deepEqual((await shade(0.02, 0.4)).slice(0, 3), [0, 0, 0], 'black beside the film')
    await key(' ', 'Space')
    await until('navigator.mediaSession.playbackState === "paused"')
    const place = 'events.findLast(e => e.type === "Position")'
    await until('document.querySelector("video").paused && ' + place + '.ms === Math.round(document.querySelector("video").currentTime * 1000)')
    const { heard } = await run(place)
    await click(680, 704)
    await until(place + '.ms > 3000 && !document.querySelector("video").seeking')
    await Bun.sleep(100)
    assert((await run(place)).heard - heard < 100, 'a seek is not time listened')
    assert.equal(await run('submissions'), beforeFilm, 'no lighting submissions behind the film')
    await mode(1)
    await until(`submissions > ${beforeFilm} && document.querySelector("video").hidden`)
    await run('drop(["Take.wav", 1, 1000], ["Take.wav", 2, 2000])')
    await until('events.filter(e => e.type === "Done").length === 2')
    await run('drop(["Take.wav", 2, 2000], ["Take.wav", 1, 3000])')
    await until('events.filter(e => e.type === "Done").length === 3')
    await run('document.querySelector("#surface").focus()')
    await key('/', 'Slash')
    await until('document.activeElement.tagName === "INPUT"')
    await key('Escape', 'Escape')
    await until('rows("Tracks").length === 5')
    assert.equal(await run('rows("Tracks").filter(row => /^Take,/.test(row.ariaLabel)).length'), 3, 'one row for each different file')
    await click(400, 351)
    await key('a', 'KeyA', 2)
    await until('rows("Tracks").length === 5 && rows("Tracks").every(row => row.ariaSelected === "true")')
    await click(400, 600)
    await until('rows("Tracks").length === 5 && rows("Tracks").every(row => row.ariaSelected === "false")')
    const list = (await call('Accessibility.getFullAXTree')).nodes.filter(n => !n.ignored)
    assert(list.some(n => n.role?.value === 'listbox' && n.name?.value === 'Tracks'), 'track list in accessibility tree')
    assert(list.some(n => n.role?.value === 'option' && n.name?.value.startsWith('Ivory Orbit, Northern Glass')), 'track in accessibility tree')
    await click(400, 351)
    await click(400, 351, { clickCount: 2 })
    await key('4', 'Digit4')
    await visit(isolated.url.href + '?still')
    await until('rows("Tracks").some(row => /4 of 5 stars/.test(row.ariaLabel))')
    await click(400, 351)
    await run(`new Promise(done => {
      const begin = IDBDatabase.prototype.transaction
      const press = key => document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
      IDBDatabase.prototype.transaction = function (...args) {
        IDBDatabase.prototype.transaction = begin
        queueMicrotask(() => { press('2'); dispatchEvent(new Event('pagehide')); done() })
        return begin.apply(this, args)
      }
      press('5')
    })`)
    await visit(isolated.url.href + '?still=again')
    await until('rows("Tracks").some(row => /2 of 5 stars/.test(row.ariaLabel))')
    await run('document.querySelector("#surface").focus()')
    await key('e', 'KeyE')
    const playing = await run('events.length')
    await key('c', 'KeyC')
    await until(`navigator.mediaSession.playbackState === "playing" && events.slice(${playing}).filter(e => e.type === "Position" && e.ms > 0).length >= 2`)
    const drawn = await run(`new Promise(done => {
      const before = framesDrawn
      setTimeout(() => done(framesDrawn - before), 500)
    })`)
    assert(drawn < 8, 'the equalizer holds still with reduced motion: ' + drawn + ' frames')
    await call('Emulation.setEmulatedMedia', { features: [{name:'prefers-color-scheme',value:'dark'}, {name:'prefers-reduced-motion',value:'no-preference'}] })
    await until('document.body.dataset.motion !== "reduced"')
    assert(await run('moves(3000)'), 'the equalizer moves without WebGPU')
    await call('Emulation.setEmulatedMedia', { features: [{name:'prefers-color-scheme',value:'dark'}, {name:'prefers-reduced-motion',value:'reduce'}] })
    await until('document.body.dataset.motion === "reduced"')
    await key('c', 'KeyC')
    await until('navigator.mediaSession.playbackState === "paused"')
    await idle()
    await key('e', 'KeyE')
    await run('document.activeElement.blur(); sessionStorage.ask = "yes"')
    console.info('AX tree, keyboard import, nested OPFS scan, ID3 tags and cover, unreadable count, play, 0 hidden frames, Space pause, typing, right-click menu, film visible in Stage, same-named files, select all, click on empty space, named rows, rating kept across an instant reload, equalizer without WebGPU')
  }
  await call('Network.emulateNetworkConditions', {offline:true, latency:0, downloadThroughput:-1, uploadThroughput:-1})
  await visit(isolated.url.href + '?offline')
  if (!basic) {
    await until('btn(/reconnect/i)')
    await run('showDirectoryPicker({ title: "Amber Orbit" }).then(() => {})')
    await run('btn(/reconnect/i).click()')
    await until('events.some(e => e.type === "Done" && e.root === 1)')
    const rescanned = await run('events.flatMap(e => e.files ?? [])')
    assert.equal(rescanned.length, 2)
    assert.deepEqual(rescanned.find(f => f.path === 'Red Signal.mp4').facts, videoFacts)
    assert.equal(rescanned.find(f => f.path === 'Satellite/Ivory Orbit.wav').facts.title, 'Amber Orbit')
    assert.equal(await run('events.find(e => e.type === "Done").unread'), 1)
    assert.equal(await run('navigator.mediaSession.playbackState'), 'paused')
    await run('window.originalAdd = IDBObjectStore.prototype.add; IDBObjectStore.prototype.add = () => {throw new DOMException("full","QuotaExceededError")}')
    await mode(2)
    await until('events.some(e => e.type === "SaveFailed")')
    await run('IDBObjectStore.prototype.add = originalAdd; document.querySelector("#error button").click()')
    await until('events.findLastIndex(e => e.type === "Saved") > events.findLastIndex(e => e.type === "SaveFailed")')
    await run('library((store, versions) => store.add("other", [versions.at(-1) + 1, 0]))')
    await run(`IDBObjectStore.prototype.add = function (...args) {
      const request = originalAdd.apply(this, args)
      request.addEventListener('error', () => {
        const { port1, port2 } = new MessageChannel()
        port1.onmessage = () => dispatchEvent(new Event('pagehide'))
        port2.postMessage(0)
      })
      return request
    }`)
    await mode(1)
    await until('document.querySelector("#error").textContent.includes("another tab")')
    await run('library((store, versions) => { store.get([versions.at(-1), 0]).onsuccess = e => { window.newest = e.target.result } })')
    assert.equal(await run('newest'), 'other', 'a stale tab that closes keeps the newer library')
    await visit(isolated.url.href + '?read-error')
    await until('document.querySelector("#error").textContent.includes("storage is unavailable")')
    await mode(2)
    await run('dispatchEvent(new Event("pagehide"))')
    await run(`library((store, versions) => {
      store.get([versions.at(-1), 0]).onsuccess = e => window.newest = e.target.result
      store.get('damaged-' + versions.at(-1)).onsuccess = e => window.archived = e.target.result
    })`)
    assert(await run('newest === "other" && archived === undefined'))
    await run('library((store, versions) => store.put("broken", [window.broken = versions.at(-1), 0]))')
    const broken = await run('broken')
    await visit(isolated.url.href + '?corrupt')
    await until('document.querySelector("#error").textContent.includes("the version before it") && !btn(/choose.*folder/i)')
    assert(await run(`library(store => { store.get('damaged-${broken}').onsuccess = e => window.archived = e.target.result }).then(() => archived === "broken")`))
    await run('library((store, versions) => versions.forEach(version => store.put("broken", [version, 0])))')
    await visit(isolated.url.href + '?empty')
    await until('document.querySelector("#error").textContent.includes("an empty library") && btn(/choose.*folder/i)')
    const names = Array.from({ length: 65 }, (_, i) => i % 32 === 0 ? i + '.mp4' : i + '.wav')
    const files = names.map((name, i) => [name, (i + 1) / 64, i + 1])
    files.splice(32, 0, ['notes.txt', 0, 100])
    files.splice(16, 0, ['bad.wav', 0, 101])
    await run(`drop(...${JSON.stringify(files)})`)
    await until('events.some(e => e.type === "Done")')
    assert.equal(await run('events.find(e => e.type === "Done").unread'), 1)
    const imported = await run('events.flatMap(e => e.files?.map(f => [f.path.split("/").at(-1), f.facts.duration]) ?? [])')
    assert.deepEqual(imported, names.map((name, i) => [name, name.endsWith('.mp4') ? videoFacts.duration : Math.round((i + 1) * 1000 / 64)]), 'mixed files keep drop order and their own facts around an unreadable one')
    const seen = await run('events.filter(e => e.type === "Batch").map(e => e.seen)')
    assert.deepEqual([seen[0], seen.at(-1)], [1, 66])
    const music = join(profile, 'music'), locked = join(music, 'Locked')
    for (const name of ['Alpha', 'Zulu']) await Bun.write(join(music, name, 'Red Signal.mp4'), film)
    await mkdir(locked)
    await chmod(locked, 0)
    try {
      await run('events.length = 0')
      const data = { items: [], files: [music], dragOperationsMask: 1 }
      for (const type of ['dragEnter', 'dragOver', 'drop']) await call('Input.dispatchDragEvent', { type, x: 400, y: 351, data })
      await until('events.some(e => e.type === "Done" || e.type === "Cancel")')
    } finally {
      await chmod(locked, 0o700)
    }
    assert.equal(await run('events.find(e => e.type === "Done")?.unread'), 1, 'a locked subfolder counts as unread')
    assert.deepEqual(await run('events.flatMap(e => e.files?.map(f => f.path) ?? []).sort()'), ['Alpha/Red Signal.mp4', 'Zulu/Red Signal.mp4'], 'the folders beside a locked one')
    console.info('Saved reload, reconnect, quota failure and retry, stale writer refused while closing, damaged copy retained, older copy opened, locked subfolder skipped')
  }
  await call('Network.emulateNetworkConditions', {offline:false, latency:0, downloadThroughput:-1, uploadThroughput:-1})
  await visit(plain.url.href + '?still')
  assert.equal(await run('crossOriginIsolated || !!navigator.gpu'), false)
  if (!basic) {
    await run(`(async () => {
      const root = await navigator.storage.getDirectory()
      const gone = await root.getDirectoryHandle('removed', { create: true })
      await root.removeEntry('removed')
      window.pick = showDirectoryPicker
      window.showDirectoryPicker = async () => gone
      btn(/choose.*folder/i).click()
    })()`)
    await until('events.some(e => e.type === "Cancel")')
    assert(!await run('events.some(e => e.type === "Done")'))
    await run('window.showDirectoryPicker = pick')
    assert(await run('Math.abs(document.querySelector("video").volume - 0.72) < 1e-6'))
    await plain.stop(true)
    assert(await run(`(async () => {
      const [name] = await caches.keys()
      return (await caches.open(name)).delete('./surface.wasm')
    })()`), 'evict surface.wasm before the offline scan and cover lookup')
    await run('btn(/choose.*folder/i).click()')
    await until('events.some(e => e.type === "Done" && e.unread === 1)')
    await run('document.querySelector("#surface").focus()')
    await key('c','KeyC')
    await until('navigator.mediaSession.metadata?.artwork.length === 1 && document.querySelector("#cover").width === 48')
    await until('events.some(e => e.type === "Position" && e.ms > 0)')
    await key('c','KeyC')
    await until('navigator.mediaSession.playbackState === "paused"')
  }
  await mode(2)
  await until('document.querySelector("#still").getContext("2d").getImageData(1,1,1,1).data[3]===255')
  await idle()
  assert.deepEqual(errors, [])
  await run('window.fault = true')
  await click(400, 351)
  await run('window.dispatchEvent(new Event("pagehide"))')
  assert.equal(await run('document.querySelector("#error").textContent'), 'Plasma stopped responding. Reload the page to continue.Reload')
  errors.length = 0
  await call('Page.navigate', { url: mixed.url.href })
  await until(`location.origin === ${JSON.stringify(mixed.url.origin)} && document.body?.dataset.motion`)
  assert.deepEqual(await run(`(async () => {
    const { installing } = await navigator.serviceWorker.register('./offline.js')
    if (installing?.state === 'installing') await new Promise(done => installing.onstatechange = done)
    const kept = await Promise.all((await caches.keys()).map(async name => (await (await caches.open(name)).keys()).length))
    return [installing?.state ?? 'redundant', ...kept.filter(Boolean)]
  })()`), ['redundant'], 'a release with a file from another build')
  another = false
  await call('Page.navigate', { url: mixed.url.href + '?whole' })
  await until('location.search === "?whole" && navigator.serviceWorker.controller')
  another = true
  assert.equal(await run(`(async () => {
    for (const name of await caches.keys()) await (await caches.open(name)).delete(new URL('scan.js', location).href)
    return fetch('./scan.js').then(() => 'mixed', () => 'refused')
  })()`), 'refused', 'a cache miss while the host serves another build')
  assert.deepEqual([...external], [])
  assert.deepEqual(errors, [])
  console.info('Offline reload, no isolation, no WebGPU, notice when the interface stops, mixed release refused at install and on a cache miss, 0 idle frames, 0 off-origin requests')
} finally {
  clearTimeout(timeout)
  browser.kill()
  await browser.exited
  isolated.stop(true)
  plain.stop(true)
  mixed.stop(true)
  await rm(profile, { recursive: true, force: true })
}
