import {
  families,
  populations,
  palettes,
  curves,
  studies,
  initial,
  valid,
  home,
  population,
} from "./recipe.js"

const $ = (id) => document.getElementById(id)
const art = $("art")
const plate = $("plate")
const context = art.getContext("2d", { alpha: false })
const worker = new Worker("./worker.js", { type: "module" })
const format = (n) => n.toLocaleString("en-US")
const clamp = (x, min, max) => Math.max(min, Math.min(max, x))
const constrain = (n) => clamp(n, -100, 100)
const storage = "eigen.library.v1"
const fields = ["family", "entries", "order", "diagonal", "budget", "seed", "palette", "curve", "exposure"]
const descriptions = [
  "Fixed +1 subdiagonal. Entries on and above the diagonal can vary.",
  "Each upper diagonal is constant. The subdiagonal is +1.",
  "Only the three central diagonals can vary.",
  "The last column varies. The subdiagonal is +1.",
  "Each row shifts the previous row one place to the right.",
]
let recipe = initial,
  revision = 0,
  importId = 0,
  frame,
  busy = false,
  paused = false,
  exporting = false,
  failed = false
let toast, request, pointer, drag

function notice(message, persistent = false) {
  clearTimeout(toast)
  $("notice").textContent = message
  $("notice").hidden = false
  if (!persistent) toast = setTimeout(() => ($("notice").hidden = true), 3500)
}

function stop(message) {
  failed = true
  busy = false
  $("mode").textContent = "Stopped"
  $("pause").disabled = $("export").disabled = true
  notice(message + ". Reload to retry.", true)
}

function draw() {
  request = undefined
  if (failed || busy || exporting || document.hidden) return
  const current = frame?.revision === revision
  if (current && (paused || frame.done === frame.total)) return
  busy = true
  const count = !frame ? 192 : paused || !current ? 0 : Math.min(4096, Math.round(300000 / recipe.order ** 2))
  worker.postMessage({ recipe, revision, side: art.width, count })
}

function schedule() {
  if (!request) request = requestAnimationFrame(draw)
}

function status() {
  const complete = frame && frame.done === frame.total
  if (complete) paused = false
  const empty = frame && frame.revision === revision && (complete || paused) && !frame.hasDetail
  const unsolved = empty && frame.failures === frame.done
  $("empty").hidden = !empty || unsolved
  $("unsolved").hidden = !unsolved
  $("mode").textContent = frame
    ? (frame.exact ? "Enumeration" : "Sampling") + (complete ? " · Done" : paused ? " · Paused" : "")
    : "Starting"
  $("progress").textContent = frame ? format(frame.done) + " / " + format(frame.total) : ""
  $("failures").textContent = frame ? format(frame.failures) + " failed" : ""
  $("failures").classList.toggle("warn", !!frame?.failures)
  document.querySelector("progress").value = frame ? frame.done / frame.total : 0
  $("pause").hidden = !!complete
  $("pause").disabled = !frame || complete
  $("pause").textContent = paused ? "Resume" : "Pause"
  $("export").title = complete ? "Export at print resolution" : "Wait for the complete distribution to export"
  if (empty) $("export").title = unsolved ? $("unsolved").textContent : "Reset the view or adjust the light"
  $("export").disabled =
    exporting || !complete || empty || !frame.done || frame.revision !== revision || frame.failures === frame.done
  $("export").textContent = exporting ? "Rendering…" : "Export PNG"
  $("save").disabled = !frame || frame.revision !== revision
  $("seed").disabled = $("dice").disabled = !!frame?.exact
  $("space").textContent = frame
    ? [2, 3, 2, 4][recipe.entries] +
      "^" +
      frame.freeEntries +
      " matrices · " +
      (frame.exact ? "Every matrix once" : "Draws with replacement")
    : "Preparing population…"
  $("seed").title = frame?.exact ? "Every matrix is included. Seed is unused." : ""
}

worker.onerror = () => stop("Could not load the renderer")
worker.onmessage = async ({ data }) => {
  busy = false
  if (data.error) {
    if (!data.exporting) return stop(data.error)
    exporting = false
    notice("PNG export failed. Try a smaller size.")
    status()
    schedule()
    return
  }
  const { pixels, side, ...stats } = data
  const image = new ImageData(new Uint8ClampedArray(pixels), side, side)
  if (data.exporting && !data.hasDetail) {
    exporting = false
    notice("The print would be a single color. Reset the view or adjust the light.")
  } else if (data.exporting) {
    try {
      const canvas = document.createElement("canvas")
      canvas.width = canvas.height = side
      canvas.getContext("2d").putImageData(image, 0, 0)
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"))
      if (!blob) throw Error()
      download(blob, "Eigen-" + side + ".png")
      notice("Exported " + side + " × " + side + " PNG")
    } catch {
      notice("PNG export failed. Try a smaller size.")
    } finally {
      exporting = false
    }
  } else if (data.revision === revision) {
    frame = { ...stats, recipe }
    art.style.transform = ""
    context.putImageData(image, 0, 0)
    art.dataset.runs = data.runs
    art.dataset.done = data.done
  }
  status()
  schedule()
}
document.addEventListener("visibilitychange", schedule)

function change(next, resume = false) {
  if (!valid(next)) return notice("This recipe is outside Eigen’s supported range.")
  if (resume) paused = false
  if (population(next).join() !== population(recipe).join()) {
    frame = undefined
    paused = false
    context.clearRect(0, 0, art.width, art.height)
    delete art.dataset.done
    art.style.transform = ""
  } else if (frame) {
    const previous = frame.recipe
    const dx = (100 * (previous.x - next.x)) / next.span
    const dy = (100 * (next.y - previous.y)) / next.span
    art.style.transform = `translate(${dx}%, ${dy}%) scale(${previous.span / next.span})`
  }
  recipe = next
  readPosition()
  revision++
  for (const id of fields) $(id).value = recipe[id]
  $("familyName").textContent = families[recipe.family]
  $("structure").textContent = descriptions[recipe.family]
  $("dimension").textContent = recipe.order + " × " + recipe.order
  $("ev").textContent = (recipe.exposure > 0 ? "+" : "") + recipe.exposure.toFixed(2) + " EV"
  $("zoom").textContent = (home(recipe).span / recipe.span).toFixed(2) + "×"
  for (const [i, el] of [...$("swatches").children].entries())
    el.setAttribute("aria-pressed", i === recipe.palette)
  status()
  schedule()
}

for (const [id, list] of Object.entries({
  family: families,
  entries: populations,
  palette: palettes,
  curve: curves,
})) {
  list.forEach((name, i) => $(id).add(new Option(name, i)))
}
for (const id of fields) {
  const el = $(id)
  el.addEventListener(id === "exposure" ? "input" : "change", () => {
    if (!el.checkValidity()) {
      notice(el.validationMessage)
      el.value = recipe[id]
      return
    }
    const r = { ...recipe, [id]: Number(el.value) }
    change(id === "family" || id === "entries" ? { ...r, ...home(r) } : r)
  })
}
$("dice").onclick = () => change({ ...recipe, seed: Math.floor(Math.random() * 2147483648) })
const gradients = [
  "#53162b,#f97936,#fffbe5",
  "#152771,#14abe0,#f0ffff",
  "#311665,#cd69dd,#fff3dc",
  "#303030,#9d9d9d,#fff",
  "#f5efdf,#8f8a7d,#040712",
]
palettes.forEach((name, palette) => {
  const button = document.createElement("button")
  button.style.background = "linear-gradient(100deg," + gradients[palette] + ")"
  button.title = name
  button.setAttribute("aria-label", name)
  button.onclick = () => change({ ...recipe, palette })
  $("swatches").append(button)
})

function zoom(factor, u = 0, v = 0) {
  const span = clamp(recipe.span / factor, 0.001, 100)
  const delta = recipe.span - span
  change({ ...recipe, span, x: constrain(recipe.x + u * delta), y: constrain(recipe.y + v * delta) })
}

function point(event) {
  const bounds = plate.getBoundingClientRect()
  return [
    (event.clientX - bounds.left) / bounds.width - 0.5,
    0.5 - (event.clientY - bounds.top) / bounds.height,
  ]
}
function readPosition() {
  const label = $("position")
  if (!pointer) {
    label.hidden = true
    return
  }
  const [u, v] = point(pointer)
  label.hidden = Math.abs(u) > 0.5 || Math.abs(v) > 0.5
  label.textContent =
    "Re " + (recipe.x + u * recipe.span).toFixed(5) + "   Im " + (recipe.y + v * recipe.span).toFixed(5)
}
new ResizeObserver(readPosition).observe(plate)
window.addEventListener("resize", readPosition)
window.addEventListener("scroll", readPosition)
plate.onwheel = (e) => {
  e.preventDefault()
  zoom(Math.exp(-clamp(e.deltaY * (e.deltaMode ? 0.04 : 0.002), -1, 1)), ...point(e))
}
plate.ondblclick = (e) => zoom(2, ...point(e))
plate.onpointerdown = (e) => {
  if (!e.isPrimary || e.button !== 0 || drag) return
  plate.setPointerCapture(e.pointerId)
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY }
  pointer = { clientX: e.clientX, clientY: e.clientY }
  readPosition()
}
plate.onlostpointercapture = (e) => {
  if (drag?.id === e.pointerId) drag = undefined
}
plate.onpointerleave = (e) => {
  if (!e.isPrimary || (drag && drag.id !== e.pointerId)) return
  pointer = undefined
  readPosition()
}
plate.onpointerenter = plate.onpointermove = (e) => {
  if (!e.isPrimary || (drag && drag.id !== e.pointerId)) return
  pointer = { clientX: e.clientX, clientY: e.clientY }
  if (drag) {
    const { width, height } = plate.getBoundingClientRect()
    const x = constrain(recipe.x + ((drag.x - e.clientX) / width) * recipe.span)
    const y = constrain(recipe.y + ((e.clientY - drag.y) / height) * recipe.span)
    drag.x = e.clientX
    drag.y = e.clientY
    change({ ...recipe, x, y })
  } else readPosition()
}
$("minus").onclick = () => zoom(0.8)
$("plus").onclick = () => zoom(1.25)
$("fit").onclick = $("empty").onclick = () => change({ ...recipe, ...home(recipe) })
$("focus").onclick = $("exit").onclick = () => {
  $("exit").hidden = !document.body.classList.toggle("focus")
  plate.focus({ preventScroll: true })
}
$("pause").onclick = () => {
  paused = !paused
  status()
  schedule()
}
document.onkeydown = (e) => {
  if (
    document.querySelector("dialog[open]") ||
    e.target.matches("input,select") ||
    e.altKey ||
    e.ctrlKey ||
    e.metaKey
  )
    return
  const delta = recipe.span * 0.06
  const keys = {
    "+": "plus",
    "=": "plus",
    "-": "minus",
    0: "fit",
    f: "focus",
    l: "library",
    Escape: $("exit").hidden ? null : "exit",
    " ": e.target.matches("button") ? null : "pause",
  }
  const move = { ArrowDown: [0, -1], ArrowUp: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key]
  if (move) {
    e.preventDefault()
    change({ ...recipe, x: constrain(recipe.x + move[0] * delta), y: constrain(recipe.y + move[1] * delta) })
  } else if (keys[e.key]) {
    e.preventDefault()
    $(keys[e.key]).click()
  }
}

function download(blob, name) {
  const a = document.createElement("a")
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}

function library() {
  const records = JSON.parse(localStorage.getItem(storage) ?? "[]")
  if (!Array.isArray(records)) throw Error("Unreadable library")
  return records
}

function card(name, r, image) {
  const button = document.createElement("button")
  const label = document.createElement("strong")
  label.textContent = name
  if (image) {
    const thumb = new Image()
    thumb.src = image
    thumb.alt = ""
    button.append(thumb)
  }
  const info = document.createElement("small")
  info.textContent = families[r.family] + " · " + r.order
  button.append(label, info)
  button.onclick = () => {
    $("collection").close()
    change(r, true)
  }
  return button
}
for (const [name, r] of studies) $("studies").append(card(name, r))
$("title").onclick = $("library").onclick = () => {
  importId++
  $("saved").replaceChildren()
  try {
    const items = library()
    if (!items.length) $("saved").textContent = "Save a recipe to keep it here."
    let skipped = 0
    items.forEach((item, i) => {
      if (!valid(item?.recipe) || typeof item.name !== "string") {
        skipped++
        return
      }
      const { name, recipe, image } = item
      const thumbnail = typeof image === "string" && image.startsWith("data:image/") ? image : null
      const row = document.createElement("div")
      row.className = "row"
      const remove = document.createElement("button")
      remove.textContent = "Remove"
      remove.onclick = () => {
        if (remove.textContent !== "Confirm") {
          remove.textContent = "Confirm"
          return
        }
        try {
          if (JSON.stringify(library()) !== JSON.stringify(items)) return $("library").click()
          localStorage.setItem(storage, JSON.stringify(items.filter((_, j) => i !== j)))
          $("library").click()
        } catch {
          remove.textContent = "Unavailable"
        }
      }
      row.append(card(name, recipe, thumbnail), remove)
      $("saved").append(row)
    })
    if (skipped) {
      const message = document.createElement("p")
      message.textContent = `Skipped ${skipped} unreadable ${skipped === 1 ? "recipe" : "recipes"}.`
      $("saved").append(message)
    }
  } catch {
    $("saved").textContent = "Local storage unavailable or damaged. You can still get a recipe file."
  }
  if (!$("collection").open) $("collection").showModal()
}
$("save").onclick = () => {
  $("name").value = families[recipe.family] + " · " + recipe.order + " · " + palettes[recipe.palette]
  $("naming").showModal()
  $("name").select()
}
$("naming").querySelector("form").onsubmit = (e) => {
  e.preventDefault()
  $("naming").close()
  const thumbnail = document.createElement("canvas")
  thumbnail.width = thumbnail.height = 128
  thumbnail.getContext("2d").drawImage(art, 0, 0, 128, 128)
  const item = {
    recipe,
    name: $("name").value.trim() || families[recipe.family],
    image: thumbnail.toDataURL("image/jpeg", 0.8),
  }
  try {
    localStorage.setItem(storage, JSON.stringify([item, ...library()]))
    notice("Saved to Library")
  } catch {
    notice("Couldn’t save. Get a recipe file from Library.")
  }
}
$("download").onclick = () =>
  download(new Blob([JSON.stringify(recipe, null, 2)], { type: "application/json" }), "Eigen.json")
$("import").onclick = () => $("file").click()
$("file").onchange = async () => {
  const file = $("file").files[0]
  if (!file) return
  const id = ++importId
  $("file").value = ""
  const current = () => id === importId && $("collection").open
  try {
    if (file.size > 8192) throw Error()
    const text = await file.text()
    if (!current()) return
    const data = JSON.parse(text)
    const next = Object.fromEntries(Object.keys(initial).map((k) => [k, data[k]]))
    $("collection").close()
    change(next, true)
  } catch {
    if (!current()) return
    $("collection").close()
    notice("Couldn’t open this recipe. Choose an Eigen JSON file.")
  }
}
$("export").onclick = () => {
  $("size").onchange()
  $("printing").showModal()
}
$("size").onchange = () => {
  const side = Number($("size").value)
  $("paper").textContent =
    side + " × " + side + " px · " + (side / 300).toFixed(1) + " inches square at 300 ppi"
}
$("printing").querySelector("form").onsubmit = (e) => {
  e.preventDefault()
  $("printing").close()
  exporting = true
  busy = true
  status()
  worker.postMessage({ recipe, revision, side: Number($("size").value), count: 0, exporting: true })
}
for (const el of document.querySelectorAll("[data-close]")) el.onclick = () => el.closest("dialog").close()
change(initial)
