const encoder = new TextEncoder()
const decoder = new TextDecoder()

export function bridge(wasm) {
  let pointer = 0, capacity = 0
  function buffer(size) {
    if (capacity < size) {
      if (capacity) wasm.blood_free(pointer, capacity)
      capacity = Math.max(size, 4096)
      pointer = wasm.blood_alloc(capacity, 16) >>> 0
      if (!pointer) throw RangeError('Plasma ran out of memory')
    }
    return pointer
  }
  function write(input) {
    const bytes = typeof input === 'string' ? encoder.encode(input) : input
    const ptr = buffer(bytes.length)
    new Uint8Array(wasm.memory.buffer, ptr, bytes.length).set(bytes)
    return [ptr, bytes.length]
  }
  function read(handle) {
    const size = wasm.plasma_length(handle)
    const ptr = buffer(size)
    wasm.plasma_read(handle, ptr, size)
    return decoder.decode(new Uint8Array(wasm.memory.buffer, ptr, size))
  }
  return { write, read, json: handle => JSON.parse(read(handle)) }
}
