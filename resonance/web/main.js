import { renderer, overlay } from "./plate.js"

const surface = document.querySelector("main")
const canvas = document.querySelector("#plate")
const panel = document.querySelector("#panel").getContext("2d")
const picker = document.querySelector("input")
const notice = document.querySelector("#notice")
const motion = matchMedia("(prefers-reduced-motion: reduce)")
const floats = 1048576, jsonCapacity = 524288, fileCapacity = 65536
const keys = { Tab: 9, Enter: 13, Escape: 27, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40 }

function mods(event) {
  return (event.shiftKey ? 1 : 0) | (event.metaKey || event.ctrlKey ? 2 : 0) | (event.altKey ? 4 : 0)
}

function fail(error) {
  console.error(error)
  notice.querySelector("span").textContent = error.message || "Resonance stopped responding."
  notice.querySelector("a").hidden = false
  notice.hidden = false
}

function download(file, suffix) {
  const link = document.createElement("a")
  link.href = URL.createObjectURL(file)
  link.download = "Resonance-" + new Date().toISOString().replaceAll(":", "-") + suffix
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}

async function start() {
  const source = document.querySelector("script[data-wasm]")?.dataset.wasm ?? "./resonance.wasm"
  const { instance } = await WebAssembly.instantiateStreaming(fetch(source))
  const wasm = instance.exports
  wasm.__wasm_call_ctors?.()
  const handle = wasm.rs_open(Number(motion.matches))
  const points = wasm.blood_alloc(floats * 4, 16) >>> 0
  const bytes = wasm.blood_alloc(jsonCapacity, 16) >>> 0
  if (!handle || !points || !bytes) throw Error("Resonance could not allocate memory.")
  const decoder = new TextDecoder()
  const buffer = n => new Uint8Array(wasm.memory.buffer, bytes, n)
  const draw = renderer(canvas)
  let width, height, pending, last, dragging, leave

  function paint(still) {
    const n = wasm.rs_frame(handle, points, floats, bytes, jsonCapacity, Number(still))
    if (!n) throw Error("Resonance could not prepare this frame.")
    const frame = JSON.parse(decoder.decode(buffer(n)))
    const vertices = new Float32Array(wasm.memory.buffer, points, (frame.side ** 2 + frame.grains) * 8)
    if (still) {
      draw(frame, vertices, 3200, 3200, 1)
    } else {
      const scale = devicePixelRatio
      draw(frame, vertices, width, height, scale)
      overlay(panel, frame.ops, width, height, scale)
      surface.style.cursor = frame.cursor
      if (surface.ariaLabel !== frame.status) surface.ariaLabel = frame.status
    }
    return frame.moving
  }

  function refresh() {
    if (pending || document.hidden) return
    pending = requestAnimationFrame(time => {
      pending = undefined
      try {
        if (last !== undefined) wasm.rs_event(handle, 6, (time - last) / 1000, 0, 0)
        last = paint(false) ? time : undefined
        if (last !== undefined) refresh()
      } catch (error) { fail(error) }
    })
  }

  function report(result) {
    wasm.rs_event(handle, 8, result, 0, 0)
    refresh()
  }

  function send(kind, x = 0, y = 0, modifiers = 0) {
    const cmd = wasm.rs_event(handle, kind, x, y, modifiers)
    refresh()
    if (cmd === 1) {
      const n = wasm.rs_save(handle, bytes, fileCapacity)
      if (!n) return report(3)
      download(new Blob([buffer(n)], { type: "application/json" }), ".resonance.json")
      report(1)
    } else if (cmd === 2) {
      picker.value = ""
      picker.click()
    } else if (cmd === 3) {
      try {
        paint(true)
        canvas.toBlob(blob => {
          if (!blob) return report(3)
          download(blob, ".png")
          report(2)
        })
      } catch {
        report(3)
      } finally {
        paint(false)
      }
    }
  }

  let openRequest = 0
  async function open(file) {
    if (!file) return
    const request = ++openRequest
    if (file.size > fileCapacity) return report(4)
    const data = await file.arrayBuffer().catch(() => null)
    if (request !== openRequest) return
    if (!data) return report(4)
    buffer(data.byteLength).set(new Uint8Array(data))
    wasm.rs_load(handle, bytes, data.byteLength)
    last = undefined
    refresh()
  }

  function resize() {
    width = surface.clientWidth
    height = surface.clientHeight
    send(0, width, height)
  }

  function trackScale() {
    matchMedia(`(resolution: ${devicePixelRatio}dppx)`).addEventListener("change", trackScale, { once: true })
    refresh()
  }

  function pointer(kind, e) {
    const rect = surface.getBoundingClientRect()
    send(kind, e.clientX - rect.left, e.clientY - rect.top, mods(e))
  }

  function cancel() {
    dragging = undefined
    send(9)
  }

  surface.addEventListener("pointerdown", e => {
    if (!e.isPrimary || e.button !== 0) return
    leave = false
    surface.focus({ preventScroll: true })
    surface.setPointerCapture(e.pointerId)
    dragging = e.pointerId
    pointer(1, e)
  })
  surface.addEventListener("pointermove", e => {
    if (e.isPrimary && (dragging === undefined || e.pointerId === dragging)) pointer(2, e)
  })
  surface.addEventListener("pointerup", e => {
    if (e.pointerId !== dragging) return
    dragging = undefined
    pointer(3, e)
  })
  surface.addEventListener("lostpointercapture", e => { if (dragging === e.pointerId) cancel() })
  surface.addEventListener("pointerleave", () => { if (dragging === undefined) cancel() })
  surface.addEventListener("wheel", e => {
    if (e.ctrlKey || e.metaKey || dragging !== undefined || innerHeight < height || innerWidth < width || !e.deltaY) return
    e.preventDefault()
    pointer(2, e)
    const unit = e.deltaMode === 1 ? 20 : e.deltaMode === 2 ? height : 1
    send(5, e.deltaY * unit, 0, mods(e))
  }, { passive: false })
  surface.addEventListener("keydown", e => {
    if (e.isComposing) return
    if (e.key === "Tab" && leave) {
      leave = false
      return
    }
    leave = e.key === "Escape"
    const key = e.key.toUpperCase()
    const command = e.ctrlKey || e.metaKey
    if (command && (e.altKey || e.shiftKey || !["S", "O", "E"].includes(key))) return
    const code = keys[e.key] ?? (/^[GNRVSOE1-4 .?]$/.test(key) ? key.charCodeAt(0) : 0)
    if (!code) return
    e.preventDefault()
    if (e.repeat && !(code >= 37 && code <= 40 || code === 46)) return
    send(4, code, 0, mods(e))
  })
  picker.addEventListener("change", () => open(picker.files[0]))
  window.addEventListener("dragover", e => e.preventDefault())
  window.addEventListener("drop", e => {
    e.preventDefault()
    open(e.dataTransfer.files[0])
  })
  window.addEventListener("blur", cancel)
  window.addEventListener("resize", resize)
  motion.addEventListener("change", () => send(7, Number(motion.matches)))
  document.addEventListener("visibilitychange", () => {
    last = undefined
    if (document.hidden) {
      cancelAnimationFrame(pending)
      pending = undefined
    } else refresh()
  })
  window.addEventListener("pagehide", e => {
    if (e.persisted) return
    wasm.rs_close(handle)
    wasm.blood_free(points, floats * 4)
    wasm.blood_free(bytes, jsonCapacity)
  })
  canvas.addEventListener("webglcontextlost", () => fail(Error("The graphics device disconnected.")))
  notice.hidden = true
  surface.focus({ preventScroll: true })
  resize()
  trackScale()
}

start().catch(fail)
