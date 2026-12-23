import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { serve } from './serve.ts'

const shell = Bun.env.CHROMIUM_HEADLESS_SHELL ?? join(homedir(), 'Library/Caches/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-mac-arm64/chrome-headless-shell')
if (!await Bun.file(shell).exists()) throw Error('Set CHROMIUM_HEADLESS_SHELL to chrome-headless-shell')
const basic = Bun.argv.includes('--shell')
const profile = await mkdtemp(join(tmpdir(), 'plasma-headless-'))
const browser = Bun.spawn([shell, '--remote-debugging-port=0', '--mute-audio', '--use-angle=metal', '--enable-gpu',
  '--ignore-gpu-blocklist', '--window-size=1180,760', '--user-data-dir=' + profile, 'about:blank'], { stderr: 'pipe' })
const isolated = serve(0), plain = serve(0, false)
const origins = [isolated.url.origin, plain.url.origin]
const external = new Set(), errors = []
const film = await Bun.file(new URL('./fixtures/red-signal.mp4', import.meta.url)).bytes()
const timeout = setTimeout(() => browser.kill(), 55000)

async function connect() {
  let endpoint = ''
  for await (const bytes of browser.stderr) {
    endpoint += new TextDecoder().decode(bytes)
    if (/ws:\/\/\S+/.test(endpoint)) break
  }
  const port = new URL(endpoint.match(/ws:\/\/\S+/)[0]).port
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
  if (location.search.includes('still')) Object.defineProperty(navigator, 'gpu', { value: undefined })
  if (navigator.gpu) {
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
    }
    return { ...result, instance: { exports } }
  }
  window.btn = pattern => [...document.querySelectorAll('#surface button')].find(b => pattern.test(b.ariaLabel))
  window.showDirectoryPicker = async () => {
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
      ...frame('TIT2', [3, ...utf8('Ivory Orbit')]),
      ...frame('TPE1', [3, ...utf8('Northern Glass')]),
      ...frame('APIC', [0, ...utf8('image/png'), 0, 3, 0, ...png]),
    ]
    const id3 = [...utf8('ID3'), 3, 0, 0, 0, 0, tags.length >> 7, tags.length & 127, ...tags]
    const audioBytes = 48000 * 4 * 8
    const end = 44 + audioBytes
    const data = new Uint8Array(end + 8 + id3.length + id3.length % 2)
    const view = new DataView(data.buffer)
    data.set(new TextEncoder().encode('RIFF    WAVEfmt                     data'))
    for (const [offset, value] of [[4, data.length-8], [16, 16], [24, 48000], [28, 192000], [40, audioBytes]]) view.setUint32(offset, value, true)
    for (const [offset, value] of [[20, 1], [22, 2], [32, 4], [34, 16]]) view.setUint16(offset, value, true)
    data.set(utf8('id3 '), end)
    view.setUint32(end+4, id3.length, true)
    data.set(id3, end+8)
    await stream.write(data)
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
  window.library = async (change) => {
    const db = await new Promise(resolve => { indexedDB.open('plasma').onsuccess = e => resolve(e.target.result) })
    const tx = db.transaction('library', change ? 'readwrite' : 'readonly')
    const store = tx.objectStore('library')
    const request = store.get('state')
    return new Promise((resolve, reject) => {
      request.onsuccess = () => { if (change) change(store, request.result) }
      tx.oncomplete = () => { db.close(); resolve(request.result?.revision ?? 0) }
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
    await Bun.sleep(1500)
    const count = await run('framesDrawn')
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
  await until('document.fullscreenElement')
  await key('f', 'KeyF')
  await until('!document.fullscreenElement')
  await mode(1)
  assert.equal(await run(`dispatchEvent(new KeyboardEvent('keydown',{key:'r',ctrlKey:true,cancelable:true}))`), true)
  await idle()
  console.info('WebGPU recovery, resize, scale, appearance, reduced motion, three modes, full screen, browser shortcut, 0 idle frames')
  if (!basic) {
    const { nodes } = await call('Accessibility.getFullAXTree')
    assert(nodes.some(n => n.role?.value === 'button' && /choose.*folder/i.test(n.name?.value)), 'Choose folder in accessibility tree')
    await run('btn(/choose.*folder/i).focus()')
    await key('Enter', 'Enter')
    await until('events.some(e => e.type === "Done" && e.unread === 1)')
    assert.deepEqual(await run('events.flatMap(e => e.files?.map(f => f.path) ?? []).sort()'), ['Red Signal.mp4', 'Satellite/Ivory Orbit.wav'])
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
    await Bun.sleep(300)
    await click(400, 351, { button: 'right' })
    await until('btn(/play next/i)')
    await key('Escape', 'Escape')
    await until('!btn(/play next/i)')
    await click(400, 351)
    await click(400, 351, { clickCount: 2 })
    await until('document.querySelector("video").videoWidth === 64')
    await mode(3)
    await until('!document.querySelector("video").hidden && events.some(e => e.type === "Position" && e.ms > 500)')
    const [red, green, blue] = await shade(0.5, 0.4)
    assert(red > 200 && green < 60 && blue < 60, 'film on screen: ' + [red, green, blue])
    assert.deepEqual((await shade(0.02, 0.4)).slice(0, 3), [0, 0, 0], 'black beside the film')
    await key(' ', 'Space')
    await until('navigator.mediaSession.playbackState === "paused"')
    await mode(1)
    await run('document.activeElement.blur(); sessionStorage.ask = "yes"')
    await Bun.sleep(1400)
    assert(await run('library()') > 0)
    console.info('AX tree, keyboard import, nested OPFS scan, ID3 tags and cover, unreadable count, play, 0 hidden frames, Space pause, typing, right-click menu, film visible in Stage')
  }
  await call('Network.emulateNetworkConditions', {offline:true, latency:0, downloadThroughput:-1, uploadThroughput:-1})
  await visit(isolated.url.href + '?offline')
  if (!basic) {
    await until('btn(/reconnect/i)')
    await run('btn(/reconnect/i).click()')
    await until('events.some(e => e.type === "Done" && e.root === 1)')
    assert.equal(await run('navigator.mediaSession.playbackState'), 'paused')
    await run('window.originalPut = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = () => {throw new DOMException("full","QuotaExceededError")}')
    await mode(2)
    await until('events.some(e => e.type === "SaveFailed")')
    await run('IDBObjectStore.prototype.put = originalPut; document.querySelector("#error button").click()')
    await until('events.some(e => e.type === "Saved")')
    await run('library((store, record) => { record.revision++; store.put(record,"state") })')
    await mode(1)
    await until('document.querySelector("#error").textContent.includes("another tab")')
    await run('library((store,record) => { record.latest.text="broken";store.put(record,"state") })')
    await visit(isolated.url.href + '?corrupt')
    await until('document.querySelector("#error").textContent.includes("the version before it") && !btn(/choose.*folder/i)')
    assert(await run(`library((store,record) => { store.get('damaged-'+record.revision).onsuccess = e => window.archived = e.target.result?.latest.text }).then(() => archived === "broken")`))
    await run('library((store,record) => { record.latest.text=record.previous.text="broken";store.put(record,"state") })')
    await visit(isolated.url.href + '?empty')
    await until('document.querySelector("#error").textContent.includes("an empty library") && btn(/choose.*folder/i)')
    console.info('Saved reload, reconnect, quota failure and retry, stale writer refused, damaged copy retained, older copy opened')
  }
  await call('Network.emulateNetworkConditions', {offline:false, latency:0, downloadThroughput:-1, uploadThroughput:-1})
  await visit(plain.url.href + '?still')
  assert.equal(await run('crossOriginIsolated || !!navigator.gpu'), false)
  if (!basic) {
    await run('btn(/choose.*folder/i).click()')
    await until('events.some(e => e.type === "Done" && e.unread === 1)')
    await run('document.querySelector("#surface").focus()')
    await key('c','KeyC')
    await until('events.some(e => e.type === "Position" && e.ms > 0)')
    await key('c','KeyC')
    await until('navigator.mediaSession.playbackState === "paused"')
  }
  await mode(2)
  await until('document.querySelector("#still").getContext("2d").getImageData(1,1,1,1).data[3]===255')
  await idle()
  assert.deepEqual([...external], [])
  assert.deepEqual(errors, [])
  console.info('Offline reload, no isolation, no WebGPU, 0 idle frames, 0 off-origin requests')
} finally {
  clearTimeout(timeout)
  browser.kill()
  await browser.exited
  isolated.stop(true)
  plain.stop(true)
  await rm(profile, { recursive: true, force: true })
}
