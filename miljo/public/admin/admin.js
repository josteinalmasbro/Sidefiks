(() => {
'use strict';

/* ---------- helpers ---------- */
const app = document.getElementById('app');
const toastEl = document.getElementById('toast');

function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  Object.entries(attrs || {}).forEach(([key, value]) => {
    if (value === undefined || value === null || value === false) return;
    if (key === 'class') el.className = value;
    else if (key === 'text') el.textContent = value;
    else if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else if (key === 'value') el.value = value;
    else el.setAttribute(key, value === true ? '' : value);
  });
  children.flat().forEach(child => {
    if (child === null || child === undefined || child === false) return;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  });
  return el;
}

let toastTimer;
function toast(message, bad = false) {
  toastEl.textContent = message;
  toastEl.className = bad ? 'bad' : '';
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toastEl.hidden = true; }, bad ? 7000 : 3500);
}

async function api(action, { method = 'GET', body, raw, query = '' } = {}) {
  const headers = { 'x-mle-admin': '1' };
  let payload;
  if (raw) { headers['Content-Type'] = 'application/octet-stream'; payload = raw; }
  else if (body !== undefined) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
  const response = await fetch(`/api/admin/${action}${query}`, { method, headers, body: payload, credentials: 'same-origin' });
  let data = {};
  try { data = await response.json(); } catch {}
  if (response.status === 401 && state.email && !['start', 'code', 'pin', 'device'].includes(action)) {
    state.email = null;
    showLogin('email', 'Du er logget ut. Logg inn på nytt.');
    throw new Error('Logget ut');
  }
  if (!response.ok) throw new Error(data.error || 'Noe gikk galt. Prøv igjen.');
  return data;
}

const imgSrc = src => String(src || '').replace(/^\.\//, '/');
const clone = value => JSON.parse(JSON.stringify(value));
const fmtDate = value => new Date(value).toLocaleString('nb-NO', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const who = email => String(email || '').split('@')[0];

/* ---------- state ---------- */
const state = {
  email: null,
  hasPin: true,
  tab: 'texts',
  content: null,     // working copy
  saved: null,       // last published JSON string
  updatedAt: null,
  updatedBy: null,
  openProject: null,
  enquiries: null,
  showHandled: false
};
const dirty = () => state.content && JSON.stringify(state.content) !== state.saved;

window.addEventListener('beforeunload', event => {
  if (dirty()) { event.preventDefault(); event.returnValue = ''; }
});

/* ---------- login ---------- */
const login = { email: '', step: 'email', message: '', notice: '' };

function showLogin(step, message = '') {
  login.step = step;
  login.message = message;
  renderLogin();
}

function renderLogin() {
  const error = h('p', { class: 'error', role: 'alert', text: login.message || '' });
  if (!login.message) error.hidden = true;
  const busy = form => { form.querySelectorAll('button').forEach(b => { b.disabled = true; }); };
  const done = form => { form.querySelectorAll('button').forEach(b => { b.disabled = false; }); };
  let form;

  async function requestCode(forceCode) {
    const result = await api('start', { method: 'POST', body: { email: login.email, forceCode } });
    login.notice = result.notice || '';
    showLogin(result.step, '');
  }

  if (login.step === 'email') {
    const input = h('input', { type: 'email', id: 'email', autocomplete: 'email', required: true, value: login.email, placeholder: 'navn@m-le.no' });
    form = h('form', {
      onsubmit: async e => {
        e.preventDefault(); busy(form);
        login.email = input.value.trim().toLowerCase();
        try { await requestCode(false); } catch (err) { done(form); showLogin('email', err.message); }
      }
    },
      h('h1', { text: 'Logg inn' }),
      h('p', { class: 'hint', text: 'For deg med e-postadresse på @m-le.no. Første gang får du en kode på e-post, og så lager du en 4-sifret PIN.' }),
      h('div', {}, h('label', { for: 'email', text: 'E-postadresse' }), input),
      error,
      h('button', { class: 'btn', type: 'submit', text: 'Fortsett' }));
    setTimeout(() => input.focus());
  }

  if (login.step === 'code') {
    const input = h('input', { id: 'code', class: 'code-input', inputmode: 'numeric', autocomplete: 'one-time-code', pattern: '[0-9 ]*', maxlength: '7', required: true });
    form = h('form', {
      onsubmit: async e => {
        e.preventDefault(); busy(form);
        try {
          const result = await api('code', { method: 'POST', body: { email: login.email, code: input.value } });
          state.email = result.email;
          state.hasPin = !result.needsPin;
          await startApp();
        } catch (err) { done(form); showLogin('code', err.message); }
      }
    },
      h('h1', { text: 'Sjekk e-posten' }),
      h('p', {}, 'Vi har sendt en 6-sifret kode til ', h('strong', { text: login.email }), '. Den gjelder i 10 minutter.'),
      login.notice ? h('p', { class: 'hint', text: login.notice }) : null,
      h('div', {}, h('label', { for: 'code', text: 'Kode fra e-posten' }), input),
      error,
      h('button', { class: 'btn', type: 'submit', text: 'Logg inn' }),
      h('div', { class: 'login-links' },
        h('button', { class: 'link', type: 'button', text: 'Send ny kode', onclick: async () => { try { await requestCode(true); toast('Ny kode er sendt hvis det har gått litt tid.'); } catch (err) { showLogin('code', err.message); } } }),
        h('button', { class: 'link', type: 'button', text: 'Bruk en annen e-post', onclick: () => showLogin('email') })));
    setTimeout(() => input.focus());
  }

  if (login.step === 'pin') {
    const input = h('input', { id: 'pin', type: 'password', class: 'code-input', inputmode: 'numeric', autocomplete: 'current-password', pattern: '[0-9]*', maxlength: '4', required: true });
    input.addEventListener('input', () => { if (/^\d{4}$/.test(input.value)) form.requestSubmit(); });
    form = h('form', {
      onsubmit: async e => {
        e.preventDefault(); busy(form);
        try {
          const result = await api('pin', { method: 'POST', body: { email: login.email, pin: input.value } });
          state.email = result.email;
          state.hasPin = true;
          await startApp();
        } catch (err) {
          done(form);
          showLogin(/e-post/.test(err.message) && /Bekreft|bekreftes/.test(err.message) ? 'email' : 'pin', err.message);
        }
      }
    },
      h('h1', { text: 'Skriv PIN-koden' }),
      h('p', { class: 'hint' }, 'Logger inn som ', h('strong', { text: login.email }), '.'),
      h('div', {}, h('label', { for: 'pin', text: 'PIN (4 siffer)' }), input),
      error,
      h('button', { class: 'btn', type: 'submit', text: 'Logg inn' }),
      h('div', { class: 'login-links' },
        h('button', { class: 'link', type: 'button', text: 'Glemt PIN? Få kode på e-post', onclick: async () => { try { await requestCode(true); } catch (err) { showLogin('pin', err.message); } } }),
        h('button', { class: 'link', type: 'button', text: 'Bytt bruker', onclick: () => { login.email = ''; showLogin('email'); } })));
    setTimeout(() => input.focus());
  }

  app.replaceChildren(h('div', { class: 'login' },
    h('div', { class: 'login-card' }, h('header', {}, h('img', { src: '/assets/logo.svg', alt: 'Miljø og Landskapsentreprenørene AS' })), form)));
}

function renderSetPin() {
  const a = h('input', { id: 'pin1', type: 'password', class: 'code-input', inputmode: 'numeric', autocomplete: 'new-password', pattern: '[0-9]*', maxlength: '4', required: true });
  const b = h('input', { id: 'pin2', type: 'password', class: 'code-input', inputmode: 'numeric', autocomplete: 'new-password', pattern: '[0-9]*', maxlength: '4', required: true });
  const error = h('p', { class: 'error', role: 'alert' });
  error.hidden = true;
  const form = h('form', {
    onsubmit: async e => {
      e.preventDefault();
      if (!/^\d{4}$/.test(a.value)) { error.textContent = 'PIN-koden må være 4 siffer.'; error.hidden = false; return; }
      if (a.value !== b.value) { error.textContent = 'PIN-kodene er ikke like.'; error.hidden = false; return; }
      try {
        await api('setpin', { method: 'POST', body: { pin: a.value } });
        state.hasPin = true;
        toast('PIN-koden er lagret. Neste gang logger du inn med den på denne enheten.');
        await startApp();
      } catch (err) { error.textContent = err.message; error.hidden = false; }
    }
  },
    h('h1', { text: 'Lag en PIN-kode' }),
    h('p', { class: 'hint', text: 'Neste gang du logger inn fra denne enheten, trenger du bare PIN-koden. På nye enheter får du kode på e-post først.' }),
    h('div', {}, h('label', { for: 'pin1', text: 'Ny PIN (4 siffer)' }), a),
    h('div', {}, h('label', { for: 'pin2', text: 'Gjenta PIN' }), b),
    error,
    h('button', { class: 'btn', type: 'submit', text: 'Lagre PIN' }));
  app.replaceChildren(h('div', { class: 'login' },
    h('div', { class: 'login-card' }, h('header', {}, h('img', { src: '/assets/logo.svg', alt: 'Miljø og Landskapsentreprenørene AS' })), form)));
  setTimeout(() => a.focus());
}

/* ---------- app shell ---------- */
const TABS = [
  ['texts', 'Tekster'],
  ['images', 'Bilder'],
  ['contact', 'Kontaktinfo'],
  ['enquiries', 'Henvendelser'],
  ['history', 'Historikk'],
  ['account', 'Min konto']
];

async function startApp() {
  if (!state.hasPin) return renderSetPin();
  const data = await api('content');
  state.content = clone(data.content);
  state.saved = JSON.stringify(data.content);
  state.updatedAt = data.updatedAt;
  state.updatedBy = data.updatedBy;
  api('submissions').then(result => { state.enquiries = result.items; renderTabs(); }).catch(() => {});
  render();
}

function unhandledCount() {
  return (state.enquiries || []).filter(e => !e.handled).length;
}

function renderTabs() {
  const tabs = document.querySelector('.tabs');
  if (!tabs) return;
  tabs.replaceChildren(...TABS.map(([id, label]) => h('button', {
    role: 'tab', 'aria-selected': String(state.tab === id), id: `tab-${id}`,
    onclick: () => { state.tab = id; render(); }
  }, label, id === 'enquiries' && unhandledCount() ? h('span', { class: 'badge', text: unhandledCount() }) : null)));
}

function render() {
  const main = h('main', { id: 'panel', role: 'tabpanel', 'aria-labelledby': `tab-${state.tab}` });
  const shell = [
    h('div', { class: 'topbar' },
      h('img', { src: '/assets/logo.svg', alt: 'Miljø og Landskapsentreprenørene AS' }),
      h('span', { class: 'who', text: state.email }),
      h('a', { class: 'btn secondary small', href: '/', target: '_blank', rel: 'noopener', text: 'Se nettsiden ↗' }),
      h('button', { class: 'btn secondary small', text: 'Logg ut', onclick: logout })),
    h('nav', { class: 'tabs', role: 'tablist', 'aria-label': 'Admin' }),
    main
  ];
  app.replaceChildren(...shell);
  renderTabs();
  ({ texts: panelTexts, images: panelImages, contact: panelContact, enquiries: panelEnquiries, history: panelHistory, account: panelAccount })[state.tab](main);
  renderSaveBar();
}

function renderSaveBar() {
  let bar = document.querySelector('.savebar');
  if (!dirty() || ['enquiries', 'history', 'account'].includes(state.tab) && !dirty()) {
    if (bar) bar.remove();
    return;
  }
  if (!bar) {
    bar = h('div', { class: 'savebar' },
      h('span', { text: 'Du har endringer som ikke er publisert.' }),
      h('button', { class: 'btn secondary', text: 'Angre endringer', onclick: () => {
        if (!confirm('Vil du forkaste endringene du ikke har publisert?')) return;
        state.content = JSON.parse(state.saved);
        render();
      } }),
      h('button', { class: 'btn', id: 'publish', text: 'Publiser', onclick: publish }));
    document.body.append(bar);
  }
}

function changed() {
  renderSaveBar();
}

async function publish() {
  const button = document.getElementById('publish');
  if (button) { button.disabled = true; button.textContent = 'Publiserer …'; }
  try {
    const record = await api('content', { method: 'PUT', body: { content: state.content, baseUpdatedAt: state.updatedAt } });
    state.content = clone(record.content);
    state.saved = JSON.stringify(record.content);
    state.updatedAt = record.updatedAt;
    state.updatedBy = record.updatedBy;
    render();
    toast('Publisert! Endringene vises på m-le.no innen ett minutt.');
  } catch (err) {
    toast(err.message, true);
    if (button) { button.disabled = false; button.textContent = 'Publiser'; }
  }
}

async function logout() {
  if (dirty() && !confirm('Du har endringer som ikke er publisert. Logge ut likevel?')) return;
  state.content = null;
  await api('logout', { method: 'POST' }).catch(() => {});
  state.email = null;
  init();
}

/* ---------- texts ---------- */
const GROUPS = [
  ['Forsiden', 'Det første besøkende ser øverst på siden.', [
    ['heroLabel', 'Liten tekst over overskriften'], ['heroTitle', 'Overskrift, linje 1'], ['heroAccent', 'Overskrift, linje 2 (grønn)'],
    ['heroText', 'Ingress'], ['heroCta', 'Knapp: tilbud'], ['projectCta', 'Knapp: prosjekter'],
    ['captionSmall', 'Signatur nede til venstre, liten'], ['captionBig', 'Signatur nede til venstre, stor'], ['heroHand', 'Håndskrift nede til høyre']]],
  ['Tjenester', 'Overskrifter, de fire tjenestekortene og den utfyllende teksten under.', [
    ['servicesLabel', 'Liten tekst over overskriften'], ['servicesTitle', 'Overskrift'], ['serviceItems', 'Tjenestekort'],
    ['serviceDetails', 'Utfyllende tekst (viktig for Google)'], ['learnMore', 'Lenketekst på kortene']]],
  ['Prosjekter', 'Tekstene rundt prosjektgalleriet. Bildene redigeres under «Bilder».', [
    ['projectsLabel', 'Liten tekst over overskriften'], ['projectsTitle', 'Overskrift'], ['projectsText', 'Tekst under galleriet']]],
  ['Om oss', '', [
    ['aboutLabel', 'Liten tekst over overskriften'], ['aboutTitle', 'Overskrift'], ['aboutText', 'Tekst'], ['aboutCta', 'Knapp'], ['aboutHand', 'Håndskrift']]],
  ['Kontakt', 'Telefon, e-post og adresse redigeres under «Kontaktinfo».', [
    ['contactLabel', 'Liten tekst over overskriften'], ['contactTitle', 'Overskrift'], ['contactText', 'Tekst'], ['privacyNote', 'Personverntekst ved skjemaet']]],
  ['Google og deling', 'Hva som vises i søkeresultater og når siden deles.', [
    ['title', 'Sidetittel'], ['metaDescription', 'Beskrivelse (rundt 150 tegn)']]]
];
const HIDDEN_KEYS = ['heroNote', 's1', 's2', 's3', 's4', 'servicesText', 'principle1', 'principle1Text', 'principle2', 'principle2Text'];
const OTHER_LABELS = {
  skip: 'Hopp til innhold (skjermleser)', menu: 'Meny-knapp (mobil)', home: 'Meny: Hjem', services: 'Meny: Tjenester', projects: 'Meny: Prosjekter',
  about: 'Meny: Om oss', contact: 'Meny: Kontakt', footer: 'Bunntekst', adminLink: 'Lenke: logg inn (bunnen av siden)', facebook: 'Lenke: Facebook', map: 'Lenke: kart',
  all: 'Filter: alle', garden: 'Filter/kategori: hage og uterom', ground: 'Filter/kategori: grunnarbeid', concrete: 'Filter/kategori: betong',
  viewProject: 'Åpne prosjekt (skjermleser)', filterLabel: 'Filtrer prosjekter (skjermleser)', showAll: 'Vis alle prosjekter', showLess: 'Vis færre',
  top: 'Til toppen', close: 'Lukk', previous: 'Forrige', next: 'Neste', gallery: 'Galleri', page: 'Side', pageOf: '«av» i sidetall',
  name: 'Skjema: navn', namePlaceholder: 'Skjema: navn (eksempel)', email: 'Skjema: e-post', emailPlaceholder: 'Skjema: e-post (eksempel)',
  phone: 'Skjema: telefon', phonePlaceholder: 'Skjema: telefon (eksempel)', topic: 'Skjema: hva gjelder det', topicChoose: 'Skjema: velg',
  topicGarden: 'Valg: hage', topicGround: 'Valg: grunnarbeider', topicStone: 'Valg: murer og stein', topicPlay: 'Valg: lekeplass', topicOther: 'Valg: annet',
  message: 'Skjema: melding', messagePlaceholder: 'Skjema: melding (eksempel)', submit: 'Skjema: send-knapp', sending: 'Skjema: sender …',
  sendSuccess: 'Skjema: sendt', sendError: 'Skjema: feilmelding'
};

function autoGrow(el) {
  const grow = () => { el.style.height = 'auto'; el.style.height = Math.min(el.scrollHeight + 2, 600) + 'px'; };
  el.addEventListener('input', grow);
  requestAnimationFrame(grow);
  return el;
}

function textArea(value, onInput, attrs = {}) {
  return autoGrow(h('textarea', { rows: '2', value, oninput: e => { onInput(e.target.value); changed(); }, ...attrs }));
}

function textPair(key, label) {
  const site = state.content.site;
  if (key === 'serviceItems') {
    return h('div', { class: 'field' },
      h('div', { class: 'field-label', text: label }),
      site.nb.serviceItems.map((item, i) => h('div', { class: 'card', style: 'padding:14px;margin:8px 0' },
        h('strong', { text: `Kort ${i + 1}` }),
        h('div', { class: 'pair', style: 'margin-top:8px' },
          ['nb', 'en'].map(lang => h('div', {},
            h('div', { class: 'lang', text: lang === 'nb' ? 'Norsk' : 'Engelsk' }),
            h('label', { text: 'Tittel' }),
            h('input', { type: 'text', value: site[lang].serviceItems[i][0], oninput: e => { site[lang].serviceItems[i][0] = e.target.value; changed(); } }),
            h('label', { text: 'Tekst', style: 'margin-top:8px' }),
            textArea(site[lang].serviceItems[i][1], v => { site[lang].serviceItems[i][1] = v; })))))));
  }
  const ids = { nb: `t-${key}-nb`, en: `t-${key}-en` };
  return h('div', { class: 'field' },
    h('div', { class: 'field-label', text: label }),
    h('div', { class: 'pair' },
      ['nb', 'en'].map(lang => h('div', {},
        h('label', { class: 'lang', for: ids[lang], text: lang === 'nb' ? 'Norsk' : 'Engelsk' }),
        textArea(site[lang][key], v => { site[lang][key] = v; }, { id: ids[lang] })))));
}

function panelTexts(main) {
  main.append(
    h('h1', { text: 'Tekster' }),
    h('p', { class: 'panel-intro', text: 'Endre tekstene på nettsiden. Den engelske versjonen vises når besøkende trykker på EN. Linjeskift blir med på siden der det er plass til det. Trykk «Publiser» nederst når du er ferdig.' }));
  const used = new Set(HIDDEN_KEYS);
  GROUPS.forEach(([title, intro, fields]) => {
    fields.forEach(([key]) => used.add(key));
    main.append(h('section', { class: 'card' },
      h('h2', { text: title }),
      intro ? h('p', { class: 'hint', text: intro }) : null,
      fields.map(([key, label]) => textPair(key, label))));
  });
  const rest = Object.keys(state.content.site.nb).filter(key => !used.has(key) && typeof state.content.site.nb[key] === 'string');
  main.append(h('section', { class: 'card' },
    h('details', { class: 'more' },
      h('summary', { text: `Andre tekster (meny, knapper og skjema) – ${rest.length} felt` }),
      rest.map(key => textPair(key, OTHER_LABELS[key] || key)))));
}

/* ---------- images ---------- */
const POSITIONS = [['center 54%', 'Standard (tilpasset mobil og PC)'], ['center', 'Midten'], ['center 25%', 'Litt over midten'], ['center top', 'Øverst'], ['center 75%', 'Litt under midten'], ['center bottom', 'Nederst'], ['left center', 'Venstre'], ['right center', 'Høyre']];
const CATEGORY_LABELS = { garden: 'Hage og uterom', ground: 'Grunnarbeid', concrete: 'Betong' };

async function resizeImage(file) {
  if (!/^image\/(jpeg|png|webp|heic|heif)$/i.test(file.type) && !/\.(jpe?g|png|webp|heic)$/i.test(file.name)) throw new Error('Velg et bilde (JPG, PNG eller WebP).');
  let bitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error('Kunne ikke lese bildet. Prøv å lagre det som JPG først.');
  }
  const max = 2400;
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  let quality = 0.86;
  let blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
  while (blob && blob.size > 3.5 * 1024 * 1024 && quality > 0.5) {
    quality -= 0.12;
    blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
  }
  if (!blob) throw new Error('Kunne ikke forberede bildet.');
  return blob;
}

async function uploadFile(file, button) {
  const label = button && button.querySelector('span');
  const before = label && label.textContent;
  if (label) label.textContent = 'Laster opp …';
  try {
    const blob = await resizeImage(file);
    const result = await api('upload', { method: 'POST', raw: blob });
    return result.src;
  } finally {
    if (label) label.textContent = before;
  }
}

function fileButton(text, onFile, cls = 'btn secondary') {
  const input = h('input', { type: 'file', accept: 'image/*' });
  const label = h('label', { class: `${cls} file-btn`, style: 'margin:0;position:relative' }, h('span', { text }), input);
  input.addEventListener('change', async () => {
    const file = input.files[0];
    input.value = '';
    if (!file) return;
    try { await onFile(file, label); } catch (err) { toast(err.message, true); }
  });
  return label;
}

function positionSelect(value, onChange, id) {
  const options = POSITIONS.some(([v]) => v === value) ? POSITIONS : [[value, 'Egendefinert'], ...POSITIONS];
  return h('select', { id, onchange: e => { onChange(e.target.value); changed(); } },
    options.map(([v, label]) => h('option', { value: v, selected: v === value, text: label })));
}

function panelImages(main) {
  const images = state.content.images;
  main.append(h('h1', { text: 'Bilder' }),
    h('p', { class: 'panel-intro', text: 'Bilder du laster opp blir automatisk forminsket. Liggende bilder fungerer best. Trykk «Publiser» nederst når du er ferdig.' }));

  const heroPreview = h('img', { src: imgSrc(images.hero.src), alt: 'Forsidebilde', style: `object-position:${images.hero.position}` });
  const aboutPreview = h('img', { src: imgSrc(images.about.src), alt: 'Om oss-bilde', style: `transform:scale(${images.about.zoom})` });
  const zoomValue = h('span', { text: `${Math.round(images.about.zoom * 100)} %` });

  main.append(h('div', { class: 'image-cards' },
    h('section', { class: 'card' },
      h('h2', { text: 'Forsidebilde' }),
      h('p', { class: 'hint', text: 'Det store bildet øverst. Teksten ligger over venstre del av bildet.' }),
      h('div', { class: 'preview' }, heroPreview),
      h('div', { class: 'row' },
        h('div', {}, h('label', { for: 'hero-pos', text: 'Hvilken del av bildet skal vises' }),
          positionSelect(images.hero.position, v => { images.hero.position = v; heroPreview.style.objectPosition = v; }, 'hero-pos')),
        fileButton('Bytt bilde', async (file, btn) => {
          images.hero.src = await uploadFile(file, btn);
          images.hero.position = 'center 54%';
          render();
        }))),
    h('section', { class: 'card' },
      h('h2', { text: 'Om oss-bilde' }),
      h('p', { class: 'hint', text: 'Bildet ved «Om oss». Bruk zoom for å vise bare øvre venstre del av bildet.' }),
      h('div', { class: 'preview about' }, aboutPreview),
      h('div', { class: 'row' },
        h('div', {}, h('label', { for: 'about-zoom' }, 'Zoom: ', zoomValue),
          h('input', { id: 'about-zoom', type: 'range', min: '1', max: '2.5', step: '0.05', value: images.about.zoom, style: 'width:100%',
            oninput: e => { images.about.zoom = Number(e.target.value); aboutPreview.style.transform = `scale(${images.about.zoom})`; zoomValue.textContent = `${Math.round(images.about.zoom * 100)} %`; changed(); } })),
        fileButton('Bytt bilde', async (file, btn) => {
          images.about.src = await uploadFile(file, btn);
          images.about.zoom = 1;
          render();
        })))));

  const projects = state.content.projects;
  main.append(h('section', { class: 'card' },
    h('div', { class: 'row', style: 'align-items:center;margin-bottom:12px' },
      h('div', {}, h('h2', { text: 'Prosjektgalleri', style: 'margin:0' }),
        h('p', { class: 'hint', text: 'De tre første vises på forsiden. Resten vises når besøkende trykker «Se alle».' })),
      fileButton('+ Legg til prosjekt', async (file, btn) => {
        const src = await uploadFile(file, btn);
        const id = 'p-' + Date.now().toString(36);
        const blank = { title: '', summary: '', description: '', alt: '' };
        projects.unshift({ id, category: 'garden', image: src, position: 'center', nb: { ...blank, title: 'Nytt prosjekt' }, en: { ...blank, title: 'New project' } });
        state.openProject = id;
        render();
        toast('Bildet er lagt til øverst. Skriv tittel og tekst, og trykk «Publiser».');
      }, 'btn')),
    h('div', { class: 'projects' }, projects.map((project, i) => projectRow(project, i)))));
}

function projectRow(project, i) {
  const projects = state.content.projects;
  const open = state.openProject === project.id;
  const move = delta => {
    const j = i + delta;
    if (j < 0 || j >= projects.length) return;
    [projects[i], projects[j]] = [projects[j], projects[i]];
    changed();
    render();
  };
  const head = h('div', { class: 'project-head' },
    h('img', { src: imgSrc(project.image), alt: '', style: `object-position:${project.position}`, loading: 'lazy' }),
    h('div', {},
      h('strong', {}, project.nb.title || '(uten tittel)', i < 3 ? h('span', { class: 'tag', text: 'Forsiden' }) : null),
      h('small', { text: `${CATEGORY_LABELS[project.category]} · ${project.nb.summary || 'ingen kort tekst'}` })),
    h('div', { class: 'project-tools' },
      h('button', { class: 'btn secondary small icon', 'aria-label': 'Flytt opp', title: 'Flytt opp', disabled: i === 0, onclick: () => move(-1), text: '↑' }),
      h('button', { class: 'btn secondary small icon', 'aria-label': 'Flytt ned', title: 'Flytt ned', disabled: i === projects.length - 1, onclick: () => move(1), text: '↓' }),
      h('button', { class: 'btn secondary small', 'aria-expanded': String(open), onclick: () => { state.openProject = open ? null : project.id; render(); }, text: open ? 'Lukk' : 'Rediger' }),
      h('button', { class: 'btn danger small', text: 'Slett', onclick: () => {
        if (!confirm(`Fjerne «${project.nb.title || 'prosjektet'}» fra galleriet?`)) return;
        projects.splice(i, 1);
        changed();
        render();
      } })));
  if (!open) return h('div', { class: `project${i < 3 ? ' front' : ''}` }, head);

  const fields = lang => h('div', {},
    h('div', { class: 'lang', text: lang === 'nb' ? 'Norsk' : 'Engelsk', style: 'font-size:11px;letter-spacing:.08em;text-transform:uppercase;font-weight:700;color:#616858;margin-bottom:6px' }),
    [['title', 'Tittel'], ['summary', 'Kort tekst (vises under bildet)'], ['description', 'Beskrivelse (vises når bildet åpnes)'], ['alt', 'Bildebeskrivelse for skjermlesere og Google']].map(([field, label]) => {
      const id = `p-${project.id}-${lang}-${field}`;
      const input = field === 'title'
        ? h('input', { id, type: 'text', value: project[lang][field], oninput: e => { project[lang][field] = e.target.value; changed(); } })
        : textArea(project[lang][field], v => { project[lang][field] = v; }, { id });
      return h('div', { style: 'margin-bottom:10px' }, h('label', { for: id, text: label }), input);
    }));

  return h('div', { class: `project${i < 3 ? ' front' : ''}` }, head,
    h('div', { class: 'project-body' },
      h('div', { class: 'row' },
        h('div', {}, h('label', { for: `cat-${project.id}`, text: 'Kategori' }),
          h('select', { id: `cat-${project.id}`, onchange: e => { project.category = e.target.value; changed(); } },
            Object.entries(CATEGORY_LABELS).map(([v, label]) => h('option', { value: v, selected: v === project.category, text: label })))),
        h('div', {}, h('label', { for: `pos-${project.id}`, text: 'Utsnitt' }),
          positionSelect(project.position, v => { project.position = v; }, `pos-${project.id}`)),
        fileButton('Bytt bilde', async (file, btn) => { project.image = await uploadFile(file, btn); changed(); render(); })),
      h('div', { class: 'pair' }, fields('nb'), fields('en'))));
}

/* ---------- contact ---------- */
function panelContact(main) {
  const contact = state.content.contact;
  const field = (key, label, type = 'text', hint) => {
    const id = `c-${key}`;
    return h('div', { style: 'margin-bottom:14px' },
      h('label', { for: id, text: label }),
      h('input', { id, type, value: contact[key], oninput: e => { contact[key] = e.target.value; changed(); } }),
      hint ? h('p', { class: 'hint', text: hint }) : null);
  };
  main.append(h('h1', { text: 'Kontaktinfo' }),
    h('p', { class: 'panel-intro', text: 'Vises i kontaktdelen på nettsiden, i bekreftelses-e-posten kunder får og i informasjonen Google leser om firmaet.' }),
    h('section', { class: 'card' },
      h('div', { class: 'pair' },
        field('phoneDisplay', 'Telefon slik den vises', 'text', 'For eksempel 918 53 666'),
        field('phone', 'Telefon for ringelenken', 'tel', 'Med landkode, for eksempel +4791853666')),
      field('email', 'E-post som vises på siden', 'email'),
      h('div', { class: 'pair' },
        field('addressLine1', 'Gateadresse'),
        field('addressLine2', 'Postnummer og sted', 'text', 'For eksempel 7232 Lundamo')),
      field('facebook', 'Facebook-side (lenke)', 'url', 'La stå tomt for å skjule lenken.'),
      field('maps', 'Kartlenke', 'url'),
      h('button', { class: 'btn secondary small', text: 'Lag kartlenke fra adressen', onclick: () => {
        const q = encodeURIComponent(`${contact.addressLine1} ${contact.addressLine2}`.trim()).replace(/%20/g, '+');
        contact.maps = `https://www.google.com/maps/search/?api=1&query=${q}`;
        changed();
        render();
      } })),
    h('div', { class: 'notice' }, 'Henvendelser fra kontaktskjemaet sendes til ', h('strong', { text: 'arnt@m-le.no' }), '. Mottakeren endres ikke her. Si fra til den som drifter siden hvis den skal byttes.'));
}

/* ---------- enquiries ---------- */
async function loadEnquiries() {
  const result = await api('submissions');
  state.enquiries = result.items;
}

function panelEnquiries(main) {
  main.append(h('h1', { text: 'Henvendelser' }),
    h('p', { class: 'panel-intro', text: 'Alt som sendes via kontaktskjemaet. Henvendelser slettes automatisk etter 12 måneder. Slett dem gjerne før, når de er fulgt opp.' }));
  const list = h('div', {});
  main.append(h('label', { style: 'display:flex;gap:8px;align-items:center;font-weight:400;margin-bottom:14px' },
    h('input', { type: 'checkbox', checked: state.showHandled, onchange: e => { state.showHandled = e.target.checked; draw(); } }), 'Vis også behandlede'), list);

  function draw() {
    if (!state.enquiries) { list.replaceChildren(h('p', { class: 'empty', text: 'Laster …' })); return; }
    const items = state.enquiries.filter(e => state.showHandled || !e.handled);
    if (!items.length) {
      list.replaceChildren(h('p', { class: 'empty', text: state.enquiries.length ? 'Ingen ubehandlede henvendelser.' : 'Ingen henvendelser ennå.' }));
      return;
    }
    list.replaceChildren(...items.map(item => h('article', { class: `enquiry${item.handled ? ' handled' : ''}` },
      h('header', {},
        h('div', {}, h('h3', { text: item.name, style: 'margin:0' }), h('div', { class: 'meta', text: `${fmtDate(item.createdAt)}${item.topic ? ' · ' + item.topic : ''}${item.language === 'en' ? ' · på engelsk' : ''}` })),
        item.handled ? h('span', { class: 'tag', text: 'Behandlet' }) : null),
      h('div', { class: 'meta' },
        h('a', { href: `mailto:${item.email}?subject=${encodeURIComponent('Sv: Henvendelse via m-le.no')}`, text: item.email }),
        item.phone ? [' · ', h('a', { href: `tel:${item.phone.replace(/[^\d+]/g, '')}`, text: item.phone })] : null),
      h('div', { class: 'message', text: item.message }),
      item.emailed === false ? h('p', { class: 'error', text: 'E-postvarselet for denne kom ikke fram. Den er bare lagret her.' }) : null,
      h('div', { class: 'actions' },
        h('button', { class: 'btn secondary small', text: item.handled ? 'Marker som ubehandlet' : 'Marker som behandlet', onclick: async () => {
          try {
            const updated = await api('submissions', { method: 'PATCH', body: { id: item.id, handled: !item.handled } });
            Object.assign(item, updated);
            renderTabs(); draw();
          } catch (err) { toast(err.message, true); }
        } }),
        h('button', { class: 'btn danger small', text: 'Slett', onclick: async () => {
          if (!confirm(`Slette henvendelsen fra ${item.name}? Den kan ikke gjenopprettes.`)) return;
          try {
            await api('submissions', { method: 'DELETE', query: `?id=${encodeURIComponent(item.id)}` });
            state.enquiries = state.enquiries.filter(e => e !== item);
            renderTabs(); draw();
            toast('Henvendelsen er slettet.');
          } catch (err) { toast(err.message, true); }
        } })))));
  }
  draw();
  loadEnquiries().then(() => { renderTabs(); draw(); }).catch(err => toast(err.message, true));
}

/* ---------- history ---------- */
function panelHistory(main) {
  main.append(h('h1', { text: 'Historikk' }),
    h('p', { class: 'panel-intro', text: 'Hver gang noen publiserer, lagres en kopi. Her kan du gå tilbake til en tidligere versjon av tekster, bilder og kontaktinfo. Henvendelser påvirkes ikke.' }));
  if (state.updatedAt) main.append(h('div', { class: 'notice', text: `Sist publisert ${fmtDate(state.updatedAt)} av ${who(state.updatedBy)}.` }));
  const box = h('section', { class: 'card history' }, h('p', { class: 'empty', text: 'Laster …' }));
  main.append(box);
  api('history').then(result => {
    if (!result.items.length) { box.replaceChildren(h('p', { class: 'empty', text: 'Ingen tidligere versjoner ennå. Den første lagres når noen publiserer.' })); return; }
    box.replaceChildren(h('ul', {}, result.items.map((item, i) => h('li', {},
      h('span', {}, h('strong', { text: fmtDate(item.savedAt) }), ` · ${who(item.user)}`, i === 0 ? h('span', { class: 'tag', text: 'Nåværende' }) : null),
      i === 0 ? null : h('button', { class: 'btn secondary small', text: 'Gjenopprett', onclick: async () => {
        if (dirty() && !confirm('Du har endringer som ikke er publisert. De forsvinner hvis du gjenoppretter. Fortsette?')) return;
        if (!confirm(`Gjenopprette versjonen fra ${fmtDate(item.savedAt)}? Den publiseres med en gang.`)) return;
        try {
          const record = await api('restore', { method: 'POST', body: { id: item.id } });
          state.content = clone(record.content);
          state.saved = JSON.stringify(record.content);
          state.updatedAt = record.updatedAt;
          state.updatedBy = record.updatedBy;
          render();
          toast('Versjonen er gjenopprettet og publisert.');
        } catch (err) { toast(err.message, true); }
      } })))));
  }).catch(err => box.replaceChildren(h('p', { class: 'error', text: err.message })));
}

/* ---------- account ---------- */
function panelAccount(main) {
  const a = h('input', { id: 'np1', type: 'password', inputmode: 'numeric', pattern: '[0-9]*', maxlength: '4', autocomplete: 'new-password' });
  const b = h('input', { id: 'np2', type: 'password', inputmode: 'numeric', pattern: '[0-9]*', maxlength: '4', autocomplete: 'new-password' });
  main.append(h('h1', { text: 'Min konto' }),
    h('section', { class: 'card' },
      h('p', {}, 'Logget inn som ', h('strong', { text: state.email }), '.'),
      h('p', { class: 'hint', text: 'Alle med e-postadresse på @m-le.no kan logge inn. Hver person bruker sin egen e-post og PIN.' })),
    h('section', { class: 'card' },
      h('h2', { text: 'Bytt PIN-kode' }),
      h('form', { onsubmit: async e => {
        e.preventDefault();
        if (!/^\d{4}$/.test(a.value)) return toast('PIN-koden må være 4 siffer.', true);
        if (a.value !== b.value) return toast('PIN-kodene er ikke like.', true);
        try { await api('setpin', { method: 'POST', body: { pin: a.value } }); a.value = ''; b.value = ''; toast('Ny PIN er lagret.'); } catch (err) { toast(err.message, true); }
      } },
        h('div', { class: 'pair' },
          h('div', {}, h('label', { for: 'np1', text: 'Ny PIN' }), a),
          h('div', {}, h('label', { for: 'np2', text: 'Gjenta ny PIN' }), b)),
        h('button', { class: 'btn', type: 'submit', style: 'margin-top:12px', text: 'Lagre ny PIN' }))),
    h('section', { class: 'card' },
      h('h2', { text: 'Glem denne enheten' }),
      h('p', { class: 'hint', text: 'Bruk dette på en PC eller telefon som ikke er din. Neste innlogging her krever kode på e-post.' }),
      h('button', { class: 'btn danger', text: 'Logg ut og glem enheten', onclick: async () => {
        if (dirty() && !confirm('Du har endringer som ikke er publisert. Fortsette?')) return;
        await api('forget-device', { method: 'POST' }).catch(() => {});
        state.email = null; state.content = null; login.email = '';
        init();
      } })));
}

/* ---------- start ---------- */
async function init() {
  document.querySelector('.savebar')?.remove();
  try {
    const me = await fetch('/api/admin/me', { credentials: 'same-origin' });
    if (me.ok) {
      const data = await me.json();
      state.email = data.email;
      state.hasPin = data.hasPin;
      return startApp();
    }
  } catch {}
  try {
    const device = await api('device', { method: 'POST', body: {} });
    if (device.email) { login.email = device.email; return showLogin('pin'); }
  } catch {}
  showLogin('email');
}

init();
})();
