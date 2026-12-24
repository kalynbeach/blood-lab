export class Blood {
  constructor(module) {
    this.e = new WebAssembly.Instance(module, {}).exports
    this.e.__wasm_call_ctors?.()
  }

  alloc(bytes) {
    const address = this.e.blood_alloc(bytes, 16) >>> 0
    if (!address) throw new RangeError("out of audio memory")
    return address
  }

  free(address, bytes) { this.e.blood_free(address, bytes) }
  bytes(at, length) { return new Uint8Array(this.e.memory.buffer, at, length) }
  floats(at, length) { return new Float32Array(this.e.memory.buffer, at, length) }
  words(at, length) { return new Uint32Array(this.e.memory.buffer, at, length) }
  doubles(at, length) { return new Float64Array(this.e.memory.buffer, at, length) }
}

export const SETTINGS = 13

export function settings({ on, preamp, bands, limiter }) {
  return Float32Array.of(on ? 1 : 0, limiter ? 1 : 0, preamp, ...bands)
}
