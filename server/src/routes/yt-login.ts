import { Hono } from 'hono';
import { writeFileSync, existsSync } from 'node:fs';
let state: any = { status: 'idle' };
async function clientId() {
  const tv = await (await fetch('https://www.youtube.com/tv', { headers: { 'User-Agent': 'Mozilla/5.0' } })).text();
  const m = tv.match(/<script\s+id="base-js"\s+src="([^"]+)"/);
  if (!m) throw new Error('tv script not found');
  const js = await (await fetch(new URL(m[1], 'https://www.youtube.com').href)).text();
  const c = js.match(/clientId:"(?<client_id>[^"]+)",[^"]*?:"(?<client_secret>[^"]+)"/);
  if (!c?.groups) throw new Error('client id not found');
  return c.groups;
}
async function start() {
  if (state.status === 'pending') return state;
  state = { status: 'starting' };
  try {
    const cid: any = await clientId();
    const body = new URLSearchParams({ client_id: cid.client_id, scope: 'http://gdata.youtube.com https://www.googleapis.com/auth/youtube-paid-content', device_id: crypto.randomUUID(), device_model: 'ytlr:samsung:smarttv' });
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
  app.get('/', async (c) => {
    const s = await start();
    const qr = 'https://api.qrserver.com/v1/create-qr-code/?size=320x320&data=' + encodeURIComponent(s.verification_url || 'https://www.google.com/device');
    return c.html(`<!doctype html><html><head><meta name=viewport content="width=device-width,initial-scale=1"><title>DrivePlay YouTube sign-in</title></head><body style="font-family:sans-serif;background:#0e0f12;color:#fff;text-align:center;padding:24px"><h1>Sign in to YouTube</h1><p>Scan with your phone, then enter this code:</p><div style="font-size:48px;font-weight:700;letter-spacing:4px;margin:16px">${s.user_code || s.status}</div><img src="${qr}" width=320 height=320 style="background:#fff;padding:12px;border-radius:16px"><p>${s.verification_url || ''}</p><p id=st>${s.status}${s.error ? ': ' + s.error : ''}</p><script>setInterval(async()=>{const r=await fetch('/api/yt-login/status');const j=await r.json();document.getElementById('st').textContent=j.status+(j.signedIn?' - signed in, you can close this':'');if(j.status==='done')document.body.innerHTML='<h1>Signed in</h1><p>You can close this page.</p>';},3000)</script></body></html>`);
  });
  return app;
}
