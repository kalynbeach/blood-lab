const root=import.meta.dir
const font='/Users/kalynbeach/dev/kb/kkb/apps/registry/public/fonts/departure-mono/DepartureMono-Regular.woff2'
const html=await Bun.file(root+'/src.html').text()
const fill=(s:string,k:string,v:string)=>s.split(k).join(v)
let out=fill(html,'@FONT@','data:font/woff2;base64,'+Buffer.from(await Bun.file(font).arrayBuffer()).toString('base64'))
out=fill(out,'"@WINDOW@"',JSON.stringify(await Bun.file(root+'/window.glsl').text()))
out=fill(out,'"@ORB@"',JSON.stringify(await Bun.file(root+'/parts/orb/orb.glsl').text()))
out=fill(out,'"@VEIL@"',JSON.stringify(await Bun.file(root+'/parts/veil/veil.glsl').text()))
await Bun.write(root+'/index.html',out)
console.log((out.length/1024).toFixed(0)+' KB')
