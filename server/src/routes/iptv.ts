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
  if(target.includes('.m3u8')||ct.includes('mpegurl')){
   const text=await r.text();
   const base=r.url||target;
   const wrap=(x:string)=>'/api/iptv/proxy?k=driveplay&url='+encodeURIComponent(new URL(x,base).href);
   const out=text.split(/\r?\n/).map(line=>{
    if(line.includes('TYPE=SUBTITLES'))return '';
    line=line.replace(/CLOSED-CAPTIONS="[^"]*"/g,'').replace(/URI="([^"]+)"/g,(_m,g)=>'URI="'+wrap(g)+'"');
    if(line&&!line.startsWith('#'))return wrap(line.trim());
    return line;
   }).join('\n');
   return new Response(out,{status:r.status,headers:{...cors,'Content-Type':'application/vnd.apple.mpegurl','Cache-Control':'no-cache'}});
  }
  const h=new Headers(cors);
  for(const k of ['content-type','content-length','content-range','accept-ranges']){const v=r.headers.get(k);if(v)h.set(k,v);}
  return new Response(r.body,{status:r.status,headers:h});
 });
 return app;
}
