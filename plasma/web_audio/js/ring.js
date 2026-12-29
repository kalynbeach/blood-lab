export const RATE = 48000
export const CAPACITY = 16384
export const UNREAD = 8192
export const HEARD = 2048
export const RAMP = 1440
const QUANTUM = 128

export const READ = 0
export const WRITTEN = 1
export const CUT = 2
export const ENDED = 3
export const MISSES = 4
export const ASKED = 5
export const GIVEN = 6
export const PLAY = 7
export const OWNER = 8
const VOLUME = 9
export const STILL = 10
const BYPASS = 11
const HOLD = 4800
const WORDS = 16
const CELL = 128

export const since = (later, earlier) => (later - earlier) | 0

export class Ring {
  constructor(buffer) {
    buffer ??= new SharedArrayBuffer(WORDS * 4 + CAPACITY * 8 + CAPACITY / CELL)
    this.buffer = buffer
    this.state = new Int32Array(buffer, 0, WORDS)
    this.levels = new Float32Array(buffer, 0, WORDS)
    this.samples = new Float32Array(buffer, WORDS * 4, CAPACITY * 2)
    this.limited = new Uint8Array(buffer, WORDS * 4 + CAPACITY * 8)
  }

  get(word) { return Atomics.load(this.state, word) }
  set(word, value) { Atomics.store(this.state, word, value) }

  get bypass() { return this.get(BYPASS) === 1 }
  set bypass(value) { this.set(BYPASS, Number(value)) }

  get volume() { return this.levels[VOLUME] }
  set volume(value) { this.levels[VOLUME] = value }

  first() {
    const read = this.get(READ), cut = this.get(CUT)
    return since(cut, read) > 0 ? cut : read
  }

  room() {
    const written = this.get(WRITTEN)
    return Math.min(UNREAD - since(written, this.first()), CAPACITY - since(written, this.get(READ)))
  }

  push(pcm, frames, limited) {
    const written = this.get(WRITTEN)
    for (let i = written; since(written + frames, i) > 0; i += CELL - (i & (CELL - 1))) {
      const cell = (i & (CAPACITY - 1)) / CELL | 0
      this.limited[cell] = limited || (i & (CELL - 1) && this.limited[cell]) ? 1 : 0
    }
    const index = written & (CAPACITY - 1)
    const head = Math.min(CAPACITY - index, frames)
    this.samples.set(pcm.subarray(0, head * 2), index * 2)
    if (head < frames) this.samples.set(pcm.subarray(head * 2, frames * 2))
    this.set(WRITTEN, (written + frames) | 0)
  }

  forget(at) { this.limited[(at & (CAPACITY - 1)) / CELL | 0] = 0 }

  cut() {
    const written = this.get(WRITTEN)
    this.set(ENDED, 0)
    this.set(CUT, written)
    this.forget(written)
    return written
  }

  clears(at, blocks) {
    const margin = this.get(STILL) ? 0 : blocks * QUANTUM
    return since(at, this.get(READ)) >= margin
  }

  retract(at) {
    const written = this.get(WRITTEN)
    if (!this.clears(at, 2)) return false
    this.set(WRITTEN, at)
    if (this.clears(at, 1)) {
      this.forget(at)
      return true
    }
    this.set(WRITTEN, written)
    return false
  }

  heard(wanted, delay) {
    const read = this.get(READ), cut = this.get(CUT)
    const played = since(read, cut)
    const end = (read - Math.min(delay, UNREAD - HEARD)) | 0
    return { end, frames: played < 0 || played >= CAPACITY ? wanted : Math.max(0, Math.min(wanted, since(end, cut))) }
  }

  limiting(delay) {
    const { end, frames } = this.heard(Math.min(HOLD, UNREAD - Math.min(delay, UNREAD - HEARD)), delay)
    for (let left = frames; left > 0; left -= CELL)
      if (this.limited[((end - left) & (CAPACITY - 1)) / CELL | 0]) return true
    return false
  }

  copyHeard(out, delay) {
    const { end, frames } = this.heard(Math.min(out.length >> 1, HEARD), delay)
    const blank = (out.length >> 1) - frames
    out.fill(0, 0, blank * 2)
    const index = (end - frames) & (CAPACITY - 1)
    const head = Math.min(CAPACITY - index, frames)
    out.set(this.samples.subarray(index * 2, (index + head) * 2), blank * 2)
    if (head < frames) out.set(this.samples.subarray(0, (frames - head) * 2), (blank + head) * 2)
    return frames
  }
}
