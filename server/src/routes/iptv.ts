import { Hono } from 'hono';
const UA='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';
export function makeIptvRoutes(){
const app=new Hono();
app.get('/proxy',async(c)=>{
if(c.req.query('k')!=='driveplay')return c.text('forbidden',403);
const target=c.req.query('url');if(!target)return c.text('missing',400);
let u:URL;try{u=new URL(target);}catch{return c.text('bad url',400);}
if(!/^https?:$/.test(u.protocol))return c.text('bad protocol',400);
const headers:Record<string,string>={'User-Agent':UA,'Accept':'*/*'};
const range=c.req.header('range');if(range&&!target.includes('.m3u8'))headers.Range=range;
let r:Response;
try{r=await fetch(target,{headers,redirect:'follow'});}catch(e){return c.text('upstream fetch failed',502);}
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'Range','Access-Control-Expose-Headers':'Content-Length,Content-Range'};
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
if(c.req.query('k')!=='driveplay')return c.text('forbidden',403);
const target=c.req.query('url');if(!target)return c.text('missing',400);
let u:URL;try{u=new URL(target);}catch{return c.text('bad url',400);}
if(!/^https?:$/.test(u.protocol))return c.text('bad protocol',400);
const proc=Bun.spawn(['ffmpeg','-nostdin','-loglevel','error','-user_agent',UA,'-i',target,'-map','0:v:0','-map','0:a:0?','-c','copy','-f','mpegts','pipe:1'],{stdout:'pipe',stderr:'pipe'});
c.req.raw.signal.addEventListener('abort',()=>{try{proc.kill();}catch{}});
return new Response(proc.stdout as ReadableStream<Uint8Array>,{headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'Range','Content-Type':'video/mp2t'}});
});
app.get('/warp-check',async(c)=>{const p=Bun.spawn(['sh','-c','ls -l /tmp/wgcf* 2>&1; head -20 /tmp/wgcf-profile.conf 2>&1 | sed s/PrivateKey.*/PrivateKey=X/; curl -sv -x socks5h://127.0.0.1:25344 https://www.cloudflare.com/cdn-cgi/trace 2>&1 | head -30'],{stdout:'pipe',stderr:'pipe'});const out=await new Response(p.stdout as ReadableStream<Uint8Array>).text();await p.exited;return c.text(out);});
app.get('/yt-test',async(c)=>{const p=Bun.spawn(['yt-dlp','--proxy','socks5://127.0.0.1:25344','--extractor-args','youtube:player_client=android_vr,web_safari','-f','bv*[vcodec^=avc1][height<=720]+ba[ext=m4a]','-g','https://www.youtube.com/watch?v=86gkkpX1W4U'],{stdout:'pipe',stderr:'pipe'});let u=(await new Response(p.stdout).text()).trim();let code=await p.exited;for(let i=0;i<5&&!u;i++){const p2=Bun.spawn(['yt-dlp','--proxy','socks5://127.0.0.1:25344','--extractor-args','youtube:player_client=android_vr,web_safari','-f','bv*[vcodec^=avc1][height<=720]+ba[ext=m4a]','-g','https://www.youtube.com/watch?v=86gkkpX1W4U'],{stdout:'pipe',stderr:'pipe'});u=(await new Response(p2.stdout).text()).trim();code=await p2.exited;}if(!u)return c.text('no url code '+code);const q=Bun.spawn(['curl','-s','-o','/dev/null','-w','%{http_code}:%{size_download}','-x','socks5h://127.0.0.1:25344','-H','Range: bytes=0-100000',u],{stdout:'pipe',stderr:'pipe'});const o=await new Response(q.stdout).text();await q.exited;return c.text('gv '+o);});
return app;
}
