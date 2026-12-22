'use strict';
const fs = require('fs');
const path = require('path');

const SITE_URL = 'https://m-le.no';
let templateCache;
function template() {
  if (!templateCache) templateCache = fs.readFileSync(path.join(__dirname, '..', 'template.html'), 'utf8');
  return templateCache;
}

const ICONS = [
  '<path d="M31 44V27M31 34C15 35 11 23 12 16c14 0 21 6 19 18Zm0-7C30 13 41 8 49 9c1 13-5 20-18 18Z"/>',
  '<path d="M9 42h36v7H9zM20 40V27h15v13M25 27V17h11v10M35 18l9-8 11 23-5 2-9-17-5 5M48 34h10v7H47z"/><circle cx="17" cy="46" r="5"/><circle cx="38" cy="46" r="5"/>',
  '<path d="M8 35h36v9H8zM43 27h9l7 10v7H43zM16 13l20 1 6 17-15 5-14-9z"/><circle cx="17" cy="46" r="5"/><circle cx="49" cy="46" r="5"/>',
  '<path d="M10 36h12v10H10zM25 36h12v10H25zM10 23h12v10H10zM25 23h12v10H25zM38 11l7-5 13 17-7 5zM44 23l-9 14-4-3 10-14z"/>'
];

function esc(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

/* JSON that is safe inside <script>: no "</script>" or HTML comment openers. */
function scriptJson(value) {
  return JSON.stringify(value).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

function absolute(src) {
  return SITE_URL + String(src).replace(/^\./, '');
}

function renderPage(content, lang = 'nb') {
  const t = content.site[lang];
  const contact = content.contact;
  const hero = content.images.hero;
  const about = content.images.about;

  const serviceGrid = t.serviceItems.map((item, i) =>
    `<article class="service-card"><span class="service-icon" aria-hidden="true"><svg viewBox="0 0 64 56">${ICONS[i] || ''}</svg></span><h3>${esc(item[0])}</h3><p>${esc(item[1])}</p><a href="#kontakt">${esc(t.learnMore)}</a></article>`
  ).join('');

  const projectGrid = content.projects.slice(0, 3).map(p =>
    `<button class="project-card" type="button" aria-label="${esc(t.viewProject + ': ' + p[lang].title)}"><div class="project-image"><img src="${esc(p.image)}" alt="${esc(p[lang].alt)}" loading="lazy" style="object-position:${esc(p.position)}"></div><h3>${esc(p[lang].title)}</h3><p>${esc(p[lang].summary)}</p></button>`
  ).join('');

  const contactLinks = [
    contact.phone ? `<a class="phone" href="tel:${esc(contact.phone)}">${esc(contact.phoneDisplay || contact.phone)}</a>` : '',
    contact.email ? `<a href="mailto:${esc(contact.email)}">${esc(contact.email)}</a>` : ''
  ].join('');
  const socialLinks = [
    contact.facebook ? `<a href="${esc(contact.facebook)}" target="_blank" rel="noopener noreferrer" data-t="facebook">${esc(t.facebook)}</a>` : '',
    contact.maps ? `<a href="${esc(contact.maps)}" target="_blank" rel="noopener noreferrer" data-t="map">${esc(t.map)}</a>` : ''
  ].join('');

  const postal = /^(\d{4})\s+(.+)$/.exec(contact.addressLine2 || '');
  const business = {
    '@context': 'https://schema.org',
    '@type': 'HomeAndConstructionBusiness',
    name: 'Miljø og Landskapsentreprenørene AS',
    url: SITE_URL + '/',
    logo: SITE_URL + '/assets/logo.png',
    image: absolute(hero.src),
    description: t.metaDescription,
    telephone: contact.phone || undefined,
    email: contact.email || undefined,
    address: {
      '@type': 'PostalAddress',
      streetAddress: contact.addressLine1 || undefined,
      postalCode: postal ? postal[1] : undefined,
      addressLocality: postal ? postal[2] : (contact.addressLine2 || undefined),
      addressCountry: 'NO'
    },
    sameAs: contact.facebook ? [contact.facebook] : undefined
  };

  const values = {
    lang,
    title: esc(t.title),
    metaDescription: esc(t.metaDescription),
    ogImage: esc(absolute(hero.src)),
    jsonLd: `<script type="application/ld+json">${scriptJson(business)}</script>`,
    contentScript: `<script>window.SITE_CONTENT=${scriptJson(content.site)};window.SITE_PROJECTS=${scriptJson(content.projects)};</script>`,
    heroSrc: esc(hero.src),
    // The stylesheet has its own crop for desktop and mobile; only override it when someone picked another crop.
    heroStyle: hero.position && hero.position !== 'center 54%' ? ` style="object-position:${esc(hero.position)}"` : '',
    aboutSrc: esc(about.src),
    aboutStyle: Number(about.zoom) !== 1.8 ? ` style="transform:scale(${Number(about.zoom) || 1})"` : '',
    serviceGrid,
    projectGrid,
    contactLinks,
    socialLinks,
    addressLine1: esc(contact.addressLine1),
    addressLine2: esc(contact.addressLine2)
  };

  let html = template().replace(/\{\{(\w+)\}\}/g, (match, key) => (key in values ? values[key] : match));

  // Fill every empty element that carries data-t with its text, so the page reads without JavaScript.
  html = html.replace(/<(\w+)((?:\s[^>]*?)?)\sdata-t="(\w+)"([^>]*)><\/\1>/g, (match, tag, before, key, after) => {
    if (!(key in t) || typeof t[key] !== 'string') return match;
    return `<${tag}${before} data-t="${key}"${after}>${esc(t[key])}</${tag}>`;
  });
  html = html.replace(/data-t-placeholder="(\w+)"/g, (match, key) =>
    typeof t[key] === 'string' ? `${match} placeholder="${esc(t[key])}"` : match);
  return html;
}

module.exports = { renderPage, esc };
