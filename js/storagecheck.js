// Controleert of de app hier gegevens kan bewaren, en legt uit wat je kunt doen als dat niet lukt.
// Veelvoorkomende oorzaken: privé-/incognitovenster, de ingebouwde browser van WhatsApp, Instagram
// of Facebook (die wissen gegevens vaak bij sluiten), of opslag die door de browser is geblokkeerd.

import { idb } from './db.js';

const ua = navigator.userAgent || '';
export const isIOS = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const isStandalone = () => window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;

// Ingebouwde browsers van apps (link geopend vanuit een chat of social media).
export function inAppBrowser() {
  const m = ua.match(/FBAN|FBAV|FB_IAB|Instagram|WhatsApp|Snapchat|LinkedInApp|Line\/|MicroMessenger|TikTok|musical_ly|GSA\//);
  if (m) {
    const k = m[0];
    return /FB/.test(k) ? 'Facebook' : k === 'GSA/' ? 'de Google-app' : k.replace('/', '').replace('musical_ly', 'TikTok');
  }
  // iOS: een WebView zonder "Safari" in de user agent is een ingebouwde browser (niet in standalone-modus).
  if (isIOS && !isStandalone() && !/Safari\//.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua)) return 'een app';
  return null;
}

// Echt testen: iets wegschrijven, teruglezen en weer weghalen.
export async function probe() {
  if (!('indexedDB' in window) || !window.indexedDB) return { ok: false, reason: 'noidb' };
  if (!window.crypto?.subtle) return { ok: false, reason: 'nocrypto' };
  try {
    const v = 'probe-' + Date.now();
    await idb.put('meta', v, 'probe');
    const back = await idb.get('meta', 'probe');
    await idb.del('meta', 'probe');
    if (back !== v) return { ok: false, reason: 'readback' };
  } catch (e) {
    return { ok: false, reason: e?.name === 'QuotaExceededError' ? 'quota' : 'write', detail: e?.name || e?.message };
  }
  return { ok: true };
}

// Uitleg in gewone taal: wat er aan de hand is en wat je kunt doen.
export function helpHTML(reason, esc) {
  const app = inAppBrowser();
  const cause = {
    noidb: 'Deze browser staat niet toe dat de app gegevens bewaart.',
    nocrypto: 'Deze browser ondersteunt de versleuteling niet die de app gebruikt.',
    quota: 'De opslag in deze browser is vol of geblokkeerd.',
    write: 'De browser blokkeert het bewaren van gegevens.',
    readback: 'Gegevens worden niet goed bewaard in deze browser.',
    inapp: `Je hebt de app geopend in de ingebouwde browser van ${app || 'een app'}. Die wist je gegevens vaak zodra je hem sluit.`,
  }[reason] || 'Opslaan lukt niet in deze browser.';
  const steps = isIOS
    ? ['Open de link in <b>Safari</b> (in een chat-app: tik op ··· of het kompas-icoon → Open in Safari).', 'Gebruik geen <b>privévenster</b> (tabbladen-knop → kies een gewone tabgroep).', 'Zet de app op je beginscherm: <b>Delen → Zet op beginscherm</b>. Open hem voortaan via dat icoon.']
    : ['Open de link in <b>Chrome</b> (in een chat-app: tik op ⋮ → Openen in Chrome).', 'Gebruik geen <b>incognitovenster</b>.', 'Installeer de app: ⋮ → <b>App installeren</b> of Toevoegen aan startscherm.'];
  return `<p style="margin-top:0">${esc(cause)}</p>
    <p class="small" style="margin:0 0 6px"><b>Zo los je het op:</b></p>
    <ol class="small" style="margin:0;padding-left:20px;line-height:1.5">${steps.map((s) => `<li>${s}</li>`).join('')}</ol>
    <p class="muted small" style="margin:10px 0 0">Adres van de app: <b>${esc(location.origin + location.pathname)}</b>. Je gegevens staan alleen op dit toestel; er gaat niets naar een server.</p>`;
}
