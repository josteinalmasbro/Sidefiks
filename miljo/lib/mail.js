'use strict';
const { esc } = require('./render');

async function sendEmail({ to, subject, text, html, replyTo, from: fromOverride }) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = fromOverride || process.env.CONTACT_FROM_EMAIL;
  if (!apiKey || !from) {
    if (process.env.LOCAL_STORE_DIR) {
      console.log(`[local mail] to=${to} subject=${subject}\n${text}`);
      return;
    }
    throw new Error('Email is not configured');
  }
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from,
      to: [to],
      subject,
      text,
      ...(html ? { html } : {}),
      ...(replyTo ? { reply_to: replyTo } : {})
    }),
    signal: AbortSignal.timeout(10000)
  });
  if (!response.ok) throw new Error('Email delivery failed');
}

/** Branded HTML email. `blocks` is trusted HTML built by the caller (escape user values first). */
function brandedEmail({ lang = 'nb', heading, blocks, contact }) {
  const c = contact || {};
  const contactLine = [
    c.phone ? `<a href="tel:${esc(c.phone)}" style="color:#526d3e;text-decoration:none">${esc(c.phoneDisplay || c.phone)}</a>` : '',
    c.email ? `<a href="mailto:${esc(c.email)}" style="color:#526d3e;text-decoration:none">${esc(c.email)}</a>` : ''
  ].filter(Boolean).join(' · ');
  const address = [c.addressLine1, c.addressLine2].filter(Boolean).map(esc).join(' · ');
  const websiteLabel = lang === 'en' ? 'Visit our website' : 'Besøk nettsiden vår';
  return `<!doctype html><html lang="${lang}"><body style="margin:0;padding:32px 12px;background:#f3f1e9;font-family:Arial,Helvetica,sans-serif;color:#2d352a"><table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%"><tr><td align="center"><table role="presentation" cellpadding="0" cellspacing="0" border="0" width="600" style="width:100%;max-width:600px;background:#ffffff;border-radius:8px;overflow:hidden"><tr><td style="background:#25371f;padding:28px 32px;border-bottom:5px solid #906743"><div style="font-family:Georgia,'Times New Roman',serif;color:#ffffff;font-size:20px;line-height:1.25">Miljø og Landskapsentreprenørene</div><div style="color:#dce4d3;font-size:11px;letter-spacing:2px;text-transform:uppercase;margin-top:8px">Fra idé til virkelighet</div></td></tr><tr><td style="padding:34px 32px 24px"><div style="width:42px;height:4px;background:#526d3e;margin-bottom:20px"></div><h1 style="font-family:Georgia,'Times New Roman',serif;font-size:30px;font-weight:400;line-height:1.2;color:#25371f;margin:0 0 20px">${esc(heading)}</h1>${blocks}</td></tr><tr><td style="background:#f3f1e9;padding:22px 32px;color:#616858;font-size:12px;line-height:1.8">${contactLine ? `<div>${contactLine}</div>` : ''}${address ? `<div>${address}</div>` : ''}<div style="margin-top:10px"><a href="https://m-le.no/" style="color:#526d3e;text-decoration:underline">${websiteLabel}</a></div></td></tr></table></td></tr></table></body></html>`;
}

function paragraph(html) {
  return `<p style="font-size:15px;line-height:1.65;margin:0 0 14px">${html}</p>`;
}

module.exports = { sendEmail, brandedEmail, paragraph };
