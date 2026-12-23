(()=>{'use strict';
const root=location.pathname==='/'||location.pathname==='/index.html';
const contact=root?'#kontakt':'/#kontakt';
const home=root?'#top':'/';
const links=[['Forsiden',home],['Funksjoner',root?'#admin':'/#admin'],['Se ekte eksempler','/demo/'],['Referanser',root?'#arbeid':'/#arbeid'],['Priser',root?'#priser':'/#priser'],['Admin','/admin/'],['Gratis førsteutkast',contact]];
function element(tag,text,cls){const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n}
const menu=element('div',null,'sf-float-menu');
const mb=element('button',null,'sf-menu-toggle');mb.type='button';mb.setAttribute('aria-label','Åpne meny');mb.setAttribute('aria-expanded','false');mb.setAttribute('aria-controls','sf-menu-pop');
mb.innerHTML='<svg class="sf-hamb" viewBox="0 0 24 24" aria-hidden="true"><path stroke="currentColor" stroke-width="2.4" stroke-linecap="round" d="M4 6h16M4 12h16M4 18h16"/></svg><svg class="sf-x" viewBox="0 0 24 24" aria-hidden="true"><path stroke="currentColor" stroke-width="2.4" stroke-linecap="round" d="m6 6 12 12M18 6 6 18"/></svg>';
const panel=element('nav',null,'sf-menu-pop');panel.id='sf-menu-pop';panel.hidden=true;panel.setAttribute('aria-label','Flytende meny');
links.forEach((x,i)=>{const a=element('a',x[0],i===links.length-1?'sf-menu-cta':'');a.href=x[1];if(i===links.length-1)a.append(element('span','→'));panel.append(a)});
menu.append(mb,panel);document.body.append(menu);
const chat=element('div',null,'sf-chat-shell');const cb=element('button',null,'sf-chat-toggle');cb.type='button';cb.setAttribute('aria-label','Åpne Sidefiks-assistent');cb.setAttribute('aria-expanded','false');cb.setAttribute('aria-controls','sf-chat-pop');
cb.innerHTML='<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M19 11.5a7 7 0 0 1-7 7 9 9 0 0 1-2.3-.3L5 20l1.6-4.4a7 7 0 1 1 12.4-4.1Z" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M9 11.5h6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg><span>Spør Sidefiks</span>';
const chatPanel=element('section',null,'sf-chat-pop');chatPanel.id='sf-chat-pop';chatPanel.hidden=true;chatPanel.setAttribute('aria-label','Sidefiks-assistent');
const cHead=element('div',null,'sf-chat-head'),ct=element('div');ct.append(element('strong','Sidefiks-assistent'),element('small','AI-assistent · spør om Sidefiks'));const close=element('button','×','sf-chat-close');close.type='button';close.setAttribute('aria-label','Lukk chat');cHead.append(ct,close);
const log=element('div',null,'sf-chat-log');log.setAttribute('role','log');log.setAttribute('aria-live','polite');
const chips=element('div',null,'sf-chat-suggestions');
const form=element('form',null,'sf-chat-form');const input=element('input');input.placeholder='Hva lurer du på?';input.maxLength=500;input.autocomplete='off';input.setAttribute('aria-label','Skriv spørsmål');const send=element('button','➤');send.type='submit';send.setAttribute('aria-label','Send spørsmål');form.append(input,send);
chatPanel.append(cHead,log,chips,form,element('div','AI-svar behandles av en ekstern AI-tjeneste. Ikke oppgi personopplysninger.','sf-chat-note'));chat.append(chatPanel,cb);document.body.append(chat);
function closeMenu(focus=false){panel.hidden=true;mb.setAttribute('aria-expanded','false');mb.setAttribute('aria-label','Åpne meny');if(focus)mb.focus({preventScroll:true})}
function openMenu(){closeChat(false);panel.hidden=false;mb.setAttribute('aria-expanded','true');mb.setAttribute('aria-label','Lukk meny')}
function closeChat(focus=false){chatPanel.hidden=true;cb.setAttribute('aria-expanded','false');cb.setAttribute('aria-label','Åpne Sidefiks-assistent');if(focus)cb.focus({preventScroll:true})}
let greeted=false;
function openChat(){closeMenu();chatPanel.hidden=false;cb.setAttribute('aria-expanded','true');cb.setAttribute('aria-label','Lukk Sidefiks-assistent');if(!greeted){greeted=true;append('bot','Hei! 👋 Jeg kan hjelpe deg med gratis førsteutkast, priser og hva vi kan bygge. Hva lurer du på?',[['Se ekte eksempler','/demo/']]);}log.scrollTop=log.scrollHeight;}
mb.onclick=()=>panel.hidden?openMenu():closeMenu(true);
cb.onclick=()=>chatPanel.hidden?openChat():closeChat(true);close.onclick=()=>closeChat(true);
panel.addEventListener('click',e=>{if(e.target.closest('a'))closeMenu()});
chatPanel.addEventListener('click',e=>{if(e.target.closest('a[href="#kontakt"], a[href="/#kontakt"]'))closeChat()});
document.addEventListener('pointerdown',e=>{if(!panel.hidden&&!menu.contains(e.target))closeMenu();if(!chatPanel.hidden&&!chat.contains(e.target))closeChat()});
document.addEventListener('keydown',e=>{if(e.key==='Escape'){if(!panel.hidden){e.preventDefault();closeMenu(true)}else if(!chatPanel.hidden){e.preventDefault();closeChat(true)}}});
document.addEventListener('sf:contact-open',()=>{closeMenu();closeChat()});
const topics=[
{keys:['gratis','førsteutkast','forsteutkast','uforplikt','prøveutkast','skisse'],answer:'Ja! Du kan få et gratis og uforpliktende førsteutkast innen 3 dager etter at vi har fått nødvendig informasjon, slik at du får se hvordan nettsiden din kan bli. Fortell oss litt om virksomheten og ønskene dine.',links:[['Få gratis førsteutkast →',contact]]},
{keys:['pris','kost','dyr','budsjett for nettside','abonnement','måned','betale'],answer:'Vi tilbyr enkle nettsider fra kun 5 000 kr eks. mva. som engangspris, eller fra 990 kr eks. mva. per måned. Endelig pris avhenger av funksjoner og omfang. Førsteutkastet er gratis.',links:[['Se priser →',root?'#priser':'/#priser'],['Få gratis førsteutkast →',contact]]},
{keys:['eksisterende','gammel side','oppgrad','fikse','overfør','flytt','bytte nettside','har en nettside','domen'],answer:'Vi kan også forbedre en nettside du allerede har. Oppgi den eksisterende nettadressen i kontaktskjemaet, så vurderer vi hvordan vi kan beholde det som fungerer og forbedre det du trenger. Eventuell flytting planlegges uten å slå av den gamle siden først.',links:[['Fortell oss om nettsiden →',contact]]},
{keys:['admin','innlogg','portal','drift','rolle','rediger','oppdatere selv','glemt passord'],answer:'Vi kan bygge egen admininnlogging med tilpassede verktøy og brukerroller, slik at du selv kan oppdatere innhold, bilder, produkter, avtaler og annet virksomheten trenger.',links:[['Prøv admin-demo →','/demo/#admin'],['Se funksjonene →','/demo/']]},
{keys:['festival','arrangement','billett','konsert'],answer:'For festivaler og arrangementer kan vi bygge program, billettlenker, oversikt over salg og omsetning, festivalbudsjett, utstilleravtaler og markedsføringsverktøy. Live-data forutsetter at billettleverandøren støtter integrasjon.',links:[['Prøv festivalbudsjett →','/demo/#budget'],['Prøv billettsalg →','/demo/#tickets']]},
{keys:['nettbutikk','handlekurv','betaling','produkt','ehandel','e-handel'],answer:'Vi kan bygge produktkatalog, nettbutikk, handlekurv og betaling tilpasset virksomheten. Behov for lager, frakt og betalingsleverandør avklarer vi i prosjektet.',links:[['Prøv nettbutikk →','/demo/#shop']]},
{keys:['book','kalender','reserv','timebestill','ledig tid'],answer:'Vi kan lage booking og kalender der kunder velger ledige tidspunkt, og dere får et tilpasset verktøy for å følge opp bestillingene. Se hvordan det kan fungere i demoen.',links:[['Prøv booking →','/demo/#booking']]},
{keys:['trafikk','statistikk','analyse','besøk','sidevisning'],answer:'Ja. Vi kan legge inn trafikkanalyse som viser sidevisninger, besøk og utvikling over tid, med statistikk per nettsted og trafikkilder når dataene er tilgjengelige. Måling starter når den kobles til.',links:[['Prøv trafikkoversikten →','/demo/#traffic']]},
{keys:['qr','kodegenerator','qr-kode'],answer:'QR-verktøyet kan lage skannbare koder til for eksempel billettlenker, påmelding, menyer og informasjon. I demoen kan du lage og laste ned din egen kode.',links:[['Prøv QR-generator →','/demo/#qr']]},
{keys:['plakat','skjerm','so-me','some','facebook','markedsfør','innhold','reklame'],answer:'Vi kan lage verktøy for plakater, SOME-innhold og 16:9 skjermmotiver med egen profil, tekst og bilder. Publiseringsintegrasjoner avklares etter behov.',links:[['Prøv plakatgenerator →','/demo/#poster'],['Prøv skjermverktøy →','/demo/#screen']]},
{keys:['nyhetsbrev','sms','varsling','e-post','email','mail'],answer:'Vi kan legge inn egne nyhetsbrevmaler, e-post- og SMS-varsler, tilpasset kundelister og tilgjengelige integrasjoner. Test utkast i demoen, uten å sende noe.',links:[['Prøv nyhetsbrev og SMS →','/demo/#newsletter']]},
{keys:['norsk','trøndelag','trondheim','support','hjelp etter','kundeservice','lokal'],answer:'Sidefiks er en norsk leverandør, eid av Mancave Studio AS, med utvikling og support i Trøndelag, Norge. Du får en direkte kontakt i stedet for en anonym kø.',links:[['Ta kontakt →',contact]]},
{keys:['språk','engelsk','oversett','flerspråk'],answer:'Vi kan lage nettsider på norsk, engelsk og flere språk, med en språkbryter som gjør det enkelt å skifte språk.',links:[['Prøv språkbytte →','/demo/#language']]},
{keys:['avtale','signering','utstiller','sponsor','firmaopp','orgnummer','kontrakt'],answer:'Vi kan bygge firmaoppslag, avtalemaler og egne portaler for kunder, sponsorer og utstillere. Digital signering kan kobles inn etter hvilke krav dere har.',links:[['Prøv avtaler →','/demo/#contracts'],['Prøv firmaoppslag →','/demo/#company']]},
{keys:['lager','kunde','ordre','plukk','kartotek','integrasjon','fiken','automatiser'],answer:'Vi kan lage tilpassede driftsverktøy med kundekartotek, lager, ordre, rapportering og automasjoner. Eksterne integrasjoner må være tilgjengelige og ha nødvendige tillatelser.',links:[['Prøv lager og ordre →','/demo/#crm'],['Prøv arbeidsflyt →','/demo/#workflow']]},
{keys:['tid','snart','lenge','levering','rask','ferdig','dager','uker'],answer:'Vi kan raskt lage et førsteutkast du kan vurdere. Hvor lang tid den ferdige løsningen tar avhenger av innhold og funksjoner, og det avklarer vi sammen.',links:[['Be om et gratis førsteutkast →',contact]]},
{keys:['demo','eksempel','referanse','tidligere','laget','portefølje','prøv'],answer:'Vi har et demobibliotek med 21 funksjoner du kan teste eller se eksempler på. Der finner du både nettsidefunksjoner, admin, salgsverktøy, markedsføring og statistikk.',links:[['Utforsk demobiblioteket →','/demo/'],['Se referanser →',root?'#arbeid':'/#arbeid']]},
{keys:['kontakt','telefon','snakke','hvor','møte','tilbud','forespørsel'],answer:'Send en uforpliktende forespørsel i kontaktskjemaet. Du kan også kontakte oss direkte på hei@sidefiks.no.',links:[['Åpne kontaktskjemaet →',contact]]}];
let lastTopic=null;
const norm=x=>x.toLocaleLowerCase('nb-NO').normalize('NFC');
function append(who,text,ls){const v=element('div',text,'sf-chat-msg '+who);if(ls)for(const x of ls){const a=element('a',x[0]);a.href=x[1];v.append(a)}log.append(v);log.scrollTop=log.scrollHeight;return v}
function answer(q){const t=norm(q);if(/^(hei|hallo|heisann|hallois|yo)[!\s.]*$/.test(t)){append('bot','Hei! Hva vil du vite om Sidefiks?');return;}
if(/^(takk|tusen takk|supert|flott|bra)[!\s.]*$/.test(t)){append('bot','Bare hyggelig! Du kan også prøve funksjonene eller be om et gratis førsteutkast.',[['Gratis førsteutkast →',contact]]);return;}
const ranked=topics.map((x,i)=>({x,i,n:x.keys.reduce((a,k)=>a+(t.includes(k)?(k.includes(' ')?3:Math.min(3,k.length/5+1)):0),0)})).sort((a,b)=>b.n-a.n);
if(ranked[0].n>0){lastTopic=ranked[0].x;append('bot',lastTopic.answer,lastTopic.links);return;}
if(lastTopic&&/\b(den|det|dette|mer|hvordan|eksempel|vise)\b/.test(t)){append('bot','Du kan utforske denne funksjonen i demoen. For en løsning tilpasset virksomheten din, fortell oss hva du vil oppnå.',[...lastTopic.links,['Få gratis førsteutkast →',contact]]);return;}
append('bot','Jeg vil ikke gjette på detaljer jeg ikke kjenner. Jeg kan hjelpe med priser, gratis førsteutkast, nettsider, admin, salg, booking, QR-koder og statistikk. For noe mer konkret, send oss en forespørsel.',[['Se demoer →','/demo/'],['Spør oss direkte →',contact]]);}
const conversation=[];let pendingAnswer=false;
async function ask(q){
q=q.trim().slice(0,500);if(!q||pendingAnswer)return;
append('human',q);conversation.push({role:'user',content:q});input.value='';pendingAnswer=true;send.disabled=true;chips.querySelectorAll('button').forEach(b=>b.disabled=true);
const pending=append('bot','Tenker litt …');
try{const r=await fetch('/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({messages:conversation.slice(-5)})});const j=await r.json();if(!r.ok||j.mode!=='ai'||typeof j.answer!=='string')throw Error(j.error||'AI utilgjengelig');pending.remove();append('bot',j.answer,j.links||[]);conversation.push({role:'assistant',content:j.answer});}
catch(e){pending.remove();const t=norm(q);let fallback,ls;
if(/^hva koster (det|en nettside)[?\s]*$/.test(t)){fallback='Prisene starter på kun 5 000 kr eks. mva. for en enkel nettside som engangspris eller 990 kr eks. mva. per måned. AI-tjenesten er dessverre midlertidig utilgjengelig for oppfølgingsspørsmål.';ls=[['Se priser →',root?'#priser':'/#priser']];}
else if(/^(gratis førsteutkast|er førsteutkastet gratis)[?\s]*$/.test(t)||(/førsteutkast|utkastet/.test(t)&&/når|tid|dager|lenge|rask/.test(t))){fallback='Ja, førsteutkastet er gratis og uforpliktende og klart innen 3 dager etter at vi har fått nødvendig informasjon. AI-tjenesten er midlertidig utilgjengelig, men du kan sende en forespørsel.';ls=[['Gratis førsteutkast →',contact]];}
else{fallback='Jeg får ikke tak i AI akkurat nå. Jeg vil heller si fra enn å gjette på et svar. Send oss gjerne spørsmålet direkte.';ls=[['Spør oss direkte →',contact]];}
append('bot',fallback,ls);}
finally{pendingAnswer=false;send.disabled=false;chips.querySelectorAll('button').forEach(b=>b.disabled=false);}
}
['Hva koster det?','Gratis førsteutkast','Jeg har en nettside','Prøv admin'].forEach(x=>{const b=element('button',x);b.type='button';b.onclick=()=>ask(x);chips.append(b)});
form.addEventListener('submit',e=>{e.preventDefault();ask(input.value)});
})();
