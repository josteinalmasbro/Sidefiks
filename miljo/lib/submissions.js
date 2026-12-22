'use strict';
const crypto = require('crypto');
const store = require('./store');

const PREFIX = 'submissions/';
const KEEP_DAYS = 365;

async function save(entry) {
  const createdAt = new Date().toISOString();
  const id = `${createdAt.replace(/[:.]/g, '-')}_${crypto.randomBytes(5).toString('hex')}`;
  await store.writeJson(`${PREFIX}${id}.json`, { id, createdAt, ...entry });
  return id;
}

async function update(id, changes) {
  if (!/^[\w-]+$/.test(id || '')) throw Object.assign(new Error('Ugyldig id'), { status: 400 });
  const key = `${PREFIX}${id}.json`;
  const current = await store.readJson(key, { fresh: true });
  if (!current) return null;
  const next = { ...current, ...changes };
  await store.writeJson(key, next);
  return next;
}

/** Deletes enquiries older than 12 months. */
async function prune() {
  const cutoff = Date.now() - KEEP_DAYS * 86400e3;
  const old = (await store.list(PREFIX)).filter(item => item.uploadedAt.getTime() < cutoff).map(item => item.key);
  if (old.length) await store.remove(old);
  return old.length;
}

async function list() {
  await prune();
  const items = (await store.list(PREFIX)).sort((a, b) => (a.key < b.key ? 1 : -1)).slice(0, 300);
  const out = [];
  for (let i = 0; i < items.length; i += 10) {
    const batch = await Promise.all(items.slice(i, i + 10).map(item => store.readJson(item.key).catch(() => null)));
    batch.filter(Boolean).forEach(entry => out.push(entry));
  }
  return out;
}

async function remove(id) {
  if (!/^[\w-]+$/.test(id || '')) throw Object.assign(new Error('Ugyldig id'), { status: 400 });
  await store.remove(`${PREFIX}${id}.json`);
}

module.exports = { save, update, list, remove, prune, KEEP_DAYS };
