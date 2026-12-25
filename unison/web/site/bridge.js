const encoder = new TextEncoder()
const decoder = new TextDecoder()

export function bridge(wasm) {
  let pointer = 0, capacity = 0
  function buffer(size) {
    if (capacity < size) {
      if (capacity) wasm.blood_free(pointer, capacity)
      capacity = Math.max(size, 16384)
      pointer = wasm.blood_alloc(capacity, 16) >>> 0
      if (!pointer) throw RangeError('Unison ran out of memory')
    }
    return pointer
  }
  return {
    text(input) {
      const bytes = encoder.encode(input)
      const ptr = buffer(bytes.length)
      new Uint8Array(wasm.memory.buffer, ptr, bytes.length).set(bytes)
      return [ptr, bytes.length]
    },
    floats(blocks, length) {
      const ptr = buffer(length * 4)
      const view = new Float32Array(wasm.memory.buffer, ptr, length)
      let at = 0
      for (const block of blocks) {
        view.set(block, at)
        at += block.length
      }
      return [ptr, length]
    },
    readText(handle) {
      const size = wasm.unison_text_length(handle), ptr = buffer(size)
      wasm.unison_text_read(handle, ptr, size)
      return decoder.decode(new Uint8Array(wasm.memory.buffer, ptr, size))
    },
    pluck(hz, rate) {
      const handle = wasm.unison_pluck(hz, rate)
      const size = wasm.unison_pluck_length(handle), ptr = buffer(size * 4)
      wasm.unison_pluck_read(handle, ptr, size)
      return new Float32Array(wasm.memory.buffer, ptr, size).slice()
    },
  }
}
