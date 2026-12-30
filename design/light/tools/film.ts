import {spawn} from 'node:child_process'
import {mkdtempSync,rmSync,mkdirSync} from 'node:fs'
import {tmpdir,homedir} from 'node:os'
const out=process.argv[2]
if(!out){console.log('bun film.ts OUT.mp4');process.exit(1)}
const bin=homedir()+'/Library/Caches/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-mac-arm64/chrome-headless-shell'
const FPS=30,cues:[number,string][]=[[0,"S.theme='dark';go('library')"],[2.6,"slide=.62"],[4.6,"go('compact')"],[7,"go('stage')"],[10,"S.viz='orb';go('stage')"],[12.2,"S.viz='veil';S.eqx=true;go('stage')"],[14.2,"S.eqx=false;S.theme='light';go('stage')"],[16.4,"go('library')"],[18.4,"S.color='flame';go('library')"]],END=20
const parts=5,frames=END*FPS,per=Math.ceil(frames/parts),dir=mkdtempSync(tmpdir()+'/film-')
async function part(n:number){
  const prof=mkdtempSync(tmpdir()+'/filmp-')
  const c=spawn(bin,['--remote-debugging-port=0','--user-data-dir='+prof,'--mute-audio','--hide-scrollbars','--use-angle=metal','--enable-gpu','--ignore-gpu-blocklist','about:blank'],{stdio:['ignore','ignore','pipe']})
  const kill=setTimeout(()=>c.kill('SIGKILL'),110000)
  const ws:string=await new Promise(r=>{let t='';c.stderr.on('data',d=>{const m=/ws:\/\/\S+/.exec(t+=d);if(m)r(m[0])})})
  const t=await(await fetch(`http://127.0.0.1:${new URL(ws).port}/json/new?about:blank`,{method:'PUT'})).json()
  const s=new WebSocket(t.webSocketDebuggerUrl);await new Promise(r=>s.onopen=r);let id=0;const wait=new Map
  s.onmessage=({data})=>{const m=JSON.parse(data as string);wait.get(m.id)?.(m.result);wait.delete(m.id)}
  const call=(method:string,params={})=>new Promise<any>(r=>{wait.set(++id,r);s.send(JSON.stringify({id,method,params}))})
  const ev=async(expression:string)=>{const r=await call('Runtime.evaluate',{expression,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description)}
  await call('Page.enable');await call('Page.addScriptToEvaluateOnNewDocument',{source:'window.vt=0;performance.now=()=>window.vt;window.requestAnimationFrame=()=>0'})
  await call('Emulation.setDeviceMetricsOverride',{width:1240,height:820,deviceScaleFactor:1.5,mobile:false})
  await call('Page.navigate',{url:'file://'+import.meta.dir+'/../index.html#library'});await Bun.sleep(900)
  await ev(`document.querySelector('#try').style.display='none';document.body.style.paddingTop='28px';var slide=0;var step1=()=>{vt+=1000/${FPS};clock+=1/${FPS};S.pos+=1/${FPS};if(slide){S.pos+=(slide*T[S.cur].sec-S.pos)*.06;upd.forEach(f=>f())}live.forEach(f=>f());paint()}`)
  let cue=0
  for(let f=0;f<Math.min(frames,(n+1)*per);f++){
    while(cue<cues.length&&cues[cue][0]<=f/FPS+1e-6)await ev(cues[cue++][1])
    await ev('step1()')
    if(f>=n*per){const{data}=await call('Page.captureScreenshot',{format:'jpeg',quality:93});await Bun.write(`${dir}/${String(f).padStart(4,'0')}.jpg`,Buffer.from(data,'base64'))}
  }
  clearTimeout(kill);const gone=new Promise(r=>c.on('exit',r));c.kill();await gone;rmSync(prof,{recursive:true,force:true})
}
await Promise.all([...Array(parts).keys()].map(part))
const p=Bun.spawnSync(['ffmpeg','-nostdin','-v','error','-y','-framerate',''+FPS,'-i',dir+'/%04d.jpg','-c:v','libx264','-pix_fmt','yuv420p','-crf','17','-preset','medium','-movflags','+faststart',out])
if(p.exitCode!==0)throw Error(`ffmpeg failed (${p.exitCode}), frames kept in ${dir}\n${p.stderr.toString()}`)
console.log('ok',out)
rmSync(dir,{recursive:true,force:true})
