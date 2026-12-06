# Fit tracker

Persoonlijke PWA om eten/drinken en klachten te loggen, patronen te zien en (straks) wekelijkse progressiefoto's bij te houden.

## Lokaal testen op de pc

```powershell
powershell -ExecutionPolicy Bypass -File serve.ps1
```

Open daarna http://localhost:8080/ in Chrome of Edge.

## Opbouw

- `index.html`, `css/app.css`: schermen in Motus-huisstijl (petrol `#213B40`, mint `#8DFEDA`, Archivo + Open Sans).
- `js/db.js`: IndexedDB en versleuteling (AES-GCM; toestelsleutel, PBKDF2-wachtwoordzinsleutel).
- `js/store.js`: records (food, log, tpl, sym, ctx, set), versleutelde back-up.
- `js/analysis.js`: vergelijkt wat je in een tijdvenster vóór een klacht at met klachtvrije momenten (per categorie, kenmerk of product).
- `js/macros.js`: hoeveelheden × voedingswaarde per 100 g/ml, maaltijden, dag-/weektotalen en doelen.
- `js/scanner.js`, `js/off.js`: barcode scannen (BarcodeDetector, anders `js/vendor/html5-qrcode.min.js` v2.3.8) en opzoeken bij Open Food Facts.
- `js/vault.js`, `js/camera.js`: fotokluis (wachtwoordzin → PBKDF2 → AES-GCM), camera met spookbeeld, gewicht.
- `sw.js`, `manifest.webmanifest`: offline werken en installeren op het beginscherm.

## Iconen

Lijn-iconen uit [Lucide](https://lucide.dev) (lucide-static 0.460.0, ISC-licentie), meegeleverd in `js/icons.js`.

## Privacy

- Geen server, geen account: alles staat versleuteld in de browser op je toestel.
- Back-ups worden versleuteld met een wachtwoordzin. Wachtwoordzin kwijt = back-up niet meer te openen.
- Deze repository bevat alleen code, nooit gegevens of foto's.
