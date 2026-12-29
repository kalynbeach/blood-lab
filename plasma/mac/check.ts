import { $ } from 'bun'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

type Check = { name: string; ok: boolean; saw: string }

const app = join(import.meta.dir, 'build/Plasma.app/Contents/MacOS/Plasma')
if (!await Bun.file(app).exists()) throw new Error('Run bun plasma/mac/bundle.ts first')
const out = resolve(process.argv[2] ?? join(import.meta.dir, 'build/check'))
await mkdir(out, { recursive: true })
const media = await mkdtemp(join(tmpdir(), 'plasma-media-'))

const songs = [['One.wav', 220], ['Two.flac', 440]] as const
const videos = [['Sixty.mp4', 60], ['Film.mov', 24]] as const
const expected = {
  smoke: [
    'scan', 'load and play', 'seek', 'gapless advance', 'missing file', 'save before quitting', 'menu bar', 'window loop', 'relaunch', 'resume',
    ...videos.flatMap((_, i) => [`stage video ${i + 1} covers the light`, `video ${i + 1} reaches the screen`, `video ${i + 1} keeps moving`, `video ${i + 1} of ${videos.length}`]),
    'a song into a video and back', 'idle when stopped',
  ],
  capture: ['scan', 'play', 'artwork', ...['library', 'compact', 'stage'].flatMap(mode => [`${mode}-dark.png`, `${mode}-light.png`])],
}

async function song(name: string, hz: number) {
  await $`ffmpeg -v error -f lavfi -i ${`sine=frequency=${hz}:sample_rate=48000:duration=20`} -ac 2 ${name}`.cwd(media)
}

async function video(name: string, rate: number) {
  await $`ffmpeg -v error -f lavfi -i ${`testsrc2=size=640x360:rate=${rate}:duration=12`} -f lavfi -i sine=frequency=330:sample_rate=48000:duration=12 -c:v libx264 -pix_fmt yuv420p -c:a aac ${name}`.cwd(media)
}

async function run(mode: keyof typeof expected, target: string) {
  console.log(`Running ${mode}`)
  const child = Bun.spawn([app, `--${mode}`, target], { stdin: 'ignore', stdout: 'pipe', stderr: 'inherit', timeout: 180000, killSignal: 'SIGKILL' })
  const text = await new Response(child.stdout).text()
  const code = await child.exited
  await Bun.write(join(out, `${mode}.json`), text)
  const report = text.split('\n').find(line => line.startsWith('{'))
  const checks: Check[] = report ? JSON.parse(report).checks : []
  if (!report) checks.push({ name: 'report', ok: false, saw: child.signalCode ? `stopped by ${child.signalCode}` : `exit code ${code}` })
  for (const name of expected[mode]) if (!checks.some(check => check.name === name)) checks.push({ name, ok: false, saw: 'did not run' })
  if (mode === 'smoke') {
    const saw = checks.find(check => check.name === 'scan')?.saw
    const want = `${songs.length + videos.length} tracks, 0 unreadable`
    if (saw !== want) checks.push({ name: 'every file is listed', ok: false, saw: `${saw}, not ${want}` })
  }
  for (const { name, ok, saw } of checks) console.log(ok ? 'ok  ' : 'FAIL', `${mode}: ${name}`, `(${saw})`)
  if (code !== 0 || checks.some(check => !check.ok)) process.exitCode = 1
}

try {
  await Promise.all([...songs.map(args => song(...args)), ...videos.map(args => video(...args))])
  await run('smoke', media)
  await run('capture', join(out, 'pictures'))
} finally {
  await rm(media, { recursive: true, force: true })
}
