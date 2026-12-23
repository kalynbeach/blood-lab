import {dirname,basename} from 'node:path'
const[file]=process.argv.slice(2)
if(!file){console.log('bun study.ts PATH/orb.glsl   writes PATH/orb.html');process.exit(1)}
const part=await Bun.file(file).text()
const page=`<!DOCTYPE html><html lang="en"><meta charset="utf-8"><title>${basename(file)}</title>
<style>html,body{margin:0;background:#04060c}canvas{display:block}</style><canvas></canvas><script>
const q=new URLSearchParams(location.search),dark=q.get('theme')==='light'?0:1,size=q.get('size')
const cv=document.querySelector('canvas'),g=cv.getContext('webgl2',{antialias:false,preserveDrawingBuffer:true})
const P=${JSON.stringify(part)}
const F=\`#version 300 es
precision highp float;
uniform vec2 RES;uniform float DPR,TIME,LEVEL,BASS,MID,HIGH,DARK;uniform vec3 INK;uniform float R;uniform vec2 C;
out vec4 O;
\`+P+\`
void main(){vec2 px=gl_FragCoord.xy/DPR;vec2 p=(px-C)/R;vec3 bg=mix(mix(vec3(.93,.94,.965),vec3(.80,.825,.87),1.-gl_FragCoord.y/RES.y),vec3(.016,.022,.045),DARK);
vec4 o=orb(p,1./(R*DPR));O=vec4(clamp(bg*(1.-o.a)+o.rgb,0.,1.),1.);}\`
const sh=(t,s)=>{const o=g.createShader(t);g.shaderSource(o,s);g.compileShader(o);if(!g.getShaderParameter(o,g.COMPILE_STATUS))throw Error(g.getShaderInfoLog(o));return o}
const pr=g.createProgram();g.attachShader(pr,sh(g.VERTEX_SHADER,'#version 300 es\\nvoid main(){vec2 v=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(v*2.-1.,0,1);}'));g.attachShader(pr,sh(g.FRAGMENT_SHADER,F));g.linkProgram(pr);if(!g.getProgramParameter(pr,g.LINK_STATUS))throw Error(g.getProgramInfoLog(pr));g.useProgram(pr)
const u=n=>g.getUniformLocation(pr,n),INKS={blue:[.36,.56,1],astral:[.16,.42,1],phosphor:[.36,.95,.45],flame:[1,.47,.16],magenta:[.93,.32,.95],gold:[1,.80,.25]}
const lerp=(a,b,t)=>a+(b-a)*t
function frame(ms){const t=q.has('t')?+q.get('t'):ms/1000,W=innerWidth,H=innerHeight,D=devicePixelRatio;if(cv.width!==W*D||cv.height!==H*D){cv.width=W*D;cv.height=H*D;cv.style.width=W+'px';cv.style.height=H+'px'}
const lv=q.has('level')?+q.get('level'):.45+.25*Math.sin(t*2.1)+.15*Math.sin(t*5.3)
g.enable(g.SCISSOR_TEST);const cells=size?[[0,0,W,H,+size,q.get('color')||'blue']]:[[0,0,W*.62,H,Math.min(W*.62,H)*.3,q.get('color')||'blue'],[W*.62,H*.5,W*.38,H*.5,H*.14,'phosphor'],[W*.62,H*.25,W*.127,H*.25,40,'magenta'],[W*.747,H*.25,W*.127,H*.25,40,'flame'],[W*.874,H*.25,W*.126,H*.25,40,'gold'],[W*.62,0,W*.127,H*.25,26,'blue'],[W*.747,0,W*.127,H*.25,16,'blue'],[W*.874,0,W*.126,H*.25,9,'blue']]
for(const[x,y,w,h,r,c]of cells){g.viewport(0,0,cv.width,cv.height);g.scissor(x*D|0,y*D|0,Math.ceil(w*D),Math.ceil(h*D));g.uniform2f(u('RES'),cv.width,cv.height);g.uniform1f(u('DPR'),D);g.uniform1f(u('TIME'),t);g.uniform1f(u('LEVEL'),lv);g.uniform1f(u('BASS'),q.has('bass')?+q.get('bass'):lv);g.uniform1f(u('MID'),lv*.8);g.uniform1f(u('HIGH'),lv*.6);g.uniform1f(u('DARK'),dark);g.uniform3fv(u('INK'),INKS[c]);g.uniform1f(u('R'),r);g.uniform2f(u('C'),x+w/2,y+h/2);g.drawArrays(g.TRIANGLES,0,3)}
if(!q.has('t'))requestAnimationFrame(frame)}
requestAnimationFrame(frame)
if(q.has('bench'))setTimeout(()=>{const b=new Uint8Array(4),a=[];for(let i=0;i<30;i++){const s=performance.now();frame(i*50);g.readPixels(0,0,1,1,g.RGBA,g.UNSIGNED_BYTE,b);a.push(performance.now()-s)}console.log('median ms per frame',a.sort((x,y)=>x-y)[15].toFixed(2),'at',cv.width+'x'+cv.height)},300)
</script></html>`
await Bun.write(dirname(file)+'/'+basename(file,'.glsl')+'.html',page)
