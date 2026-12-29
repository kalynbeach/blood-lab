import { spawn } from 'node:child_process'
import { mkdtempSync, mkdirSync, rmSync, copyFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'

const brandDir = dirname(resolve(import.meta.path))
const sourceUrl = 'file://' + join(brandDir, 'icon.html')
const chromeBin = process.env.CHROME_BIN || join(
  homedir(),
  'Library/Caches/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-mac-arm64/chrome-headless-shell',
)

const FAVICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#0d1730"/>
      <stop offset="100%" stop-color="#050914"/>
    </linearGradient>
    <linearGradient id="prism" x1="0" y1="0.2" x2="1" y2="0.8">
      <stop offset="0%" stop-color="#3572e8"/>
      <stop offset="55%" stop-color="#1a3b86"/>
      <stop offset="100%" stop-color="#0e2252"/>
    </linearGradient>
    <linearGradient id="rim" x1="0" y1="1" x2="0.95" y2="0.15">
      <stop offset="0%" stop-color="#a8ceff"/>
      <stop offset="58%" stop-color="#dcecff"/>
      <stop offset="82%" stop-color="#ffad5c"/>
      <stop offset="100%" stop-color="#d4e8ff"/>
    </linearGradient>
    <linearGradient id="beam" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#5c8fff" stop-opacity="0.35"/>
      <stop offset="70%" stop-color="#bcdfff"/>
      <stop offset="100%" stop-color="#ffffff"/>
    </linearGradient>
    <linearGradient id="frame" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#a6c8ff" stop-opacity="0.86"/>
      <stop offset="100%" stop-color="#3d5688" stop-opacity="0.55"/>
    </linearGradient>
  </defs>
  <rect x="1" y="1" width="30" height="30" rx="7.2" fill="url(#bg)" stroke="url(#frame)" stroke-width="1.15"/>
  <line x1="2" y1="16" x2="10.2" y2="16" stroke="url(#beam)" stroke-width="2.2" stroke-linecap="round"/>
  <path d="M9.8 7.6C9.8 6.7 10.8 6.2 11.6 6.6L25.8 14.9C26.6 15.4 26.6 16.6 25.8 17.1L11.6 25.4C10.8 25.8 9.8 25.3 9.8 24.4Z" fill="url(#prism)" stroke="url(#rim)" stroke-width="1.75" stroke-linejoin="round"/>
  <line x1="25.6" y1="16" x2="29.6" y2="16" stroke="#c2e0ff" stroke-opacity="0.72" stroke-width="1.2" stroke-linecap="round"/>
  <circle cx="10.1" cy="16" r="1.5" fill="#f7fbff"/>
</svg>
`

function runTool(cmd: string[], label: string) {
  const proc = Bun.spawnSync(cmd)
  if (proc.exitCode !== 0) {
    throw new Error(`${label} failed (${proc.exitCode}): ${proc.stderr.toString()}`)
  }
}

function resize(src: string, size: number, out: string) {
  runTool(['sips', '-z', String(size), String(size), src, '--out', out], `sips ${size}`)
}

const workDir = mkdtempSync(join(tmpdir(), 'plasma-brand-'))
const profDir = join(workDir, 'profile')
const iconsetDir = join(workDir, 'Plasma.iconset')
mkdirSync(profDir, { recursive: true })
mkdirSync(iconsetDir, { recursive: true })

const chrome = spawn(chromeBin, [
  '--remote-debugging-port=0',
  '--user-data-dir=' + profDir,
  '--mute-audio',
  '--hide-scrollbars',
  '--use-angle=metal',
  '--enable-gpu',
  '--ignore-gpu-blocklist',
  'about:blank',
], { stdio: ['ignore', 'ignore', 'pipe'] })

const closed = new Promise<void>(resolve => chrome.once('close', () => resolve()))
const killTimer = setTimeout(() => chrome.kill('SIGKILL'), 60000)

async function waitForPort(): Promise<string> {
  return new Promise((resolvePort, rejectPort) => {
    let buf = ''
    chrome.stderr.on('data', chunk => {
      buf += chunk
      const match = /ws:\/\/\S+/.exec(buf)
      if (match) resolvePort(new URL(match[0]).port)
    })
    chrome.once('error', rejectPort)
    chrome.once('exit', code => rejectPort(new Error(`chrome exited early (${code}): ${buf}`)))
  })
}

async function capture(port: string, query: string, size: number, outPath: string, transparent: boolean) {
  const target = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json()
  const ws = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise<void>((resolve, reject) => {
    ws.onopen = () => resolve()
    ws.onerror = () => reject(new Error('Icon browser connection failed'))
  })
  let seq = 0
  const pending = new Map<number, (v: any) => void>()
  ws.onmessage = ({ data }) => {
    const msg = JSON.parse(data as string)
    if (msg.method === 'Runtime.exceptionThrown') {
      throw new Error(msg.params.exceptionDetails.exception?.description || 'Page exception')
    }
    if (msg.id && pending.has(msg.id)) {
      pending.get(msg.id)!(msg.result)
      pending.delete(msg.id)
    }
  }
  const call = (method: string, params = {}) => new Promise<any>(r => {
    pending.set(++seq, r)
    ws.send(JSON.stringify({ id: seq, method, params }))
  })
  await call('Runtime.enable')
  await call('Emulation.setDeviceMetricsOverride', { width: size, height: size, deviceScaleFactor: 1, mobile: false })
  if (transparent) {
    await call('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } })
  }
  await call('Page.navigate', { url: `${sourceUrl}?${query}` })
  let drawn = false
  for (let i = 0; i < 80 && !drawn; i++) {
    const ready = await call('Runtime.evaluate', { expression: 'Boolean(window.__DONE__)' })
    drawn = Boolean(ready?.result?.value)
    if (!drawn) await Bun.sleep(40)
  }
  if (!drawn) throw new Error(`icon.html never finished drawing: ${query}`)
  await Bun.sleep(50)
  const { data } = await call('Page.captureScreenshot', { format: 'png' })
  await Bun.write(outPath, Buffer.from(data, 'base64'))
  ws.close()
  await fetch(`http://127.0.0.1:${port}/json/close/${target.id}`).catch(() => {})
}

try {
  const port = await waitForPort()

  const master1024 = join(workDir, 'master-1024.png')
  const opt64Src = join(workDir, 'opt-64-src.png')
  const opt32Src = join(workDir, 'opt-32-src.png')
  const opt16Src = join(workDir, 'opt-16-src.png')
  const maskableSrc = join(workDir, 'maskable-1024.png')
  const appleSrc = join(workDir, 'apple-360.png')

  await capture(port, 's=1024&mode=mac&opt=0', 1024, master1024, true)
  await capture(port, 's=512&mode=mac&opt=0.22', 512, opt64Src, true)
  await capture(port, 's=256&mode=mac&opt=0.45', 256, opt32Src, true)
  await capture(port, 's=128&mode=mac&opt=1.0', 128, opt16Src, true)
  await capture(port, 's=1024&mode=maskable&opt=0', 1024, maskableSrc, false)
  await capture(port, 's=360&mode=apple&opt=0', 360, appleSrc, false)

  resize(opt16Src, 16, join(iconsetDir, 'icon_16x16.png'))
  resize(opt32Src, 32, join(iconsetDir, 'icon_16x16@2x.png'))
  resize(opt32Src, 32, join(iconsetDir, 'icon_32x32.png'))
  resize(opt64Src, 64, join(iconsetDir, 'icon_32x32@2x.png'))
  resize(master1024, 128, join(iconsetDir, 'icon_128x128.png'))
  resize(master1024, 256, join(iconsetDir, 'icon_128x128@2x.png'))
  resize(master1024, 256, join(iconsetDir, 'icon_256x256.png'))
  resize(master1024, 512, join(iconsetDir, 'icon_256x256@2x.png'))
  resize(master1024, 512, join(iconsetDir, 'icon_512x512.png'))
  copyFileSync(master1024, join(iconsetDir, 'icon_512x512@2x.png'))

  runTool(['iconutil', '-c', 'icns', iconsetDir, '-o', join(brandDir, 'Plasma.icns')], 'iconutil')

  resize(master1024, 512, join(brandDir, 'icon-512.png'))
  resize(master1024, 192, join(brandDir, 'icon-192.png'))
  resize(maskableSrc, 512, join(brandDir, 'icon-maskable-512.png'))
  resize(appleSrc, 180, join(brandDir, 'apple-touch-icon.png'))
  await Bun.write(join(brandDir, 'favicon.svg'), FAVICON_SVG)

  console.log('Built Plasma brand icons in', brandDir)
} finally {
  clearTimeout(killTimer)
  chrome.kill()
  await closed
  rmSync(workDir, { recursive: true, force: true })
}
