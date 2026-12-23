const font = "/Users/kalynbeach/dev/kb/kkb/apps/registry/public/fonts/departure-mono/DepartureMono-Regular.woff2"
const data = Buffer.from(await Bun.file(font).arrayBuffer()).toString("base64")
const html = await Bun.file(`${import.meta.dir}/src.html`).text()
await Bun.write(`${import.meta.dir}/index.html`, html.replace("@FONT@", `data:font/woff2;base64,${data}`))
