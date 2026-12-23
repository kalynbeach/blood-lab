import { $ } from 'bun'
import { existsSync } from 'node:fs'
import { cp, mkdir, mkdtemp, rename, rm } from 'node:fs/promises'
import { join, resolve } from 'node:path'

const here = import.meta.dir
const out = resolve(process.argv[2] ?? join(here, 'build'))
const icon = join(here, '../brand/Plasma.icns')
const font = join(here, '../panel/fonts/DepartureMono-Regular.otf')
const license = join(here, '../panel/fonts/OFL.txt')

const audio = [
  'com.microsoft.waveform-audio',
  'public.aiff-audio',
  'public.aifc-audio',
  'org.xiph.flac',
  'public.mp3',
  'public.aac-audio',
  'com.apple.m4a-audio',
  'com.apple.protected-mpeg-4-audio-b',
]
const video = ['public.mpeg-4', 'com.apple.m4v-video', 'com.apple.quicktime-movie']
const folderReason = 'Plasma reads the music and video you add to your library.'

const documents = (name: string, types: string[]) => ({
  CFBundleTypeName: name,
  CFBundleTypeRole: 'Viewer',
  LSHandlerRank: 'Alternate',
  LSItemContentTypes: types,
})

const info = {
  CFBundleDevelopmentRegion: 'en',
  CFBundleDisplayName: 'Plasma',
  CFBundleDocumentTypes: [documents('Audio', audio), documents('Video', video), documents('Folder', ['public.folder'])],
  CFBundleExecutable: 'Plasma',
  CFBundleIconFile: 'Plasma',
  CFBundleIdentifier: 'lab.blood.plasma',
  CFBundleInfoDictionaryVersion: '6.0',
  CFBundleName: 'Plasma',
  CFBundlePackageType: 'APPL',
  CFBundleShortVersionString: '0.1.0',
  CFBundleVersion: '1',
  LSApplicationCategoryType: 'public.app-category.music',
  LSMinimumSystemVersion: '15.0',
  NSDesktopFolderUsageDescription: folderReason,
  NSDocumentsFolderUsageDescription: folderReason,
  NSDownloadsFolderUsageDescription: folderReason,
  NSHighResolutionCapable: true,
  NSNetworkVolumesUsageDescription: folderReason,
  NSPrincipalClass: 'NSApplication',
  NSRemovableVolumesUsageDescription: folderReason,
}

if (!existsSync(icon)) throw new Error(`No icon at ${icon}`)
await mkdir(out, { recursive: true })
const work = await mkdtemp(join(out, '.plasma-'))
try {
  const app = join(work, 'Plasma.app')
  const contents = join(app, 'Contents')
  await mkdir(join(contents, 'MacOS'), { recursive: true })
  await mkdir(join(contents, 'Resources'))
  await $`blood build mac.main --release -o ${join(contents, 'MacOS/Plasma')}`.cwd(here)
  await cp(icon, join(contents, 'Resources/Plasma.icns'))
  await cp(font, join(contents, 'Resources/DepartureMono-Regular.otf'))
  await cp(license, join(contents, 'Resources/DepartureMono-OFL.txt'))
  const plist = join(contents, 'Info.plist')
  await Bun.write(plist, JSON.stringify(info))
  await $`plutil -convert xml1 ${plist}`
  await $`codesign --force --sign - ${app}`.quiet()
  await $`codesign --verify --strict ${app}`
  const final = join(out, 'Plasma.app')
  await rm(final, { recursive: true, force: true })
  await rename(app, final)
  console.log(final)
} finally {
  await rm(work, { recursive: true, force: true })
}
