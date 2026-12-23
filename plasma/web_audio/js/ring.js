export const RATE = 48000
export const CAPACITY = 16384
export const UNREAD = 8192
export const HEARD = 2048
export const RAMP = 1440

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
const LIMITED = 10
const HOLD = 4800
const WORDS = 16

export const since = (later, earlier) => (later - earlier) | 0

export class Ring {
  constructor(buffer) {
    const fresh = !buffer
    buffer ??= new SharedArrayBuffer(WORDS * 4 + CAPACITY * 8)
    this.buffer = buffer
    this.state = new Int32Array(buffer, 0, WORDS)
    this.levels = new Float32Array(buffer, 0, WORDS)
    this.samples = new Float32Array(buffer, WORDS * 4)
    if (fresh) this.set(LIMITED, -CAPACITY)
  }

  get(word) { return Atomics.load(this.state, word) }
  set(word, value) { Atomics.store(this.state, word, value) }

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

  get limiting() {
    const left = since(this.get(LIMITED), this.get(READ))
    return left > -HOLD && left <= CAPACITY
  }

  limit() { this.set(LIMITED, this.get(WRITTEN)) }

  push(pcm, frames) {
    const written = this.get(WRITTEN)
    const index = written & (CAPACITY - 1)
    const head = Math.min(CAPACITY - index, frames)
    this.samples.set(pcm.subarray(0, head * 2), index * 2)
    if (head < frames) this.samples.set(pcm.subarray(head * 2, frames * 2))
    this.set(WRITTEN, (written + frames) | 0)
  }

  cut() {
    const written = this.get(WRITTEN)
    this.set(ENDED, 0)
    this.set(CUT, written)
    return written
  }

  copyHeard(out, delay) {
    const read = this.get(READ)
    const played = since(read, this.get(CUT))
    const wanted = Math.min(out.length >> 1, HEARD)
    const end = (read - Math.min(delay, UNREAD - HEARD)) | 0
    const frames = played < 0 || played >= CAPACITY ? wanted : Math.max(0, Math.min(wanted, since(end, this.get(CUT))))
    const blank = (out.length >> 1) - frames
    out.fill(0, 0, blank * 2)
    const index = (end - frames) & (CAPACITY - 1)
    const head = Math.min(CAPACITY - index, frames)
    out.set(this.samples.subarray(index * 2, (index + head) * 2), blank * 2)
    if (head < frames) out.set(this.samples.subarray(0, (frames - head) * 2), (blank + head) * 2)
    return frames
  }
}
