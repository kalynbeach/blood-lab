import { $ } from "bun"
import { copyFile, mkdir, mkdtemp, rename, rm } from "node:fs/promises"
import { join, resolve } from "node:path"

const here = import.meta.dir
const build = resolve(here, "../build")
const icon = resolve(here, "../brand/Resonance.icns")
await mkdir(join(build, "mac"), { recursive: true })
const work = await mkdtemp(join(build, "mac/.bundle-"))
const app = join(work, "Resonance.app")
const contents = join(app, "Contents")
const executable = join(contents, "MacOS/Resonance")
const plist = join(contents, "Info.plist")
const destination = join(build, "Resonance.app")

try {
  await mkdir(join(contents, "MacOS"), { recursive: true })
  await mkdir(join(contents, "Resources"))
  await $`xcrun swiftc -O -target arm64-apple-macosx15.0 -import-objc-header ${build}/resonance.h *.swift ${build}/libresonance.a -o ${executable}`.cwd(here)
  await copyFile(icon, join(contents, "Resources/Resonance.icns"))
  await Bun.write(plist, JSON.stringify({
    CFBundleDevelopmentRegion: "en",
    CFBundleDisplayName: "Resonance",
    CFBundleExecutable: "Resonance",
    CFBundleIdentifier: "lab.blood.resonance",
    CFBundleInfoDictionaryVersion: "6.0",
    CFBundleName: "Resonance",
    CFBundlePackageType: "APPL",
    CFBundleShortVersionString: "0.1.0",
    CFBundleVersion: "1",
    LSApplicationCategoryType: "public.app-category.education",
    LSMinimumSystemVersion: "15.0",
    NSHighResolutionCapable: true,
    NSPrincipalClass: "NSApplication",
    CFBundleIconFile: "Resonance",
  }))
  await $`plutil -convert xml1 ${plist}`
  await $`codesign --force --sign - ${app}`.quiet()
  await $`codesign --verify --strict ${app}`
  await rm(destination, { recursive: true, force: true })
  await rename(app, destination)
  console.log(destination)
} finally {
  await rm(work, { recursive: true, force: true })
}
