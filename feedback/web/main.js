import { engine } from "./engine.js"
import { screen } from "./screen.js"
import { media, download } from "./media.js"

const byId = id => document.getElementById(id)
const canvas = document.querySelector("#stage canvas")
const hint = "Drag to steer · Shift-drag to draw"
const signed = n => (n > 0 ? "+" : "") + (n / 1000).toFixed(3)
let lost = false
function status(message = hint, error = false) {
  if (lost) {
    message = "Graphics interrupted. Waiting for recovery."
    error = true
  }
  byId("status").textContent = message
  byId("status").title = message
  byId("status").classList.toggle("error", error)
}
function failure(error) {
  status(error.message || "Could not open this file.", true)
}
function options(select, names) {
  select.replaceChildren(...names.map((name, i) => new Option(name, i)))
}

async function start() {
  const synth = await engine(document.querySelector('meta[name="engine"]')?.content)
  let display = screen(canvas, synth)
  const { dials, presets, sources, formats } = synth.layout
  const patchMenu = byId("patch"), sourceMenu = byId("source")
  const motion = matchMedia("(prefers-reduced-motion: reduce)")
  let paused = synth.transport(motion.matches ? 1 : 0)
  let last = 0, frameRequest, mediaInput, generation = 0, recalled
  let patch = JSON.parse(synth.save())
  const dimensions = byId("dimensions")
  options(dimensions, formats.map(size => size.width + " × " + size.height))
  dimensions.selectedIndex = 1
  dimensions.onchange = () => {
    const size = formats[dimensions.selectedIndex]
    try {
      display.resize(size.width, size.height)
      transport(0)
      status("Resolution changed · History restarted")
    } catch (error) {
      dimensions.selectedIndex = formats.findIndex(size => size.width === canvas.width)
      failure(error)
    }
  }
  options(byId("blend"), synth.layout.blends)
  options(patchMenu, presets)
  options(sourceMenu, sources)
  const faders = [], routes = []
  function set(index, value) {
    const fader = faders[index], dial = dials[index]
    if (!synth.set(index, value)) return
    if (paused && value !== patch.values[index]) status("Paused · Step or resume to see edits")
    if (index === 0 && !paused) status(value ? gesture() : "Feed off · Draw, pulse or reseed for light")
    patch.values[index] = value
    fader.input.value = value
    fader.input.setAttribute("aria-valuetext", (value / 1000).toFixed(3))
    fader.output.textContent = (value / 1000).toFixed(3)
    const pct = 100 * (value - dial.low) / (dial.high - dial.low)
    fader.track.style.setProperty("--value", pct + "%")
  }
  for (const [name, from, end] of [["Input", 0, 2], ["Transform", 2, 7], ["Return", 7, 10]]) {
    const section = document.createElement("section")
    section.innerHTML = `<h2>${name}</h2><div class="row"></div>`
    byId("bank").append(section)
    for (let i = from; i < end; i++) {
      const dial = dials[i]
      const label = document.createElement("label")
      label.className = "fader"
      label.innerHTML = `<span class="name">${dial.name}</span>
        <span class="track" style="--base:${dial.low ? 50 : 0}%">
          <input type="range" min="${dial.low}" max="${dial.high}" aria-label="${dial.name}" aria-orientation="vertical">
          <i></i><span class="cap"></span>
        </span><output></output>`
      const input = label.querySelector("input")
      input.oninput = () => set(i, input.valueAsNumber)
      input.ondblclick = () => set(i, 0)
      section.lastChild.append(label)
      faders.push({ input, track: input.parentNode, output: label.querySelector("output") })
    }
  }
  for (const [i, letter] of ["A", "B"].entries()) {
    const row = document.createElement("div")
    const name = "Route " + letter
    row.className = "route " + letter.toLowerCase()
    row.innerHTML = `<strong>${letter}</strong><select aria-label="${name} target"></select><canvas width="300" height="56" aria-hidden="true"></canvas>
      <label><span class="labels">Depth<output></output></span><input type="range" aria-label="${name} depth" min="-1000" max="1000"></label>
      <label><span class="labels">Rate<output></output></span><input type="range" aria-label="${name} rate in Hz" min="1" max="200"></label>`
    byId("mod").append(row)
    const target = row.querySelector("select")
    options(target, ["Off", ...dials.map(d => d.name)])
    const [depth, rate] = row.querySelectorAll("input")
    const [amount, hz] = row.querySelectorAll("output")
    const flag = document.createElement("span")
    flag.className = "flag " + letter.toLowerCase()
    flag.textContent = letter
    flag.ariaHidden = "true"
    const scope = row.querySelector("canvas").getContext("2d")
    function update() {
      const r = { target: target.selectedIndex, depth: depth.valueAsNumber, rate: rate.valueAsNumber }
      if (!synth.route(i, r)) return
      patch.routes[i] = r
      amount.textContent = signed(r.depth)
      hz.textContent = (r.rate / 100).toFixed(2) + " Hz"
      depth.setAttribute("aria-valuetext", amount.textContent)
      rate.setAttribute("aria-valuetext", hz.textContent)
      flag.remove()
      if (r.target) {
        faders[r.target - 1].track.append(flag)
        flag.style.setProperty("--at", faders[r.target - 1].track.style.getPropertyValue("--value"))
      }
    }
    target.onchange = depth.oninput = rate.oninput = () => {
      update()
      if (paused) status("Paused · Step or resume to see edits")
    }
    const trace = new Float32Array(150)
    scope.strokeStyle = getComputedStyle(row).getPropertyValue("--signal").trim()
    scope.lineWidth = 2.5
    routes.push({
      sync(r) {
        target.selectedIndex = r.target
        depth.value = r.depth
        rate.value = r.rate
        trace.fill(0)
        update()
      },
      draw(data) {
        const index = target.selectedIndex - 1
        if (index >= 0) {
          const low = dials[index].low
          flag.style.setProperty("--at", 100 * (data[index] * 1000 - low) / (1000 - low) + "%")
        }
        trace.copyWithin(0, 1)
        trace[149] = data[14+i]
        scope.clearRect(0, 0, 300, 56)
        scope.beginPath()
        for (let j = 0; j < trace.length; j++) scope.lineTo(j*2, 28 - trace[j]*23)
        scope.stroke()
      },
    })
  }
  function sync() {
    patch = JSON.parse(synth.save())
    byId("blend").selectedIndex = patch.blend
    sourceMenu.selectedIndex = mediaInput ? sources.length : patch.source
    patch.values.forEach((v, i) => set(i, v))
    patch.routes.forEach((r, i) => routes[i].sync(r))
  }
  function gesture() {
    return byId("pen").ariaPressed === "true" ? "Draw on the image · D to steer" : hint
  }
  function videoState() {
    const video = mediaInput?.video
    if (!video) return
    if (paused || document.hidden || lost) video.pause()
    else video.play().catch(error => { if (error.name !== "AbortError") failure(error) })
  }
  function transport(action) {
    paused = synth.transport(action)
    last = 0
    document.body.classList.toggle("paused", paused)
    byId("pause").textContent = paused ? "Resume" : "Pause"
    byId("live").textContent = lost ? "Interrupted" : paused ? "Paused" : "Live"
    if (action === 2) status(paused ? "History cleared · Step or reseed to draw" : "History cleared · Pulse or reseed for light")
    else if (action === 3) status("Seed " + JSON.parse(synth.save()).seed)
    else if (!patch.values[0]) status("Feed off · Draw, pulse or reseed for light")
    else status(gesture())
    videoState()
    const video = mediaInput?.video
    if (action === 4 && video && Number.isFinite(video.duration) && video.duration > 0) {
      video.onseeked = schedule
      video.currentTime = (video.currentTime + 1/60) % video.duration
    }
    schedule()
  }
  function schedule() {
    if (!frameRequest && !document.hidden && !lost) frameRequest = requestAnimationFrame(tick)
  }
  function tick(now) {
    frameRequest = 0
    if (paused && mediaInput?.video?.seeking) return
    try {
      const count = synth.due(last ? (now - last) / 1000 : 0)
      last = now
      if (count && mediaInput?.video) display.input(mediaInput.video)
      for (let i = 0; i < count; i++) {
        const data = display.frame()
        for (const route of routes) route.draw(data)
      }
      if (!paused) schedule()
    } catch (error) {
      byId("live").textContent = "Stopped"
      failure(error)
    }
  }
  function detach() {
    generation++
    mediaInput?.dispose()
    mediaInput = undefined
    display.input(null)
    options(sourceMenu, sources)
  }
  function reset() {
    generation++
    if (patchMenu.selectedIndex === presets.length) synth.load(recalled)
    else synth.preset(patchMenu.selectedIndex)
    sync()
    transport(0)
  }
  byId("blend").onchange = event => {
    synth.blend(event.target.selectedIndex)
    if (paused) status("Paused · Step or resume to see edits")
  }
  byId("pulse").onclick = () => {
    synth.transport(6)
    status(paused ? "Pulse ready · Step or resume" : "Pulse · 0.5 s")
  }
  patchMenu.onchange = reset
  sourceMenu.onchange = () => {
    const index = sourceMenu.selectedIndex
    if (index === sources.length) return
    detach()
    synth.source(index)
    sync()
    transport(0)
  }
  for (const [i, id] of ["pause", "clear", "reseed", "step"].entries()) byId(id).onclick = () => transport(i+1)
  byId("reset").onclick = reset
  byId("save").onclick = () => {
    download(new Blob([synth.save()], { type: "application/json" }), "Feedback.json")
    status(mediaInput ? "Patch saved without media · Reopen your file after recall" : "Patch saved")
  }
  byId("export").onclick = () => {
    if (lost) return
    const size = canvas.width + " × " + canvas.height
    canvas.toBlob(blob => {
      if (!blob) return status("Could not encode PNG.", true)
      download(blob, "Feedback.png")
      status("Saved " + size + " PNG")
    })
  }
  function picker(id, field, open) {
    const input = byId(field)
    byId(id).onclick = () => input.click()
    input.onchange = () => {
      const file = input.files[0]
      input.value = ""
      if (!file) return
      const ticket = ++generation
      open(file, ticket).catch(error => { if (ticket === generation) failure(error) })
    }
  }
  picker("load", "patch-file", async (file, ticket) => {
    if (file.size > 4096) throw Error("Patch exceeds 4 KB.")
    const bytes = new Uint8Array(await file.arrayBuffer())
    if (ticket !== generation) return
    if (!synth.load(bytes)) throw Error("Invalid Feedback patch. Current settings kept.")
    recalled = bytes
    options(patchMenu, [...presets, "Recalled patch"])
    patchMenu.selectedIndex = presets.length
    sync()
    transport(0)
    status("Recalled " + file.name)
  })
  picker("open", "media-file", async (file, ticket) => {
    const item = await media(file)
    if (ticket !== generation) return item.dispose()
    detach()
    mediaInput = item
    display.input(item.source)
    sourceMenu.add(new Option(item.video ? "Video" : "Image"))
    sourceMenu.selectedIndex = sources.length
    transport(5)
    status(file.name + " · Select a generator to disconnect")
  })
  function steer(x, y) {
    set(5, Math.round(Math.max(-1, Math.min(1, x)) * 1000))
    set(6, Math.round(Math.max(-1, Math.min(1, y)) * 1000))
  }
  const cross = byId("cross")
  const pen = byId("pen")
  let painting = false
  pen.onclick = () => {
    pen.ariaPressed = String(pen.ariaPressed !== "true")
    status(gesture())
  }
  function drag(event) {
    if (!canvas.hasPointerCapture(event.pointerId)) return
    const box = canvas.getBoundingClientRect()
    const x = event.clientX - box.left, y = event.clientY - box.top
    cross.hidden = false
    cross.style.left = Math.max(0, Math.min(box.width, x)) + "px"
    cross.style.top = Math.max(0, Math.min(box.height, y)) + "px"
    if (painting) {
      synth.pen(Math.max(0, Math.min(1, x/box.width)), Math.max(0, Math.min(1, y/box.height)), true)
      if (paused) status("Paused · Step to print this stroke")
    } else steer(2*x/box.width-1, 2*y/box.height-1)
  }
  canvas.onpointerdown = event => {
    if (!event.isPrimary || event.button !== 0) return
    painting = event.shiftKey || pen.ariaPressed === "true"
    canvas.setPointerCapture(event.pointerId)
    drag(event)
  }
  canvas.onpointermove = drag
  canvas.onlostpointercapture = () => {
    if (painting) synth.pen(0, 0, false)
    painting = false
    cross.hidden = true
  }
  canvas.ondblclick = event => {
    if (!event.shiftKey && pen.ariaPressed !== "true") steer(0, 0)
  }
  canvas.onkeydown = event => {
    const arrows = { ArrowLeft: [-1,0], ArrowRight: [1,0], ArrowUp: [0,-1], ArrowDown: [0,1] }
    const dir = arrows[event.key]
    if (!dir) return
    event.preventDefault()
    steer(patch.values[5]/1000 + dir[0]*0.025, patch.values[6]/1000 + dir[1]*0.025)
  }
  byId("focus").onclick = () => {
    const focus = document.body.classList.toggle("focus")
    byId("focus").textContent = focus ? "Show controls" : "Focus"
    canvas.focus({ preventScroll: true })
  }
  let keyboardMenu = false
  document.addEventListener("pointerdown", () => { keyboardMenu = false })
  document.addEventListener("change", event => {
    if (!keyboardMenu && event.target instanceof HTMLSelectElement) event.target.blur()
  })
  document.addEventListener("click", event => {
    if (event.detail > 0 && event.target instanceof HTMLButtonElement) event.target.blur()
  })
  document.onkeydown = event => {
    keyboardMenu = event.target instanceof HTMLSelectElement
    if (event.metaKey || event.altKey || event.ctrlKey || event.defaultPrevented) return
    const key = event.key.toLowerCase()
    if (key === "escape" && document.body.classList.contains("focus")) return byId("focus").click()
    if (event.target.tagName === "SELECT" || (key === " " && event.target.tagName === "BUTTON")) return
    const command = { " ": "pause", ".": "step", c: "clear", b: "pulse", d: "pen", s: "reseed", r: "reset", f: "focus", p: "export" }[key]
    if (command) {
      event.preventDefault()
      if (!event.repeat) byId(command).click()
    }
  }
  document.onvisibilitychange = () => {
    cancelAnimationFrame(frameRequest)
    last = frameRequest = 0
    videoState()
    schedule()
  }
  motion.onchange = () => { if (motion.matches && !paused) transport(1) }
  canvas.addEventListener("webglcontextlost", event => {
    event.preventDefault()
    lost = true
    byId("live").textContent = "Interrupted"
    dimensions.disabled = byId("export").disabled = true
    videoState()
    cancelAnimationFrame(frameRequest)
    frameRequest = 0
    status()
  })
  canvas.addEventListener("webglcontextrestored", () => {
    try {
      display = screen(canvas, synth)
      if (mediaInput) display.input(mediaInput.source)
      lost = false
      dimensions.disabled = byId("export").disabled = false
      transport(5)
    } catch (error) {
      lost = false
      byId("live").textContent = "Stopped"
      failure(error)
    }
  })
  sync()
  transport(0)
}
start().catch(error => {
  byId("live").textContent = "Stopped"
  failure(error)
})
