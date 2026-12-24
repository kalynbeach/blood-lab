import assert from "node:assert/strict"
import { session } from "./browser.js"

await session(async (page, url) => {
  await page.addInitScript(() => {
    const stats = { draws: 0, textures: 0, buffers: 0 }
    window.stats = stats
    const proto = WebGL2RenderingContext.prototype
    for (const [name, field, delta] of [
      ["drawArrays", "draws", 1], ["createTexture", "textures", 1], ["deleteTexture", "textures", -1],
      ["createFramebuffer", "buffers", 1], ["deleteFramebuffer", "buffers", -1],
    ]) {
      const action = proto[name]
      proto[name] = function (...args) {
        const result = action.apply(this, args)
        stats[field] += delta
        return result
      }
    }
  })
  await page.emulateMedia({ reducedMotion: "no-preference" })
  await page.goto(url)
  await page.locator(".fader").first().waitFor()
  for (const size of ["1", "2"]) {
    await page.selectOption("#dimensions", size)
    await measure(page, size)
  }
  await page.click("#pause")
  await stress(page)
})

async function measure(page, size) {
  const blocks = await page.evaluate(async () => {
    const canvas = document.querySelector("#stage canvas")
    const gl = canvas.getContext("webgl2")
    const frame = () => new Promise(requestAnimationFrame)
    const rows = []
    for (let i = 0; i < 20; i++) await frame()
    let last = await frame()
    for (let block = 0; block < 5; block++) {
      const start = last, initial = stats.draws, intervals = []
      for (let i = 0; i < 120; i++) {
        const now = await frame()
        intervals.push(now-last)
        last = now
      }
      const sample = new Uint8Array(64 * 4)
      gl.readPixels(canvas.width*0.625, Math.floor(canvas.height*0.57), 64, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample)
      intervals.sort((a,b) => a-b)
      rows.push({ seconds: (last-start)/1000, passes: (stats.draws-initial)/2, median: intervals[59],
        p95: intervals[113], max: intervals[119], sample: sample.reduce((n, x) => n+x, 0), error: gl.getError(),
        textures: stats.textures, buffers: stats.buffers })
    }
    return rows
  })
  console.info(JSON.stringify({ size, blocks }))
  for (const block of blocks) {
    assert.ok(block.passes > 0 && block.textures === 3 && block.buffers === 2)
    assert.equal(block.error, 0)
  }
  assert.ok(new Set(blocks.map(b => b.sample)).size > 1)
}

async function stress(page) {
  const result = await page.evaluate(async () => {
    const { engine } = await import("/engine.js")
    const { screen } = await import("/screen.js")
    const canvas = document.createElement("canvas")
    canvas.width = 320
    canvas.height = 180
    const synth = await engine(), display = screen(canvas, synth)
    const gl = canvas.getContext("webgl2")
    const pixels = new Uint8Array(320 * 180 * 4)
    let peakChange = 0, last = 0, min = 255, max = 0
    for (let i = 0; i < 600; i++) {
      display.frame()
      gl.readPixels(0, 0, 320, 180, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
      let total = 0
      for (let k = 0; k < pixels.length; k += 4) total += pixels[k] + pixels[k+1] + pixels[k+2]
      const mean = total / (320 * 180 * 3)
      if (i) peakChange = Math.max(peakChange, Math.abs(mean-last))
      max = Math.max(mean, max)
      min = Math.min(mean, min)
      last = mean
    }
    const baseline = { ...stats }
    for (let batch = 0; batch < 100; batch++) {
      synth.preset(batch % 4)
      display.resize(320 + 16*(batch%2), 180 + 9*(batch%2))
      for (let i = 0; i < 100; i++) {
        synth.set(4, (i*23 + batch*97)%1001)
        if (i === 20) synth.transport(2)
        if (i === 52) synth.transport(3)
        if (i === 70) synth.transport(6)
        display.frame()
      }
      gl.readPixels(0, 0, 320, 180, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
      if (gl.getError() || gl.isContextLost() || stats.buffers !== baseline.buffers || stats.textures !== baseline.textures)
        throw Error("Rendering or resource failure at batch " + batch)
    }
    display.dispose()
    synth.dispose()
    return { min, max, peakChange, baseline, final: { ...stats } }
  })
  console.info(JSON.stringify(result))
  assert.equal(result.final.textures, 3)
  assert.equal(result.final.buffers, 2)
  assert.equal(result.final.draws-result.baseline.draws, 19900)
  assert.ok(result.min > 0 && result.max < 200)
}
