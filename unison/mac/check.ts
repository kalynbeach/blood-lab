import { $ } from "bun"
import assert from "node:assert/strict"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

const app = join(import.meta.dir, "build/Unison.app")
const unison = join(app, "Contents/MacOS/Unison")
const work = await mkdtemp(join(tmpdir(), "unison-mac-"))

function wav(hz: number, seconds = 2, rate = 48000) {
  const frames = seconds * rate, data = Buffer.alloc(44 + frames * 2)
  data.write("RIFF", 0); data.writeUInt32LE(data.length - 8, 4); data.write("WAVEfmt ", 8); data.writeUInt32LE(16, 16)
  data.writeUInt16LE(1, 20); data.writeUInt16LE(1, 22); data.writeUInt32LE(rate, 24); data.writeUInt32LE(rate * 2, 28)
  data.writeUInt16LE(2, 32); data.writeUInt16LE(16, 34); data.write("data", 36); data.writeUInt32LE(frames * 2, 40)
  for (let i = 0; i < frames; i++) data.writeInt16LE(Math.round(9000 * Math.sin(2 * Math.PI * hz * i / rate)), 44 + i * 2)
  return data
}

async function hears(cents: number) {
  const file = join(work, `${cents}.wav`)
  await Bun.write(file, wav(110 * 2 ** (cents / 1200)))
  const { readings } = await $`${unison} --hear ${file}`.json() as { readings: { state: string, midi: number | null, cents: number | null, in_tune: boolean }[] }
  const last = readings.findLast(r => r.state === "live")
  assert(last, "the app heard nothing")
  assert.equal(last.midi, 45)
  assert(Math.abs(last.cents! - cents) < 0.5, `read ${last.cents} cents for ${cents}`)
  assert.equal(last.in_tune, cents === 0)
}

async function draws() {
  const file = join(work, "tuned.png")
  await $`${unison} --render tuned ${file} --size 960x640`
  const png = Buffer.from(await Bun.file(file).arrayBuffer())
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [960, 640])
}

async function replacesTones() {
  const test = join(work, "tone")
  await $`clang -fobjc-arc ${join(import.meta.dir, "tests/tone.m")} -framework Foundation -framework AudioToolbox -framework CoreAudio -o ${test}`
  await $`${test}`.quiet()
}

const LIST = `ObjC.import("CoreGraphics"); JSON.stringify(ObjC.deepUnwrap(ObjC.castRefToObject($.CGWindowListCopyWindowInfo($.kCGWindowListOptionOnScreenOnly, 0))))`

async function opens() {
  const child = Bun.spawn([unison], { env: { ...process.env, HOME: work }, stdout: "inherit", stderr: "inherit" })
  try {
    for (const end = Date.now() + 20000; ; await Bun.sleep(250)) {
      assert.equal(child.exitCode, null, "the app closed by itself")
      const windows = await $`osascript -l JavaScript -e ${LIST}`.json() as { kCGWindowOwnerPID: number, kCGWindowBounds: { Width: number, Height: number } }[]
      if (windows.some(w => w.kCGWindowOwnerPID === child.pid && w.kCGWindowBounds.Width >= 380 && w.kCGWindowBounds.Height >= 560)) return
      assert(Date.now() < end, "no window appeared")
    }
  } finally {
    child.kill()
    await child.exited
  }
}

try {
  await $`codesign --verify --deep --strict ${app}`
  await hears(0)
  await hears(-20)
  await draws()
  await replacesTones()
  if (Bun.argv.includes("--window")) await opens()
  console.info("The Mac app is signed, reads an A string in tune and 20 cents flat, draws, and replaces and ends tones offline" + (Bun.argv.includes("--window") ? ", and its window opens" : ""))
} finally {
  await rm(work, { recursive: true, force: true })
}
