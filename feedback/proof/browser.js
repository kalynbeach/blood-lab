import { chromium } from "playwright-core"
import { serve } from "../serve.ts"

export async function session(run) {
  const server = serve(0)
  let browser
  try {
    browser = await chromium.launch({
      headless: true, executablePath: Bun.env.CHROMIUM_HEADLESS_SHELL,
      args: ["--mute-audio", "--enable-gpu", "--use-angle=metal", "--ignore-gpu-blocklist"],
    })
    const page = await browser.newPage({ viewport: { width: 1320, height: 860 } })
    const errors = []
    page.on("pageerror", error => errors.push(error.message))
    await run(page, server.url.href)
    if (errors.length) throw Error(errors.join("\n"))
  } finally {
    await browser?.close()
    server.stop(true)
  }
}
