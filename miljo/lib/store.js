'use strict';
/*
 * Small storage layer on top of a private Vercel Blob store.
 * Locally (LOCAL_STORE_DIR set) the same calls read and write plain files,
 * so the site and the admin can be tested without a Blob store.
 */
const fs = require('fs');
const path = require('path');

const localDir = process.env.LOCAL_STORE_DIR;

function safeKey(key) {
  if (typeof key !== 'string' || !/^[a-z0-9][a-z0-9/_.-]{0,200}$/i.test(key) || key.includes('..')) {
    throw new Error('Invalid storage key');
  }
  return key;
}

let blob;
function blobApi() {
  if (!blob) blob = require('@vercel/blob');
  return blob;
}

async function streamToBuffer(stream) {
  return Buffer.from(await new Response(stream).arrayBuffer());
}

/** Returns { body: Buffer, contentType, etag } or null when the key does not exist. */
async function read(key, { fresh = false } = {}) {
  safeKey(key);
  if (localDir) {
    const file = path.join(localDir, key);
    if (!fs.existsSync(file)) return null;
    const meta = fs.existsSync(file + '.meta') ? JSON.parse(fs.readFileSync(file + '.meta', 'utf8')) : {};
    return { body: fs.readFileSync(file), contentType: meta.contentType || 'application/octet-stream', etag: String(fs.statSync(file).mtimeMs) };
  }
  let result;
  try {
    result = await blobApi().get(key, { access: 'private', useCache: !fresh });
  } catch (error) {
    if (error && error.name === 'BlobNotFoundError') return null;
    throw error;
  }
  if (!result || result.statusCode !== 200) return null;
  return { body: await streamToBuffer(result.stream), contentType: result.blob.contentType, etag: result.blob.etag };
}

async function readJson(key, options) {
  const item = await read(key, options);
  return item ? JSON.parse(item.body.toString('utf8')) : null;
}

async function write(key, body, contentType) {
  safeKey(key);
  if (localDir) {
    const file = path.join(localDir, key);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, body);
    fs.writeFileSync(file + '.meta', JSON.stringify({ contentType }));
    return;
  }
  await blobApi().put(key, body, {
    access: 'private',
    contentType,
    addRandomSuffix: false,
    allowOverwrite: true,
    cacheControlMaxAge: 60
  });
}

async function writeJson(key, value) {
  await write(key, Buffer.from(JSON.stringify(value)), 'application/json');
}

/** Lists keys under a prefix: [{ key, uploadedAt: Date, size }] */
async function list(prefix) {
  safeKey(prefix);
  if (localDir) {
    const dir = path.join(localDir, prefix);
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir)
      .filter(name => !name.endsWith('.meta'))
      .map(name => {
        const stat = fs.statSync(path.join(dir, name));
        return { key: prefix + name, uploadedAt: stat.mtime, size: stat.size };
      });
  }
  const out = [];
  let cursor;
  do {
    const page = await blobApi().list({ prefix, cursor, limit: 1000 });
    page.blobs.forEach(b => out.push({ key: b.pathname, uploadedAt: new Date(b.uploadedAt), size: b.size }));
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  return out;
}

async function remove(keys) {
  const all = (Array.isArray(keys) ? keys : [keys]).map(safeKey);
  if (!all.length) return;
  if (localDir) {
    all.forEach(key => {
      const file = path.join(localDir, key);
      [file, file + '.meta'].forEach(f => { if (fs.existsSync(f)) fs.unlinkSync(f); });
    });
    return;
  }
  await blobApi().del(all);
}

module.exports = { read, readJson, write, writeJson, list, remove };
