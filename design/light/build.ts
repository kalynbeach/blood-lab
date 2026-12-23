const root=import.meta.dir
const font='/Users/kalynbeach/dev/kb/kkb/apps/registry/public/fonts/departure-mono/DepartureMono-Regular.woff2'
const html=await Bun.file(root+'/src.html').text()
const fill=(s:string,k:string,v:string)=>s.split(k).join(v)
let out=fill(html,'@FONT@','data:font/woff2;base64,'+Buffer.from(await Bun.file(font).arrayBuffer()).toString('base64'))
const parts={WINDOW:'window',SOUND:'sound',ORB:'parts/orb/orb',VEIL:'parts/veil/veil',RIPPLE:'parts/ripple/ripple',PHASE:'parts/phase/phase',LATTICE:'parts/lattice/lattice'}
for(const[k,f]of Object.entries(parts))out=fill(out,'"@'+k+'@"',JSON.stringify(await Bun.file(root+'/'+f+'.glsl').text()))
await Bun.write(root+'/index.html',out)
console.log((out.length/1024).toFixed(0)+' KB')
