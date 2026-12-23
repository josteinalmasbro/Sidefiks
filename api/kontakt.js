'use strict';
const crypto = require('node:crypto');
const { put, list, get, head, BlobNotFoundError } = require('@vercel/blob');
const ALLOWED = ['Gratis førsteutkast','Ny nettside','Oppgradere eksisterende nettside','Nettbutikk','Booking og billetter','Nyhetsbrev','SMS-varsler','Flere språk','Admin og drift','Festivalbudsjett og billettsalg','Skjerminnhold og QR-koder','Trafikk og statistikk','Annet'];
const origins = new Set(['https://sidefiks.no','https://www.sidefiks.no']);
const secret = () => process.env.TRAFIKK_SECRET || '';
const pw = () => process.env.TRAFIKK_PASSORD || process.env.Trafikk_passord || '';
const hmac = v => crypto.createHmac('sha256',secret()).update(v).digest('hex');
function loggedIn(req) {
  if (!secret() || !pw()) return false;
  const m = String(req.headers.cookie || '').match(/(?:^|;\s*)sf_trafikk=([^;]+)/);
  let exp, mac;
  try { [exp,mac] = decodeURIComponent(m?.[1] || '').split('.'); } catch { return false; }
  if (!/^\d+$/.test(exp || '') || Number(exp) < Date.now() || !mac) return false;
  const want = crypto.createHmac('sha256',secret()).update('v1:'+exp+':'+crypto.createHash('sha256').update(pw()).digest('hex').slice(0,16)).digest('base64url');
  return Buffer.byteLength(want)===Buffer.byteLength(mac) && crypto.timingSafeEqual(Buffer.from(want),Buffer.from(mac));
}
function send(res, status,data) {
  res.statusCode=status;res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('Cache-Control','no-store');res.setHeader('X-Robots-Tag','noindex');res.setHeader('X-Content-Type-Options','nosniff');res.end(JSON.stringify(data));
}
const field=(v,max)=>typeof v==='string'?v.trim().slice(0,max):'';
const emailOK=v=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
async function read(req) {
  if (Number(req.headers['content-length'])>16000) throw Error('too large');
  if(req.body && typeof req.body==='object'){if(Buffer.byteLength(JSON.stringify(req.body))>16000)throw Error('too large');return req.body;}
  let s=''; for await(const c of req) {s+=c;if(Buffer.byteLength(s)>16000)throw Error('too large');}
  return JSON.parse(s||'{}');
}
const exists = async pathname => {try {await head(pathname);return true;}catch(e){if(e instanceof BlobNotFoundError)return false;throw e;}};
async function listInquiries() {
  const blobs=[];let cursor;do {const page=await list({prefix:'inquiries/',limit:1000,...(cursor?{cursor}:{})});blobs.push(...page.blobs);cursor=page.hasMore?page.cursor:null;}while(cursor);
  const selected=blobs.filter(v=>v.pathname.endsWith('.json')).sort((a,b)=>+new Date(b.uploadedAt)-+new Date(a.uploadedAt)).slice(0,60);
  const entries=[];
  for(let i=0;i<selected.length;i+=10) {
    const records=await Promise.all(selected.slice(i,i+10).map(async b=>{
      const result=await get(b.pathname,{access:'private'});
      if(!result||result.statusCode!==200)throw Error('Kunne ikke lese henvendelse');
      return new Response(result.stream).json();
    }));
    entries.push(...records);
  }
  return entries;
}
module.exports = async (req,res)=>{
  if(!secret()||!process.env.BLOB_READ_WRITE_TOKEN)return send(res,503,{error:'Mottaket er midlertidig utilgjengelig. Prøv igjen eller send e-post til hei@sidefiks.no.'});
  try {
    if(req.method==='GET'){
      if(!loggedIn(req))return send(res,401,{error:'Logg inn.'});
      return send(res,200,{inquiries:await listInquiries()});
    }
    if(req.method!=='POST')return send(res,405,{error:'Ugyldig metode.'});
    if(!origins.has(req.headers.origin)||!String(req.headers['content-type']||'').startsWith('application/json'))return send(res,403,{error:'Ugyldig forespørsel.'});
    let b;
    try{b=await read(req);}catch{return send(res,400,{error:'Ugyldig eller for lang melding.'});}
    if(!b||typeof b!=='object'||Array.isArray(b))return send(res,400,{error:'Ugyldig melding.'});
    if(b.fax)return send(res,400,{error:'Ugyldig skjema.'});
    const name=field(b.name,100),email=field(b.email,254).toLowerCase(),company=field(b.company,150),phone=field(b.phone,50),message=field(b.message,3000),websiteRaw=field(b.website,250);
    const interests=Array.isArray(b.interests)?[...new Set(b.interests.filter(v=>ALLOWED.includes(v)))]:[];
    if(!name||!emailOK(email)||!message)return send(res,400,{error:'Fyll inn navn, gyldig e-post og melding.'});
    let website='';
    if(websiteRaw){try{const u=new URL(/^https?:\/\//i.test(websiteRaw)?websiteRaw:'https://'+websiteRaw);if(!['http:','https:'].includes(u.protocol)||!u.hostname.includes('.')||u.username||u.password||/\s/.test(websiteRaw))throw Error();website=u.href;}catch{return send(res,400,{error:'Legg inn en gyldig nettadresse.'});}}
    if(interests.includes('Oppgradere eksisterende nettside')&&!website)return send(res,400,{error:'Legg inn adressen til nettsiden du vil oppgradere.'});
    const date=new Date().toISOString().slice(0,10);
    const id=hmac('contact:'+date+':'+JSON.stringify({name,email,company,phone,message,website,interests:interests.slice().sort()})).slice(0,32);
    const pathname='inquiries/'+date+'/'+id+'.json';
    if(await exists(pathname))return send(res,200,{ok:true});
    // Private short-lived rate slots; hash source address and never store it directly.
    const source=String(req.headers['x-vercel-forwarded-for']||req.headers['x-forwarded-for']||req.socket?.remoteAddress||'unknown').split(',')[0].trim();
    const bucket=hmac('contact-rate:'+source+':'+Math.floor(Date.now()/600000)).slice(0,32);
    let allowed=false;
    for(let slot=0;slot<3;slot++){
      const marker='rate/'+bucket+'/'+slot;
      if(await exists(marker))continue;
      try{await put(marker,'1',{access:'private',addRandomSuffix:false,allowOverwrite:false,ttlDays:1});allowed=true;break;}
      catch(e){if(await exists(marker))continue;throw e;}
    }
    if(!allowed)return send(res,429,{error:'For mange forespørsler. Vent litt eller send e-post.'});
    const record={id,receivedAt:new Date().toISOString(),name,email,company,phone,message,website,interests};
    try{await put(pathname,JSON.stringify(record),{access:'private',addRandomSuffix:false,allowOverwrite:false,contentType:'application/json; charset=utf-8'});}catch(e){if(!await exists(pathname))throw e;}
    return send(res,200,{ok:true});
  } catch { return send(res,503,{error:'Kunne ikke fullføre. Prøv igjen eller kontakt hei@sidefiks.no.'}); }
};
