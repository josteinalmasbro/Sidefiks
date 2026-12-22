'use strict';
/*
 * Admin login for m-le.no
 *  1. The user types an allowed email (@m-le.no or an extra address from ADMIN_EXTRA_EMAILS).
 *  2. A 6-digit code is emailed. Entering it trusts this browser (device cookie) and starts a session.
 *  3. The first time, the user picks a 4-digit PIN. Later logins on a trusted browser only need the PIN.
 * A PIN alone never works on a browser that has not been confirmed by email, and 5 wrong PINs
 * remove the trust so the email code is needed again.
 */
const crypto = require('crypto');
const store = require('./store');
const { setCookie, cookies } = require('./http');

const SESSION_COOKIE = 'mle_session';
const DEVICE_COOKIE = 'mle_device';
const SESSION_HOURS = 12;
const DEVICE_DAYS = 180;
const CODE_MINUTES = 10;
const MAX_CODE_ATTEMPTS = 5;
const MAX_PIN_FAILS = 5;
const MAX_DEVICES = 10;

function secret() {
  const value = process.env.SESSION_SECRET;
  if (value && value.length >= 32) return value;
  if (process.env.LOCAL_STORE_DIR) return 'local-development-secret-not-for-production';
  throw new Error('SESSION_SECRET is not configured');
}

function fail(message, status = 400) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function normalizeEmail(value) {
  return String(value || '').trim().toLowerCase();
}

function isAllowed(email) {
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email) || email.length > 254) return false;
  const domain = (process.env.ADMIN_EMAIL_DOMAIN || 'm-le.no').toLowerCase();
  const extra = String(process.env.ADMIN_EXTRA_EMAILS || '').split(',').map(normalizeEmail).filter(Boolean);
  return email.endsWith('@' + domain) || extra.includes(email);
}

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}
function hmac(value) {
  return crypto.createHmac('sha256', secret()).update(value).digest('base64url');
}
function equal(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

const userKey = email => `admin/users/${sha256(email).slice(0, 40)}.json`;
const codeKey = email => `admin/codes/${sha256(email).slice(0, 40)}.json`;

function hashPin(pin, salt = crypto.randomBytes(16).toString('base64url')) {
  const hash = crypto.scryptSync(pin, salt, 32, { N: 16384, r: 8, p: 1 }).toString('base64url');
  return `scrypt$${salt}$${hash}`;
}
function checkPin(pin, stored) {
  const [kind, salt, hash] = String(stored || '').split('$');
  if (kind !== 'scrypt' || !salt || !hash) return false;
  return equal(hashPin(pin, salt).split('$')[2], hash);
}

/* ---------- sessions ---------- */

function startSession(res, email) {
  const payload = Buffer.from(JSON.stringify({ e: email, exp: Date.now() + SESSION_HOURS * 3600e3 })).toString('base64url');
  setCookie(res, SESSION_COOKIE, `${payload}.${hmac(payload)}`, { maxAge: SESSION_HOURS * 3600 });
}

function endSession(res) {
  setCookie(res, SESSION_COOKIE, '', { maxAge: 0 });
}

/** Returns the logged-in email or null. */
function sessionEmail(req) {
  const value = cookies(req)[SESSION_COOKIE];
  if (!value) return null;
  const [payload, sig] = value.split('.');
  if (!payload || !sig || !equal(sig, hmac(payload))) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!data.exp || data.exp < Date.now() || !isAllowed(data.e)) return null;
    return data.e;
  } catch {
    return null;
  }
}

/* ---------- trusted devices ---------- */

function readDeviceCookie(req) {
  const [id, token, encodedEmail] = String(cookies(req)[DEVICE_COOKIE] || '').split('.');
  if (!id || !token) return null;
  let email = '';
  try { email = Buffer.from(encodedEmail || '', 'base64url').toString('utf8'); } catch {}
  return { id, token, email };
}

function findDevice(user, req) {
  const cookie = readDeviceCookie(req);
  if (!user || !cookie) return null;
  return (user.devices || []).find(d => d.id === cookie.id && equal(d.tokenHash, sha256(cookie.token))) || null;
}

function trustDevice(res, user, userAgent) {
  const id = crypto.randomBytes(9).toString('base64url');
  const token = crypto.randomBytes(32).toString('base64url');
  const now = new Date().toISOString();
  user.devices = (user.devices || [])
    .sort((a, b) => (a.lastUsedAt < b.lastUsedAt ? 1 : -1))
    .slice(0, MAX_DEVICES - 1);
  user.devices.push({ id, tokenHash: sha256(token), createdAt: now, lastUsedAt: now, pinFails: 0, agent: String(userAgent || '').slice(0, 160) });
  setCookie(res, DEVICE_COOKIE, `${id}.${token}.${Buffer.from(user.email).toString('base64url')}`, { maxAge: DEVICE_DAYS * 86400, path: '/api/admin' });
}

/* ---------- login steps ---------- */

const ipLimits = new Map();
function limitIp(ip) {
  const now = Date.now();
  const entry = ipLimits.get(ip);
  if (ipLimits.size > 2000) ipLimits.clear();
  if (!entry || now - entry.start > 3600e3) {
    ipLimits.set(ip, { start: now, count: 1 });
    return;
  }
  entry.count += 1;
  if (entry.count > 30) throw fail('For mange forsøk. Prøv igjen om en time.', 429);
}

/** If this browser is trusted for a user with a PIN, returns that email so the login can go straight to the PIN. */
async function deviceEmail(req) {
  const cookie = readDeviceCookie(req);
  if (!cookie || !isAllowed(cookie.email)) return null;
  const user = await store.readJson(userKey(cookie.email), { fresh: true });
  return user && user.pinHash && findDevice(user, req) ? cookie.email : null;
}

async function start({ email: rawEmail, ip, req, sendCode, forceCode = false }) {
  limitIp(ip);
  const email = normalizeEmail(rawEmail);
  if (!isAllowed(email)) throw fail('Bare e-postadresser som slutter på @m-le.no har tilgang.', 403);
  const user = await store.readJson(userKey(email), { fresh: true });
  if (!forceCode && user && user.pinHash && findDevice(user, req)) return { step: 'pin', email };

  const now = Date.now();
  const previous = await store.readJson(codeKey(email), { fresh: true });
  const recent = ((previous && previous.sends) || []).filter(t => now - t < 3600e3);
  const pending = previous && previous.codeHash && previous.expiresAt > now && (previous.attempts || 0) < MAX_CODE_ATTEMPTS;
  if (pending && recent.length && now - recent[recent.length - 1] < 45e3) {
    return { step: 'code', email, notice: 'Vi sendte nettopp en kode. Sjekk innboksen (og søppelpost).' };
  }
  if (recent.length >= 5) throw fail('Det er sendt mange koder den siste timen. Prøv igjen senere.', 429);

  const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  await store.writeJson(codeKey(email), {
    codeHash: hmac(`${email}:${code}`),
    expiresAt: now + CODE_MINUTES * 60e3,
    attempts: 0,
    sends: [...recent, now]
  });
  await sendCode(email, code);
  return { step: 'code', email };
}

async function verifyCode({ email: rawEmail, code, req, res }) {
  const email = normalizeEmail(rawEmail);
  if (!isAllowed(email)) throw fail('Ugyldig e-post', 403);
  const record = await store.readJson(codeKey(email), { fresh: true });
  if (!record || !record.codeHash || record.expiresAt < Date.now()) throw fail('Koden er utløpt. Be om en ny kode.', 400);
  if (record.attempts >= MAX_CODE_ATTEMPTS) throw fail('For mange feil forsøk. Be om en ny kode.', 429);
  const clean = String(code || '').replace(/\D/g, '');
  if (!equal(hmac(`${email}:${clean}`), record.codeHash)) {
    record.attempts += 1;
    await store.writeJson(codeKey(email), record);
    throw fail(record.attempts >= MAX_CODE_ATTEMPTS ? 'For mange feil forsøk. Be om en ny kode.' : 'Feil kode. Prøv igjen.', 400);
  }
  await store.writeJson(codeKey(email), { sends: record.sends || [] });

  const user = (await store.readJson(userKey(email), { fresh: true })) || { email, pinHash: null, devices: [], createdAt: new Date().toISOString() };
  trustDevice(res, user, req.headers['user-agent']);
  user.lastLoginAt = new Date().toISOString();
  await store.writeJson(userKey(email), user);
  startSession(res, email);
  return { email, needsPin: !user.pinHash };
}

async function verifyPin({ email: rawEmail, pin, req, res }) {
  const email = normalizeEmail(rawEmail);
  if (!isAllowed(email)) throw fail('Ugyldig e-post', 403);
  const user = await store.readJson(userKey(email), { fresh: true });
  const device = findDevice(user, req);
  if (!user || !user.pinHash || !device) throw fail('Denne enheten må bekreftes med e-post først.', 401);
  if (!/^\d{4}$/.test(String(pin || '')) || !checkPin(String(pin), user.pinHash)) {
    device.pinFails = (device.pinFails || 0) + 1;
    if (device.pinFails >= MAX_PIN_FAILS) {
      user.devices = user.devices.filter(d => d !== device);
      await store.writeJson(userKey(email), user);
      setCookie(res, DEVICE_COOKIE, '', { maxAge: 0, path: '/api/admin' });
      throw fail('For mange feil PIN-forsøk. Bekreft deg med e-post på nytt.', 401);
    }
    await store.writeJson(userKey(email), user);
    throw fail(`Feil PIN. ${MAX_PIN_FAILS - device.pinFails} forsøk igjen.`, 400);
  }
  device.pinFails = 0;
  device.lastUsedAt = new Date().toISOString();
  user.lastLoginAt = device.lastUsedAt;
  await store.writeJson(userKey(email), user);
  startSession(res, email);
  return { email };
}

function weakPin(pin) {
  if (/^(\d)\1{3}$/.test(pin)) return true;
  return ['0123', '1234', '2345', '3456', '4567', '5678', '6789', '9876', '8765', '7654', '6543', '5432', '4321', '3210', '1212', '2580', '1004', '2000', '1122'].includes(pin);
}

async function setPin({ email, pin }) {
  if (!/^\d{4}$/.test(String(pin || ''))) throw fail('PIN-koden må være 4 siffer.');
  if (weakPin(pin)) throw fail('Velg en PIN som er vanskeligere å gjette (ikke 1234, 0000 eller lignende).');
  const user = await store.readJson(userKey(email), { fresh: true });
  if (!user) throw fail('Fant ikke brukeren. Logg inn på nytt.', 401);
  user.pinHash = hashPin(String(pin));
  user.pinSetAt = new Date().toISOString();
  await store.writeJson(userKey(email), user);
}

async function me(email, req) {
  const user = await store.readJson(userKey(email), { fresh: true });
  return { email, hasPin: !!(user && user.pinHash) };
}

async function forgetDevice({ email, req, res }) {
  const user = await store.readJson(userKey(email), { fresh: true });
  const device = findDevice(user, req);
  if (user && device) {
    user.devices = user.devices.filter(d => d !== device);
    await store.writeJson(userKey(email), user);
  }
  setCookie(res, DEVICE_COOKIE, '', { maxAge: 0, path: '/api/admin' });
  endSession(res);
}

module.exports = { deviceEmail, start, verifyCode, verifyPin, setPin, me, sessionEmail, endSession, forgetDevice, isAllowed, normalizeEmail };
