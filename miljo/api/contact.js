'use strict';

const rateLimits = new Map();
const topicNames = {
  garden: 'Hage og uteområde',
  groundworks: 'Grunnarbeider',
  stone: 'Murer, trapper og steinlegging',
  play: 'Lekeplass og fallunderlag',
  other: 'Annet'
};

function text(value, max) {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, max);
}

function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);
}

async function sendEmail({ apiKey, from, to, subject, textBody, html, replyTo }) {
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      from,
      to: [to],
      subject,
      text: textBody,
      ...(html ? { html } : {}),
      ...(replyTo ? { reply_to: replyTo } : {})
    }),
    signal: AbortSignal.timeout(10000)
  });
  if (!response.ok) throw new Error('Email delivery failed');
}

function confirmationMarkup(name, topic, isEnglish) {
  const safeName = escapeHTML(name);
  const safeTopic = topic ? escapeHTML(topic) : '';
  const heading = isEnglish ? 'We have received your enquiry' : 'Vi har mottatt henvendelsen din';
  const greeting = isEnglish ? `Hello ${safeName},` : `Hei ${safeName},`;
  const paragraph = isEnglish
    ? 'Thank you for getting in touch. We will review your enquiry and get back to you as soon as we can.'
    : 'Takk for at du tok kontakt. Vi ser gjennom henvendelsen og følger opp så snart vi kan.';
  const topicLabel = isEnglish ? 'Topic' : 'Gjelder';
  const signoff = isEnglish ? 'Kind regards,' : 'Vennlig hilsen,';
  const company = 'Miljø og Landskapsentreprenørene AS';
  const replyLine = isEnglish ? 'If you need to add something, reply to this email.' : 'Hvis du vil legge til noe, kan du svare på denne e-posten.';
  const address = 'Lundamovegen 445 · 7232 Lundamo';
  const phone = '918 53 666';
  const websiteLabel = isEnglish ? 'Visit our website' : 'Besøk nettsiden vår';
  return `<!doctype html><html lang="${isEnglish ? 'en' : 'nb'}"><body style="margin:0;padding:32px 12px;background:#f3f1e9;font-family:Arial,Helvetica,sans-serif;color:#2d352a"><table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%"><tr><td align="center"><table role="presentation" cellpadding="0" cellspacing="0" border="0" width="600" style="width:100%;max-width:600px;background:#ffffff;border-radius:8px;overflow:hidden"><tr><td style="background:#25371f;padding:28px 32px;border-bottom:5px solid #906743"><div style="font-family:Georgia,'Times New Roman',serif;color:#ffffff;font-size:20px;line-height:1.25">Miljø og Landskapsentreprenørene</div><div style="color:#dce4d3;font-size:11px;letter-spacing:2px;text-transform:uppercase;margin-top:8px">Fra idé til virkelighet</div></td></tr><tr><td style="padding:34px 32px 24px"><div style="width:42px;height:4px;background:#526d3e;margin-bottom:20px"></div><h1 style="font-family:Georgia,'Times New Roman',serif;font-size:30px;font-weight:400;line-height:1.2;color:#25371f;margin:0 0 20px">${heading}</h1><p style="font-size:15px;line-height:1.65;margin:0 0 12px">${greeting}</p><p style="font-size:15px;line-height:1.65;margin:0 0 24px">${paragraph}</p>${safeTopic ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background:#f3f1e9;border-left:3px solid #526d3e"><tr><td style="padding:14px 16px"><div style="font-size:10px;letter-spacing:1px;text-transform:uppercase;color:#616858;margin-bottom:5px">${topicLabel}</div><div style="font-size:14px;color:#2d352a">${safeTopic}</div></td></tr></table>` : ''}<p style="font-size:13px;line-height:1.6;color:#616858;margin:24px 0 28px">${replyLine}</p><p style="font-size:14px;line-height:1.6;margin:0">${signoff}<br><strong style="color:#25371f">${company}</strong></p></td></tr><tr><td style="background:#f3f1e9;padding:22px 32px;color:#616858;font-size:12px;line-height:1.8"><div><a href="tel:+4791853666" style="color:#526d3e;text-decoration:none">${phone}</a> · <a href="mailto:arnt@m-le.no" style="color:#526d3e;text-decoration:none">arnt@m-le.no</a></div><div>${address}</div><div style="margin-top:10px"><a href="https://m-le.no/" style="color:#526d3e;text-decoration:underline">${websiteLabel}</a></div></td></tr></table></td></tr></table></body></html>`;
}

async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  if (req.headers.origin) {
    try {
      if (new URL(req.headers.origin).host !== req.headers.host) {
        return res.status(403).json({ error: 'Invalid origin' });
      }
    } catch {
      return res.status(403).json({ error: 'Invalid origin' });
    }
  }

  const length = Number(req.headers['content-length'] || 0);
  if (length > 8000) return res.status(413).json({ error: 'Request too large' });

  let body;
  try {
    body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
    if (Buffer.isBuffer(body)) body = JSON.parse(body.toString('utf8'));
  } catch {
    return res.status(400).json({ error: 'Invalid request' });
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return res.status(400).json({ error: 'Invalid request' });
  }

  const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown').split(',')[0].trim();
  const now = Date.now();
  const prior = rateLimits.get(ip);
  if (prior && now - prior.time < 60000 && prior.count >= 5) {
    return res.status(429).json({ error: 'Too many requests' });
  }
  if (rateLimits.size > 1000) rateLimits.clear();
  rateLimits.set(ip, prior && now - prior.time < 60000
    ? { time: prior.time, count: prior.count + 1 }
    : { time: now, count: 1 });

  if (text(body.website, 200)) return res.status(200).json({ success: true });

  const name = text(body.name, 100).replace(/[\r\n\t]+/g, ' ');
  const email = text(body.email, 254).replace(/[\r\n\t]+/g, '').toLowerCase();
  const phone = text(body.phone, 40).replace(/[\r\n\t]+/g, ' ');
  const message = text(body.message, 3000).replace(/\r\n?/g, '\n');
  const topic = topicNames[text(body.topic, 30)] || '';
  const isEnglish = body.language === 'en';
  if (name.length < 2 || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email) || message.length < 10) {
    return res.status(400).json({ error: 'Please check the required fields' });
  }

  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.CONTACT_FROM_EMAIL;
  const to = process.env.CONTACT_TO_EMAIL || 'arnt@m-le.no';
  if (!apiKey || !from) return res.status(503).json({ error: 'Contact form is not configured' });

  const internalText = [
    'Ny henvendelse fra nettsiden',
    '',
    `Navn: ${name}`,
    `E-post: ${email}`,
    `Telefon: ${phone || 'Ikke oppgitt'}`,
    `Gjelder: ${topic || 'Ikke valgt'}`,
    '',
    'Melding:',
    message
  ].join('\n');
  const confirmationText = isEnglish
    ? `Hello ${name},\n\nThank you for getting in touch with Miljø og Landskapsentreprenørene AS. We have received your enquiry and will get back to you as soon as we can.\n\nKind regards,\nMiljø og Landskapsentreprenørene AS\n918 53 666 · arnt@m-le.no\nLundamovegen 445 · 7232 Lundamo\nhttps://m-le.no/`
    : `Hei ${name},\n\nTakk for at du tok kontakt med Miljø og Landskapsentreprenørene AS. Vi har mottatt henvendelsen din og følger opp så snart vi kan.\n\nVennlig hilsen,\nMiljø og Landskapsentreprenørene AS\n918 53 666 · arnt@m-le.no\nLundamovegen 445 · 7232 Lundamo\nhttps://m-le.no/`;

  try {
    await Promise.all([
      sendEmail({
        apiKey, from, to, replyTo: email,
        subject: `Nettsidehenvendelse: ${name}`,
        textBody: internalText
      }),
      sendEmail({
        apiKey, from, to: email,
        subject: isEnglish ? 'We have received your enquiry' : 'Vi har mottatt henvendelsen din',
        textBody: confirmationText,
        html: confirmationMarkup(name, topic, isEnglish)
      })
    ]);
    return res.status(200).json({ success: true });
  } catch {
    return res.status(502).json({ error: 'Email delivery failed' });
  }
}

module.exports = handler;
