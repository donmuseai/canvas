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
  app.get('/', async (c) => {
    const s = await start();
    const qr = 'https://api.qrserver.com/v1/create-qr-code/?size=320x320&data=' + encodeURIComponent(s.verification_url || '');
    return c.html(`<!doctype html><html><head><meta name=viewport content="width=device-width,initial-scale=1"><title>YouTube sign-in</title><style>body{font-family:system-ui;text-align:center;padding:24px}code{font-size:28px;letter-spacing:2px}</style></head><body><h1>Sign in to YouTube</h1><p>Open <a href="https://www.google.com/device">google.com/device</a> and enter:</p><p><code>${s.user_code || ''}</code></p><img src="${qr}" width="320" height="320"><p><a href="https://www.google.com/device">Continue</a></p><script>setTimeout(()=>location.reload(),8000)</script></body></html>`);
  });
  app.get('/test', async (c) => {
    try {
      const t = JSON.parse(readFileSync('/data/yt-oauth.json', 'utf8'));
      const body = { videoId: '86gkkpX1W4U', context: { client: { clientName: 'TVHTML5', clientVersion: '7.20240724.11.00', hl: 'en', gl: 'US' } }, playbackContext: { contentPlaybackContext: { signatureTimestamp: 20000 } } };
      const r = await fetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + t.access_token, 'X-Goog-AuthUser': '0', Origin: 'https://www.youtube.com' }, body: JSON.stringify(body) });
      const j: any = await r.json().catch(() => ({}));
      const fmts = [...(j.streamingData?.formats || []), ...(j.streamingData?.adaptiveFormats || [])];
      return c.json({ http: r.status, status: j.playabilityStatus?.status, reason: j.playabilityStatus?.reason, formats: fmts.length, withUrl: fmts.filter((f: any) => f.url).length, sample: fmts.slice(0,3).map((f:any)=>({itag:f.itag,mime:f.mimeType,height:f.height})) });
    } catch (e: any) { return c.json({ error: String(e?.message || e) }); }
  });
  return app;
}
