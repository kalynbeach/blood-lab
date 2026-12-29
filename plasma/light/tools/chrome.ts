import { mkdtempSync, rmSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'

const shell = process.env.PLASMA_CHROME ?? homedir() + '/Library/Caches/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-mac-arm64/chrome-headless-shell'
const flags = ['--remote-debugging-port=0', '--mute-audio', '--hide-scrollbars', '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-webgpu', '--enable-dawn-features=allow_unsafe_apis']

type Clip = { x: number, y: number, width: number, height: number }

export type Page = { run: <T>(code: string) => Promise<T>, shot: (file: string, clip: Clip) => Promise<void>, close: () => Promise<void> }

export async function withChrome<T>(work: (open: (url: string, w: number, h: number, scale: number) => Promise<Page>) => Promise<T>): Promise<T> {
  const profile = mkdtempSync(tmpdir() + '/plasma-light-')
  const child = Bun.spawn([shell, ...flags, '--user-data-dir=' + profile, 'about:blank'], { stdout: 'ignore', stderr: 'pipe' })
  try {
    let port = ''
    const decoder = new TextDecoder()
    let log = ''
    for await (const chunk of child.stderr) {
      log += decoder.decode(chunk)
      port = /ws:\/\/[^:]+:(\d+)/.exec(log)?.[1] ?? ''
      if (port) break
    }
    if (!port) throw new Error('Chromium did not start: ' + log)
    return await work(async (url, w, h, scale) => {
      const target = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json()
      const socket = new WebSocket(target.webSocketDebuggerUrl)
      await new Promise(done => { socket.onopen = done })
      let id = 0
      const waiting = new Map<number, (reply: any) => void>()
      let loaded = () => {}
      const ready = new Promise<void>(done => { loaded = done })
      socket.onmessage = ({ data }) => {
        const message = JSON.parse(data as string)
        if (message.method === 'Page.loadEventFired') loaded()
        if (message.method === 'Runtime.consoleAPICalled') console.log(...message.params.args.map((a: any) => a.value ?? a.description))
        waiting.get(message.id)?.(message)
        waiting.delete(message.id)
      }
      const call = (method: string, params = {}) => new Promise<any>((done, fail) => {
        waiting.set(++id, m => m.error ? fail(new Error(m.error.message)) : done(m.result))
        socket.send(JSON.stringify({ id, method, params }))
      })
      await call('Runtime.enable')
      await call('Page.enable')
      await call('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: scale, mobile: false })
      await call('Page.navigate', { url })
      await ready
      return {
        run: async code => {
          const { result, exceptionDetails } = await call('Runtime.evaluate', { expression: code, awaitPromise: true, returnByValue: true })
          if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text)
          return result.value
        },
        shot: async (file, clip) => { await Bun.write(file, Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { ...clip, scale: 1 } })).data, 'base64')) },
        close: async () => {
          const closed = new Promise<void>(done => { socket.onclose = () => done() })
          await call('Page.close')
          await closed
        },
      }
    })
  } finally {
    child.kill()
    await child.exited
    rmSync(profile, { recursive: true, force: true })
  }
}
