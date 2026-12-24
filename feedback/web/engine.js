export async function engine(url = "feedback.wasm") {
  const { instance } = await WebAssembly.instantiateStreaming(fetch(url), {})
  const api = instance.exports
  api.__wasm_call_ctors?.()
  const id = api.feedback_create()
  const size = 16384
  const ptr = api.blood_alloc(size, 16) >>> 0
  if (!id || !ptr) throw Error("Could not allocate the feedback engine")
  const bytes = n => new Uint8Array(api.memory.buffer, ptr, n)
  function read(n) {
    if (!n) throw Error("The feedback engine returned no data")
    return new TextDecoder().decode(bytes(n))
  }
  return {
    layout: JSON.parse(read(api.feedback_layout(ptr, size))),
    shader: read(api.feedback_program(false, ptr, size)),
    save: () => read(api.feedback_save(id, ptr, size)),
    load(data) {
      if (data.length > 4096) return false
      bytes(data.length).set(data)
      return !!api.feedback_load(id, ptr, data.length)
    },
    set: (index, value) => api.feedback_set(id, index, value),
    route: (i, r) => api.feedback_route(id, i, r.target, r.depth, r.rate),
    preset: index => api.feedback_preset(id, index),
    pen: (x, y, down) => api.feedback_pen(id, x, y, down),
    blend: index => api.feedback_blend(id, index),
    source: index => api.feedback_source(id, index),
    transport: action => !!api.feedback_transport(id, action),
    due: elapsed => api.feedback_due(id, elapsed),
    render(uniforms) {
      const pass = api.feedback_render(id, ptr, 28)
      if (pass === 1 || pass === 2) uniforms.set(new Float32Array(api.memory.buffer, ptr, 28))
      return pass
    },
    dispose() {
      api.feedback_destroy(id)
      api.blood_free(ptr, size)
    },
  }
}
