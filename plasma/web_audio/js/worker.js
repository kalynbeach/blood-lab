import { Blood, SETTINGS } from "./blood.js"
import { CUT, ENDED, GIVEN, RATE, READ, Ring, WRITTEN, since } from "./ring.js"
import { DECKS, Shelf, Unplayable, faultOf, openSource } from "./sources.js"

const TICK = 20
const REPORT = RATE / 10
const QUEUED = 16384
const BLOCK = 2048
const PIECE = 4096
const LAST_CALL = RATE
const REBASE = 2 ** 30

let ring, shelf, mixer
let now = null, next = null
let base = null, joins = [], ending = null, held = null
let load = 0, epoch = 0, playing = false, timer = 0, told = -1
let requests = 0, opening = 0, line = []
const waiting = new Map()

const send = message => postMessage({ load, epoch, ...message })
const fail = (track, { missing, message }, type = "Failed") => {
  console.warn("This file cannot play:", message)
  send({ type, track, missing })
}

class Mixer {
  constructor(module) {
    this.blood = new Blood(module)
    this.e = this.blood.e
    this.handle = this.e.output_new()
    this.left = this.blood.alloc(PIECE * 4)
    this.right = this.blood.alloc(PIECE * 4)
    this.lr = this.blood.alloc(BLOCK * 8)
    this.out = this.blood.alloc(16)
    this.settings = this.blood.alloc(SETTINGS * 4)
  }

  equalize(values) {
    this.values = values
    this.blood.floats(this.settings, SETTINGS).set(values)
    this.e.output_equalize(this.handle, this.settings, SETTINGS)
  }

  reset() { this.e.output_reset(this.handle) }

  renew() {
    this.e.output_renew(this.handle)
    this.equalize(this.values)
  }

  start(slot, rate, frame) { return this.e.output_start(this.handle, slot, rate, frame) }
  join(frames) { this.e.output_join(this.handle, frames) }
  splice() { this.e.output_splice(this.handle) }
  finish(slot) { this.e.output_finish(this.handle, slot) }
  dropNext() { this.e.output_drop_next(this.handle) }
  held() { return this.e.output_held(this.handle) >>> 0 }
  length(frames, rate) { return this.e.output_length(frames, rate) }

  feed(slot, left, right) {
    const frames = left.length
    this.blood.floats(this.left, frames).set(left)
    this.blood.floats(this.right, frames).set(right)
    return this.e.output_feed(this.handle, slot, this.left, frames, this.right, frames) >>> 0
  }

  render(frames) {
    this.e.output_render(this.handle, this.lr, frames * 2, this.out, 4)
    const [count, advanced, ended, limited] = this.blood.words(this.out, 4)
    return { frames: count, pcm: this.blood.floats(this.lr, count * 2), advanced: advanced ? advanced - 1 : null, ended: ended === 1, limited: limited === 1 }
  }
}

class Deck {
  constructor({ track, file, fade = 0 }) {
    this.track = track
    this.file = file
    this.fade = Math.round(fade * RATE / 1000)
    this.at = 0
    this.heard = 0
    this.sounded = false
    this.rewind(null)
  }

  get length() { return mixer.length(this.source.frames, this.source.rate) }

  rewind(wanted) {
    this.queue = []
    this.queued = 0
    this.wanted = wanted
    this.done = false
    this.closing = false
    this.joined = false
    this.broken = null
  }

  close() {
    this.closed = true
    if (!this.pumping) this.release()
  }

  release() {
    if (this.source) shelf.retire(this.source, !this.broken?.trapped)
    this.source = null
  }
}

async function decodeWhole(deck, file) {
  if (deck === next) {
    for (const pending of waiting.values()) {
      if (pending.deck.closed) await pending.promise.catch(() => {})
    }
  }
  if (deck.closed) throw new Unplayable("superseded")
  const request = Promise.withResolvers()
  waiting.set(++requests, { deck, ...request })
  postMessage({ type: "decode", id: requests, file })
  return request.promise
}

function open(deck) {
  line.push(deck)
  admit()
}

function admit() {
  line = line.filter(deck => !deck.closed)
  while (opening < DECKS && line.length) {
    opening++
    prepare(line.shift()).finally(() => {
      opening--
      admit()
    })
  }
}

function refuse(deck, fault) {
  const { track, joined } = deck
  if (deck === now) {
    clear()
    return fail(track, fault)
  }
  if (joined) mixer.dropNext()
  deck.close()
  next = null
  if (base?.deck.track === track) held = fault
  else fail(track, fault)
  turn()
}

async function prepare(deck) {
  try {
    const source = await openSource(deck.file, shelf, file => decodeWhole(deck, file), () => deck.closed)
    if (deck.closed) return shelf.retire(source, true)
    deck.source = source
  } catch (error) {
    if (!deck.closed) refuse(deck, faultOf(error))
    return
  }
  if (deck === now) place(deck, deck.at)
  else pump(deck)
}

function place(deck, frame) {
  deck.rewind(mixer.start(false, deck.source.rate, Math.min(frame, deck.length)))
  pump(deck)
}

async function pump(deck) {
  if (deck.pumping || !deck.source) return
  deck.pumping = true
  while (!deck.closed) {
    if (deck.done || deck.queued >= QUEUED) break
    let block = null, broken = null
    try {
      if (deck.wanted !== null) {
        const wanted = deck.wanted
        deck.wanted = null
        deck.source.seek(wanted)
      }
      block = await deck.source.read()
    } catch (error) {
      broken = faultOf(error)
      broken.trapped = error instanceof WebAssembly.RuntimeError
    }
    if (deck.closed) {
      deck.broken = broken
      break
    }
    if (deck.wanted !== null && !broken?.trapped) continue
    if (block) {
      deck.queue.push(block)
      deck.queued += block.left.length
      if (!deck.sounded && block.left.length) {
        deck.sounded = true
        if (deck === now) {
          send({ type: "Loaded", track: deck.track, duration: Math.round(deck.length * 1000 / RATE) })
          report()
        }
      }
    } else {
      deck.done = true
      deck.broken = broken
      if (!deck.sounded && (broken || !deck.source.frames || deck.at < deck.length)) {
        refuse(deck, broken ?? new Unplayable("silent"))
        break
      }
    }
    turn()
  }
  deck.pumping = false
  if (deck.closed) deck.release()
}

function drain(deck, slot) {
  while (deck.queue.length) {
    const { left, right } = deck.queue[0]
    const offered = Math.min(PIECE, left.length)
    const taken = mixer.feed(slot, left.subarray(0, offered), right.subarray(0, offered))
    deck.queued -= taken
    if (taken === left.length) deck.queue.shift()
    else deck.queue[0] = { left: left.subarray(taken), right: right.subarray(taken) }
    if (taken < offered) break
  }
  if (!deck.done && deck.queued < QUEUED) pump(deck)
  return deck.done && !deck.queue.length
}

function feed() {
  if (!now.closing && drain(now, false)) {
    const follow = now.broken ? null : next
    const ready = follow?.source && (follow.queued > 0 || follow.done)
    if (ready && !follow.fade && follow.source.rate === now.source.rate) {
      mixer.splice()
      follow.joined = true
      now.closing = true
    } else if (now.broken || ready || follow?.fade || mixer.held() < LAST_CALL) {
      mixer.finish(false)
      now.closing = true
    }
  }
  if (now.closing && next?.source && !now.broken && !next.closing) {
    if (!next.joined) {
      mixer.start(true, next.source.rate, 0)
      mixer.join(next.fade)
      next.joined = true
    }
    if (drain(next, true)) {
      mixer.finish(true)
      next.closing = true
    }
  }
}

function render() {
  while (!ending) {
    const room = Math.min(BLOCK, ring.room())
    if (room <= 0) return
    const { frames, pcm, advanced, ended, limited } = mixer.render(room)
    const at = ring.get(WRITTEN)
    if (advanced !== null) {
      joins.push({ at: (at + advanced) | 0, deck: next, frame: 0, counted: 0 })
      now = next
      next = null
    }
    ring.push(pcm, frames, limited)
    if (ended && now.closing && (now.broken || !next)) {
      ending = { at: (at + frames) | 0 }
      ring.set(ENDED, 1)
    }
    if (!frames && advanced === null) return
  }
}

function rebase(deck, at, frame) {
  base = { at, deck, frame, counted: 0 }
  joins = []
  ending = null
}

function count(mark, read) {
  const progress = Math.max(0, since(read, mark.at))
  mark.deck.heard += progress - mark.counted
  mark.counted = progress
  if (progress > REBASE) {
    mark.at = read
    mark.frame += progress
    mark.counted = 0
  }
}

function report(step = 1) {
  if (!base.deck.sounded) return
  const frame = base.frame + base.counted
  if (told >= 0 && Math.abs(frame - told) < step) return
  told = frame
  send({
    type: "Position", track: base.deck.track,
    ms: Math.floor(frame * 1000 / RATE), heard: Math.floor(base.deck.heard * 1000 / RATE),
  })
}

function observe() {
  if (!base) return
  const read = ring.get(READ)
  if (since(read, ring.get(CUT)) > REBASE) ring.set(CUT, (read - 1) | 0)
  while (joins.length && since(read, joins[0].at) >= 0) {
    count(base, joins[0].at)
    report()
    const gone = base.deck
    base = joins.shift()
    if (gone !== now && gone !== next) gone.close()
    held = null
    told = -1
    send({ type: "Advanced", track: base.deck.track })
  }
  count(base, read)
  if (ending && !joins.length && since(read, ending.at) >= 0) {
    ending = null
    report()
    const { deck } = base
    if (deck.broken) fail(deck.track, deck.broken)
    else if (held) fail(deck.track, held, "RepeatFailed")
    else send({ type: "Ended", track: deck.track })
    held = null
    base.over = true
  }
}

function turn() {
  observe()
  if (!now?.source || base?.over) return
  feed()
  render()
}

function withdraw() {
  const [{ at, deck: { fade } }] = joins
  if (!ring.retract(at)) return false
  const { deck } = base
  now.close()
  now = deck
  joins = []
  ending = null
  ring.set(ENDED, 0)
  mixer.renew()
  if (fade) place(deck, base.frame + since(at, base.at))
  else {
    deck.rewind(null)
    deck.done = deck.closing = true
    mixer.finish(false)
  }
  return true
}

function clear() {
  const decks = new Set([now, next, base?.deck, ...joins.map(join => join.deck)])
  for (const deck of decks) deck?.close()
  now = next = base = ending = held = null
  joins = []
}

const commands = {
  load(message) {
    observe()
    load = epoch = message.epoch
    clear()
    mixer.reset()
    now = new Deck(message)
    now.at = Math.round(message.at * RATE / 1000)
    rebase(now, ring.cut(), now.at)
    ring.set(GIVEN, message.epoch)
    told = -1
    open(now)
  },

  cue({ cue }) {
    observe()
    if (!now || !base || base.over || (joins.length && !withdraw())) return
    held = null
    if (next?.joined) mixer.dropNext()
    next?.close()
    next = cue && new Deck(cue)
    if (ending) {
      ending = null
      ring.set(ENDED, 0)
    }
    if (next) open(next)
    turn()
  },

  seek({ ms, ...message }) {
    observe()
    epoch = message.epoch
    if (!base) return void ring.set(GIVEN, epoch)
    const { deck } = base
    const frame = Math.round(ms * RATE / 1000)
    const following = now === deck ? next : now
    if (next && next !== following) next.close()
    next = following
    now = deck
    if (next?.joined) next.rewind(0)
    mixer.reset()
    rebase(deck, ring.cut(), frame)
    ring.set(GIVEN, epoch)
    told = -1
    deck.at = frame
    if (!deck.source) return
    place(deck, frame)
    if (next) pump(next)
    report()
  },

  halt(message) {
    observe()
    load = epoch = message.epoch
    clear()
    mixer.reset()
    ring.cut()
    ring.set(GIVEN, epoch)
  },

  equalize({ values }) {
    mixer.equalize(values)
  },

  playing({ value }) {
    playing = value
    clearTimeout(timer)
    timer = setTimeout(tick, playing ? 0 : 60)
  },

  decoded({ id, left, right }) {
    const { resolve, reject } = waiting.get(id)
    waiting.delete(id)
    if (left) resolve({ left, right })
    else reject(new Error("decode"))
  },
}

function tick() {
  timer = playing ? setTimeout(tick, TICK) : 0
  turn()
  if (base && !base.over) report(playing ? REPORT : 1)
}

async function start({ wasm, buffer, values }) {
  const response = await fetch(wasm)
  if (!response.ok) throw new Error(`${wasm}: ${response.status}`)
  const module = await WebAssembly.compile(await response.arrayBuffer())
  ring = new Ring(buffer)
  shelf = new Shelf(module)
  mixer = new Mixer(module)
  mixer.equalize(values)
}

let started
onmessage = async ({ data }) => {
  if (data.type === "start") return void await (started = start(data))
  await started
  commands[data.type](data)
}
addEventListener("unhandledrejection", ({ reason }) => reportError(reason))
