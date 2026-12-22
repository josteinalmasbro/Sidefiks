'use strict';
const { getLive } = require('../lib/content');
const { renderPage } = require('../lib/render');

module.exports = async function page(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.statusCode = 405;
    res.setHeader('Allow', 'GET, HEAD');
    return res.end();
  }
  const { content } = await getLive({ fresh: true });
  const html = renderPage(content, 'nb');
  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  // Browsers always ask again; Vercel's CDN keeps a copy for a minute so edits show up quickly.
  res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
  res.setHeader('Vercel-CDN-Cache-Control', 'max-age=60, stale-while-revalidate=600');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(req.method === 'HEAD' ? undefined : html);
};
