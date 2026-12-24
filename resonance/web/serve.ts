import { join } from "node:path"

const dist = join(import.meta.dir, "../build/web")
export function serve(port: number) {
  return Bun.serve({
    hostname: "127.0.0.1", port,
    fetch(request) {
      const path = new URL(request.url).pathname
      const name = path === "/" ? "index.html" : path.slice(1)
      if (!["index.html", "main.js", "resonance.wasm", "icon-192.png"].includes(name)) return new Response(null, { status: 404 })
      return new Response(Bun.file(join(dist, name)), { headers: { "Cache-Control": "no-cache" } })
    },
  })
}

if (import.meta.main) {
  for (const name of ["index.html", "resonance.wasm"]) {
    if (!await Bun.file(join(dist, name)).exists()) throw Error("Build Resonance for the web first")
  }
  console.info(serve(Number(Bun.env.PORT ?? 48271)).url.href)
}
