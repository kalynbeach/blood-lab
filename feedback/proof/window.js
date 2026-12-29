import assert from "node:assert/strict"
import { resolve } from "node:path"
import { session } from "./browser.js"

const output = resolve(import.meta.dir, "../.evidence/web")
await session(async (page, url) => {
  const stage = page.locator("#stage canvas")
  const shot = name => stage.screenshot({ path: resolve(output, "window-" + name + ".png") })
  const sample = (png, points) => page.evaluate(async ({ image, points }) => {
    const blob = await (await fetch("data:image/png;base64," + image)).blob()
    const bitmap = await createImageBitmap(blob)
    const ctx = new OffscreenCanvas(bitmap.width, bitmap.height).getContext("2d")
    ctx.drawImage(bitmap, 0, 0)
    return points.map(([x, y]) => [...ctx.getImageData(x * bitmap.width, y * bitmap.height, 1, 1).data])
  }, { image: png.toString("base64"), points })
  await page.emulateMedia({ reducedMotion: "reduce" })
  page.setDefaultTimeout(10000)
  try {
    await page.goto(url)
    await page.getByText("Paused", { exact: true }).waitFor()
    await page.selectOption("#dimensions", "0")
    const seed = await shot("seed")
    await page.click("#step")
    assert.ok(!seed.equals(await shot("step")), "Step did not change the displayed frame")
    await page.setInputFiles("#media-file", resolve(import.meta.dir, "card.png"))
    await page.getByText(/card.png/).waitFor()
    await page.setViewportSize({ width: 1060, height: 600 })
    await page.click("#focus")
    const [red, green, blue, white] = await sample(await shot("card"), [[0.25,0.25], [0.75,0.25], [0.25,0.75], [0.75,0.75]])
    assert.ok(red[0] > 220 && red[2] < 30 && green[1] > 100 && green[0] < 30)
    assert.ok(blue[2] > 220 && blue[0] < 30 && Math.min(...white) > 220)
    await page.keyboard.press("Escape")
    await page.getByLabel("Feed", { exact: true }).fill("0")
    await page.click("#clear")
    await page.click("#pen")
    const box = await stage.boundingBox()
    await page.mouse.click(box.x + box.width * 0.30, box.y + box.height * 0.20)
    await page.keyboard.press(".")
    const [ink, mirror] = await sample(await shot("ink"), [[0.30,0.20], [0.30,0.80]])
    assert.ok(ink[0] - mirror[0] > 180, "Pen missed the pointer")
    await page.keyboard.press("r")
    assert.equal(await page.getByLabel("Feed", { exact: true }).inputValue(), "680")
    console.info("Chromium screenshots passed step, color card, focus, pen and reset")
  } catch (error) {
    await page.screenshot({ path: resolve(output, "window-failure.png"), timeout: 3000 }).catch(() => {})
    throw error
  }
})
