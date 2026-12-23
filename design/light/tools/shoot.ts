import {spawn} from 'node:child_process'
import {mkdtempSync,rmSync,mkdirSync} from 'node:fs'
import {tmpdir,homedir} from 'node:os'
import {resolve,dirname} from 'node:path'
const jobs=process.argv.slice(2)
if(!jobs.length){console.log('bun shoot.ts "OUT.png|PAGE.html?query#hash|WIDTH|HEIGHT|SCALE|WAIT_MS" ...');process.exit(1)}
const bin=homedir()+'/Library/Caches/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-mac-arm64/chrome-headless-shell'
const prof=mkdtempSync(tmpdir()+'/shoot-')
const c=spawn(bin,['--remote-debugging-port=0','--user-data-dir='+prof,'--mute-audio','--hide-scrollbars','--use-angle=metal','--enable-gpu','--ignore-gpu-blocklist','about:blank'],{stdio:['ignore','ignore','pipe']})
const kill=setTimeout(()=>c.kill('SIGKILL'),90000)
const ws:string=await new Promise(r=>{let t='';c.stderr.on('data',d=>{const m=/ws:\/\/\S+/.exec(t+=d);if(m)r(m[0])})})
const port=new URL(ws).port
await Promise.all(jobs.map(async job=>{
  const[out,page,w='1220',h='860',scale='2',ms='1500']=job.split('|')
  const cut=page.search(/[?#]/),file=cut<0?page:page.slice(0,cut),rest=cut<0?'':page.slice(cut)
  const t=await(await fetch(`http://127.0.0.1:${port}/json/new?about:blank`,{method:'PUT'})).json()
  const s=new WebSocket(t.webSocketDebuggerUrl);await new Promise(r=>s.onopen=r)
  let id=0;const wait=new Map
  s.onmessage=({data})=>{const m=JSON.parse(data as string)
    if(m.method==='Runtime.exceptionThrown')console.log('EXCEPTION',out,m.params.exceptionDetails.exception?.description)
    if(m.method==='Runtime.consoleAPICalled')console.log('console',out,...m.params.args.map((a:any)=>a.value??a.description))
    wait.get(m.id)?.(m.result);wait.delete(m.id)}
  const call=(method:string,params={})=>new Promise<any>(r=>{wait.set(++id,r);s.send(JSON.stringify({id,method,params}))})
  await call('Runtime.enable')
  await call('Emulation.setDeviceMetricsOverride',{width:+w,height:+h,deviceScaleFactor:+scale,mobile:false})
  await call('Page.navigate',{url:'file://'+resolve(file)+rest});await Bun.sleep(+ms)
  const{data}=await call('Page.captureScreenshot',{format:'png'})
  mkdirSync(dirname(resolve(out)),{recursive:true});await Bun.write(out,Buffer.from(data,'base64'))
}))
clearTimeout(kill);const gone=new Promise(r=>c.on('exit',r));c.kill();await gone;rmSync(prof,{recursive:true,force:true})
