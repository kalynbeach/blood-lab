import { expect, test } from "bun:test"
import { lockedVersion, stableVersion } from "./version"

test("all tracked Blood lockfiles select the release CI installs", async () => {
  const root = lockedVersion(await Bun.file("package.lock").text())
  for (const path of (await Bun.$`git ls-files '*/package.lock'`.text()).trim().split("\n").filter(Boolean)) {
    expect(lockedVersion(await Bun.file(path).text())).toBe(root)
  }
})

test("an ambiguous project version cannot start an upgrade", () => {
  expect(() => lockedVersion("")).toThrow()
  expect(() => lockedVersion('ref: "refs/tags/v0.0.29"\nref: "refs/tags/v0.0.30"')).toThrow()
})

test("only a fully released stable Blood compiler may launch an agent", () => {
  const release = { version: "0.0.30", rollout_percent: 100, revoked_versions: [] }
  const feed = { app: "blood", artifact: "cli", channel: "stable", release }
  expect<string>(stableVersion(feed)).toBe(release.version)
  for (const change of [{ version: "0.0.30-rc1" }, { rollout_percent: 0 }, { revoked_versions: ["0.0.30"] }]) {
    expect(() => stableVersion({ ...feed, release: { ...release, ...change } })).toThrow()
  }
})
