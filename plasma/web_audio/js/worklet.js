import { Blood, SETTINGS } from "./blood.js"
import { ASKED, CAPACITY, CUT, ENDED, GIVEN, MISSES, OWNER, PLAY, RAMP, READ, Ring, STILL, WRITTEN, since } from "./ring.js"

const CEILING = 0.9660508632659912
const PRIME = 2048
const STEP = 1 / RAMP

const slew = (value, target) =>
  value < target ? Math.min(target, value + STEP) : Math.max(target, value - STEP)

class Drain extends AudioWorkletProcessor {
  constructor({ processorOptions: { buffer, owner } }) {
    super()
    this.ring = new Ring(buffer)
    this.owner = owner
    this.given = this.ring.get(GIVEN)
    this.ready = false
    this.level = 0
    this.volume = this.ring.volume
    this.tail = new Float32Array(RAMP * 2)
    this.tailAt = RAMP
  }

  fadeOut(read, frames) {
    const { tail, tailAt, level, ring } = this
    const count = Math.min(frames, RAMP)
    for (let i = 0; i < RAMP; i++) {
      const old = (tailAt + i) * 2
      const kept = tailAt + i < RAMP
      const from = ((read + i) & (CAPACITY - 1)) * 2
      const gain = i < count ? level * (1 - (i + 1) / count) : 0
      tail[i * 2] = (kept ? tail[old] : 0) + (gain ? ring.samples[from] * gain : 0)
      tail[i * 2 + 1] = (kept ? tail[old + 1] : 0) + (gain ? ring.samples[from + 1] * gain : 0)
    }
    this.tailAt = 0
  }

  process(_, outputs) {
    const { ring, tail } = this
    if (ring.get(OWNER) !== this.owner) return false
    const [left, right] = outputs[0]
    const given = ring.get(GIVEN)
    const playing = ring.get(PLAY) === 1 && ring.get(ASKED) === given
    const cut = ring.get(CUT)
    let read = ring.get(READ)
    const stale = since(cut, read)
    if (stale > 0 || given !== this.given) {
      if (stale > 0) {
        this.fadeOut(read, stale)
        read = cut
      }
      this.given = given
      this.ready = false
      this.level = playing ? 1 : 0
    }
    const target = playing ? 1 : 0
    ring.set(STILL, target || this.level > 0 ? 0 : 1)
    const ended = ring.get(ENDED) === 1
    let unread = since(ring.get(WRITTEN), read)
    if (!this.ready && (unread >= PRIME || ended)) this.ready = true
    const limit = !ring.bypass
    const volume = ring.volume
    for (let i = 0; i < left.length; i++) {
      this.volume = slew(this.volume, volume)
      let l = 0, r = 0
      if (this.ready && (target || this.level > 0)) {
        if (unread > 0) {
          this.level = slew(this.level, target)
          const at = (read & (CAPACITY - 1)) * 2
          l = ring.samples[at] * this.level
          r = ring.samples[at + 1] * this.level
          read = (read + 1) | 0
          unread--
        } else {
          if (!ended && target) Atomics.add(ring.state, MISSES, 1)
          this.ready = ended
          this.level = ended ? target : 0
        }
      }
      if (this.tailAt < RAMP) {
        l += tail[this.tailAt * 2]
        r += tail[this.tailAt * 2 + 1]
        this.tailAt++
        const peak = Math.max(Math.abs(l), Math.abs(r))
        if (limit && peak > CEILING) {
          const scale = CEILING / peak
          l *= scale
          r *= scale
        }
      }
      left[i] = l * this.volume
      right[i] = r * this.volume
    }
    ring.set(READ, read)
    return true
  }
}

class Strip extends AudioWorkletProcessor {
  constructor({ processorOptions: { bytes, buffer, equalizer } }) {
    super()
    this.ring = new Ring(buffer)
    this.blood = new Blood(new WebAssembly.Module(bytes))
    this.strip = this.blood.e.strip_new()
    this.pcm = this.blood.alloc(256 * 4)
    this.settings = this.blood.alloc(SETTINGS * 4)
    this.level = 0
    this.volume = this.ring.volume
    this.equalize(equalizer)
    this.port.onmessage = ({ data }) => {
      this.equalize(data)
    }
  }

  equalize(values) {
    this.blood.floats(this.settings, SETTINGS).set(values)
    this.blood.e.strip_equalize(this.strip, this.settings, SETTINGS)
  }

  process([input], [output]) {
    if (!input.length) return true
    const frames = input[0].length
    const left = input[0], right = input[1] ?? input[0]
    if (this.lr?.buffer !== this.blood.e.memory.buffer) this.lr = this.blood.floats(this.pcm, 256)
    const lr = this.lr
    for (let i = 0; i < frames; i++) {
      lr[i * 2] = left[i]
      lr[i * 2 + 1] = right[i]
    }
    const limited = this.blood.e.strip_run(this.strip, this.pcm, frames * 2)
    this.ring.push(lr, frames, limited)
    this.ring.set(READ, this.ring.get(WRITTEN))
    const target = this.ring.get(PLAY)
    const volume = this.ring.volume
    for (let i = 0; i < frames; i++) {
      this.level = slew(this.level, target)
      this.volume = slew(this.volume, volume)
      output[0][i] = lr[i * 2] * this.level * this.volume
      output[1][i] = lr[i * 2 + 1] * this.level * this.volume
    }
    return true
  }
}

registerProcessor("plasma-drain", Drain)
registerProcessor("plasma-strip", Strip)
