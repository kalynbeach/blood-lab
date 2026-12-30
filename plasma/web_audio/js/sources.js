import { Blood } from "./blood.js"
import { RATE } from "./ring.js"

const FAILED = 0, READ = 1, READY = 2, PACKETS = 3
const BLOCK = 65536
const FLIGHT = 32
const GATHER = 65536
const INDEX_PAGE = 65536
const READ_AHEAD = 4 * 1024 * 1024
export const DECKS = 2
const LONGEST_WHOLE_MS = 600_000
const LARGEST_WHOLE = 64 * 1024 * 1024

export class Unplayable extends Error {
  constructor(reason, missing = false) {
    super(reason)
    this.missing = missing
  }
}

export function faultOf(error) {
  if (error instanceof Unplayable) return error
  const missing = ["NotFoundError", "NotReadableError", "SecurityError", "NotAllowedError"].includes(error?.name)
  return new Unplayable(String(error?.message ?? error), missing)
}

async function slice(file, at, length) {
  const bytes = new Uint8Array(await file.slice(at, at + length).arrayBuffer())
  if (bytes.length !== length) throw new Unplayable("the file changed while it was playing", true)
  return bytes
}

export class Shelf {
  #module
  #free = []
  constructor(module) { this.#module = module }

  take() { return this.#free.pop() ?? new Reader(new Blood(this.#module)) }

  retire(source, healthy) {
    source.close()
    if (healthy) this.put(source.reader)
  }

  put(reader) {
    reader.close()
    if (this.#free.length < DECKS) this.#free.push(reader)
  }
}

class Reader {
  constructor(blood) {
    this.blood = blood
    this.left = blood.alloc(BLOCK * 4)
    this.right = blood.alloc(BLOCK * 4)
    this.out = blood.alloc(256 * 8)
    this.capacity = 0
  }

  load(bytes) {
    if (bytes.length > this.capacity) {
      if (this.capacity) this.blood.free(this.input, this.capacity)
      this.input = this.blood.alloc(bytes.length)
      this.capacity = bytes.length
    }
    if (bytes.length) this.blood.bytes(this.input, bytes.length).set(bytes)
    return bytes.length
  }

  numbers(count) { return this.blood.doubles(this.out, count) }

  async open(file, isClosed) {
    const { e } = this.blood
    const name = new TextEncoder().encode(file.name)
    this.file = file
    this.load(name)
    this.handle = e.source_new(this.input, name.length, file.size)
    let bytes = new Uint8Array()
    let buffer = bytes, base = 0, previousEnd = -1, ahead = READ_AHEAD
    for (;;) {
      if (isClosed?.()) throw new Unplayable("superseded")
      const length = this.load(bytes)
      const status = e.source_open(this.handle, length ? this.input : 0, length, this.out, 256)
      if (status === FAILED) throw new Unplayable("format")
      if (status === READY) return this.shape()
      const [at, size] = this.numbers(2)
      if (at < base || at + size > base + buffer.length) {
        const gap = at - previousEnd
        const sequential = size === INDEX_PAGE && previousEnd >= 0 && gap >= 0 && gap < INDEX_PAGE
        const count = sequential ? Math.min(ahead, file.size - at) : size
        base = at
        try {
          buffer = await slice(file, at, count)
        } catch (error) {
          if (count === size) throw error
          ahead = INDEX_PAGE
          buffer = await slice(file, at, size)
        }
      }
      bytes = buffer.subarray(at - base, at - base + size)
      previousEnd = size === INDEX_PAGE ? at + size : -1
    }
  }

  shape() {
    this.blood.e.source_shape(this.handle, this.out, 5)
    const [kind, rate, channels, frames, trim] = this.numbers(5)
    return { kind, rate, channels, frames, trim }
  }

  text(call) {
    const length = this.blood.e[call](this.handle, this.left, BLOCK * 4)
    return this.blood.bytes(this.left, length).slice()
  }

  weights(channels) {
    this.blood.e.source_fold(channels, this.left, channels * 2)
    return this.blood.floats(this.left, channels * 2).slice()
  }

  seek(frame) { this.blood.e.source_seek(this.handle, frame) }

  async pull() {
    let bytes = new Uint8Array()
    for (;;) {
      const length = this.load(bytes)
      const status = this.blood.e.source_pull(
        this.handle, length ? this.input : 0, length, this.left, BLOCK, this.right, BLOCK, this.out, 256)
      if (status === FAILED) throw new Unplayable("damaged")
      if (status !== READ) return status
      const [at, size] = this.numbers(2)
      bytes = await slice(this.file, at, size)
    }
  }

  close() {
    this.blood.e.source_free(this.handle)
    this.file = null
  }
}

class Plain {
  constructor(reader, shape) {
    this.reader = reader
    this.rate = shape.rate
    this.frames = shape.frames
  }

  seek(frame) { this.reader.seek(frame) }

  async read() {
    if (await this.reader.pull() !== READY) return null
    const [frames] = this.reader.numbers(1)
    return {
      left: this.reader.blood.floats(this.reader.left, frames).slice(),
      right: this.reader.blood.floats(this.reader.right, frames).slice(),
    }
  }

  close() {}
}

class Session {
  constructor(config) {
    this.out = []
    this.flying = 0
    this.sent = 0
    this.decoder = new AudioDecoder({
      output: audio => {
        if (this.closed) return audio.close()
        this.out.push(audio)
        this.wake?.()
      },
      error: error => {
        this.failure = error
        this.wake?.()
      },
    })
    this.decoder.ondequeue = () => this.wake?.()
    try {
      this.decoder.configure(config)
    } catch (error) {
      this.close()
      throw error
    }
  }

  decode(data, frames, rate) {
    this.decoder.decode(new EncodedAudioChunk({ type: "key", timestamp: Math.round(this.sent * 1e6 / rate), data }))
    this.sent += frames
  }

  finish() {
    this.finishing = true
    this.decoder.flush().then(() => { this.finished = true }, error => { this.failure ??= error }).then(() => this.wake?.())
  }

  change() { return new Promise(resolve => { this.wake = resolve }) }

  close() {
    this.closed = true
    for (const audio of this.out) audio.close()
    this.out = []
    if (this.decoder.state !== "closed") this.decoder.close()
  }
}

class Compressed {
  constructor(reader, shape, config) {
    this.reader = reader
    this.config = config
    this.nominal = shape.rate
    this.rate = shape.rate
    this.frames = shape.frames
    this.total = shape.frames
  }

  static async open(reader, shape) {
    if (!globalThis.AudioDecoder) throw new Unplayable("webcodecs")
    const config = {
      codec: new TextDecoder().decode(reader.text("source_codec")),
      sampleRate: shape.rate,
      numberOfChannels: shape.channels,
    }
    const description = reader.text("source_config")
    if (description.length) config.description = description
    const answer = await AudioDecoder.isConfigSupported(config).catch(() => null)
    if (!answer?.supported) throw new Unplayable("codec")
    const source = new Compressed(reader, shape, config)
    try {
      source.seek(0)
      source.first = await source.read()
      return source
    } catch (error) {
      source.close()
      throw error
    }
  }

  seek(frame) {
    if (this.first && frame === 0) return
    this.first = null
    const scale = this.rate / this.nominal
    const at = Math.floor(frame / scale)
    this.session?.close()
    this.reader.seek(at)
    this.packets = []
    this.session = new Session(this.config)
    this.left = this.total - at
    this.trim = this.reader.shape().trim
    this.extra = frame - at * scale
    this.next = null
  }

  async fill() {
    if (!this.packets.length) {
      if (await this.reader.pull() !== PACKETS) return this.session.finish()
      const [count] = this.reader.numbers(1)
      const list = this.reader.numbers(1 + count * 3)
      for (let i = 0; i < count; i++) this.packets.push({ at: list[i * 3 + 1], size: list[i * 3 + 2], frames: list[i * 3 + 3] })
    }
    const base = this.packets[0].at
    let end = base, count = 0
    for (const packet of this.packets) {
      if (count === FLIGHT / 2 || packet.at < end || packet.at - end > GATHER) break
      end = packet.at + packet.size
      count++
    }
    const bytes = await slice(this.reader.file, base, end - base)
    for (const { at, size, frames } of this.packets.splice(0, count))
      this.session.decode(bytes.subarray(at - base, at - base + size), frames, this.nominal)
  }

  async read() {
    if (this.first) {
      const block = this.first
      this.first = null
      return block
    }
    const { session } = this
    for (;;) {
      if (this.left <= 0) return null
      const audio = session.out.shift()
      if (audio) {
        const block = this.unpack(audio)
        if (block) return block
        continue
      }
      if (session.failure) throw new Unplayable("damaged")
      if (session.finished) return null
      if (!session.finishing && session.decoder.decodeQueueSize < FLIGHT / 2) await this.fill()
      else await session.change()
    }
  }

  unpack(audio) {
    try {
      const { sampleRate: rate, numberOfFrames: size, numberOfChannels: channels } = audio
      if (this.next === null) {
        const scale = rate / this.nominal
        this.rate = rate
        this.frames = Math.round(this.total * scale)
        this.left = Math.round(this.left * scale - this.extra)
        this.next = Math.round(this.trim * scale + this.extra)
      }
      const start = Math.round(audio.timestamp * rate / 1e6)
      const skip = Math.max(0, this.next - start)
      if (skip >= size) return null
      const gap = Math.max(0, start - this.next)
      const count = Math.min(size - skip, this.left - gap)
      if (count <= 0) {
        this.left = 0
        return null
      }
      const plane = c => {
        const samples = new Float32Array(gap + count)
        audio.copyTo(samples.subarray(gap), { planeIndex: c, frameOffset: skip, frameCount: count, format: "f32-planar" })
        return samples
      }
      this.next = start + skip + count
      this.left -= gap + count
      if (channels === 1) {
        const mono = plane(0)
        return { left: mono, right: mono }
      }
      if (channels === 2) return { left: plane(0), right: plane(1) }
      this.weights ??= this.reader.weights(channels)
      const left = new Float32Array(gap + count), right = new Float32Array(gap + count)
      for (let c = 0; c < channels; c++) {
        const samples = plane(c), l = this.weights[c * 2], r = this.weights[c * 2 + 1]
        for (let i = 0; i < samples.length; i++) {
          left[i] += samples[i] * l
          right[i] += samples[i] * r
        }
      }
      return { left, right }
    } finally {
      audio.close()
    }
  }

  close() { this.session?.close() }
}

class Whole {
  constructor(reader, { left, right }) {
    this.reader = reader
    this.left = left
    this.right = right
    this.rate = RATE
    this.frames = left.length
    this.at = 0
  }

  seek(frame) { this.at = frame }

  async read() {
    if (this.at >= this.frames) return null
    const from = this.at
    this.at = Math.min(this.frames, from + BLOCK / 4)
    return { left: this.left.subarray(from, this.at), right: this.right.subarray(from, this.at) }
  }

  close() { this.left = this.right = null }
}

export async function openSource(file, shelf, decodeWhole, isClosed) {
  const reader = shelf.take()
  try {
    const shape = await reader.open(file, isClosed)
    if (shape.kind === 1) return new Plain(reader, shape)
    let refusal = new Unplayable("codec")
    if (shape.kind === 2) {
      try {
        return await Compressed.open(reader, shape)
      } catch (error) {
        if (error instanceof WebAssembly.RuntimeError) throw error
        refusal = faultOf(error)
        if (refusal.missing) throw refusal
      }
    }
    const ms = shape.rate && shape.frames ? shape.frames * 1000 / shape.rate : Infinity
    if (file.size > LARGEST_WHOLE || ms > LONGEST_WHOLE_MS) throw refusal
    return new Whole(reader, await decodeWhole(file).catch(() => { throw refusal }))
  } catch (error) {
    if (!(error instanceof WebAssembly.RuntimeError)) shelf.put(reader)
    throw faultOf(error)
  }
}
