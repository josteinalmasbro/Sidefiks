'use strict';
const store = require('../lib/store');

const TYPES = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

module.exports = async function media(req, res) {
  const url = new URL(req.url, 'http://x');
  const file = String((req.query && req.query.file) || url.searchParams.get('file') || decodeURIComponent(url.pathname.split('/').pop() || ''));
  const match = /^([a-z0-9-]+)\.(jpg|jpeg|png|webp)$/i.exec(file);
  if (!match) {
    res.statusCode = 404;
    return res.end('Not found');
  }
  const item = await store.read(`media/${file}`);
  if (!item) {
    res.statusCode = 404;
    res.setHeader('Cache-Control', 'no-store');
    return res.end('Not found');
  }
  res.statusCode = 200;
  res.setHeader('Content-Type', TYPES[match[2].toLowerCase()]);
  // File names are random and never reused, so the image can be cached for a long time.
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(item.body);
};
