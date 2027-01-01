import { $ } from "bun"
import { dirname, resolve } from "node:path"
import { lockedVersion } from "./version"

process.chdir(resolve(import.meta.dir, "../.."))
const version = lockedVersion(await Bun.file("package.lock").text())
const env = { ...Bun.env, BLOOD_TOOLCHAIN: version, BLOOD_TOOLCHAIN_AUTO: "0", BLOOD_NO_VERDICT_CACHE: "1" }
const install = "bun install --frozen-lockfile --ignore-scripts"
const targets = new Map([
  [".", [
    "bun plasma/mac/bundle.ts",
    "codesign --verify --deep --strict plasma/mac/build/Plasma.app",
    "bun plasma/mac/check.ts",
    "bun plasma/web/build.ts",
    "bun plasma/web/check.js",
    "bun plasma/web_audio/proof/run.ts --built=plasma/web/dist/audio --tries=2 equalizer limiter",
  ]],
  ["archive", ["./build.sh", "ruby fixtures/verify.rb"]],
  ["eigen", [
    install + " --cwd web",
    "bun build.ts",
    "codesign --verify --deep --strict build/Eigen.app",
    "build/Eigen.app/Contents/MacOS/Eigen --window-proof proof/window",
    "bun web/check.js",
  ]],
  ["feedback", [
    install,
    "bun build.ts",
    "codesign --verify --deep --strict build/Feedback.app",
    "build/Feedback.app/Contents/MacOS/Feedback --proof --window-only",
    "bun proof/window.js",
  ]],
  ["resonance", [
    "bun build.ts",
    "codesign --verify --deep --strict build/Resonance.app",
    "build/Resonance.app/Contents/MacOS/Resonance --window-proof",
    "bun web/check.js --smoke",
  ]],
])

const workspaces = (await $`git ls-files workspace.blood '*/workspace.blood'`.text()).trim().split("\n").map(dirname)
for (const dir of workspaces) {
  if (!targets.has(dir)) throw Error(`Add build and runtime checks for ${dir} in tools/blood/verify.ts`)
}
const selected = Bun.argv.slice(2)
for (const dir of selected.length ? selected : targets.keys()) {
  const commands = targets.get(dir)
  if (!commands || !workspaces.includes(dir)) throw Error(`Unknown workspace ${dir}`)
  const lock = Bun.file(resolve(dir, "package.lock"))
  const locked = await lock.exists()
  if (locked && lockedVersion(await lock.text()) !== version) throw Error(`Mismatched ${lock.name}`)
  const compiler = await $`blood --version`.env(env).cwd(dir).text()
  if (compiler.split(" ")[1] !== version) throw Error(`Expected Blood ${version}, got ${compiler}`)
  process.stdout.write(`\n${dir} @ ${(await $`git rev-parse HEAD`.text()).trim()} • ${compiler}`)
  const checks = ["blood check", "blood lint --json", "blood test"]
  if (locked) checks.unshift("blood pkg fetch")
  for (const command of [...checks, ...commands]) {
    process.stdout.write(`[${dir}] ${command}\n`)
    const step = $`${command.split(" ")}`.cwd(dir).env(env)
    if (command === "blood lint --json") {
      const report: unknown = await step.json()
      if (!report || typeof report !== "object" || !("count" in report) || report.count !== 0) {
        throw Error(JSON.stringify(report, null, 2))
      }
    } else await step
  }
  process.stdout.write(`Passed ${dir}\n`)
}
