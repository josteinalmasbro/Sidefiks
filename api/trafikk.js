'use strict';
// Trafikkoversikt for sidene som Sidefiks drifter. Henter tall fra Vercel Web Analytics.
// Miljøvariabler: TRAFIKK_PASSORD (innlogging), TRAFIKK_SECRET (signerer innloggingen),
// VERCEL_ACCESS_TOKEN (lesetilgang til Vercel-teamet).
const crypto = require('node:crypto');
const PASSORD = () => process.env.TRAFIKK_PASSORD || process.env.Trafikk_passord || '';
const TEAM = 'team_OfRyV3QgDDnQ27FGD8K9H9js';
const SITES = [
  { id: 'prj_O6LIWH6Vp3YmSMcfOgirvlUEA421', name: 'Vin i Vågen', domain: 'vinivaagen.no' },
  { id: 'prj_Ed7KKkZMoxteY4ek1Am2Or8INQTv', name: 'Bakklandet Vinfestival', domain: 'bakklandetvinfestival.no' },
  { id: 'prj_Gx8WrGpafVw5Nmi1UUGoepviiPOY', name: 'Winemakers Tour', domain: 'winemakerstour.no' },
  { id: 'prj_LS1znuQrP5kWgUD30vnoVFwlhWJK', name: 'Sidefiks', domain: 'sidefiks.no' },
  { id: 'prj_nrwRpifJL7gr50GYIpa1YlAE0nJw', name: 'M-LE', domain: 'm-le.no' },
  { id: 'prj_OQHmUw6jBXwFK23ZUea8Lq3ris29', name: '11 Acoustics', domain: '11acoustics.com' },
];
const COOKIE = 'sf_trafikk';
const dayEnd = d => { const x = new Date(d); x.setUTCHours(24, 0, 0, 0); return x.toISOString(); };
const send = (res, code, data) => { res.statusCode = code; res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.setHeader('Cache-Control', 'no-store'); res.setHeader('X-Robots-Tag', 'noindex'); res.end(JSON.stringify(data)); };
const secret = () => process.env.TRAFIKK_SECRET || '';
const sign = v => crypto.createHmac('sha256', secret()).update(v).digest('base64url');
function cookie(req) { const m = String(req.headers.cookie || '').match(new RegExp('(?:^|;\\s*)' + COOKIE + '=([^;]+)')); return m ? decodeURIComponent(m[1]) : ''; }
function loggedIn(req) {
  if (!secret()) return false;
  const [exp, mac] = cookie(req).split('.');
  if (!exp || !mac || Number(exp) < Date.now()) return false;
  const want = sign('v1:' + exp + ':' + crypto.createHash('sha256').update(PASSORD() || '').digest('hex').slice(0, 16));
  return want.length === mac.length && crypto.timingSafeEqual(Buffer.from(want), Buffer.from(mac));
}
async function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  let s = ''; for await (const c of req) { s += c; if (s.length > 4096) break; }
  try { return JSON.parse(s || '{}'); } catch { return {}; }
}
async function va(kind, params) {
  const u = new URL('https://api.vercel.com/v1/query/web-analytics/visits/' + kind);
  for (const [k, v] of Object.entries(params)) (Array.isArray(v) ? v : [v]).forEach(x => u.searchParams.append(k, x));
  u.searchParams.set('teamId', TEAM);
  const r = await fetch(u, { headers: { Authorization: 'Bearer ' + process.env.VERCEL_ACCESS_TOKEN }, signal: AbortSignal.timeout(12000) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(d?.error?.message || ('Vercel svarte med kode ' + r.status)); e.status = r.status; throw e; }
  return d;
}
// Daily aggregation supports at most 62 days per request. Split long
// ranges at a UTC day boundary; Vercel may return the boundary in both.
async function timeline(base, grain, days) {
  const params = { ...base, by: grain, limit: '100' };
  if (days <= 60 || grain !== 'day') return va('aggregate', params);
  const mid = new Date(new Date(base.since).getTime() + Math.floor(days / 2) * 864e5);
  mid.setUTCHours(0, 0, 0, 0);
  const split = mid.toISOString();
  const chunks = await Promise.all([
    va('aggregate', { ...params, until: split }),
    va('aggregate', { ...params, since: split }),
  ]);
  const data = new Map();
  for (const chunk of chunks) {
    if (!Array.isArray(chunk.data)) throw new Error('Mangler grafdata fra Vercel');
    for (const row of chunk.data) data.set(row.timestamp, row);
  }
  return { data: [...data.values()].sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp)) };
}
module.exports = async (req, res) => {
  const a = String(req.query?.a || new URL(req.url, 'http://x').searchParams.get('a') || '');
  try {
    if (a === 'login' && req.method === 'POST') {
      if (!PASSORD() || !secret()) return send(res, 503, { error: 'Innloggingen er ikke satt opp ennå (TRAFIKK_PASSORD mangler i Vercel).' });
      const b = await readBody(req);
      const got = crypto.createHash('sha256').update(String(b.password || '')).digest(), want = crypto.createHash('sha256').update(PASSORD()).digest();
      if (!crypto.timingSafeEqual(got, want)) { await new Promise(r => setTimeout(r, 800)); return send(res, 401, { error: 'Feil passord.' }); }
      const exp = String(Date.now() + 30 * 864e5);
      const mac = sign('v1:' + exp + ':' + crypto.createHash('sha256').update(PASSORD()).digest('hex').slice(0, 16));
      res.setHeader('Set-Cookie', `${COOKIE}=${exp}.${mac}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${30 * 86400}`);
      return send(res, 200, { ok: true });
    }
    if (a === 'logout' && req.method === 'POST') { res.setHeader('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`); return send(res, 200, { ok: true }); }
    if (!loggedIn(req)) return send(res, 401, { error: 'Logg inn.' });
    if (a === 'sites') return send(res, 200, { sites: SITES.map(({ id, name, domain }) => ({ id, name, domain })) });
    if (a === 'overview' && req.method === 'GET') {
      if (!process.env.VERCEL_ACCESS_TOKEN) return send(res, 503, { error: 'VERCEL_ACCESS_TOKEN mangler i Vercel.' });
      const q = new URL(req.url, 'http://x').searchParams;
      const days = [1, 7, 30, 90].includes(Number(q.get('days'))) ? Number(q.get('days')) : 7;
      const until = new Date(), since = new Date(until.getTime() - days * 864e5);
      const prev = new Date(since.getTime() - days * 864e5), grain = days === 1 ? 'hour' : 'day';
      const rows = await Promise.all(SITES.map(async s => {
        const base = { projectId: s.id, since: since.toISOString(), until: until.toISOString() };
        const [c, p, t] = await Promise.allSettled([
          va('count', { ...base, until: dayEnd(until) }),
          va('count', { projectId: s.id, since: prev.toISOString(), until: since.toISOString() }),
          timeline(base, grain, days),
        ]);
        if (c.status === 'rejected') return { ...s, error: c.reason.status === 403 ? 'Ingen tilgang' : c.reason.message };
        if (t.status === 'rejected') return { ...s, error: 'Kunne ikke hente grafdata: ' + t.reason.message };
        return { ...s, count: c.value.data, prev: p.status === 'fulfilled' ? p.value.data : null, timeline: t.value.data };
      }));
      if (rows.every(r => r.error)) return send(res, 502, { error: rows[0].error === 'Ingen tilgang' ? 'Nøkkelen (VERCEL_ACCESS_TOKEN) har ikke tilgang til teamet.' : rows[0].error });
      return send(res, 200, { days, grain, since: since.toISOString(), until: until.toISOString(), sites: rows });
    }
    if (a === 'data' && req.method === 'GET') {
      if (!process.env.VERCEL_ACCESS_TOKEN) return send(res, 503, { error: 'VERCEL_ACCESS_TOKEN mangler i Vercel.' });
      const q = new URL(req.url, 'http://x').searchParams;
      const site = SITES.find(s => s.id === q.get('site')) || SITES[0];
      const days = [1, 7, 30, 90].includes(Number(q.get('days'))) ? Number(q.get('days')) : 7;
      const until = new Date(); const since = new Date(until.getTime() - days * 864e5);
      const base = { projectId: site.id, since: since.toISOString(), until: until.toISOString() };
      const grain = days === 1 ? 'hour' : 'day';
      const parts = await Promise.allSettled([
        va('count', { ...base, until: dayEnd(until) }),
        va('count', { projectId: site.id, since: new Date(since.getTime() - days * 864e5).toISOString(), until: base.since }),
        timeline(base, grain, days),
        va('aggregate', { ...base, by: 'requestPath', limit: '12' }),
        va('aggregate', { ...base, by: 'referrerHostname', limit: '10' }),
        va('aggregate', { ...base, by: 'country', limit: '8' }),
        va('aggregate', { ...base, by: 'deviceType', limit: '4' }),
        va('aggregate', { ...base, by: 'utmSource', limit: '8' }),
      ]);
      if (parts[2].status === 'rejected') return send(res, 502, { error: 'Kunne ikke hente grafdata: ' + parts[2].reason.message });
      const val = i => parts[i] && parts[i].status === 'fulfilled' ? parts[i].value.data : null;
      const err = parts.find(p => p.status === 'rejected');
      if (parts.every(p => p.status === 'rejected')) return send(res, err.reason.status === 403 ? 403 : 502, { error: err.reason.status === 403 ? 'Nøkkelen (VERCEL_ACCESS_TOKEN) har ikke tilgang til teamet.' : err.reason.message });
      return send(res, 200, { site, days, grain, since: base.since, until: base.until, count: val(0), prev: val(1), timeline: val(2) || [], pages: val(3) || [], referrers: val(4) || [], countries: val(5) || [], devices: val(6) || [], utm: val(7) || [] });
    }
    return send(res, 404, { error: 'Ukjent handling.' });
  } catch (e) { return send(res, 502, { error: 'Klarte ikke å hente tall: ' + (e.message || 'ukjent feil') }); }
};
