import { $ } from 'bun'
import { existsSync } from 'node:fs'
import { cp, mkdir, mkdtemp, rename, rm } from 'node:fs/promises'
import { join, resolve } from 'node:path'

const here = import.meta.dir
const out = resolve(process.argv[2] ?? join(here, 'build'))
const icon = join(here, '../brand/Unison.icns')
const fonts = join(here, '../panel/fonts')
const info = {
  CFBundleDevelopmentRegion: 'en',
  CFBundleDisplayName: 'Unison',
  CFBundleExecutable: 'Unison',
  ...(existsSync(icon) && { CFBundleIconFile: 'Unison' }),
  CFBundleIdentifier: 'lab.blood.unison',
  CFBundleInfoDictionaryVersion: '6.0',
  CFBundleName: 'Unison',
  CFBundlePackageType: 'APPL',
  CFBundleShortVersionString: '0.1.0',
  CFBundleVersion: '1',
  LSApplicationCategoryType: 'public.app-category.music',
  LSMinimumSystemVersion: '15.0',
  NSHighResolutionCapable: true,
  NSMicrophoneUsageDescription: 'Unison listens to your guitar to show whether each string is in tune. Audio stays on this Mac and is never saved.',
  NSPrincipalClass: 'NSApplication',
}

await mkdir(out, { recursive: true })
const work = await mkdtemp(join(out, '.unison-'))
try {
  const app = join(work, 'Unison.app')
  const contents = join(app, 'Contents')
  const resources = join(contents, 'Resources')
  await mkdir(join(contents, 'MacOS'), { recursive: true })
  await mkdir(resources)
  await $`blood build mac.main --release -o ${join(contents, 'MacOS/Unison')}`.cwd(here)
  if (info.CFBundleIconFile) await cp(icon, join(resources, 'Unison.icns'))
  await cp(join(fonts, 'DepartureMono-Regular.otf'), join(resources, 'DepartureMono-Regular.otf'))
  await cp(join(fonts, 'OFL.txt'), join(resources, 'DepartureMono-OFL.txt'))
  const plist = join(contents, 'Info.plist')
  const entitlements = join(work, 'entitlements.plist')
  await Bun.write(plist, JSON.stringify(info))
  await Bun.write(entitlements, JSON.stringify({ 'com.apple.security.device.audio-input': true }))
  await $`plutil -convert xml1 ${plist} ${entitlements}`
  await $`codesign --force --sign - --entitlements ${entitlements} ${app}`.quiet()
  await $`codesign --verify --strict ${app}`
  const final = join(out, 'Unison.app')
  await rm(final, { recursive: true, force: true })
  await rename(app, final)
  process.stdout.write(final + '\n')
} finally {
  await rm(work, { recursive: true, force: true })
}
