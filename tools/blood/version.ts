export type Version = string & { readonly __brand: "BloodVersion" }

export function isVersion(value: unknown): value is Version {
  return typeof value === "string" && /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(value)
}

export function lockedVersion(lock: string): Version {
  const refs = new Set(Array.from(lock.matchAll(/ref: "refs\/tags\/v([^"]+)"/g), match => match[1]))
  const [version] = refs
  if (refs.size !== 1 || !isVersion(version)) throw Error("Expected one Blood release in package.lock")
  return version
}

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

export function stableVersion(feed: unknown): Version {
  if (!object(feed) || feed.app !== "blood" || feed.artifact !== "cli" || feed.channel !== "stable" || !object(feed.release)) {
    throw Error("Expected the stable Blood CLI feed")
  }
  const { version, rollout_percent, revoked_versions } = feed.release
  if (!isVersion(version) || !Array.isArray(revoked_versions) || !revoked_versions.every(isVersion)) {
    throw Error("Invalid Blood release metadata")
  }
  if (revoked_versions.includes(version)) throw Error(`Blood ${version} has been revoked`)
  if (rollout_percent !== 100) throw Error(`Blood ${version} has not fully rolled out`)
  return version
}
