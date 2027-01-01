import { $ } from "bun"
import { dirname, resolve } from "node:path"
import { isVersion, lockedVersion, stableVersion, type Version } from "./version"

const print = (line: string) => process.stdout.write(line + "\n")

async function json(url: string): Promise<unknown> {
  const response = await fetch(url, { signal: AbortSignal.timeout(15000) })
  if (!response.ok) throw Error(`${url} returned ${response.status}`)
  return response.json()
}

async function changes(from: Version, to: Version) {
  const tags = await $`git ls-remote --tags --refs https://github.com/anomalyco/blood.git 'refs/tags/v*'`.text()
  const versions = tags.split("\n").map(line => line.split("refs/tags/v")[1]).filter(isVersion)
    .filter(v => Bun.semver.order(v, from) > 0 && Bun.semver.order(v, to) <= 0)
    .sort((a, b) => Bun.semver.order(a, b))
  if (!versions.includes(to)) throw Error(`Missing Blood tag v${to}`)
  const files = await $`git ls-tree -r --name-only ${base}`.text()
  const workspaces = files.split("\n").filter(name => /(^|\/)workspace\.blood$/.test(name))
  print(`Releases to review: ${versions.length}  Workspaces: ${workspaces.length}  https://blood-lang.org/changelog`)
  for (const v of versions) {
    const data = await json(`https://api.github.com/repos/anomalyco/blood/releases/tags/v${v}`)
    if (!data || typeof data !== "object" || !("body" in data) || typeof data.body !== "string") {
      throw Error(`Missing release notes for ${v}`)
    }
    const notes = data.body.replaceAll("\r", "")
    const summary = notes.split("\n\n").find(p => p.trim() && !p.startsWith("#")) ?? ""
    const breaking = notes.split(/^## .*breaking changes/im)[1]?.split(/^## /m)[0]
    const highlights = breaking?.split("\n").filter(line =>
      line.startsWith("- ") && /\b(toolchain|ownership|compiler|WASM|FFI|audio|ui\.Input|xml)\b/i.test(line)
    ).slice(0, 3)
    print(`\n${v}${breaking ? " • breaking changes" : ""}  https://github.com/anomalyco/blood/releases/tag/v${v}`)
    for (const line of highlights?.length ? highlights : [summary]) {
      const clean = line.replace(/\*\*|`/g, "").replace(/\p{Cc}/gu, " ").trim()
      print(clean.length > 320 ? clean.slice(0, 320).replace(/\s+\S*$/, "…") : clean)
    }
  }
}

async function launch(from: Version, to: Version) {
  const branch = `chore/blood-${to}`
  const title = `Upgrade Blood to ${to}`
  const local = await $`git branch --list ${branch}`.text()
  const remote = await $`git ls-remote --heads origin ${branch}`.text()
  if (local || remote) {
    print(`${branch} exists. Resume “${title}” in T3 or inspect https://github.com/kalynbeach/blood-lab/pulls?q=head%3A${branch}`)
    return
  }
  const project = dirname((await $`git rev-parse --path-format=absolute --git-common-dir`.text()).trim())
  const prompt = await $`git show ${base}:tools/blood/upgrade.md`.text()
  const request = `Upgrade Blood from ${from} to ${to} on ${branch} based on ${base}.\n\n${prompt}`
  print(`Starting “${title}” in a new worktree on ${branch}.`)
  await $`t3 thread start --title ${title} --provider codex --model gpt-6.3-astra --option reasoningEffort=high --worktree ${base} --branch ${branch} ${project} ${request}`
}

process.chdir(resolve(import.meta.dir, "../.."))
const [action, ...extra] = Bun.argv.slice(2)
if ((action !== "check" && action !== "upgrade") || extra.length) throw Error("Expected check or upgrade")
if (action === "upgrade") await $`git fetch --no-tags origin main`
const [base] = (await $`git ls-remote --exit-code origin refs/heads/main`.text()).split("\t")
if (!base || !/^[a-f0-9]{40}$/.test(base)) throw Error("Cannot identify origin/main")
const lock = await $`git show ${base}:package.lock`.quiet().nothrow()
if (lock.exitCode) throw Error("Fetch origin/main and retry. Its lockfile is unavailable locally.")
const current = lockedVersion(lock.text())
const target = stableVersion(await json("https://anoma.ly/release/blood/cli/stable.json"))
print(`Blood on main ${current} • stable ${target}`)
if (Bun.semver.order(target, current) <= 0) print("No upgrade needed.")
else if (action === "check") await changes(current, target)
else await launch(current, target)
