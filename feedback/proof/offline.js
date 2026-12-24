import assert from "node:assert/strict"
import { resolve } from "node:path"
import { pathToFileURL } from "node:url"
import { session } from "./browser.js"

const root = resolve(import.meta.dir, "..")
await session(async page => {
  await page.context().setOffline(true)
  await page.emulateMedia({ reducedMotion: "reduce" })
  const requests = []
  page.on("request", request => requests.push(request.url()))
  const url = pathToFileURL(resolve(root, "build/Feedback.html")).href
  await page.goto(url)
  await page.getByText("Paused", { exact: true }).waitFor()
  await page.setViewportSize({ width: 390, height: 844 })
  await page.locator("#dimensions").selectOption("0")
  await page.waitForFunction(() => document.querySelector("#stage canvas").width === 1280)
  await page.setInputFiles("#patch-file", resolve(root, ".evidence/mac/native.json"))
  await page.getByText("Recalled native.json", { exact: true }).waitFor()
  const download = page.waitForEvent("download")
  await page.click("#save")
  assert.deepEqual(await Bun.file(await (await download).path()).json(), await Bun.file(resolve(root, ".evidence/mac/native.json")).json())
  await page.click("#pause")
  await page.waitForFunction(() => document.querySelector("#live").textContent === "Live")
  await page.evaluate(() => new Promise(resolve => {
    let count = 0
    function tick() { if (++count < 90) requestAnimationFrame(tick); else resolve() }
    requestAnimationFrame(tick)
  }))
  await page.screenshot({ path: resolve(root, ".evidence/web/offline.png"), fullPage: true })
  assert.ok(requests.every(path => path === url || path.startsWith("data:")))
  console.info("Standalone HTML ran offline. Mobile resolution change and native patch recall passed.")
})
