import { join } from "node:path"

export function serve(port: number) {
  return Bun.serve({
    hostname: "127.0.0.1", port,
    fetch(request) {
      const path = new URL(request.url).pathname
      const file = path === "/" ? "index.html" : path.slice(1)
      if (!/^[a-zA-Z0-9_-]+\.(html|js|css|wasm|svg|woff2)$/.test(file)) return new Response(null, { status: 404 })
      return new Response(Bun.file(join(import.meta.dir, "build/web", file)), {
        headers: { "Cache-Control": "no-store" },
      })
    },
  })
}

if (import.meta.main) console.info(serve(Number(Bun.env.PORT || 4197)).url.href)
