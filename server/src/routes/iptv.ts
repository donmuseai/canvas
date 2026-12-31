import { Hono } from 'hono';
const UA='okhttp/4.9.3';
const hits=new Map<string,number[]>();
function limited(c:any){const ip=c.req.header('x-forwarded-for')?.split(',')[0]||'x';const now=Date.now();const a=(hits.get(ip)||[]).filter(t=>now-t<60000);a.push(now);hits.set(ip,a);return a.length>300;}
function badHost(h:string){return /^(localhost|127\.|10\.|192\.168\.|169\.254\.|0\.|::1|\[::1\])/.test(h)||/^172\.(1[6-9]|2\d|3[01])\./.test(h)||h.endsWith('.internal')||h.endsWith('.local');}
export function makeIptvRoutes(){
const app=new Hono();
app.get('/proxy',async(c)=>{
if(c.req.query('k')!=='driveplay')return c.text('forbidden',403);if(limited(c))return c.text('rate limited',429);
const target=c.req.query('url');if(!target)return c.text('missing',400);
let u:URL;try{u=new URL(target);}catch{return c.text('bad url',400);}
if(!/^https?:$/.test(u.protocol)||badHost(u.hostname))return c.text('bad url',400);
const headers:Record<string,string>={'User-Agent':UA,'Accept':'*/*'};
const range=c.req.header('range');if(range&&!target.includes('.m3u8'))headers.Range=range;
let r:Response;
try{r=await fetch(target,{headers,redirect:'follow',signal:AbortSignal.timeout(12000)});if(r.status===403||r.status===401){const r2=await fetch(target,{headers:{...headers,'User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36'},redirect:'follow',signal:AbortSignal.timeout(12000)}).catch(()=>null);if(r2&&r2.ok)r=r2;}}catch(e){return c.text('upstream fetch failed',502);}
const cors={'Access-Control-Allow-Origin':'https://teslamo1.web.app','Access-Control-Allow-Headers':'Range','Access-Control-Expose-Headers':'Content-Length,Content-Range'};
const ct=r.headers.get('content-type')||'';
const peek=(!ct.includes('video')&&!ct.includes('octet'))?await r.clone().text().catch(()=>'') :'';
if(target.includes('.m3u8')||ct.includes('mpegurl')||peek.startsWith('#EXTM3U')){
const text=await r.text();
const base=r.url||target;
const wrap=(x:string)=>'/api/iptv/proxy?k=driveplay&url='+encodeURIComponent(new URL(x,base).href);
const out=text.split(/\r?\n/).map(line=>{
if(line.includes('TYPE=SUBTITLES')||line.startsWith('#EXT-X-SESSION-KEY'))return'';
line=line.replace(/CLOSED-CAPTIONS="[^"]*",?/g,'').replace(/SUBTITLES="[^"]*",?/g,'').replace(/URI="([^"]+)"/g,(_m,g)=>`URI="${wrap(g)}"`);
if(line&&!line.startsWith('#'))return wrap(line.trim());
return line;
}).join('\n');
return new Response(out,{status:r.status,headers:{...cors,'Content-Type':'application/vnd.apple.mpegurl','Cache-Control':'no-cache'}});
}
const h=new Headers(cors);
for(const k of ['content-type','content-length','content-range','accept-ranges']){const v=r.headers.get(k);if(v)h.set(k,v);}
return new Response(r.body,{status:r.status,headers:h});
});
app.get('/stream',async(c)=>{
if(c.req.query('k')!=='driveplay')return c.text('forbidden',403);if(limited(c))return c.text('rate limited',429);
const target=c.req.query('url');if(!target)return c.text('missing',400);
let u:URL;try{u=new URL(target);}catch{return c.text('bad url',400);}
if(!/^https?:$/.test(u.protocol)||badHost(u.hostname))return c.text('bad url',400);
const proc=Bun.spawn(['ffmpeg','-nostdin','-loglevel','error','-user_agent',UA,'-i',target,'-map','0:v:0','-map','0:a:0?','-c','copy','-f','mpegts','pipe:1'],{stdout:'pipe',stderr:'pipe'});
c.req.raw.signal.addEventListener('abort',()=>{try{proc.kill();}catch{}});
return new Response(proc.stdout as ReadableStream<Uint8Array>,{headers:{'Access-Control-Allow-Origin':'https://teslamo1.web.app','Access-Control-Allow-Headers':'Range','Content-Type':'video/mp2t'}});
});
return app;
}
