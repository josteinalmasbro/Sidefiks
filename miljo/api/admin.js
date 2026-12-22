'use strict';
const crypto = require('crypto');
const auth = require('../lib/auth');
const content = require('../lib/content');
const submissions = require('../lib/submissions');
const store = require('../lib/store');
const { sendEmail, brandedEmail, paragraph } = require('../lib/mail');
const { sendJson, readJson, readRaw, sameOrigin, clientIp } = require('../lib/http');

const MAX_UPLOAD = 4 * 1024 * 1024;

function actionOf(req) {
  const fromQuery = req.query && req.query.action;
  const url = new URL(req.url, 'http://x');
  return String(fromQuery || url.searchParams.get('action') || url.pathname.split('/').pop() || '');
}

function imageType(buffer) {
  if (buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'jpg';
  if (buffer.length > 8 && buffer.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buffer.length > 12 && buffer.slice(0, 4).toString() === 'RIFF' && buffer.slice(8, 12).toString() === 'WEBP') return 'webp';
  return null;
}

async function sendLoginCode(email, code) {
  const { content: site } = await content.getLive();
  await sendEmail({
    to: email,
    // Own sender, so the code is not shown as coming from the person behind the contact address.
    from: process.env.ADMIN_FROM_EMAIL || 'm-le.no nettsideadmin <noreply@m-le.no>',
    subject: `Innloggingskode: ${code}`,
    text: `Koden din for å logge inn på m-le.no/admin er: ${code}\n\nKoden gjelder i 10 minutter. Har du ikke bedt om den, kan du se bort fra denne e-posten.`,
    html: brandedEmail({
      heading: 'Innlogging til nettsiden',
      contact: site.contact,
      blocks: paragraph('Koden din for å logge inn på m-le.no/admin er:')
        + `<div style="font-size:34px;letter-spacing:8px;font-weight:700;color:#25371f;margin:6px 0 22px">${code}</div>`
        + paragraph('Koden gjelder i 10 minutter. Har du ikke bedt om den, kan du se bort fra denne e-posten.')
    })
  });
}

const publicActions = {
  async start(req, res) {
    const body = await readJson(req, 2000);
    return auth.start({ email: body.email, ip: clientIp(req), req, sendCode: sendLoginCode, forceCode: !!body.forceCode });
  },
  async device(req) {
    return { email: await auth.deviceEmail(req) };
  },
  async code(req, res) {
    const body = await readJson(req, 2000);
    return auth.verifyCode({ email: body.email, code: body.code, req, res });
  },
  async pin(req, res) {
    const body = await readJson(req, 2000);
    return auth.verifyPin({ email: body.email, pin: body.pin, req, res });
  },
  async logout(req, res) {
    auth.endSession(res);
    return { ok: true };
  }
};

const privateActions = {
  async me(req, res, email) {
    return auth.me(email, req);
  },
  async setpin(req, res, email) {
    const body = await readJson(req, 2000);
    await auth.setPin({ email, pin: String(body.pin || '') });
    return { ok: true };
  },
  async 'forget-device'(req, res, email) {
    await auth.forgetDevice({ email, req, res });
    return { ok: true };
  },
  async content(req, res, email) {
    if (req.method === 'GET') return content.getLive({ fresh: true });
    if (req.method !== 'PUT') throw Object.assign(new Error('Method not allowed'), { status: 405 });
    const body = await readJson(req, 400000);
    const record = await content.save(body.content, email, body.baseUpdatedAt);
    return record;
  },
  async history() {
    return { items: await content.history() };
  },
  async restore(req, res, email) {
    const body = await readJson(req, 2000);
    return content.restore(String(body.id || ''), email);
  },
  async upload(req) {
    if (Number(req.headers['content-length'] || 0) > MAX_UPLOAD) throw Object.assign(new Error('Bildet er for stort (maks 4 MB etter forminsking).'), { status: 413 });
    const body = await readRaw(req, MAX_UPLOAD);
    const type = imageType(body);
    if (!type) throw Object.assign(new Error('Filen er ikke et JPG-, PNG- eller WebP-bilde.'), { status: 400 });
    const name = `${new Date().toISOString().slice(0, 10)}-${crypto.randomBytes(8).toString('hex')}.${type}`;
    await store.write(`media/${name}`, body, type === 'jpg' ? 'image/jpeg' : `image/${type}`);
    return { src: `/media/${name}` };
  },
  async submissions(req) {
    if (req.method === 'GET') return { items: await submissions.list(), keepDays: submissions.KEEP_DAYS };
    const url = new URL(req.url, 'http://x');
    if (req.method === 'DELETE') {
      await submissions.remove(String((req.query && req.query.id) || url.searchParams.get('id') || ''));
      return { ok: true };
    }
    if (req.method === 'PATCH') {
      const body = await readJson(req, 2000);
      const updated = await submissions.update(String(body.id || ''), { handled: !!body.handled });
      if (!updated) throw Object.assign(new Error('Fant ikke henvendelsen'), { status: 404 });
      return updated;
    }
    throw Object.assign(new Error('Method not allowed'), { status: 405 });
  }
};

module.exports = async function admin(req, res) {
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  const action = actionOf(req);
  try {
    const changing = req.method !== 'GET' && req.method !== 'HEAD';
    if (changing && (!sameOrigin(req) || req.headers['x-mle-admin'] !== '1')) {
      return sendJson(res, 403, { error: 'Forespørselen ble avvist.' });
    }
    if (publicActions[action]) {
      if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed' });
      return sendJson(res, 200, await publicActions[action](req, res));
    }
    if (!privateActions[action]) return sendJson(res, 404, { error: 'Ukjent handling' });
    const email = auth.sessionEmail(req);
    if (!email) return sendJson(res, 401, { error: 'Du er logget ut. Logg inn på nytt.' });
    return sendJson(res, 200, await privateActions[action](req, res, email));
  } catch (error) {
    const status = error.status || 500;
    if (status >= 500) console.error(`admin ${action} failed`, error);
    return sendJson(res, status, { error: status >= 500 ? 'Noe gikk galt. Prøv igjen om litt.' : error.message });
  }
};
