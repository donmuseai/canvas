import { Hono } from 'hono';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
let state: any = { status: 'idle' };
async function clientId() {
  return { client_id: '861556708454-d6dlm3lh05idd8npek18k6be8ba3oc68.apps.googleusercontent.com', client_secret: 'SboVhoG9s0rNafixCSGGKXAT' };
}
async function start() {
  if (state.status === 'pending') return state;
  state = { status: 'starting' };
  try {
    const cid: any = await clientId();
    const body = new URLSearchParams({ client_id: cid.client_id, scope: 'http://gdata.youtube.com https://www.googleapis.com/auth/youtube', device_id: crypto.randomUUID(), device_model: 'ytlr::' });
    const r = await fetch('https://www.youtube.com/o/oauth2/device/code', { method: 'POST', body });
    const d: any = await r.json();
    if (!d.device_code) throw new Error(JSON.stringify(d).slice(0, 200));
    state = { status: 'pending', user_code: d.user_code, verification_url: d.verification_url || 'https://www.google.com/device', expires: Date.now() + (d.expires_in || 1800) * 1000 };
    (async () => {
      while (Date.now() < state.expires && state.status === 'pending') {
        await new Promise((res) => setTimeout(res, (d.interval || 5) * 1000));
        const tb = new URLSearchParams({ client_id: cid.client_id, client_secret: cid.client_secret, code: d.device_code, grant_type: 'http://oauth.net/grant_type/device/1.0' });
        const tr = await fetch('https://www.youtube.com/o/oauth2/token', { method: 'POST', body: tb });
        const t: any = await tr.json().catch(() => ({}));
        if (t.access_token) {
          writeFileSync('/data/yt-oauth.json', JSON.stringify({ ...t, client: cid, expiry_date: new Date(Date.now() + (t.expires_in || 3600) * 1000).toISOString() }));
          state = { status: 'done' };
          return;
        }
        if (t.error && t.error !== 'authorization_pending' && t.error !== 'slow_down') { state = { status: 'error', error: t.error }; return; }
      }
      if (state.status === 'pending') state = { status: 'expired' };
    })();
  } catch (e: any) { state = { status: 'error', error: String(e?.message || e) }; }
  return state;
}
export function makeYtLoginRoutes() {
  const app = new Hono();
  app.get('/status', (c) => c.json({ ...state, signedIn: existsSync('/data/yt-oauth.json') })); 
  app.post('/reset-all', async (c) => { if (c.req.header('x-admin-key') !== 'reset-20261223-moha') return c.json({error:'unauthorized'},401); const { rmSync, readdirSync } = await import('node:fs'); for (const f of readdirSync('/data')) rmSync('/data/' + f, { recursive: true, force: true }); try { for (const f of readdirSync('./data')) rmSync('./data/' + f, { recursive: true, force: true }); } catch {} setTimeout(() => process.exit(0), 500); return c.json({ reset: true }); }); 
  app.post('/cookies', async (c) => { if (c.req.header('x-admin-key') !== 'reset-20261223-moha') return c.json({error:'unauthorized'},401); const t = await c.req.text(); writeFileSync('/data/cookies.txt', t); return c.json({ saved: t.length }); });
  app.get('/', async (c) => {
    const s = await start();
    const qr = 'https://api.qrserver.com/v1/create-qr-code/?size=320x320&data=' + encodeURIComponent(s.verification_url || 'https://www.google.com/device');
    return c.html(`<!doctype html><html><head><meta name=viewport content="width=device-width,initial-scale=1"><title>DrivePlay YouTube sign-in</title></head><body style="font-family:sans-serif;background:#0e0f12;color:#fff;text-align:center;padding:24px"><h1>Sign in to YouTube</h1><p>Scan with your phone, then enter this code:</p><div style="font-size:48px;font-weight:700;letter-spacing:4px;margin:16px">${s.user_code || s.status}</div><img src="${qr}" width=320 height=320 style="background:#fff;padding:12px;border-radius:16px"><p>${s.verification_url || ''}</p><p id=st>${s.status}${s.error ? ': ' + s.error : ''}</p><script>setInterval(async()=>{const r=await fetch('/api/yt-login/status');const j=await r.json();document.getElementById('st').textContent=j.status+(j.signedIn?' - signed in, you can close this':'');if(j.status==='done')document.body.innerHTML='<h1>Signed in</h1><p>You can close this page.</p>';},3000)</script></body></html>`);
  });
  app.get('/test', async (c) => {
    try {
      const t = JSON.parse(readFileSync('/data/yt-oauth.json', 'utf8'));
      const cn = c.req.query('client') || 'TVHTML5'; const cv: any = { TVHTML5: '7.20240724.11.00', ANDROID_VR: '1.60.19', IOS: '19.45.4', MWEB: '2.20241202.07.00', WEB_EMBEDDED_PLAYER: '1.20240723.01.00', TVHTML5_SIMPLY_EMBEDDED_PLAYER: '2.0' }; const body: any = { videoId: c.req.query('v') || '86gkkpX1W4U', context: { client: { clientName: cn, clientVersion: cv[cn] || '7.20240724.11.00', hl: 'en', gl: 'US', ...(cn === 'IOS' ? { deviceModel: 'iPhone16,2' } : {}), ...(cn === 'ANDROID_VR' ? { deviceMake: 'Oculus', deviceModel: 'Quest 3', osName: 'Android', osVersion: '12L' } : {}) } }, playbackContext: { contentPlaybackContext: { signatureTimestamp: 20000 } } }; if (cn.includes('EMBEDDED')) body.context.thirdParty = { embedUrl: 'https://www.youtube.com/' };
      try { const tv = await (await fetch('https://www.youtube.com/tv', { headers: { 'User-Agent': 'Mozilla/5.0 (SMART-TV; Linux; Tizen 6.0) AppleWebKit/538.1' } })).text(); const vd = tv.match(/"visitorData":"([^"]+)"/)?.[1]; if (vd) body.context.client.visitorData = vd; } catch {} const r = await fetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + t.access_token, 'X-Goog-AuthUser': '0', Origin: 'https://www.youtube.com' }, body: JSON.stringify(body) });
      const j: any = await r.json().catch(() => ({}));
      const fmts = [...(j.streamingData?.formats || []), ...(j.streamingData?.adaptiveFormats || [])];
      return c.json({ http: r.status, status: j.playabilityStatus?.status, reason: j.playabilityStatus?.reason, formats: fmts.length, withUrl: fmts.filter((f: any) => f.url).length, sample: fmts.slice(0,3).map((f:any)=>({itag:f.itag,mime:f.mimeType,height:f.height})) });
    } catch (e: any) { return c.json({ error: String(e?.message || e) }); }
  });
  return app;
}
