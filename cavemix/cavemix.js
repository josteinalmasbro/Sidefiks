(() => {
'use strict';
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const ro = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* Menyen: åpnes med knappen på telefon, og viser hvor på siden du er */
{ const k = $('#mk'), m = $('#meny'), L = [...m.querySelectorAll('a')];
  const sett = a => { k.setAttribute('aria-expanded', a); m.classList.toggle('aapen', a); };
  k.onclick = () => sett(k.getAttribute('aria-expanded') !== 'true');
  L.forEach(a => a.addEventListener('click', () => sett(false)));
  addEventListener('keydown', e => { if (e.key === 'Escape' && m.classList.contains('aapen')) { sett(false); k.focus(); } });
  addEventListener('pointerdown', e => { if (!e.target.closest('.nav')) sett(false); });
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) L.forEach(a => a.classList.toggle('her', !a.classList.contains('hj') && a.hash === '#' + e.target.id)); }), { rootMargin: '-30% 0px -65% 0px' });
  $$('main > section').forEach(s => io.observe(s)); }

/* Filmene går bare når de er synlige */
const fio = new IntersectionObserver(es => es.forEach(e => e.isIntersecting ? e.target.play().catch(() => {}) : e.target.pause()), { threshold: .15 });
$$('.film').forEach(v => { if (ro) v.controls = true; else fio.observe(v); });

/* Nettbrettet reiser seg når man ruller */
const pad = $('#pad');
if (!ro) {
  let t = 0;
  const vipp = () => { t = 0; const y = pad.parentNode.getBoundingClientRect().top, h = innerHeight; pad.style.setProperty('--v', Math.max(0, Math.min(1, (y - h * .1) / (h * .6))).toFixed(3)); };
  addEventListener('scroll', () => { t = t || requestAnimationFrame(vipp); }, { passive: true }); addEventListener('resize', vipp); vipp();
}

/* Fadere som følger hverandre */
const K = [['Kick', '#d92a2a'], ['Snare', '#d92a2a'], ['Bass', '#8b9a25'], ['Gitar', '#e0761a'], ['Vokal', '#d9459a'], ['Keys', '#1aa3a3'], ['Kor', '#d9459a'], ['Sax', '#3d6fd0']];
const M = { foh: { c: '#e3121b', v: [.74, .7, .72, .62, .78, .58, .6, .55] }, mon: { c: '#c93686', v: [.42, .36, .5, .4, .88, .56, .68, .3] }, fx: { c: '#16906f', v: [.08, .46, .05, .3, .7, .38, .64, .52] } };
let na = 'foh', anim = 0; const mut = K.map(() => false), vis = [...M.foh.v];
const P = [[0, -90], [.07, -60], [.25, -30], [.5, -10], [.75, 0], [1, 10]];
const dB = p => { if (p < .01) return '-∞'; const i = Math.max(1, P.findIndex(x => x[0] >= p)), a = P[i - 1], b = P[i], d = a[1] + (p - a[0]) / (b[0] - a[0]) * (b[1] - a[1]); return (d > .05 ? '+' : '') + d.toFixed(1); };
const sl = i => `<div class="sl" role="slider" tabindex="0" data-i="${i}" aria-label="${K[i][0]}" aria-valuemin="0" aria-valuemax="100"><div class="hd"></div></div>`;
$('#app').innerHTML = K.map(([n, c], i) => `<div class="st" style="--c:${c}">${sl(i)}<span class="nm">${n}</span><span class="db"></span></div>`).join('');
$('#xt').innerHTML = K.map(([n, c], i) => `<div class="st" style="--c:${c}"><div class="kno"></div><span class="lcd"></span><button class="tst" aria-pressed="false" data-mute="${i}" aria-label="Mute ${n}">MUTE</button>${sl(i)}</div>`).join('');
const A = [...$('#app').children], X = [...$('#xt').children];
function tegn(i) {
  const t = dB(vis[i]);
  for (const s of [A[i], X[i]]) { s.style.setProperty('--p', vis[i].toFixed(4)); s.classList.toggle('mut', mut[i]); const r = s.querySelector('.sl'); r.setAttribute('aria-valuenow', Math.round(vis[i] * 100)); r.setAttribute('aria-valuetext', t + ' dB'); }
  A[i].querySelector('.db').textContent = mut[i] ? 'MUTE' : t;
  X[i].querySelector('.lcd').textContent = K[i][0] + '\n' + (mut[i] ? 'MUTE' : t);
}
const sett = (i, v) => { cancelAnimationFrame(anim); vis[i] = M[na].v[i] = Math.max(0, Math.min(1, v)); K.forEach((_, k) => { vis[k] = M[na].v[k]; tegn(k); }); };
function bytt(m) {
  na = m; $$('.velg button').forEach(b => b.setAttribute('aria-pressed', b.dataset.m === m)); $('.bord').style.setProperty('--mc', M[m].c); $('#app').style.setProperty('--mc', M[m].c);
  cancelAnimationFrame(anim); const fra = [...vis], t0 = performance.now();
  const steg = t => { let f = false; K.forEach((_, i) => { const u = ro ? 1 : Math.max(0, Math.min(1, (t - t0 - i * 35) / 420)), e = 1 - (1 - u) ** 3; if (u < 1) f = true; vis[i] = fra[i] + (M[m].v[i] - fra[i]) * e; tegn(i); }); if (f) anim = requestAnimationFrame(steg); };
  anim = requestAnimationFrame(steg);
}
let rort = false;
$$('.velg button').forEach(b => b.onclick = () => { rort = true; bytt(b.dataset.m); });
$$('.tst').forEach(b => b.onclick = () => { const i = +b.dataset.mute; mut[i] = !mut[i]; b.setAttribute('aria-pressed', mut[i]); tegn(i); });
$$('.sl').forEach(s => {
  const i = +s.dataset.i; let off = 0;
  const pos = e => { const r = s.getBoundingClientRect(); return 1 - (e.clientY - r.top - 12) / (r.height - 24); };
  s.onpointerdown = e => { rort = true; s.setPointerCapture(e.pointerId); const p = pos(e); off = Math.abs(p - vis[i]) < .16 ? vis[i] - p : 0; sett(i, p + off); };
  s.onpointermove = e => { if (s.hasPointerCapture(e.pointerId)) sett(i, pos(e) + off); };
  s.onkeydown = e => { const d = { ArrowUp: .02, ArrowRight: .02, ArrowDown: -.02, ArrowLeft: -.02, PageUp: .1, PageDown: -.1 }[e.key]; if (d) { e.preventDefault(); rort = true; sett(i, vis[i] + d); } };
});
K.forEach((_, i) => tegn(i));
/* Viser det fram av seg selv til noen tar over */
if (!ro) { let syn = false; new IntersectionObserver(e => { syn = e[0].isIntersecting; }, { threshold: .4 }).observe($('.bord')); const r = ['mon', 'fx', 'foh']; let n = 0; const iv = setInterval(() => { if (rort) return clearInterval(iv); if (syn && !document.hidden) bytt(r[n++ % 3]); }, 3200); }

/* Telefonen finner utstyret */
{ const s = $('#sok'), L = [...s.querySelectorAll('.gk'), s.querySelector('.klar')]; let T = [];
  const kjor = () => { T.forEach(clearTimeout); L.forEach(e => e.classList.remove('ok')); T = L.map((e, i) => setTimeout(() => e.classList.add('ok'), 900 + i * 750)); T.push(setTimeout(kjor, 9000)); };
  if (ro) L.forEach(e => e.classList.add('ok')); else new IntersectionObserver(e => { if (e[0].isIntersecting) kjor(); else T.forEach(clearTimeout); }, { threshold: .3 }).observe(s); }

/* Oppsettet */
const led = (id, d, k = '') => `<g class="ut" data-d="${id}"><path class="led" d="${d}"/><path class="puls ${k}" d="${d}"/></g>`;
const tx = (x, y, a, b = '') => `<text x="${x}" y="${y}" text-anchor="middle">${a}</text>` + (b ? `<text class="sm" x="${x}" y="${y + 20}" text-anchor="middle">${b}</text>` : '');
const fader = (x, y, h, p, c = '#e3121b') => `<rect x="${x - 2}" y="${y}" width="4" height="${h}" rx="2" fill="#000"/><rect x="${x - 2}" y="${y + h * p}" width="4" height="${h * (1 - p)}" rx="2" fill="${c}"/><rect x="${x - 7}" y="${y + h * p - 5}" width="14" height="10" rx="2" fill="#dfe1e3"/>`;
$('#skj').innerHTML = `<svg viewBox="0 0 760 560" role="img" aria-label="Tegning av hvordan utstyret er koblet sammen">
<defs><linearGradient id="m" x2="0" y2="1"><stop stop-color="#3b3e43"/><stop offset="1" stop-color="#131416"/></linearGradient></defs>
${led('', 'M168 300H285', 'g')}${led('', 'M475 300H590', 'g')}${led('', 'M380 232V176', '')}${led('', 'M330 110H190', 'b')}${led('', 'M430 110H560', 'b')}
${led('pi', 'M380 374V440', 'g')}${led('pi', 'M330 480H250V150H330', 'b')}${led('xp', 'M440 480H540', 'b')}${led('xa', 'M600 430V404H526V140H430', 'b')}
<g><rect x="285" y="232" width="190" height="142" rx="8" fill="url(#m)"/><rect x="299" y="246" width="104" height="66" rx="3" fill="#0b2b44"/>${[0, 1, 2, 3, 4, 5].map(i => `<rect x="${306 + i * 16}" y="${266 + (i * 7) % 20}" width="8" height="${40 - (i * 7) % 20}" fill="#58b7ea"/>`).join('')}${[0, 1, 2, 3].map(i => `<circle cx="${418 + i * 14}" cy="258" r="5" fill="#83878c"/><rect x="${413 + i * 14}" y="274" width="10" height="8" rx="2" fill="${i % 2 ? '#dfe7f5' : '#ff7a2d'}"/>`).join('')}<text x="380" y="345" text-anchor="middle" style="fill:#fff;font-size:20px">WING Rack</text></g>
<g><rect x="20" y="262" width="148" height="76" rx="6" fill="url(#m)"/>${[0, 1, 2, 3, 4, 5].map(i => `<circle cx="${40 + i * 21}" cy="284" r="8" fill="#0a0a0b" stroke="#8a8e91" stroke-width="2"/><circle cx="${40 + i * 21}" cy="312" r="8" fill="#0a0a0b" stroke="#8a8e91" stroke-width="2"/>`).join('')}${tx(94, 364, 'Stageboks', 'mikrofoner inn')}</g>
<g><path d="M600 250h62v104h-62z" fill="url(#m)"/><circle cx="631" cy="318" r="23" fill="#0a0a0b" stroke="#777b80" stroke-width="3"/><circle cx="631" cy="273" r="10" fill="#0a0a0b" stroke="#777b80" stroke-width="3"/><path d="M690 330q0-34 22-34t22 34" fill="none" stroke="#17181a" stroke-width="6"/><rect x="683" y="326" width="14" height="24" rx="6" fill="#17181a"/><rect x="727" y="326" width="14" height="24" rx="6" fill="#17181a"/>${tx(670, 380, 'PA og monitorer')}</g>
<g><rect x="330" y="62" width="100" height="114" rx="8" fill="#fff" stroke="#17181a" stroke-width="3"/><path d="M350 100q30-28 60 0M361 113q19-17 38 0" fill="none" stroke="#17181a" stroke-width="5" stroke-linecap="round"/><circle cx="380" cy="126" r="5" fill="#17181a"/><text class="sm" x="380" y="158" text-anchor="middle">Ruter</text></g>
<g><rect x="20" y="42" width="170" height="112" rx="10" fill="#0b0b0c" stroke="#55585e" stroke-width="3"/>${[0, 1, 2, 3, 4, 5, 6].map(i => fader(42 + i * 21, 62, 70, [.3, .5, .4, .6, .2, .45, .35][i])).join('')}${tx(105, 180, 'Appen')}</g>
<g>${[0, 1, 2].map(i => `<rect x="${562 + i * 62}" y="44" width="48" height="94" rx="8" fill="#0b0b0c" stroke="#55585e" stroke-width="3"/>${[0, 1].map(k => fader(577 + i * 62 + k * 18, 60, 60, [.3, .6, .45, .25, .55, .4][i * 2 + k], '#3d8bff')).join('')}`).join('')}${tx(648, 28, 'Musikernes telefoner')}</g>
<g class="ut" data-d="pi"><rect x="330" y="440" width="110" height="78" rx="6" fill="#1d6b38"/><rect x="346" y="456" width="30" height="30" rx="3" fill="#17181a"/><rect x="390" y="452" width="40" height="14" rx="2" fill="#c9cccf"/><rect x="390" y="472" width="40" height="14" rx="2" fill="#c9cccf"/><path d="M342 506h84" stroke="#e7c65a" stroke-width="5" stroke-dasharray="3 3"/>${tx(385, 542, 'Raspberry Pi')}</g>
<g class="ut" data-d="xt"><rect x="540" y="430" width="200" height="92" rx="7" fill="url(#m)"/>${[0, 1, 2, 3, 4, 5, 6, 7].map(i => `<rect x="${550 + i * 18}" y="439" width="14" height="9" rx="1" fill="#5aa2ff"/>` + fader(557 + i * 18, 456, 54, [.3, .55, .4, .6, .25, .5, .35, .7][i], '#333')).join('')}<circle cx="715" cy="496" r="15" fill="#0a0a0b" stroke="#dfe7f5" stroke-width="3"/>${tx(640, 545, 'X-Touch')}</g></svg>`;
const T = {
  '00': ['Bare WING og appen', 'Nettbrettet snakker rett med mikseren. Koble til samme nett, så finner appen WING selv.', ['Full kontroll over FOH, effekter og busser', 'Opptak og virtuell lydsjekk', 'Musikerne styrer nivåene sine via QR']],
  '10': ['Med Raspberry Pi', 'Pi-en står i racket og regner ut egne monitormikser. Lyden går over USB til og fra WING.', ['EQ, kompressor, klang og delay per musiker', 'Alltid på, også når nettbrettet er lukket', 'Pausemusikk over Bluetooth', 'Styring fra PC og Mac i nettleseren']],
  '01': ['Med X-Touch, uten Pi', 'X-Touch kobles til nettbrettet, som styrer WING. Du får ekte fadere uten noe ekstra i racket.', ['Åtte motorfadere pluss main', 'Navn og farger i displayene', 'Alt fra WING-oppsettet uten Pi']],
  '11': ['Hele riggen', 'Pi-en holder orden på WING, X-Touch, nettbrett og telefoner samtidig. Alle viser det samme.', ['Motorfadere for FOH, monitor og effekter', 'EQ, kompressor, klang og delay per musiker', 'Pausemusikk over Bluetooth', 'Nettverket trenger ikke internett']],
};
const bPi = $('#bPi'), bXt = $('#bXt');
function opp() {
  const p = bPi.checked, x = bXt.checked, t = T[+p + '' + +x];
  $$('#skj .ut').forEach(g => { const d = g.dataset.d; g.classList.toggle('av', !(!d || (d === 'pi' && p) || (d === 'xt' && x) || (d === 'xp' && x && p) || (d === 'xa' && x && !p))); });
  $('#fT').textContent = t[0]; $('#fP').textContent = t[1]; $('#fL').innerHTML = t[2].map(s => `<li>${s}</li>`).join('');
}
bPi.onchange = bXt.onchange = opp; opp();

/* Bildet følger teksten */
const bil = $$('.vis img'), art = $$('.steg article');
const vs = i => { art.forEach((a, k) => a.classList.toggle('naa', k === i)); bil.forEach((b, k) => b.classList.toggle('paa', k === i)); };
const sio = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) vs(+e.target.dataset.s); }), { rootMargin: '-48% 0px -48% 0px' });
art.forEach(a => sio.observe(a)); vs(0);

/* Opptakssporene */
$('#band').innerHTML = K.slice(0, 6).map(([n, c], s) => { let d = ''; for (let x = 0; x < 240; x++) { const sl2 = s < 2 ? Math.exp(-((x + s * 6) % 12) / 3) : .35 + .5 * Math.abs(Math.sin(x / (9 + s * 4) + s)) * (Math.sin(x / 31 + s * 2) > -.5 ? 1 : .1), h = Math.max(.6, 13 * sl2 * (.6 + .4 * Math.abs(Math.sin(x * 12.9 + s * 78)))); d += `M${x * 5 + 2} ${(15 - h).toFixed(1)}V${(15 + h).toFixed(1)}`; } return `<div style="--c:${c}"><svg viewBox="0 0 1200 30" preserveAspectRatio="none"><path d="${d}" stroke="${c}" stroke-width="2.6"/></svg></div>`; }).join('');
})();
