import { population } from "./recipe.js"

const ready = WebAssembly.instantiateStreaming(fetch("./eigen.wasm"))
let engine
let handle = 0n,
  key,
  plane,
  done,
  total,
  exact,
  runs = 0

function paint(r, side) {
  const view = [side, r.x, r.y, r.span]
  if (plane !== view.join()) {
    if (!engine.eigen_view(handle, ...view)) throw Error("Invalid projection")
    plane = view.join()
  }
  const length = side * side * 4
  const pointer = engine.blood_alloc(length, 16) >>> 0
  if (!pointer) throw Error("Insufficient memory for this size")
  try {
    if (!engine.eigen_paint(handle, r.palette, r.curve, r.exposure, pointer, length))
      throw Error("Paint failed")
    const hasDetail = !!engine.eigen_has_detail(pointer, length)
    return { pixels: engine.memory.buffer.slice(pointer, pointer + length), hasDetail }
  } finally {
    engine.blood_free(pointer, length)
  }
}

self.onmessage = async ({ data: { recipe, side, revision, count, exporting } }) => {
  try {
    if (!engine) {
      engine = (await ready).instance.exports
      engine.__wasm_call_ctors()
    }
    const args = population(recipe)
    if (key !== args.join()) {
      if (handle) engine.eigen_close(handle)
      handle = engine.eigen_open(...args)
      if (!handle) throw Error("Could not start this experiment")
      key = args.join()
      plane = undefined
      total = engine.eigen_total(handle)
      exact = !!engine.eigen_exact(handle)
      done = 0
      runs++
    }
    if (done < total && count) {
      const next = engine.eigen_step(handle, count)
      if (next <= done) throw Error("The solver stopped unexpectedly")
      done = next
    }
    const { pixels, hasDetail } = paint(recipe, side)
    const freeEntries = engine.eigen_free_entries(handle)
    const failures = engine.eigen_failures(handle)
    postMessage({ revision, pixels, side, done, total, exact, failures, freeEntries, runs, exporting, hasDetail }, [
      pixels,
    ])
  } catch (error) {
    postMessage({ error: error.message, exporting })
  }
}
