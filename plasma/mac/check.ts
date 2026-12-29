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

async function song(name: string, hz: number) {
  await $`ffmpeg -v error -f lavfi -i ${`sine=frequency=${hz}:sample_rate=48000:duration=20`} -ac 2 ${name}`.cwd(media)
}

async function video(name: string, rate: number) {
  await $`ffmpeg -v error -f lavfi -i ${`testsrc2=size=640x360:rate=${rate}:duration=12`} -f lavfi -i sine=frequency=330:sample_rate=48000:duration=12 -c:v libx264 -pix_fmt yuv420p -c:a aac ${name}`.cwd(media)
}

function judge(mode: string, code: number, checks: Check[]) {
  for (const { name, ok, saw } of checks) console.log(ok ? 'ok  ' : 'FAIL', `${mode}: ${name}`, `(${saw})`)
  if (code !== 0 || !checks.length || checks.some(check => !check.ok)) process.exitCode = 1
}

async function run(mode: string, target: string) {
  const result = await $`${app} --${mode} ${target}`.nothrow().quiet()
  await Bun.write(join(out, `${mode}.json`), result.stdout)
  if (result.stderr.length) console.error(result.stderr.toString())
  const line = result.stdout.toString().split('\n').find(text => text.startsWith('{'))
  if (!line) console.log('FAIL', `${mode}: no report, exit code ${result.exitCode}`)
  judge(mode, result.exitCode, line ? JSON.parse(line).checks : [])
}

try {
  await Promise.all([song('One.wav', 220), song('Two.flac', 440), video('Sixty.mp4', 60), video('Film.mov', 24)])
  await run('smoke', media)
  await run('capture', join(out, 'pictures'))
} finally {
  await rm(media, { recursive: true, force: true })
}
