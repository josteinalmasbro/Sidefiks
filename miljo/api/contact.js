'use strict';
const { sendEmail, brandedEmail, paragraph } = require('../lib/mail');
const { esc } = require('../lib/render');
const { getLive } = require('../lib/content');
const submissions = require('../lib/submissions');
const { sendJson, readJson, sameOrigin, clientIp } = require('../lib/http');

const rateLimits = new Map();
const topicNames = {
  garden: 'Hage og uteområde',
  groundworks: 'Grunnarbeider',
  stone: 'Murer, trapper og steinlegging',
  play: 'Lekeplass og fallunderlag',
  other: 'Annet'
};
const topicNamesEn = {
  garden: 'Garden and outdoor area',
  groundworks: 'Groundworks',
  stone: 'Walls, steps and paving',
  play: 'Playground and safety surfacing',
  other: 'Other'
};

function text(value, max) {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, max);
}

function limited(ip) {
  const now = Date.now();
  const prior = rateLimits.get(ip);
  if (prior && now - prior.time < 60000 && prior.count >= 5) return true;
  if (rateLimits.size > 1000) rateLimits.clear();
  rateLimits.set(ip, prior && now - prior.time < 60000 ? { time: prior.time, count: prior.count + 1 } : { time: now, count: 1 });
  return false;
}

async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return sendJson(res, 405, { error: 'Method not allowed' });
  }
  if (!sameOrigin(req)) return sendJson(res, 403, { error: 'Invalid origin' });
  if (Number(req.headers['content-length'] || 0) > 8000) return sendJson(res, 413, { error: 'Request too large' });

  let body;
  try {
    body = await readJson(req, 8000);
  } catch {
    return sendJson(res, 400, { error: 'Invalid request' });
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return sendJson(res, 400, { error: 'Invalid request' });
  if (limited(clientIp(req))) return sendJson(res, 429, { error: 'Too many requests' });
  if (text(body.website, 200)) return sendJson(res, 200, { success: true });

  const name = text(body.name, 100).replace(/[\r\n\t]+/g, ' ');
  const email = text(body.email, 254).replace(/[\r\n\t]+/g, '').toLowerCase();
  const phone = text(body.phone, 40).replace(/[\r\n\t]+/g, ' ');
  const message = text(body.message, 3000).replace(/\r\n?/g, '\n');
  const topicKey = text(body.topic, 30);
  const topic = topicNames[topicKey] || '';
  const isEnglish = body.language === 'en';
  if (name.length < 2 || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email) || message.length < 10) {
    return sendJson(res, 400, { error: 'Please check the required fields' });
  }

  const { content } = await getLive();
  const contact = content.contact;
  const to = process.env.CONTACT_TO_EMAIL || 'arnt@m-le.no';

  // Keep a copy for the admin page (deleted automatically after 12 months).
  let savedId = null;
  try {
    savedId = await submissions.save({ name, email, phone, topic, message, language: isEnglish ? 'en' : 'nb', handled: false });
  } catch (error) {
    console.error('Could not store enquiry', error);
  }
  await submissions.prune().catch(error => console.error('Prune failed', error));

  const internalText = [
    'Ny henvendelse fra nettsiden',
    '',
    `Navn: ${name}`,
    `E-post: ${email}`,
    `Telefon: ${phone || 'Ikke oppgitt'}`,
    `Gjelder: ${topic || 'Ikke valgt'}`,
    '',
    'Melding:',
    message,
    '',
    'Alle henvendelser finnes også på https://m-le.no/admin'
  ].join('\n');

  const signature = [
    'Miljø og Landskapsentreprenørene AS',
    [contact.phoneDisplay || contact.phone, contact.email].filter(Boolean).join(' · '),
    [contact.addressLine1, contact.addressLine2].filter(Boolean).join(' · '),
    'https://m-le.no/'
  ].filter(Boolean).join('\n');
  const confirmationText = isEnglish
    ? `Hello ${name},\n\nThank you for getting in touch with Miljø og Landskapsentreprenørene AS. We have received your enquiry and will get back to you as soon as we can.\n\nKind regards,\n${signature}`
    : `Hei ${name},\n\nTakk for at du tok kontakt med Miljø og Landskapsentreprenørene AS. Vi har mottatt henvendelsen din og følger opp så snart vi kan.\n\nVennlig hilsen,\n${signature}`;

  const topicShown = isEnglish ? (topicNamesEn[topicKey] || '') : topic;
  const topicBlock = topicShown
    ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background:#f3f1e9;border-left:3px solid #526d3e;margin:0 0 20px"><tr><td style="padding:14px 16px"><div style="font-size:10px;letter-spacing:1px;text-transform:uppercase;color:#616858;margin-bottom:5px">${isEnglish ? 'Topic' : 'Gjelder'}</div><div style="font-size:14px;color:#2d352a">${esc(topicShown)}</div></td></tr></table>`
    : '';
  const confirmationHtml = brandedEmail({
    lang: isEnglish ? 'en' : 'nb',
    heading: isEnglish ? 'We have received your enquiry' : 'Vi har mottatt henvendelsen din',
    contact,
    blocks: paragraph(isEnglish ? `Hello ${esc(name)},` : `Hei ${esc(name)},`)
      + paragraph(isEnglish
        ? 'Thank you for getting in touch. We will review your enquiry and get back to you as soon as we can.'
        : 'Takk for at du tok kontakt. Vi ser gjennom henvendelsen og følger opp så snart vi kan.')
      + topicBlock
      + `<p style="font-size:13px;line-height:1.6;color:#616858;margin:8px 0 28px">${isEnglish ? 'If you need to add something, reply to this email.' : 'Hvis du vil legge til noe, kan du svare på denne e-posten.'}</p>`
      + `<p style="font-size:14px;line-height:1.6;margin:0">${isEnglish ? 'Kind regards,' : 'Vennlig hilsen,'}<br><strong style="color:#25371f">Miljø og Landskapsentreprenørene AS</strong></p>`
  });

  const results = await Promise.allSettled([
    sendEmail({ to, replyTo: email, subject: `Nettsidehenvendelse: ${name}`, text: internalText }),
    sendEmail({ to: email, replyTo: contact.email || undefined, subject: isEnglish ? 'We have received your enquiry' : 'Vi har mottatt henvendelsen din', text: confirmationText, html: confirmationHtml })
  ]);
  const notified = results[0].status === 'fulfilled';
  if (savedId) submissions.update(savedId, { emailed: notified }).catch(() => {});
  if (!notified && !savedId) return sendJson(res, 502, { error: 'Email delivery failed' });
  return sendJson(res, 200, { success: true });
}

module.exports = handler;
