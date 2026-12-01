# EuroLash Trondheim – nettsideforslag

Live: https://sidefiks.no/deli (PIN-beskyttet, 8 siffer)
Kunde: Delaram Roohi, EuroLash Trondheim – Brattørgata 8, 7010 Trondheim
Dagens side: https://eurolash-trondheim.no
Booking: https://timma.no/salong/eurolash-trondheim

## Mappestruktur

```
deli/
├── index.html      ← hele siden (HTML + CSS + JS i én fil)
├── README.md       ← denne fila
└── img/            ← egne bilder (erstatter bildene som hentes fra eurolash-trondheim.no)
    └── README.md   ← liste over hvilke bilder som trengs
```

Ruting ligger i `/vercel.json` i rota: `/deli` og `/deli/` → `/deli/index.html`.
Alt som pushes til `main` publiseres automatisk av Vercel (prosjekt «sidefiks»).

## Seksjoner i index.html

| Seksjon | id / klasse | Innhold |
|---|---|---|
| PIN-gate | `#gate` | 8-sifret kode, lagret som SHA-256-hash |
| Meny | `header#top` | Lenker + «Bestill time» |
| Toppbilde | `.hero` | Overskrift, CTA, nøkkeltall |
| Behandlinger | `#behandlinger` | 3 kategorier: Vipper, Bryn, Microblading (bilde + kort tekst + liste) |
| Om Delaram | `#om` | Historie 2014 → i dag |
| Produkter | `#produkter` | Vipper, Lim, Pinsett |
| Gavekort | `#gavekort` | Lenke til gavekort |
| Instagram | `.insta` | 4 bilder → @eurolash.trd |
| Kontakt | `#kontakt` | Adresse, tlf, e-post, kart |

## Bytte PIN-kode

Koden står ikke i klartekst. Lag ny hash og bytt verdien `HASH` i index.html:

- PowerShell: `$s=[Text.Encoding]::UTF8.GetBytes('12345678'); -join ([Security.Cryptography.SHA256]::Create().ComputeHash($s) | % { $_.ToString('x2') })`
- Nettleserkonsoll: `[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('12345678')))].map(x=>x.toString(16).padStart(2,'0')).join('')`

Merk: PIN-sperren er kun på klientsiden – god nok for et forslag, ikke for hemmelig innhold.

## Gjenstår / ideer

- [ ] Ett godt bilde per behandlingskategori (se img/README.md) – i dag brukes skiltbildet/salongbilder fra dagens side
- [ ] Priser per behandling (står i Timma, ikke på dagens side)
- [ ] Åpningstider
- [ ] Kundeomtaler
- [ ] Lenke til nettbutikk for produktene
- [ ] Ved lansering: fjern PIN-gate og `noindex`-metataggen
