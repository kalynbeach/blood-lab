import { resolve } from "node:path"

const dist = resolve(import.meta.dir, "dist")

export function serve(port: number) {
  return Bun.serve({
    hostname: "127.0.0.1",
    port,
    async fetch(request) {
      const path = new URL(request.url).pathname
      const name = path === "/" ? "index.html" : path.slice(1)
      if (!/^[\w-]+\.[\w]+$/.test(name)) return new Response(null, { status: 404 })
      const file = Bun.file(resolve(dist, name))
      if (!(await file.exists())) return new Response(null, { status: 404 })
      return new Response(file, { headers: { "Cache-Control": "no-cache" } })
    },
  })
}

if (import.meta.main) {
  if (!(await Bun.file(resolve(dist, "eigen.wasm")).exists())) throw Error("Run bun eigen/build.ts web first")
  console.info(serve(Number(Bun.env.EIGEN_PORT ?? 4581)).url.href)
}
