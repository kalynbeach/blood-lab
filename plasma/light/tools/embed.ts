const root = import.meta.dir + '/..'
const source = await Bun.file(root + '/light.wgsl').text()
const text = source.replace(/[\\"$]/g, c => '\\' + c)
await Bun.write(root + '/wgsl.blood', `namespace light\n\npriv const SOURCE: str = "${text}"\n\npub fn wgsl() -> str { SOURCE.clone() }\n`)
