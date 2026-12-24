import { resolve } from "node:path"

const dist = resolve(import.meta.dir, "dist")
export function serve(port: number, isolated = true) {
  return Bun.serve({
    hostname: "127.0.0.1", port,
    async fetch(request) {
      const path = new URL(request.url).pathname
      const name = path === "/" ? "index.html" : path.slice(1)
      if (!/^[\w.-]+(?:\/[\w.-]+)*$/.test(name) || name.includes("..")) return new Response(null, { status: 404 })
      const file = Bun.file(resolve(dist, name))
      if (!await file.exists()) return new Response(null, { status: 404 })
      const headers = new Headers({ "Cache-Control": "no-cache" })
      if (isolated) {
        headers.set("Cross-Origin-Opener-Policy", "same-origin")
        headers.set("Cross-Origin-Embedder-Policy", "require-corp")
      }
      if (name.endsWith(".webmanifest")) headers.set("Content-Type", "application/manifest+json")
      return new Response(file, { headers })
    },
  })
}

if (import.meta.main) {
  if (!await Bun.file(resolve(dist, "index.html")).exists()) throw Error("Run bun plasma/web/build.ts first")
  console.info(serve(Number(Bun.env.PORT ?? 4173)).url.href)
}
