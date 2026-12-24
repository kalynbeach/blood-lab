import { session } from "./browser.js"
import assert from "node:assert/strict"

await session(async (page, url) => {
  await page.route(url, route => route.fulfill({ contentType: "text/html", body: "<canvas width=160 height=90></canvas>" }))
  await page.goto(url)
  const result = await page.evaluate(async () => {
    const { engine } = await import("/engine.js")
    const { screen } = await import("/screen.js")
    const synth = await engine()
    const canvas = document.querySelector("canvas")
    const display = screen(canvas, synth)
    const gl = canvas.getContext("webgl2")
    const pulse = new OffscreenCanvas(16, 9), ctx = pulse.getContext("2d")
    ctx.fillStyle = "rgb(128 64 32)"
    ctx.fillRect(0, 0, 16, 9)
    display.input(pulse)
    for (let i = 0; i < 10; i++) synth.set(i, i === 7 ? 250 : 0)
    for (let i = 0; i < 2; i++) synth.route(i, { target: 0, depth: 0, rate: 1 })
    const sample = () => {
      const pixel = new Uint8Array(4)
      gl.readPixels(80, 45, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel)
      return [...pixel]
    }
    const tick = () => { display.frame(); return sample() }
    const composites = []
    synth.set(0, 1000)
    synth.set(1, 250)
    for (let mode = 0; mode < 3; mode++) {
      synth.blend(mode)
      synth.transport(5)
      tick()
      composites.push(tick())
    }
    synth.set(0, 0)
    synth.blend(0)
    synth.transport(5)
    const series = Array.from({ length: 9 }, tick)
    synth.transport(2)
    const cleared = [tick(), tick(), tick()]
    synth.transport(3)
    const seeded = tick()
    ctx.clearRect(0, 0, 16, 9)
    display.input(pulse)
    display.resize(320, 180)
    const resized = [tick(), tick(), tick()]
    const error = gl.getError()
    display.dispose()
    synth.dispose()
    return { composites, series, cleared, seeded, resized, error }
  })
  let pixel = [128, 64, 32, 255]
  for (let mode = 0; mode < 3; mode++) {
    const expected = pixel.map((value, i) => {
      if (i === 3) return 255
      const echo = value*0.995*0.75 - 0.51
      const source = value*0.10
      return Math.round([echo+(1-echo/255)*source, Math.max(echo, source), Math.abs(echo-source)][mode])
    })
    assert.deepEqual(result.composites[mode], expected)
  }
  assert.deepEqual(result.seeded, pixel)
  for (const frame of result.series) {
    assert.deepEqual(frame, pixel)
    pixel = pixel.map((x, i) => i === 3 ? 255 : Math.max(0, Math.round(x * 0.995 * 0.75 - 0.51)))
  }
  for (const frame of [...result.cleared, ...result.resized]) assert.deepEqual(frame, [0, 0, 0, 255])
  assert.equal(result.error, 0)
  console.info(JSON.stringify(result))
})
