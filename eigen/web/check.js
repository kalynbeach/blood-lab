import assert from "node:assert/strict"
import { mkdir } from "node:fs/promises"
import { resolve } from "node:path"
import { chromium } from "playwright-core"
import { initial } from "./site/recipe.js"
import { serve } from "./serve.ts"

const proof = resolve(import.meta.dir, "../proof/web")
await mkdir(proof, { recursive: true })
const browser = await chromium.launch({
  executablePath: Bun.env.CHROMIUM_HEADLESS_SHELL,
  headless: true,
  args: ["--mute-audio"],
})
const server = serve(0)
let page
try {
  page = await browser.newPage({ viewport: { width: 1240, height: 840 }, reducedMotion: "reduce" })
  const errors = []
  page.on("pageerror", (e) => errors.push(e.message))
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text())
  })
  const shot = (name) => page.screenshot({ path: resolve(proof, name + ".png") })
  const smoke = Bun.argv.includes("--smoke")
  const complete = () => page.waitForSelector("#export:enabled", { timeout: smoke ? 10000 : 60000 })
  if (smoke) {
    page.setDefaultTimeout(10000)
    await page.goto(server.url.href)
  } else {
    await exercise(page, shot, complete)
  }
  await trackRoot(page, shot, complete)
  assert.deepEqual(errors, [])
} catch (error) {
  await page?.screenshot({ path: resolve(proof, "failure.png"), timeout: 3000 }).catch(() => {})
  throw error
} finally {
  server.stop(true)
  await browser.close()
}

async function exercise(page, shot, complete) {
  const art = page.locator("#art")
  const hash = () =>
    art.evaluate((canvas) => {
      const bytes = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data
      let h = 0
      for (let i = 0; i < bytes.length; i++) h = (Math.imul(h, 31) + bytes[i]) | 0
      return h
    })
  await page.route("**/eigen.wasm", async (route) => {
    await Bun.sleep(120)
    await route.continue()
  })
  await page.goto(server.url.href)
  await page.waitForSelector("#art[data-done]", { timeout: 10000 })
  await page.click("#pause")
  await page.waitForTimeout(150)
  const partial = Number(await art.getAttribute("data-done"))
  assert(partial > 0 && partial < 100000)
  await shot("progress")
  assert.equal(Number(await art.getAttribute("data-done")), partial)
  await page.click("#library")
  await page.getByText("Compass").click()
  assert.equal(await page.textContent("#pause"), "Pause")
  await complete()
  const original = await hash()
  assert.equal(await page.textContent("#failures"), "0 failed")
  assert.match(await page.textContent("#space"), /2\^34 matrices · Draws with replacement/)
  assert(await page.locator(".scroll").evaluate((el) => el.scrollWidth <= el.clientWidth))
  await shot("studio")
  await page.click("#save")
  await page.fill("#name", "First light")
  await page.press("#name", "Enter")
  const box = await art.boundingBox()
  const x = box.x + box.width * 0.61,
    y = box.y + box.height * 0.45
  await page.mouse.move(x, y)
  await page.mouse.wheel(0, -375)
  await page.waitForFunction(() => document.querySelector("#zoom").value !== "1.00×")
  await complete()
  const zoomed = await hash()
  assert.notEqual(zoomed, original)
  await page.mouse.down()
  const clip = { x: box.x + 30, y: box.y + 30, width: box.width - 60, height: box.height - 60 }
  const drag = page.mouse.move(x + 48, y - 31, { steps: 30 })
  const firstView = await page.screenshot({ clip })
  await page.waitForTimeout(100)
  const secondView = await page.screenshot({ clip })
  await drag
  assert.notDeepEqual(firstView, secondView)
  await page.mouse.up()
  await complete()
  const panned = await hash()
  assert.notEqual(panned, zoomed)
  await page.click('[aria-label="Glacier"]')
  await page.press("#exposure", "ArrowRight")
  await complete()
  assert.notEqual(await hash(), panned)
  assert.equal(await art.getAttribute("data-runs"), "1")
  await shot("detail")
  await page.click("#library")
  await shot("library")
  await page.click("#saved button")
  await complete()
  assert.equal(await hash(), original)
  await page.selectOption("#family", "0")
  await page.fill("#order", "20")
  await page.press("#order", "Enter")
  await page.selectOption("#family", "3")
  await page.fill("#order", "5")
  await page.press("#order", "Enter")
  await page.selectOption("#diagonal", "0")
  await complete()
  assert.match(await page.textContent("#mode"), /Enumeration/)
  assert.equal(await page.textContent("#progress"), "32 / 32")
  assert(await page.isDisabled("#seed"))
  assert.match(await page.textContent("#space"), /2\^5 matrices · Every matrix once/)
  await shot("enumeration")
  const exactRuns = await art.getAttribute("data-runs")
  await page.locator("#plate").focus()
  for (let i = 0; i < 20; i++) await page.keyboard.press("ArrowLeft")
  await page.waitForSelector("#empty:visible")
  assert(await page.isDisabled("#export"))
  await shot("out-of-view")
  await page.click("#empty")
  await complete()
  assert.equal(await art.getAttribute("data-runs"), exactRuns)
  assert(await page.isHidden("#empty"))
  await page.click("#library")
  await page.setInputFiles("#file", {
    name: "bad.json",
    mimeType: "application/json",
    buffer: Buffer.from('{"version":1,"order":99}'),
  })
  await page.getByText("This recipe is outside Eigen’s supported range.").waitFor()
  assert.equal(await page.textContent("#progress"), "32 / 32")
  await page.click("#library")
  await page.evaluate(async () => {
    const { initial } = await import("./recipe.js")
    const input = document.querySelector("#file")
    const data = new DataTransfer()
    data.items.add(new File([""], "delayed.json"))
    input.files = data.files
    let finish
    input.files[0].text = () => new Promise((resolve) => (finish = resolve))
    const pending = input.onchange()
    if (!document.querySelector("#collection").open) throw Error("Exposed the previous export during import")
    document.querySelector("#studies button").click()
    finish(JSON.stringify({ ...initial, seed: 777 }))
    await pending
  })
  assert.equal(await page.inputValue("#seed"), "42")
  await page.evaluate(() => {
    const key = "eigen.library.v1"
    localStorage.setItem(key, JSON.stringify([null, ...JSON.parse(localStorage.getItem(key))]))
  })
  await page.reload()
  await page.click("#library")
  await page.getByText("Skipped 1 unreadable recipe.").waitFor()
  await page.getByText("First light").click()
  await complete()
  assert.equal(await hash(), original)
  await page.click("#save")
  await page.fill("#name", "Duplicate")
  await page.press("#name", "Enter")
  await page.click("#library")
  await page.getByRole("button", { name: "Remove" }).first().click()
  await page.getByRole("button", { name: "Confirm" }).click()
  assert.deepEqual(
    await page.evaluate(() => JSON.parse(localStorage.getItem("eigen.library.v1")).map((s) => s?.name ?? null)),
    [null, "First light"],
  )
  await page.keyboard.press("Escape")
  await page.click("#export")
  const downloading = page.waitForEvent("download")
  await page.click("#printing .primary")
  const print = await downloading
  const path = resolve(proof, "print.png")
  await print.saveAs(path)
  const png = await Bun.file(path).bytes()
  const size = new DataView(png.buffer, png.byteOffset)
  assert.equal(size.getUint32(16), 3000)
  assert.equal(size.getUint32(20), 3000)
  const files = [path]
  if (Bun.argv.includes("--compare-mac")) files.push(resolve(proof, "../mac/print.png"))
  const input = await page.evaluateHandle(() => {
    const el = document.createElement("input")
    el.type = "file"
    el.multiple = true
    return el
  })
  await input.setInputFiles(files)
  const report = await input.evaluate(async (el) => {
    const decoded = []
    for (const file of el.files) {
      const bitmap = await createImageBitmap(file)
      const { width, height } = bitmap
      if (width !== 3000 || height !== 3000) throw Error("Incorrect print dimensions")
      const ctx = new OffscreenCanvas(width, height).getContext("2d")
      ctx.drawImage(bitmap, 0, 0)
      decoded.push(ctx.getImageData(0, 0, width, height).data)
      bitmap.close()
    }
    const [web, mac] = decoded
    const colors = new Set()
    let differences = 0
    for (let i = 0; i < web.length; i++) {
      if (i % 4 === 0) colors.add(web[i])
      if (mac && web[i] !== mac[i]) differences++
    }
    return { colors: colors.size, differences, files: decoded.length }
  })
  assert(report.colors > 100)
  assert.equal(report.differences, 0)
  console.info(report)
  await page.keyboard.press("f")
  assert(await page.isHidden("aside"))
  await page.keyboard.press("Escape")
  assert(await page.isVisible("aside"))
  await page.setViewportSize({ width: 390, height: 844 })
  await page.locator("#notice").waitFor({ state: "hidden" })
  assert(await page.locator(".scroll").evaluate((el) => el.scrollWidth <= el.clientWidth))
  await shot("phone")
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  console.info({ partial, original, zoomed, panned, pngBytes: png.length })
}

async function trackRoot(page, shot, complete) {
  await page.setViewportSize({ width: 1108, height: 924 })
  await page.click("#library")
  await page.setInputFiles("#file", {
    name: "roots.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ ...initial, family: 3, order: 2, span: 4 })),
  })
  await page.locator("#collection").waitFor({ state: "hidden" })
  await complete()
  const plate = await page.locator("#plate").boundingBox()
  const real = plate.x + plate.width / 2
  const imaginary = plate.y + plate.height / 4
  await page.mouse.click(real, imaginary)
  await page.keyboard.press("ArrowUp")
  assert.match(await page.innerText("#position"), /Im 1\.24000/)
  await page.keyboard.press("0")
  await page.mouse.down()
  await page.mouse.wheel(0, -500 * Math.log(2))
  await page.waitForFunction(() => document.querySelector("#zoom").value === "2.00×")
  const x = real + 36
  const y = imaginary + 24
  await page.mouse.move(x, y)
  await page.mouse.up()
  await complete()
  assert.match(await page.innerText("#position"), /Im 1\.00000/)
  const roots = await shot("roots")
  const bright = await page.evaluate(async ([url, x, y]) => {
    const image = await createImageBitmap(await (await fetch(url)).blob())
    const ctx = new OffscreenCanvas(5, 5).getContext("2d")
    ctx.drawImage(image, 2 - x, 2 - y)
    return ctx.getImageData(0, 0, 5, 5).data.some((value, i) => i % 4 === 0 && value > 100)
  }, ["data:image/png;base64," + roots.toString("base64"), x, y])
  assert(bright, "Expected +i under the pointer after zooming mid-drag")
  console.info("Tracked +i through keyboard pan, reset, wheel zoom and drag in Chromium.")
}
