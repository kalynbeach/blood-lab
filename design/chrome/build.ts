const font = new URL("../../plasma/panel/fonts/DepartureMono-Regular.woff2", import.meta.url).pathname
const data = Buffer.from(await Bun.file(font).arrayBuffer()).toString("base64")
const html = await Bun.file(`${import.meta.dir}/src.html`).text()
await Bun.write(`${import.meta.dir}/index.html`, html.replace("@FONT@", `data:font/woff2;base64,${data}`))
