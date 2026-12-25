import { bridge } from './bridge.js'

let wasm, io

async function inspect(file) {
  const { write, json } = io
  const probe = wasm.plasma_probe(...write(file.name), BigInt(file.size))
  if (!probe) return
  try {
    let bytes = new Uint8Array()
    for (;;) {
      const result = wasm.plasma_step(probe, ...write(bytes))
      if (!result) throw Error('Unreadable media')
      const data = json(result)
      if (data.kind) return data
      if (!data.len || data.at + data.len > file.size) throw Error('Truncated media')
      bytes = new Uint8Array(await file.slice(data.at, data.at + data.len).arrayBuffer())
      if (bytes.length !== data.len) throw Error('Short read')
    }
  } finally {
    wasm.plasma_drop_probe(probe)
  }
}

async function artwork(file) {
  const cover = (await inspect(file))?.cover
  if (!cover || cover.at + cover.len > file.size || !cover.mime.startsWith('image/')) return postMessage(null)
  const read = new Uint8Array(await file.slice(cover.at, cover.at + cover.len).arrayBuffer())
  const blob = new Blob([cover.stuffed ? read.filter((byte, i) => byte || read[i - 1] !== 255) : read], { type: cover.mime })
  const bitmap = await createImageBitmap(blob)
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height))
  const canvas = new OffscreenCanvas(Math.max(1, Math.round(bitmap.width * scale)), Math.max(1, Math.round(bitmap.height * scale)))
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  const preview = await canvas.convertToBlob({ type: 'image/png' })
  const image = canvas.transferToImageBitmap()
  postMessage({ image, preview }, [image])
}

async function scan({ handle, entries, loose, rescan }) {
  const pending = []
  let unread = 0, seen = 0, folder = '', files = [], last = 0
  function report() {
    postMessage({ type: 'Batch', seen, folder, files })
    files = []
    last = performance.now()
  }
  async function visit(path, file, known) {
    try {
      if (file) {
        const facts = known ?? await inspect(file)
        if (!facts) return
        files.push({ path, bytes: file.size, modified: Math.max(0, file.lastModified), facts })
      } else unread++
    } catch {
      unread++
    }
    seen++
    folder = loose ? '' : path.slice(0, Math.max(0, path.lastIndexOf('/')))
    if (seen === 1 || files.length >= 32 || performance.now() - last > 100) report()
  }
  async function flush() {
    if (!pending.length) return
    const opened = await Promise.all(pending)
    pending.length = 0
    const reply = new Promise(resolve => { self.onmessage = event => resolve(event.data) })
    const stamps = opened.map(({ path, file }) => file && { path, bytes: file.size, modified: Math.max(0, file.lastModified) })
    postMessage({ type: 'Lookup', files: stamps })
    const known = await reply
    for (const [i, { path, file }] of opened.entries()) await visit(path, file, known[i])
  }
  async function walk(directory, prefix) {
    try {
      for await (const [name, child] of directory.entries()) {
        if (child.kind === 'directory') await walk(child, prefix + name + '/')
        else {
          const path = prefix + name
          const opening = child.getFile().catch(() => null)
          if (rescan) {
            pending.push(opening.then(file => ({ path, file })))
            if (pending.length === 32) await flush()
          } else await visit(path, await opening)
        }
      }
    } catch {
      unread++
    }
  }
  if (handle) {
    await walk(handle, '')
    await flush()
  } else for (const [path, file] of entries) await visit(path, file)
  if (files.length) report()
  postMessage({ type: 'Done', unread })
}

self.onmessage = async ({ data }) => {
  try {
    const { instance } = await WebAssembly.instantiateStreaming(fetch('./surface.wasm'))
    wasm = instance.exports
    io = bridge(wasm)
    if (data.art) await artwork(data.art)
    else await scan(data)
  } catch {
    postMessage(data.art ? null : { type: 'Interrupted' })
  }
}
