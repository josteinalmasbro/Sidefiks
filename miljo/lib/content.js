'use strict';
const store = require('./store');
const defaults = require('../data/content.json');

const LIVE_KEY = 'content/live.json';
const HISTORY_PREFIX = 'content/history/';
const HISTORY_KEEP = 40;

const CATEGORIES = ['garden', 'ground', 'concrete'];
const IMAGE_RE = /^(\.\/assets\/[a-z0-9_.-]+|\/media\/[a-z0-9-]+\.(jpg|jpeg|png|webp))$/i;
const POSITION_RE = /^(left|center|right|top|bottom|\d{1,3}%)( (left|center|right|top|bottom|\d{1,3}%))?$/;
const PROJECT_TEXT = ['title', 'summary', 'description', 'alt'];

function bad(message) {
  const error = new Error(message);
  error.status = 400;
  return error;
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

/** Live content: { content, updatedAt, updatedBy } — falls back to the bundled defaults. */
async function getLive({ fresh = false } = {}) {
  try {
    const live = await store.readJson(LIVE_KEY, { fresh });
    if (live && live.content) return { ...live, content: mergeDefaults(live.content) };
  } catch (error) {
    console.error('Could not read live content, using defaults', error);
  }
  return { content: clone(defaults), updatedAt: null, updatedBy: null };
}

/* New text keys added in code later get their default value instead of disappearing. */
function mergeDefaults(content) {
  const merged = clone(content);
  ['nb', 'en'].forEach(lang => {
    merged.site[lang] = { ...defaults.site[lang], ...(merged.site[lang] || {}) };
  });
  merged.contact = { ...defaults.contact, ...(merged.contact || {}) };
  merged.images = {
    hero: { ...defaults.images.hero, ...((merged.images || {}).hero || {}) },
    about: { ...defaults.images.about, ...((merged.images || {}).about || {}) }
  };
  return merged;
}

function str(value, max, field) {
  if (typeof value !== 'string') throw bad(`Feltet «${field}» mangler`);
  const clean = value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').replace(/\r\n?/g, '\n');
  if (clean.length > max) throw bad(`Feltet «${field}» er for langt (maks ${max} tegn)`);
  return clean;
}

function httpsUrl(value, field) {
  const url = str(value, 500, field).trim();
  if (!url) return '';
  let parsed;
  try { parsed = new URL(url); } catch { throw bad(`«${field}» er ikke en gyldig lenke`); }
  if (parsed.protocol !== 'https:') throw bad(`«${field}» må starte med https://`);
  return parsed.href;
}

/** Checks and cleans content sent from the admin. Throws Error with a Norwegian message. */
function validate(input) {
  if (!input || typeof input !== 'object') throw bad('Ugyldig innhold');
  const out = { version: 1, site: { nb: {}, en: {} }, projects: [], contact: {}, images: {} };

  ['nb', 'en'].forEach(lang => {
    const source = (input.site || {})[lang] || {};
    Object.keys(defaults.site[lang]).forEach(key => {
      const fallback = defaults.site[lang][key];
      const value = key in source ? source[key] : fallback;
      if (Array.isArray(fallback)) {
        if (!Array.isArray(value) || value.length !== fallback.length) throw bad(`Ugyldig liste i «${key}»`);
        out.site[lang][key] = value.map((pair, i) => {
          if (!Array.isArray(pair) || pair.length !== 2) throw bad(`Ugyldig tjeneste ${i + 1}`);
          return [str(pair[0], 80, `Tjeneste ${i + 1} tittel`), str(pair[1], 400, `Tjeneste ${i + 1} tekst`)];
        });
      } else {
        out.site[lang][key] = str(value, key === 'serviceDetails' ? 3000 : 1200, key);
      }
    });
  });

  if (!Array.isArray(input.projects) || input.projects.length > 80) throw bad('Ugyldig prosjektliste');
  const ids = new Set();
  input.projects.forEach((project, i) => {
    const n = i + 1;
    if (!project || typeof project !== 'object') throw bad(`Ugyldig prosjekt ${n}`);
    const id = str(project.id, 60, `prosjekt ${n} id`);
    if (!/^[a-z0-9-]+$/i.test(id) || ids.has(id)) throw bad(`Ugyldig id på prosjekt ${n}`);
    ids.add(id);
    if (!CATEGORIES.includes(project.category)) throw bad(`Velg kategori for prosjekt ${n}`);
    if (!IMAGE_RE.test(project.image || '')) throw bad(`Ugyldig bilde på prosjekt ${n}`);
    const position = POSITION_RE.test(project.position || '') ? project.position : 'center';
    const clean = { id, category: project.category, image: project.image, position };
    ['nb', 'en'].forEach(lang => {
      const texts = project[lang] || {};
      clean[lang] = {};
      PROJECT_TEXT.forEach(field => {
        clean[lang][field] = str(texts[field] == null ? '' : texts[field], field === 'description' ? 1500 : 300, `prosjekt ${n} ${field}`);
      });
    });
    out.projects.push(clean);
  });

  const contact = input.contact || {};
  const phone = str(contact.phone || '', 30, 'Telefon').replace(/[^\d+]/g, '');
  if (phone && !/^\+?\d{5,15}$/.test(phone)) throw bad('Telefonnummeret ser ikke riktig ut');
  const email = str(contact.email || '', 254, 'E-post').trim();
  if (email && !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email)) throw bad('E-postadressen ser ikke riktig ut');
  out.contact = {
    phoneDisplay: str(contact.phoneDisplay || '', 40, 'Telefon (visning)').trim(),
    phone,
    email,
    addressLine1: str(contact.addressLine1 || '', 120, 'Adresse').trim(),
    addressLine2: str(contact.addressLine2 || '', 120, 'Postnummer og sted').trim(),
    facebook: httpsUrl(contact.facebook || '', 'Facebook-lenke'),
    maps: httpsUrl(contact.maps || '', 'Kartlenke')
  };

  const images = input.images || {};
  ['hero', 'about'].forEach(name => {
    const image = images[name] || {};
    if (!IMAGE_RE.test(image.src || '')) throw bad(`Ugyldig ${name === 'hero' ? 'forsidebilde' : 'om oss-bilde'}`);
    out.images[name] = { src: image.src };
    if (name === 'hero') out.images.hero.position = POSITION_RE.test(image.position || '') ? image.position : 'center';
    if (name === 'about') {
      const zoom = Number(image.zoom);
      out.images.about.zoom = zoom >= 1 && zoom <= 3 ? Math.round(zoom * 100) / 100 : 1;
    }
  });
  return out;
}

async function save(input, user, baseUpdatedAt) {
  const content = validate(input);
  const current = await store.readJson(LIVE_KEY, { fresh: true });
  if (current && baseUpdatedAt !== undefined && current.updatedAt !== baseUpdatedAt) {
    const error = new Error('Noen andre har lagret endringer i mellomtiden. Last inn siden på nytt før du lagrer.');
    error.status = 409;
    throw error;
  }
  const record = { content, updatedAt: new Date().toISOString(), updatedBy: user };
  const stamp = record.updatedAt.replace(/[:.]/g, '-');
  const who = String(user || 'ukjent').split('@')[0].toLowerCase().replace(/[^a-z0-9-]+/g, '-').slice(0, 40) || 'ukjent';
  await store.writeJson(`${HISTORY_PREFIX}${stamp}_${who}.json`, record);
  await store.writeJson(LIVE_KEY, record);
  pruneHistory().catch(error => console.error('History prune failed', error));
  return record;
}

async function history() {
  const items = await store.list(HISTORY_PREFIX);
  return items
    .map(item => {
      const name = item.key.slice(HISTORY_PREFIX.length).replace(/\.json$/, '');
      const [stamp, user] = name.split('_');
      return { id: name, user: user || '', savedAt: item.uploadedAt };
    })
    .sort((a, b) => (a.id < b.id ? 1 : -1));
}

async function pruneHistory() {
  const items = await history();
  const old = items.slice(HISTORY_KEEP).map(item => `${HISTORY_PREFIX}${item.id}.json`);
  if (old.length) await store.remove(old);
}

async function restore(id, user) {
  if (!/^[\w-]+_[a-z0-9-]+$/i.test(id || '')) throw bad('Ugyldig versjon');
  const record = await store.readJson(`${HISTORY_PREFIX}${id}.json`, { fresh: true });
  if (!record) throw bad('Fant ikke versjonen');
  return save(mergeDefaults(record.content), user);
}

module.exports = { getLive, save, history, restore, validate, defaults, CATEGORIES };
