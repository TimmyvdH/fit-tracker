import * as S from './store.js';
import { CATS, CAT, SYMS, SYM, SEV, TAGS, TAG, MACROS, MACRO, MEALS, MEAL, SYM_NOTES, COMMON_NOTES, ACTS, ACT, INTENS, CUSTOM_SYM_ICON, isDrink } from './constants.js';
import * as M from './macros.js';
import * as SC from './score.js';
import { icon } from './icons.js';
import { openOnboarding } from './onboarding.js';
import { RECIPES, INGR, RECIPE_TAGS } from './recipes.js';
import { analyzeAuto, contextCompare, dayKey, explain } from './analysis.js';
import { startScanner, stopScanner, scanImage } from './scanner.js';
import { lookupBarcode } from './off.js';
import * as V from './vault.js';
import { openCamera, fromFile } from './camera.js';
import * as SP from './supplements.js';
import { probe, inAppBrowser, helpHTML } from './storagecheck.js';

// ---------- Hulpjes ----------
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = (n) => String(n).padStart(2, '0');
const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
const startOfDay = (ts) => { const d = new Date(ts); d.setHours(0, 0, 0, 0); return d.getTime(); };
const fmtTime = (ts) => { const d = new Date(ts); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const fmtDay = (ts) => new Date(ts).toLocaleDateString('nl-NL', { weekday: 'long', day: 'numeric', month: 'long' });
const isToday = (ts) => startOfDay(ts) === startOfDay(Date.now());
const catE = (id) => CAT[id]?.e || icon('utensils-crossed');
const DAY = 864e5;
const fmtNum = (n, d = 0) => (n == null ? '–' : Number(n).toLocaleString('nl-NL', { maximumFractionDigits: d }));
// Voor invoervelden: geen duizendtalpunt, komma als decimaalteken.
const fmtIn = (n, d = 1) => (n == null ? '' : String(Math.round(n * 10 ** d) / 10 ** d).replace('.', ','));
const parseNum = (v) => {
  let s = String(v ?? '').trim().replace(/\s/g, '');
  if (!s) return null;
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, ''); // 2.200 of 1.250,5
  const n = parseFloat(s.replace(',', '.'));
  return isNaN(n) ? null : n;
};

const view = { tab: 'vandaag', day: startOfDay(Date.now()) };
let vaultExists = false;
let pendingVault = null; // foto's uit een back-up die wachten op een open kluis
const ph = { pose: 'all' };
const POSES = [{ id: 'voor', label: 'Voorkant' }, { id: 'zij', label: 'Zijkant' }, { id: 'achter', label: 'Achterkant' }];
const POSE = Object.fromEntries(POSES.map((p) => [p.id, p]));
const DOW = ['zondag', 'maandag', 'dinsdag', 'woensdag', 'donderdag', 'vrijdag', 'zaterdag'];
const ins = { type: 'all', by: 'cat' };
let insRows = [];
let sheet = null; // staat van het open paneel

// ---------- Opstarten ----------
async function boot() {
  document.querySelectorAll('[data-icon]').forEach((el) => (el.innerHTML = icon(el.dataset.icon)));
  // Eerst controleren of bewaren hier überhaupt lukt; anders meteen uitleggen wat je kunt doen.
  const pr = await probe();
  if (!pr.ok) { storageAlert(pr.reason, true, pr.detail); return; }
  try {
    await S.init();
  } catch (e) {
    storageAlert('write', true, e?.cause?.name || e?.name || e?.message);
    return;
  }
  S.onSaveError((e) => storageAlert(e.cause?.name === 'QuotaExceededError' ? 'quota' : 'write', false, e.cause?.name || e.cause?.message));
  navigator.storage?.persist?.().catch(() => {});
  if (inAppBrowser() && !sessionStorageGet('inappOk')) setTimeout(() => storageAlert('inapp', false), 600);
  vaultExists = await V.isSetup();
  await SC.syncWeekScores().catch((e) => console.warn('Weekscore', e));
  if (!S.settings().onboarded) {
    openOnboarding({ onDone: () => { render(); setTimeout(showNotices, 400); } });
  } else if (!userName() && !S.settings().nameAsked) {
    setTimeout(() => askName(() => setTimeout(showNotices, 300)), 400);
  } else {
    setTimeout(showNotices, 400);
  }
  setTimeout(backfillFruitVeg, 1500);
  render();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}

// ---------- Opslagproblemen ----------
const sessionStorageGet = (k) => { try { return sessionStorage.getItem(k); } catch { return null; } };
const sessionStorageSet = (k, v) => { try { sessionStorage.setItem(k, v); } catch {} };
// blocking: de app kan niet verder (niets te bewaren). Anders kun je de melding wegtikken.
function storageAlert(reason, blocking, detail) {
  if ($('.storefail')) return; // al zichtbaar
  const el = document.createElement('div');
  el.className = 'storefail';
  el.setAttribute('role', 'alertdialog');
  const title = reason === 'inapp' ? 'Je gegevens blijven hier misschien niet bewaard' : blocking ? 'Deze browser kan niets bewaren' : 'Opslaan is niet gelukt';
  el.innerHTML = `<div class="card">
      <h2 style="margin-top:0">${esc(title)}</h2>
      ${helpHTML(reason, esc)}
      ${detail ? `<p class="muted small" style="margin:8px 0 0">Technische melding: ${esc(String(detail))}</p>` : ''}
      <div class="btnrow">
        ${blocking ? '' : `<button class="btn ghost" data-sf="close">${reason === 'inapp' ? 'Toch doorgaan' : 'Sluiten'}</button>`}
        <button class="btn mint" data-sf="reload">Opnieuw proberen</button>
      </div></div>`;
  el.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-sf]');
    if (!b) return;
    if (b.dataset.sf === 'reload') location.reload();
    else { if (reason === 'inapp') sessionStorageSet('inappOk', '1'); el.remove(); }
  });
  document.body.appendChild(el);
}
// Vangnet: een fout die nergens wordt opgevangen, laat de knop anders "niets doen".
window.addEventListener('unhandledrejection', (ev) => {
  if (ev.reason?.storage) return; // al gemeld via storageAlert
  console.error(ev.reason);
  try { toast(`Er ging iets mis: ${ev.reason?.message || ev.reason || 'onbekende fout'}`); } catch {}
});

// Eerder gescande producten één keer aanvullen met groente/fruit per 100 g uit Open Food Facts
// (alleen de barcode gaat naar buiten). Lukt het niet (offline), dan volgende keer opnieuw.
async function backfillFruitVeg() {
  if (!navigator.onLine) return;
  const todo = S.list('food').filter((f) => f.barcode && !f.fvChecked && f.nutr?.veg == null && f.nutr?.fruit == null).slice(0, 25);
  let changed = false;
  for (const f of todo) {
    try {
      const p = await lookupBarcode(f.barcode);
      if (p?.nutr && (p.nutr.veg != null || p.nutr.fruit != null)) {
        f.nutr = { ...(f.nutr || {}), veg: p.nutr.veg, fruit: p.nutr.fruit, fvEst: p.nutr.fvEst };
        changed = true;
      }
      f.fvChecked = true;
      await S.save('food', f);
    } catch { return; }
  }
  if (changed && !sheet) render();
}

// ---------- Render ----------
// Headerfoto per tabblad (Pexels, zie Meer → Foto's).
const HERO = { vandaag: 'dagboek', macros: 'macros', inzicht: 'inzicht', fotos: 'fotos' };
const PAGE_BG = { ...HERO, meer: 'motivatie-2' };
const QUOTES = [
  'Discipline wint van motivatie.', 'Niet tellen. Doen.', 'Saai is het nieuwe sterk.', 'Kleine stappen. Elke dag.',
  'Consistentie verslaat intensiteit.', 'Vandaag telt.', 'Wie logt, die weet.', 'Sterker dan gisteren.',
  'Je hoeft het niet leuk te vinden. Je moet het doen.', 'Eén goede keuze is genoeg om te beginnen.',
];
const imgUrl = (name) => `url('${new URL(`img/${name}.jpg`, location.href).href}')`;
const dayIndex = (ts) => Math.round(startOfDay(ts) / DAY);

function render() {
  document.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === view.tab));
  const header = $('.top');
  const hero = HERO[view.tab];
  header.classList.toggle('hero', !!hero);
  document.body.style.setProperty('--page-img', imgUrl(PAGE_BG[view.tab]));
  const top = $('#top');
  const main = $('#main');
  const dayNav = `
      <div class="daynav">
        <button class="iconbtn" data-act="day" data-d="-1" aria-label="Vorige dag">‹</button>
        <button class="lbl" data-act="day" data-d="0">${isToday(view.day) && view.tab === 'vandaag' && userName() ? `<em class="greet">${esc(greeting())}</em>` : ''}<b>${isToday(view.day) ? 'Vandaag' : esc(fmtDay(view.day).split(' ')[0])}</b><span>${esc(fmtDay(view.day))}</span></button>
        <button class="iconbtn" data-act="day" data-d="1" aria-label="Volgende dag" ${isToday(view.day) ? 'disabled' : ''}>›</button>
      </div>`;
  if (view.tab === 'vandaag') {
    top.innerHTML = dayNav;
    main.innerHTML = dayHTML();
  } else if (view.tab === 'macros') {
    top.innerHTML = dayNav;
    main.innerHTML = macrosHTML();
  } else if (view.tab === 'inzicht') {
    top.innerHTML = `<h1>Inzicht<small>Wat valt samen met je klachten?</small></h1>`;
    main.innerHTML = insightHTML();
  } else if (view.tab === 'fotos') {
    top.innerHTML = `<h1>Resultaten<small>Prestaties, gewicht &amp; foto's</small></h1>${V.isUnlocked() ? `<button class="iconbtn" data-act="ph-settings" aria-label="Instellingen">${icon('settings')}</button><button class="iconbtn" data-act="ph-lock" aria-label="Vergrendelen">${icon('lock')}</button>` : ''}`;
    renderPhotos();
  } else {
    top.innerHTML = `<h1>Meer<small>Doelen, back-up en privacy</small></h1>`;
    main.innerHTML = moreHTML();
  }
}

// ---------- Dagboek ----------
function dayItems(day) {
  const from = day, to = day + DAY;
  const logs = S.list('log').filter((l) => l.ts >= from && l.ts < to).map((l) => ({ k: 'log', ...l }));
  const syms = S.list('sym').filter((s) => s.ts >= from && s.ts < to).map((s) => ({ k: 'sym', ...s }));
  const acts = S.list('act').filter((a) => a.ts >= from && a.ts < to).map((a) => ({ k: 'act', ...a }));
  return [...logs, ...syms, ...acts].sort((a, b) => a.ts - b.ts);
}

function ctxFor(day) {
  return S.state.ctx.get('ctx-' + dayKey(day)) || { id: 'ctx-' + dayKey(day), date: dayKey(day) };
}

const firstLogDay = () => {
  const l = S.list('log');
  return l.length ? startOfDay(Math.min(...l.map((x) => x.ts))) : startOfDay(Date.now());
};
const isoWeek = (ts) => {
  const d = new Date(M.weekStart(ts) + 3 * DAY);
  const y = new Date(d.getFullYear(), 0, 4);
  return 1 + Math.round(((d - y) / DAY - 3 + ((y.getDay() + 6) % 7)) / 7);
};

// ---------- Naam ----------
const userName = () => (S.settings().name || '').trim();
const withName = (s) => (userName() ? `${s}, ${userName()}` : s);
function greeting(now = Date.now()) {
  const h = new Date(now).getHours();
  const part = h < 6 ? 'Goedenacht' : h < 12 ? 'Goedemorgen' : h < 18 ? 'Goedemiddag' : 'Goedenavond';
  return withName(part);
}
// Eén keer vragen (bestaande gebruikers die de welkomstflow al hadden).
function askName(onDone) {
  sheet = { kind: 'ask-name', onDone };
  openSheet(`
    <h2>Hoe mag ik je noemen?</h2>
    <p class="muted small" style="margin:0 2px 10px">Dan spreekt de app je persoonlijk aan. Je naam blijft alleen op je telefoon.</p>
    <input class="field" id="ask-name" placeholder="Je voornaam" autocomplete="given-name" enterkeyhint="done">
    <div class="btnrow"><button class="btn ghost" data-act="name-skip">Liever niet</button><button class="btn mint" data-act="name-save">Opslaan</button></div>`);
  setTimeout(() => $('#ask-name')?.focus(), 80);
}

// ---------- Meldingen in de app ----------
// Verschijnen één keer als je de app opent; daarna nooit meer (per melding-id).
function pendingNotices() {
  const now = Date.now();
  const d = new Date(now);
  const today = startOfDay(now);
  const st = S.settings();
  const seen = new Set(st.seenNotices || []);
  const out = [];
  const hasLogs = S.list('log').length > 0;

  // Afgeronde week
  const lastMon = new Date(M.weekStart(now)); lastMon.setDate(lastMon.getDate() - 7);
  const rec = S.state.week.get('week-' + dayKey(lastMon.getTime()));
  if (rec?.final) {
    out.push({
      id: 'week-' + rec.monday, icon: '', title: `Week ${isoWeek(lastMon.getTime())} afgerond: ${rec.score}/100`,
      text: `${SC.scoreLabel(rec.score)}. Bekijk hoe je score is opgebouwd en waar volgende week de grootste winst zit.`,
      act: 'week-recap', v: rec.monday, label: 'Bekijk weekafsluiting',
    });
  }
  // Weekfoto
  if (photoDue() && now >= lastMoment()) {
    out.push({
      id: 'foto-' + dayKey(lastMoment()), icon: '', title: 'Tijd voor je weekfoto',
      text: "Maak je foto's en weeg jezelf, zodat je je progressie week na week kunt vergelijken.",
      act: 'tab', tab: 'fotos', label: 'Naar resultaten',
    });
  }
  // Zondagavond: week bijna voorbij
  if (d.getDay() === 0 && d.getHours() >= 17 && hasLogs) {
    const live = SC.weekScore(M.weekStart(now), today, firstLogDay());
    if (live) out.push({
      id: 'zondag-' + dayKey(today), icon: '', title: 'Je week zit er bijna op',
      text: `Tussenstand: ${live.score}/100 (${SC.scoreLabel(live.score).toLowerCase()}). Vandaag telt nog mee: log alles en drink je water.`,
      act: 'week-recap', v: dayKey(M.weekStart(now)), label: 'Bekijk tussenstand',
    });
  }
  // Middag en nog niets gelogd
  const logsToday = M.logsBetween(today, M.nextDay(today)).length;
  if (hasLogs && !logsToday && d.getHours() >= 14) {
    const s = SC.streak();
    out.push({
      id: 'leeg-' + dayKey(today), icon: '', title: withName('Nog niets gelogd vandaag'),
      text: s.n ? `Je streak van ${s.n} ${s.n === 1 ? 'dag' : 'dagen'} loopt gevaar. Eén tik is genoeg om hem te houden.` : 'Log wat je vandaag al gegeten hebt; dan klopt je dag weer.',
      act: 'open-food', label: 'Eten loggen',
    });
  }
  // Nieuwe mijlpalen (samen in één melding)
  const fresh = SC.milestones(now).filter((m) => m.got && !seen.has('mijlpaal-' + m.id));
  if (fresh.length) {
    out.push({
      id: 'mijlpaal-' + fresh.map((m) => m.id).join('+'), alsoSeen: fresh.map((m) => 'mijlpaal-' + m.id),
      title: withName(fresh.length === 1 ? 'Mijlpaal behaald' : `${fresh.length} mijlpalen behaald`),
      text: fresh.map((m) => m.label).join(' · ') + '. Sterk werk. Bekijk al je mijlpalen bij Resultaten.',
      act: 'tab', tab: 'fotos', label: 'Bekijk mijlpalen',
    });
  }
  // Back-up
  if (hasLogs && (!st.lastBackup || now - st.lastBackup > 14 * DAY)) {
    out.push({
      id: 'backup-' + d.getFullYear() + '-w' + isoWeek(now), icon: '', title: 'Tijd voor een back-up',
      text: 'Je gegevens staan alleen op dit toestel. Maak een versleutelde back-up, zodat je niets kwijtraakt.',
      act: 'backup', label: 'Back-up maken',
    });
  }
  return out.filter((n) => !seen.has(n.id));
}

let noticeQueue = [];
async function showNotices() {
  if (sheet || document.querySelector('.cam')) return;
  noticeQueue = pendingNotices();
  nextNotice();
}
async function nextNotice() {
  const n = noticeQueue.shift();
  if (!n) return;
  const seen = [...(S.settings().seenNotices || []), n.id, ...(n.alsoSeen || [])].slice(-300);
  await S.setSettings({ seenNotices: seen }); // gezien = niet meer tonen
  sheet = { kind: 'notice', n };
  openSheet(`
    <div class="notice">
      
      <h2>${esc(n.title)}</h2>
      <p>${esc(n.text)}</p>
      ${noticeQueue.length ? `<p class="muted small">Nog ${noticeQueue.length} ${noticeQueue.length === 1 ? 'melding' : 'meldingen'}</p>` : ''}
    </div>
    <div class="btnrow"><button class="btn ghost" data-act="notice-ok">Oké</button><button class="btn mint" data-act="notice-go">${esc(n.label)}</button></div>`);
}

function dayHTML() {
  const items = dayItems(view.day);
  const ctx = ctxFor(view.day);
  const scale = (field, icons) =>
    icons.map((ic, i) => `<button class="${ctx[field] === i + 1 ? 'on' : ''}" data-act="ctx" data-f="${field}" data-v="${i + 1}" aria-label="${field} ${i + 1}">${ic}</button>`).join('');
  const st = SC.streak();
  const live = SC.weekScore(M.weekStart(Date.now()), startOfDay(Date.now()), firstLogDay());
  const pace = isToday(view.day) && S.list('log').length ? SC.paceScore() : null;
  const wg = SC.waterGoal(), wn = SC.waterOn(view.day), ml = SC.glassMl();
  const glasses = Math.max(wg, wn);
  return `
    <div class="statrow">
      <div class="stat ${st.n ? 'hot' : ''}"><b>${st.n}</b><span>${st.n === 1 ? 'dag' : 'dagen'} op rij${st.n && !st.loggedToday ? ' · log vandaag!' : ''}${st.best > st.n ? ` · record ${st.best}` : ''}</span></div>
      ${pace
        ? `<button class="stat" data-act="day-score" data-v="${view.day}"><b class="${scoreClass(pace.score)}">${pace.score}</b><span>op schema</span></button>`
        : `<button class="stat" data-act="day-score" data-v="${view.day}"><b>${SC.dayScoreValue(view.day).score}</b><span>dagscore${isToday(view.day) ? ' · loopt nog' : ''}</span></button>`}
      <button class="stat" data-act="week-recap" data-v="${dayKey(M.weekStart(Date.now()))}"><b>${live ? live.score : '–'}</b><span>weekscore${live ? '' : ' · vanaf morgen'}</span></button>
    </div>
    ${pace?.tip ? `<div class="pacetip"><b>Op schema:</b> ${esc(pace.tip)}</div>` : ''}
    <div class="bigbtns">
      <button class="bigbtn food" data-act="open-food"><span class="e">${icon('utensils')}</span>Eten &amp; drinken<small>Tik, en klaar</small></button>
      <button class="bigbtn sym" data-act="open-sym"><span class="e">${icon('zap')}</span>Klacht<small>Dip, buik, hoofd…</small></button>
      <button class="bigbtn train" data-act="open-act"><span class="e">${icon('dumbbell')}</span>Training<small>Soort &amp; duur</small></button>
    </div>

    <h2>${isToday(view.day) ? 'Vandaag' : 'Deze dag'} gelogd</h2>
    ${items.length
      ? `<div class="card" style="padding:4px 12px"><ul class="timeline">${items.map(itemHTML).join('')}</ul></div>`
      : `<div class="photocard empty-photo" style="--img:${imgUrl('leeg-dagboek')}"><b>${isToday(view.day) ? 'Begin je dag' : 'Niets gelogd'}</b><span>Tik op <strong>Eten &amp; drinken</strong> zodra je iets eet of drinkt. Elke regel telt.</span></div>`}

    <h2>Training deze week</h2>
    ${trainCardHTML()}

    <h2>Water</h2>
    <div class="card water ${wn >= wg ? 'hit' : ''}">
      <div class="mhead"><span><b>${wn}</b> / ${wg} glazen</span><span class="muted">${fmtNum((wn * ml) / 1000, 2)} / ${fmtNum((wg * ml) / 1000, 2)} L${wn >= wg ? ' · <span class="ok">doel gehaald</span>' : ''}</span></div>
      <div class="glasses">${Array.from({ length: glasses }, (_, i) => `<button class="glass ${i < wn ? 'on' : ''}" data-act="water" data-v="${i + 1}" aria-label="${i + 1} glazen"></button>`).join('')}<button class="glass plus" data-act="water" data-v="${wn + 1}" aria-label="Glas erbij">+</button></div>
    </div>

    ${isToday(view.day) ? suggestionsCardHTML() : ''}

    <h2>Gezonde gewoontes</h2>
    ${habitsCardHTML()}

    ${suppDayCardHTML()}

    <div class="photocard moti" style="--img:${imgUrl('motivatie-' + ((dayIndex(view.day) % 3) + 1))}"><b>${esc(QUOTES[dayIndex(view.day) % QUOTES.length])}</b></div>

    <h2>Dagcheck</h2>
    <div class="card check">
      <div class="check-row"><span class="lbl">Slaap</span><div><div class="scale">${scale('sleep', ['1', '2', '3', '4', '5'])}</div><div class="scale-ends"><span>slecht</span><span>top</span></div></div></div>
      <div class="check-row"><span class="lbl">Stress</span><div><div class="scale">${scale('stress', ['1', '2', '3', '4', '5'])}</div><div class="scale-ends"><span>rustig</span><span>heel druk</span></div></div></div>
    </div>`;
}

function itemHTML(it) {
  if (it.k === 'act') {
    const a = ACT[it.type] || ACT.anders;
    const sub = [INTENS[it.intensity], it.note].filter(Boolean).join(' · ');
    return `<li><button class="tl act" data-act="edit" data-k="act" data-id="${it.id}"><span class="t">${fmtTime(it.ts)}</span><span class="e">${a.e}</span><span class="n">${esc(it.type === 'anders' && it.label ? it.label : a.label)}${sub ? `<span class="sub muted small" style="display:block;font-weight:400">${esc(sub)}</span>` : ''}</span><span class="dur">${it.minutes} min</span></button></li>`;
  }
  if (it.k === 'log') {
    const f = S.state.food.get(it.foodId);
    const m = M.macrosOfLog(it);
    return `<li><button class="tl" data-act="edit" data-k="log" data-id="${it.id}"><span class="t">${fmtTime(it.ts)}</span><span class="e">${catE(f?.cat || it.cat)}</span><span class="n">${esc(f?.name || it.name)}${it.amount != null ? `<span class="sub muted small" style="display:block;font-weight:400">${fmtNum(it.amount)} ${esc(it.unit || M.unitOf(f))}</span>` : ''}</span><span class="muted small">${m ? Math.round(m.kcal) + ' kcal' : ''}</span></button></li>`;
  }
  const sy = symOf(it.type);
  const dots = [1, 2, 3, 4, 5].map((i) => `<i class="${i <= it.sev ? 'on' : ''}"></i>`).join('');
  return `<li><button class="tl symp" data-act="edit" data-k="sym" data-id="${it.id}"><span class="t">${fmtTime(it.ts)}</span><span class="e">${sy.e}</span><span class="n">${esc(sy.label)}${symNoteText(it) ? `<span class="sub muted small" style="display:block;font-weight:400">${esc(symNoteText(it))}</span>` : ''}</span><span class="dots">${dots}</span></button></li>`;
}

// Klachtsoorten: vaste lijst + je eigen soorten (via 'Anders'), met 'Anders' altijd achteraan.
const customSyms = () => S.settings().customSyms || [];
const allSyms = (withHidden = false) => [...SYMS.filter((s) => s.id !== 'anders'), ...customSyms().filter((s) => withHidden || !s.hidden).map((s) => ({ ...s, e: CUSTOM_SYM_ICON })), SYM.anders];
const symOf = (id) => SYM[id] || allSyms(true).find((s) => s.id === id) || SYM.anders;

const symNoteText =(s) => [...(s.notes || []), s.note].filter(Boolean).join(' · ');

// ---------- Tijdkiezer ----------
function defaultTs() {
  if (isToday(view.day)) return Date.now();
  return view.day + 12.5 * 3600e3;
}
function timeRowHTML(ts, label = 'Gegeten om', hint = true) {
  const nowish = isToday(view.day) && Math.abs(Date.now() - ts) < 60e3;
  const rel = isToday(view.day)
    ? `<div class="chips">${[['Nu', 0], ['15 min geleden', 15], ['30 min', 30], ['60 min', 60]].map(([l, m]) => `<button class="chip ${nowish && m === 0 ? 'on' : ''}" data-act="rel" data-m="${m}">${l}</button>`).join('')}</div>`
    : '';
  return `<div class="timebox">
    <div class="timehead"><label for="t-time">${esc(label)}</label><input type="time" id="t-time" value="${fmtTime(ts)}"></div>
    ${!isToday(view.day) ? `<div class="muted small">${esc(fmtDay(view.day))}</div>` : ''}
    ${rel}
    ${hint && isToday(view.day) ? `<div class="muted small">Standaard is dit nu. Was het eerder? Pas de tijd aan en tik dan pas op wat je at of dronk. Drankjes komen vanzelf onder Drinken.</div>` : ''}
  </div>`;
}
function readTs() {
  const v = $('#t-time')?.value;
  if (!v) return defaultTs();
  const [h, m] = v.split(':').map(Number);
  return view.day + (h * 60 + m) * 60e3;
}

// ---------- Sheet ----------
function openSheet(html) {
  if (sheet?.kind !== 'scan') stopScanner();
  $('#sheet-body').innerHTML = html;
  $('#sheet-wrap').hidden = false;
  document.body.classList.add('sheet-open');
  $('.sheet').scrollTop = 0;
}
// Pop-upscherm naar beneden vegen om te sluiten (zoals in iOS-apps).
// Werkt vanaf de bovenkant van het scherm: als de inhoud bovenaan staat, of vanaf het grijze streepje.
(function swipeToClose() {
  const el = () => $('.sheet');
  let startY = 0, dy = 0, dragging = false, armed = false, t0 = 0;
  document.addEventListener('touchstart', (e) => {
    const s = el();
    if (!s || $('#sheet-wrap').hidden || !s.contains(e.target) || e.touches.length !== 1) return;
    armed = s.scrollTop <= 0 || !!e.target.closest('.grab');
    startY = e.touches[0].clientY; dy = 0; dragging = false; t0 = Date.now();
  }, { passive: true });
  document.addEventListener('touchmove', (e) => {
    if (!armed) return;
    const s = el();
    dy = e.touches[0].clientY - startY;
    if (!dragging && dy > 8 && s.scrollTop <= 0) { dragging = true; s.style.transition = 'none'; }
    if (!dragging) { if (dy < 0) armed = false; return; }
    e.preventDefault();
    const d = Math.max(0, dy);
    s.style.transform = `translateY(${d}px)`;
    $('.backdrop').style.opacity = String(Math.max(0.15, 1 - d / 500));
  }, { passive: false });
  const end = () => {
    if (!armed) return;
    armed = false;
    const s = el();
    if (!dragging) return;
    dragging = false;
    const fast = dy > 60 && dy / Math.max(1, Date.now() - t0) > 0.5;
    s.style.transition = 'transform .2s ease';
    $('.backdrop').style.transition = 'opacity .2s ease';
    if (dy > 120 || fast) {
      s.style.transform = 'translateY(100%)';
      $('.backdrop').style.opacity = '0';
      setTimeout(() => {
        s.style.transform = ''; s.style.transition = ''; $('.backdrop').style.opacity = ''; $('.backdrop').style.transition = '';
        $('.backdrop').click(); // zelfde als buiten het scherm tikken
      }, 190);
    } else {
      s.style.transform = '';
      $('.backdrop').style.opacity = '';
      setTimeout(() => { s.style.transition = ''; $('.backdrop').style.transition = ''; }, 220);
    }
  };
  document.addEventListener('touchend', end);
  document.addEventListener('touchcancel', end);
})();

function closeSheet() {
  stopScanner();
  $('#sheet-wrap').hidden = true;
  document.body.classList.remove('sheet-open');
  sheet = null;
  render();
}

// ---------- Eten loggen ----------
function openFood(keep) {
  const ts = keep?.ts ?? defaultTs();
  sheet = { kind: 'food', q: '', added: keep?.added || [], addedLogs: keep?.addedLogs || [], creating: false, meal: keep?.meal || null };
  openSheet(`
    <h2>${sheet.meal ? `${MEAL[sheet.meal].e} ${MEAL[sheet.meal].label}: wat eet je?` : 'Wat eet of drink je?'}</h2>
    ${timeRowHTML(ts, 'Tijdstip')}
    <div class="searchrow">
      <input class="search" id="food-q" type="search" placeholder="Zoek of typ iets nieuws…" autocomplete="off" enterkeyhint="search">
      <button class="scanbtn" data-act="scan" aria-label="Barcode scannen">${icon('scan-barcode')}<span>Scan</span></button>
    </div>
    <div id="food-added"></div>
    <div id="food-list"></div>
    <div class="btnrow"><button class="btn mint" data-act="sheet-close">Klaar</button></div>`);
  renderFoodList();
}

function foodRow(f, sub = '') {
  return `<div class="row"><button class="row-main" data-act="food-log" data-id="${f.id}"><span class="e">${catE(f.cat)}</span><span>${esc(f.name)}${sub ? `<span class="sub">${esc(sub)}</span>` : ''}</span></button><button class="star ${f.fav ? 'on' : ''}" data-act="food-fav" data-id="${f.id}" aria-label="Favoriet">★</button></div>`;
}

function renderFoodList() {
  const box = $('#food-list');
  if (!box || !sheet) return;
  const foods = S.list('food');
  const q = norm(sheet.q);
  let html = '';
  if (q) {
    const hits = foods.filter((f) => norm(f.name).includes(q)).sort((a, b) => b.uses - a.uses || a.name.localeCompare(b.name));
    const exact = foods.some((f) => norm(f.name) === q);
    html += hits.length ? `<div class="list" style="margin-top:12px">${hits.slice(0, 30).map((f) => foodRow(f, CAT[f.cat]?.label)).join('')}</div>` : '';
    if (!exact) {
      if (sheet.creating) {
        html += `<label class="lab">Categorie voor “${esc(sheet.q.trim())}”</label><div class="chips">${CATS.map((c) => `<button class="chip" data-act="food-create" data-cat="${c.id}">${c.e} ${esc(c.label)}</button>`).join('')}</div>`;
      } else {
        html += `<button class="btn ghost block" style="margin-top:12px" data-act="food-new">+ “${esc(sheet.q.trim())}” toevoegen</button>`;
      }
    }
  } else {
    const tpls = S.list('tpl').sort((a, b) => a.name.localeCompare(b.name));
    html += yesterdayHTML();
    html += `<label class="lab">Mijn maaltijden</label><div class="chips">${tpls.map((t) => `<button class="chip mint" data-act="tpl-log" data-id="${t.id}">${esc(t.name)} <span class="muted">· ${(t.items || []).length}</span></button>`).join('')}<button class="chip" data-act="tpl-new">+ Maaltijd maken</button><button class="chip" data-act="quick">Snel calorieën</button><button class="chip mint" data-act="recipes">Recepten</button></div>`;
    const favs = foods.filter((f) => f.fav).sort((a, b) => b.uses - a.uses || a.name.localeCompare(b.name));
    if (favs.length) html += `<label class="lab">Favorieten</label><div class="list">${favs.map((f) => foodRow(f)).join('')}</div>`;
    const recent = foods.filter((f) => !f.fav && f.lastUsed).sort((a, b) => b.lastUsed - a.lastUsed).slice(0, 10);
    if (recent.length) html += `<label class="lab">Recent</label><div class="list">${recent.map((f) => foodRow(f)).join('')}</div>`;
    const rest = foods.filter((f) => !f.fav && !recent.includes(f)).sort((a, b) => a.name.localeCompare(b.name));
    if (rest.length) html += `<label class="lab">Alles</label><div class="list">${rest.map((f) => foodRow(f)).join('')}</div>`;
    if (!favs.length) html += `<p class="muted small">Tip: tik op ★ om iets als favoriet bovenaan te zetten.</p>`;
  }
  box.innerHTML = html;
  const combi = (sheet.addedLogs || []).filter((lid) => S.state.log.get(lid)?.foodId).length;
  $('#food-added').innerHTML = sheet.added.length
    ? `<div class="added" style="margin-top:10px">Toegevoegd: ${sheet.added.map(esc).join(', ')}${combi >= 2 ? `<button class="linkbtn" style="display:block;margin-top:6px" data-act="tpl-from-added">Bewaar deze combinatie als maaltijd</button>` : ''}</div>`
    : '';
}

async function logFood(food, ts, amount = null, meal = null) {
  const log = await S.save('log', {
    ts, foodId: food.id, name: food.name, cat: food.cat,
    amount, unit: M.unitOf(food), meal: meal || M.mealForFood(food, ts),
  });
  food.uses = (food.uses || 0) + 1;
  food.lastUsed = Date.now();
  if (amount != null) food.lastAmount = amount;
  await S.save('food', food);
  return log;
}

// ---------- Hoeveelheid kiezen ----------
// keep = { ts, added, meal } zodat we daarna terug kunnen naar de eetlijst.
function openAmount(food, keep) {
  const unit = M.unitOf(food);
  const amount = M.defaultAmount(food);
  const meal = keep.meal || M.mealForFood(food, keep.ts);
  sheet = { kind: 'amount', foodId: food.id, keep, meal, unit };
  const n = food.nutr || {};
  const por = M.portionOf(food);
  const chips = [];
  if (por && isDrink(food) && !food.portion) {
    // Dranken zonder eigen portie: gangbare maten.
    const seen = new Set();
    for (const [v, l] of [[150, 'kopje'], [250, 'glas'], [330, 'blikje/flesje'], [500, 'halve liter']]) {
      if (seen.has(v)) continue; seen.add(v);
      chips.push([v, `1 ${l} · ${v} ml`]);
    }
  } else if (por) {
    const pn = por.name.replace(/\s*\(.*\)\s*$/, '');
    chips.push([por.amount / 2, `½ ${pn} · ${fmtNum(por.amount / 2)} ${unit}`], [por.amount, `1 ${pn} · ${fmtNum(por.amount)} ${unit}`], [por.amount * 2, `2× ${pn} · ${fmtNum(por.amount * 2)} ${unit}`]);
  }
  if (food.lastAmount != null && !chips.some(([v]) => v === food.lastAmount)) chips.push([food.lastAmount, `vorige keer ${fmtNum(food.lastAmount)} ${unit}`]);
  if (!chips.some(([v]) => v === 100)) chips.push([100, `100 ${unit}`]);
  const nfield = (k, label) => `<label class="nf"><span>${label}</span><input inputmode="decimal" data-n="${k}" value="${n[k] ?? ''}" placeholder="–"></label>`;
  openSheet(`
    <div class="namehead" id="am-namebox"><h2>${catE(food.cat)} <span id="am-title">${esc(food.name)}</span></h2><button class="iconbtn" data-act="am-rename" aria-label="Naam aanpassen">${icon('pencil')}</button></div>
    <p class="muted small" style="margin:0 2px">${food.brand ? esc(food.brand) + ' · ' : ''}${M.hasNutr(food) ? `${fmtNum(n.kcal)} kcal per 100 ${unit}${food.nutrEstimate ? ' (schatting)' : ''}` : 'Voedingswaarde nog onbekend'} · ${isDrink(food) ? 'gedronken' : 'gegeten'} om ${fmtTime(keep.ts)}</p>
    <label class="lab" for="am-n">Hoeveel?</label>
    <div class="amountrow">
      <input id="am-n" inputmode="decimal" value="${fmtIn(amount, 1)}" aria-label="Hoeveelheid">
      <div class="unitsw">${['g', 'ml'].map((u) => `<button class="${unit === u ? 'on' : ''}" data-act="am-unit" data-v="${u}">${u}</button>`).join('')}</div>
    </div>
    ${chips.length ? `<div class="chips" style="margin-top:10px">${chips.map(([v, l]) => `<button class="chip" data-act="am-set" data-v="${v}">${esc(l)}</button>`).join('')}</div>` : ''}
    <div id="am-prev" class="macroprev"></div>
    <label class="lab">Maaltijd</label>
    <div class="chips">${MEALS.map((m) => `<button class="chip ${meal === m.id ? 'on' : ''}" data-act="am-meal" data-v="${m.id}">${m.e} ${m.label}</button>`).join('')}</div>
    <details class="nutr" ${M.hasNutr(food) ? '' : 'open'}>
      <summary>${M.hasNutr(food) ? 'Voedingswaarde aanpassen' : 'Voedingswaarde invullen'} <span class="muted small">(per 100 ${unit}, zie verpakking)</span></summary>
      <div class="nfgrid">${nfield('kcal', 'kcal')}${nfield('p', 'Eiwit g')}${nfield('c', 'Koolh. g')}${nfield('f', 'Vet g')}${nfield('fib', 'Vezels g')}</div>
      <div class="nfgrid" style="margin-top:8px">${nfield('veg', 'Groente g')}${nfield('fruit', 'Fruit g')}<span class="muted small" style="align-self:end">per 100${n.fvEst ? ' · schatting' : ''}</span></div>
      <div class="nfgrid" style="margin-top:8px">
        <label class="nf" style="grid-column:span 2"><span>Portienaam</span><input id="am-pname" value="${esc(food.portion?.name || '')}" placeholder="${isDrink(food) ? 'bijv. blikje' : 'bijv. boterham'}"></label>
        <label class="nf"><span>Portie ${unit}</span><input id="am-pamt" inputmode="decimal" value="${food.portion?.amount ?? ''}" placeholder="${isDrink(food) ? '330' : '–'}"></label>
      </div>
    </details>
    <div class="btnrow"><button class="btn ghost" data-act="am-back">Terug</button><button class="btn mint" data-act="am-save">Toevoegen</button></div>`);
  updateAmountPreview();
}

function readNutrFields(food) {
  const box = $('.nutr');
  if (!box) return food.nutr || null;
  const n = { ...(food.nutr || {}) };
  let any = false;
  box.querySelectorAll('[data-n]').forEach((i) => { const v = parseNum(i.value); n[i.dataset.n] = v; if (v != null) any = true; });
  return any ? n : null;
}

function updateAmountPreview() {
  if (sheet?.kind !== 'amount') return;
  const food = S.state.food.get(sheet.foodId);
  const amt = parseNum($('#am-n').value);
  const n = readNutrFields(food);
  const box = $('#am-prev');
  if (!n || n.kcal == null || amt == null) { box.innerHTML = `<span class="muted small">Vul de voedingswaarde in om macro's te zien.</span>`; return; }
  const v = (k) => ((n[k] || 0) * amt) / 100;
  const { veg: vegPct, fruit: fruitPct } = SC.fvPct({ ...food, nutr: n });
  const fv = [vegPct ? `${fmtNum((amt * vegPct) / 100)} g groente` : '', fruitPct ? `${fmtNum((amt * fruitPct) / 100)} g fruit` : ''].filter(Boolean).join(' · ');
  box.innerHTML = `<b>${fmtNum(v('kcal'))} kcal</b>${['p', 'c', 'f'].map((k) => `<span><i class="dot ${k}"></i>${MACRO[k].label} ${fmtNum(v(k), 1)} g</span>`).join('')}${fv ? `<span class="fvline">${fv}${n.fvEst ? ' <span class="muted">(schatting)</span>' : ''}</span>` : ''}`;
}

async function undoLogs(logs) {
  for (const l of logs) {
    await S.remove('log', l.id);
    const f = S.state.food.get(l.foodId);
    if (f) { f.uses = Math.max(0, (f.uses || 1) - 1); await S.save('food', f); }
  }
  if (sheet?.kind === 'food') {
    for (const l of logs) { const i = sheet.added.lastIndexOf(l.name); if (i >= 0) sheet.added.splice(i, 1); }
    renderFoodList();
  } else render();
}

// ---------- Barcode ----------
function openScan() {
  const keep = sheet?.keep || { ts: readTs(), added: sheet?.added || [], addedLogs: sheet?.addedLogs || [], meal: sheet?.meal };
  sheet = { kind: 'scan', keep };
  openSheet(`
    <h2>Barcode scannen</h2>
    <p class="muted small" style="margin:0 2px 10px">Houd de streepjescode in beeld. Alleen het barcodenummer gaat naar Open Food Facts.</p>
    <div id="scan-box" class="scan-box"><div class="empty">Camera starten…</div></div>
    <label class="btn ghost block scanphoto">${icon('camera')}<span>Lukt het niet? Maak een foto van de barcode</span><input type="file" id="scan-photo" accept="image/*" capture="environment" hidden></label>
    <div class="searchrow" style="margin-top:12px">
      <input class="search" id="scan-manual" inputmode="numeric" pattern="[0-9]*" placeholder="Of typ het nummer">
      <button class="btn ghost" data-act="scan-manual">Zoek</button>
    </div>
    <div class="btnrow"><button class="btn ghost" data-act="scan-back">Terug</button></div>`);
  $('#scan-photo').addEventListener('change', async (ev) => {
    const file = ev.target.files?.[0];
    if (!file || sheet?.kind !== 'scan') return;
    const box = $('#scan-box');
    if (box) box.innerHTML = '<div class="empty">Barcode zoeken in de foto…</div>';
    let code = null;
    try { code = await scanImage(file); } catch {}
    if (sheet?.kind !== 'scan') return;
    if (code) { handleCode(code); return; }
    if (box) box.innerHTML = '<div class="empty">Geen barcode gevonden in de foto. Zorg dat de streepjes scherp en recht in beeld zijn, of typ het nummer hieronder.</div>';
  });
  startScanner($('#scan-box'), handleCode).catch((e) => {
    const box = $('#scan-box');
    const s = String(e?.name || '') + ' ' + String(e?.message || e || '');
    const msg = /NotAllowed|Permission/i.test(s) ? 'Geen toestemming voor de camera. Op iPhone: Instellingen → Safari → Camera → Sta toe (of tik op aA in de adresbalk → Website-instellingen). Gebruik intussen de foto-knop.'
      : /NotFound/i.test(s) ? 'Geen camera gevonden.'
      : /NotReadable|Overconstrained/i.test(s) ? 'De camera is bezet of niet bruikbaar. Sluit andere apps die de camera gebruiken, of gebruik de foto-knop.'
      : typeof e === 'string' ? e : e?.message || 'Camera niet beschikbaar.';
    if (box) box.innerHTML = `<div class="empty">${esc(msg)}<br>Typ het nummer hieronder.</div>`;
  });
}

async function handleCode(code) {
  if (sheet?.kind !== 'scan') return;
  const keep = sheet.keep;
  const known = S.list('food').find((f) => f.barcode === code);
  if (known) {
    await stopScanner();
    openAmount(known, keep);
    return;
  }
  const box = $('#scan-box');
  if (box) box.innerHTML = `<div class="empty">${esc(code)} opzoeken…</div>`;
  let p = null, err = null;
  try { p = await lookupBarcode(code); } catch (e) { err = e.message; }
  if (sheet?.kind !== 'scan') return;
  openScanResult(code, p, err, keep);
}

function openScanResult(code, p, err, keep) {
  sheet = { kind: 'scan-res', keep, code, cat: p?.cat || 'overig', tags: new Set(p?.tags || []), p };
  const n = p?.nutr || {};
  const nut = [['kcal', n.kcal, ''], ['eiwit', n.p, 'g'], ['koolh.', n.c, 'g'], ['vet', n.f, 'g'], ['vezels', n.fib, 'g']]
    .filter(([, v]) => v != null).map(([l, v, u]) => `${l} ${fmtNum(v, 1)}${u}`).join(' · ');
  openSheet(`
    <h2>${p ? 'Gevonden' : 'Niet gevonden'}</h2>
    <p class="muted small" style="margin:0 2px">${p ? `${esc(p.brand)} ${esc(p.quantity)}` : err ? esc(err) : 'Dit product staat niet in Open Food Facts. Geef het zelf een naam; de app onthoudt de barcode.'} <span class="muted">· ${esc(code)}</span></p>
    <label class="lab" for="sr-name">Naam</label>
    <input class="field" id="sr-name" value="${esc(p?.name || '')}" placeholder="Bijv. Volkoren crackers">
    ${nut ? `<p class="muted small" style="margin:6px 2px 0">Per 100 ${p?.unit || 'g'}: ${esc(nut)}</p>` : ''}
    <label class="lab">Categorie</label>
    <div class="chips" data-group="sr-cat">${CATS.map((c) => `<button class="chip ${sheet.cat === c.id ? 'on' : ''}" data-act="sr-cat" data-v="${c.id}">${c.e} ${esc(c.label)}</button>`).join('')}</div>
    <label class="lab">Kenmerken <span class="muted">(optioneel)</span></label>
    <div class="chips">${TAGS.map((t) => `<button class="chip ${sheet.tags.has(t.id) ? 'on' : ''}" data-act="sr-tag" data-v="${t.id}">${t.e} ${esc(t.label)}</button>`).join('')}</div>
    <div class="btnrow"><button class="btn ghost" data-act="scan">Opnieuw scannen</button><button class="btn mint" data-act="sr-save">Verder</button></div>`);
}

// ---------- Maaltijd-sjabloon ----------
function openTpl(id, fromItems, presetName) {
  const t = id ? S.state.tpl.get(id) : null;
  const keep = sheet?.kind === 'food' ? { ts: readTs(), added: sheet.added, addedLogs: sheet.addedLogs, meal: sheet.meal } : null;
  sheet = { kind: 'tpl', id: t?.id, name: t?.name || presetName || '', items: (fromItems || t?.items || []).map((x) => ({ ...x })), q: '', creating: false, keep };
  openSheet(`
    <h2>${t ? 'Maaltijd bewerken' : 'Nieuwe maaltijd'}</h2>
    <p class="muted small" style="margin:0 2px">Een vaste combinatie, bijvoorbeeld je standaard ontbijt. Eén tik logt daarna alles tegelijk, met deze hoeveelheden.</p>
    <label class="lab" for="tpl-name">Naam</label>
    <input class="field" id="tpl-name" value="${esc(sheet.name)}" placeholder="Bijv. Standaard havermout-ontbijt">
    <label class="lab">Onderdelen</label>
    <div id="tpl-sel"></div>
    <div id="tpl-tot" class="macroprev"></div>
    <label class="lab" for="tpl-q">Product toevoegen</label>
    <input class="search" id="tpl-q" type="search" placeholder="Zoek of typ iets nieuws…" autocomplete="off">
    <div id="tpl-list" style="margin-top:10px"></div>
    <div class="btnrow">
      ${t ? `<button class="btn danger" data-act="tpl-del">Verwijderen</button>` : `<button class="btn ghost" data-act="tpl-cancel">Annuleren</button>`}
      <button class="btn mint" data-act="tpl-save">Bewaren</button>
    </div>`);
  renderTpl();
}

function tplTotals() {
  const box = $('#tpl-tot');
  if (!box || sheet?.kind !== 'tpl') return;
  const tot = { kcal: 0, p: 0, c: 0, f: 0 };
  let missing = 0;
  for (const it of sheet.items) {
    const f = S.state.food.get(it.foodId);
    if (!M.hasNutr(f) || it.amount == null) { missing++; continue; }
    for (const k of Object.keys(tot)) tot[k] += ((f.nutr[k] || 0) * it.amount) / 100;
  }
  box.innerHTML = sheet.items.length
    ? `<b>${fmtNum(tot.kcal)} kcal</b><span><i class="dot p"></i>Eiwit ${fmtNum(tot.p)} g</span><span><i class="dot c"></i>Koolh. ${fmtNum(tot.c)} g</span><span><i class="dot f"></i>Vet ${fmtNum(tot.f)} g</span>${missing ? `<span class="muted">${missing} zonder voedingswaarde</span>` : ''}`
    : '<span class="muted small">Nog leeg: zoek hieronder je producten en tik erop.</span>';
}

function renderTpl() {
  if (sheet?.kind !== 'tpl') return;
  $('#tpl-sel').innerHTML = sheet.items.length
    ? `<div class="list">${sheet.items.map((it, i) => {
        const f = S.state.food.get(it.foodId);
        const unit = M.unitOf(f);
        const por = f?.portion;
        const pn = por ? por.name.replace(/\s*\(.*\)\s*$/, '') : '';
        return `<div class="row tplrow"><span class="row-main"><span class="e">${catE(f?.cat)}</span>
            <span style="flex:1;min-width:0">${esc(f?.name || '?')}${M.hasNutr(f) ? '' : '<span class="sub">voedingswaarde nog onbekend</span>'}
              ${por ? `<button class="linkbtn small" data-act="tpl-por" data-i="${i}" data-v="${por.amount}">1 ${esc(pn)} = ${fmtNum(por.amount)} ${unit}</button>` : ''}</span>
            <input class="mini" inputmode="decimal" data-tpl-i="${i}" value="${it.amount != null ? fmtIn(it.amount, 1) : ''}" aria-label="Hoeveelheid"><span class="muted small">${esc(unit)}</span></span>
          <button class="star" data-act="tpl-rm" data-i="${i}" aria-label="Verwijderen">${icon('x')}</button></div>`;
      }).join('')}</div>`
    : '';
  tplTotals();
  renderTplList();
}

function renderTplList() {
  const q = norm(sheet.q || '');
  const all = S.list('food');
  const foods = all.filter((f) => !q || norm(f.name).includes(q)).sort((a, b) => b.uses - a.uses || a.name.localeCompare(b.name)).slice(0, 25);
  let html = foods.length ? `<div class="list">${foods.map((f) => `<div class="row"><button class="row-main" data-act="tpl-add" data-id="${f.id}"><span class="e">${catE(f.cat)}</span><span>${esc(f.name)}</span></button></div>`).join('')}</div>` : '';
  if (q && !all.some((f) => norm(f.name) === q)) {
    html += sheet.creating
      ? `<label class="lab">Categorie voor “${esc(sheet.q.trim())}”</label><div class="chips">${CATS.map((c) => `<button class="chip" data-act="tpl-create" data-cat="${c.id}">${c.e} ${esc(c.label)}</button>`).join('')}</div>`
      : `<button class="btn ghost block" style="margin-top:10px" data-act="tpl-new-food">+ “${esc(sheet.q.trim())}” als nieuw product</button>`;
  }
  $('#tpl-list').innerHTML = html;
}
// ---------- Voorstel caloriedoel (Resultaten) ----------
function adaptCardHTML(weights) {
  const st = S.settings();
  const s = SC.calorieSuggestion(weights);
  const sign = (n, d = 2) => (n > 0 ? '+' : n < 0 ? '−' : '') + fmtNum(Math.abs(n), d);
  if (s.status === 'data') {
    return `<div class="card small" style="margin-bottom:12px"><b class="os">Caloriedoel bijstellen</b>
      <p class="muted" style="margin:6px 0 0">Na ongeveer 2–3 weken vergelijk ik je gewichtsverloop met wat je at, en doe ik zo nodig een voorstel voor een nieuw caloriedoel.
      Nodig: minstens 4 wegingen over 2 weken (nu ${s.weighIns}) en 10 goed gelogde dagen (nu ${s.logged}).</p></div>`;
  }
  const trend = `Je gewicht ${s.perWeek < -0.05 ? 'daalde' : s.perWeek > 0.05 ? 'steeg' : 'bleef gelijk'}: <b>${sign(s.perWeek)} kg per week</b>, bij gemiddeld <b>${fmtNum(s.avgIntake)} kcal</b> per dag. Je werkelijke verbruik is dus ± ${fmtNum(s.tdee)} kcal.`;
  if (s.status === 'ok') {
    return `<div class="card small" style="margin-bottom:12px"><b class="os">Je zit op koers</b><p class="muted" style="margin:6px 0 0">${trend} Je caloriedoel (${fmtNum(s.current)} kcal) past daarbij.</p></div>`;
  }
  if (st.adaptDismissed && st.adaptDismissed.until > Date.now() && st.adaptDismissed.suggested === s.suggested) return '';
  return `<div class="card adapt" style="margin-bottom:12px">
    <b class="os">Voorstel: caloriedoel bijstellen</b>
    <p class="small" style="margin:6px 0">${trend} Je doel is ${s.target ? `${sign(s.target)} kg per week` : 'op gewicht blijven'}.</p>
    <div class="kcalsum"><div><b>${fmtNum(s.current)}</b><span>Nu</span></div><em>→</em><div class="rem"><b>${fmtNum(s.suggested)}</b><span>Voorstel (${s.diff > 0 ? '+' : '−'}${fmtNum(Math.abs(s.diff))})</span></div></div>
    <p class="muted small" style="margin:8px 0 0">Eiwit en vet blijven gelijk; de koolhydraten schuiven mee. Gebaseerd op ${s.weighIns} wegingen en ${s.logged} gelogde dagen.</p>
    <div class="btnrow"><button class="btn ghost" data-act="adapt-later" data-v="${s.suggested}">Niet nu</button><button class="btn ghost" data-act="adapt-edit" data-v="${s.suggested}">Aanpassen</button></div>
    <button class="btn mint block" style="margin-top:10px" data-act="adapt-accept" data-v="${s.suggested}">Accepteren</button>
  </div>`;
}

// ---------- Boodschappenlijst ----------
const shopState = () => S.settings().shop || { plan: [], checked: [] };
const AISLES = [
  ['Groente & fruit', ['groente', 'fruit']],
  ['Zuivel & eieren', ['zuivel', 'ei']],
  ['Vlees & vis', ['vlees']],
  ['Brood & ontbijt', ['brood']],
  ['Houdbaar & overig', null],
];
function shopItems() {
  const map = new Map();
  for (const p of shopState().plan) {
    let parts = [];
    if (String(p.id).startsWith('tpl:')) {
      const t = S.state.tpl.get(p.id.slice(4));
      if (t) parts = tplAsRecipe(t).ownItems.map((it) => { const f = S.state.food.get(it.foodId); return { name: it.name, unit: it.unit, amount: it.amount, cat: /^ei$/i.test(it.name) ? 'ei' : f?.cat, portion: it.portion }; });
    } else {
      const r = RECIPES.find((x) => x.id === p.id);
      if (r) parts = r.items.map((it) => { const g = INGR[it.key]; return { name: g.name, unit: g.unit, amount: it.amount, cat: it.key === 'ei' ? 'ei' : g.cat, portion: g.portion }; });
    }
    for (const it of parts) {
      const key = norm(it.name) + '|' + it.unit;
      const cur = map.get(key) || { ...it, amount: 0, key };
      cur.amount += it.amount * (p.servings || 1);
      map.set(key, cur);
    }
  }
  return [...map.values()];
}
function fmtShopAmount(it) {
  const a = it.amount;
  const base = a >= 1000 ? `${fmtNum(a / 1000, 1)} ${it.unit === 'ml' ? 'l' : 'kg'}` : `${fmtNum(Math.round(a))} ${it.unit}`;
  if (it.portion && ['ei', 'fruit'].includes(it.cat)) return `${Math.ceil(a / it.portion.amount - 0.15)} × ${it.portion.name} (${base})`;
  return base;
}
function openShop() {
  sheet = { kind: 'shop' };
  const st = shopState();
  const items = shopItems();
  const checked = new Set(st.checked || []);
  const nameOf = (id) => (String(id).startsWith('tpl:') ? S.state.tpl.get(id.slice(4))?.name : RECIPES.find((r) => r.id === id)?.name) || '?';
  const groups = AISLES.map(([label, cats]) => ({ label, items: items.filter((it) => (cats ? cats.includes(it.cat) : !AISLES.some(([, c]) => c && c.includes(it.cat)))).sort((a, b) => a.name.localeCompare(b.name)) })).filter((g) => g.items.length);
  openSheet(`
    <h2>Boodschappenlijst</h2>
    ${st.plan.length ? `
      <label class="lab">Gepland (${st.plan.length})</label>
      <div class="list">${st.plan.map((p, i) => `<div class="row"><span class="row-main"><span style="flex:1">${esc(nameOf(p.id))}</span><span class="muted small">${fmtNum(p.servings || 1, 1)} portie${(p.servings || 1) === 1 ? '' : 's'}</span></span><button class="star" data-act="shop-rm" data-i="${i}" aria-label="Verwijderen">${icon('x')}</button></div>`).join('')}</div>
      ${groups.map((g) => `<div class="shopgrp"><h3>${g.label}</h3><div class="list">${g.items.map((it) => `<button class="shopitem ${checked.has(it.key) ? 'done' : ''}" data-act="shop-check" data-v="${esc(it.key)}"><i class="ck"></i><span>${esc(it.name)}</span><b>${fmtShopAmount(it)}</b></button>`).join('')}</div></div>`).join('')}
      <p class="muted small" style="margin:10px 2px 0">Hoeveelheden zijn opgeteld over alle geplande recepten en porties. Tik op een product om het af te vinken.</p>
      <div class="btnrow"><button class="btn danger" data-act="shop-clear">Lijst leegmaken</button><button class="btn ghost" data-act="shop-share">Delen</button></div>`
    : '<div class="empty">Nog leeg. Open een recept of eigen maaltijd en tik op "Op boodschappenlijst".</div>'}
    <div class="btnrow"><button class="btn ghost" data-act="recipes">Naar recepten</button><button class="btn mint" data-act="sheet-close">Klaar</button></div>`);
}

// ---------- Eigen klachten en notities beheren ----------
function openCustomChoices() {
  sheet = { kind: 'custom' };
  const syms = customSyms().filter((s) => !s.hidden);
  const notes = S.settings().customNotes || [];
  openSheet(`
    <h2>Eigen klachten &amp; notities</h2>
    <p class="muted small" style="margin:0 2px">Pas de naam aan of verwijder een keuze. Eerder gelogde klachten blijven gewoon staan.</p>
    <label class="lab">Eigen klachten</label>
    ${syms.length ? `<div class="list">${syms.map((s) => `<div class="row"><span class="row-main"><input class="field cedit" data-cs="${esc(s.id)}" value="${esc(s.label)}" aria-label="Naam klacht"></span><button class="star" data-act="cs-del" data-v="${esc(s.id)}" aria-label="Verwijderen">${icon('x')}</button></div>`).join('')}</div>` : '<p class="muted small">Nog geen eigen klachten. Die voeg je toe via Klacht → Anders.</p>'}
    <label class="lab">Eigen notitie-keuzes</label>
    ${notes.length ? `<div class="list">${notes.map((n, i) => `<div class="row"><span class="row-main"><input class="field cedit" data-cn="${i}" value="${esc(n)}" aria-label="Notitie-keuze"></span><button class="star" data-act="cn-del" data-v="${i}" aria-label="Verwijderen">${icon('x')}</button></div>`).join('')}</div>` : '<p class="muted small">Nog geen eigen notitie-keuzes. Die voeg je toe bij een klacht via "+ Keuze".</p>'}
    <div class="btnrow"><button class="btn mint" data-act="sheet-close">Klaar</button></div>`);
}

// ---------- Zelfde als gisteren ----------
// Per maaltijd van de dag ervoor (t.o.v. de getoonde dag) één knop; de maaltijd van nu staat vooraan.
function yesterdayGroups() {
  const y = new Date(view.day); y.setDate(y.getDate() - 1);
  const logs = M.logsBetween(y.getTime(), view.day).filter((l) => l.foodId || l.quick).sort((a, b) => a.ts - b.ts);
  const groups = MEALS.map((m) => ({ meal: m, logs: logs.filter((l) => M.mealOf(l) === m.id) })).filter((g) => g.logs.length);
  const now = sheet?.meal || M.mealFor(readTs());
  return groups.sort((a, b) => (b.meal.id === now) - (a.meal.id === now));
}
function yesterdayHTML() {
  const groups = yesterdayGroups();
  if (!groups.length) return '';
  return `<label class="lab">Zelfde als gisteren</label><div class="chips">${groups.map((g) => {
    const t = M.totals(g.logs);
    return `<button class="chip ${g === groups[0] ? 'mint' : ''}" data-act="copy-yesterday" data-v="${g.meal.id}">${g.meal.label} <span class="muted">· ${g.logs.length} · ${fmtNum(t.kcal)} kcal</span></button>`;
  }).join('')}</div>`;
}

// ---------- Recepten ----------
const rec = { meal: 'all', tags: new Set(), q: '', fit: true };
const MEAL_SHARE = { ontbijt: 0.25, lunch: 0.3, diner: 0.35, snack: 0.1, drinken: 0.05 };

function remainingToday() {
  const g = M.goals().day;
  const today = startOfDay(Date.now());
  const t = M.totals(M.logsBetween(today, M.nextDay(today)));
  return { kcal: g.kcal - t.kcal, p: g.p - t.p, g };
}

// Eigen maaltijden (sjablonen) als recept tonen, zodat ze meedoen in zoeken, filters en 'past nog vandaag'.
function tplAsRecipe(t) {
  const macros = { kcal: 0, p: 0, c: 0, f: 0, fib: 0 };
  let veg = 0, fruit = 0, meat = false;
  const items = [];
  for (const it of t.items || []) {
    const f = S.state.food.get(it.foodId);
    if (!f) continue;
    const amt = it.amount ?? M.defaultAmount(f);
    if (M.hasNutr(f)) for (const k of Object.keys(macros)) macros[k] += ((f.nutr[k] || 0) * amt) / 100;
    veg += (amt * (f.nutr?.veg ?? (f.cat === 'groente' ? 100 : 0))) / 100;
    fruit += (amt * (f.nutr?.fruit ?? (f.cat === 'fruit' ? 100 : 0))) / 100;
    if (f.cat === 'vlees' && !/^ei$/i.test(f.name)) meat = true;
    items.push({ foodId: f.id, name: f.name, amount: amt, unit: M.unitOf(f), portion: f.portion });
  }
  for (const k of Object.keys(macros)) macros[k] = Math.round(macros[k]);
  const tags = ['eigen'];
  if (!meat) tags.push('vega');
  if (macros.p >= 30 || (macros.p * 4) / Math.max(1, macros.kcal) >= 0.3) tags.push('eiwitrijk');
  if (macros.kcal <= 450) tags.push('licht');
  if (veg >= 200) tags.push('groente');
  return { id: 'tpl:' + t.id, tplId: t.id, own: true, name: t.name, meal: t.meal || null, minutes: null, macros, veg: Math.round(veg), fruit: Math.round(fruit), tags, ownItems: items, steps: [] };
}
const allRecipes = () => [...S.list('tpl').map(tplAsRecipe), ...RECIPES];
const nextMeal = (ts = Date.now()) => { const h = new Date(ts).getHours() + new Date(ts).getMinutes() / 60; return h < 10.5 ? 'ontbijt' : h < 14.5 ? 'lunch' : h < 20.5 ? 'diner' : 'snack'; };

function suggestionsCardHTML() {
  const meal = nextMeal();
  const rem = remainingToday();
  const pick = allRecipes().filter((r) => !r.meal || r.meal === meal).map((r) => ({ r, ...recipeFit(r, rem, meal) }))
    .sort((a, b) => b.score - a.score).slice(0, 3);
  if (!pick.length) return '';
  const title = { ontbijt: 'Wat eet je als ontbijt?', lunch: 'Wat eet je bij de lunch?', diner: 'Wat eet je vanavond?', snack: 'Iets voor tussendoor?' }[meal];
  return `<h2>${title}</h2>
    <div class="list">${pick.map(({ r, fits }) => `<div class="row"><button class="row-main rec-row" data-act="rec-open" data-id="${r.id}">
      <span style="flex:1;min-width:0"><b>${esc(r.name)}</b>${r.own ? ' <span class="owntag">eigen</span>' : ''}
        <span class="sub">${r.minutes ? r.minutes + ' min · ' : ''}<b class="${fits ? 'ok' : 'warn'}">${fmtNum(r.macros.kcal)} kcal</b> · E ${r.macros.p} · K ${r.macros.c} · V ${r.macros.f}</span></span>
      <span class="muted">›</span></button></div>`).join('')}
      <div class="row"><button class="row-main" data-act="recipes"><span class="muted">Alle recepten en eigen maaltijden</span><span class="muted">›</span></button></div></div>`;
}

function recipeFit(r, rem, mealHint) {
  const target = Math.max(150, Math.min(rem.kcal, rem.g.kcal * (MEAL_SHARE[r.meal || mealHint] || 0.3) * 1.3));
  const fits = r.macros.kcal <= rem.kcal + 30;
  const protein = rem.p > 0 ? Math.min(r.macros.p, rem.p) / rem.p : 0.5;
  return { fits, score: (fits ? 100 : 0) - (Math.abs(r.macros.kcal - target) / target) * 40 + protein * 30 };
}

function openRecipes(keep, fresh = true) {
  if (fresh) rec.meal = keep?.meal || M.mealFor(keep?.ts ?? Date.now()); // standaard de maaltijd van dit moment
  sheet = { kind: 'recipes', keep: keep || null };
  openSheet(`
    <h2>Recepten</h2>
    <div id="rec-rem" class="macroprev" style="margin-top:0"></div>
    <input class="search" id="rec-q" type="search" placeholder="Zoek recept of ingrediënt…" autocomplete="off" style="margin-top:12px" value="${esc(rec.q)}">
    <div class="chips" style="margin-top:10px" id="rec-meals"></div>
    <div class="chips" style="margin-top:8px" id="rec-tags"></div>
    <button class="btn ghost block" style="margin-top:12px;min-height:40px" data-act="shop-open">Boodschappenlijst (${shopState().plan.length})</button>
    <div id="rec-list" style="margin-top:12px"></div>
    <div class="btnrow"><button class="btn ghost" data-act="${keep ? 'rec-to-food' : 'sheet-close'}">${keep ? 'Terug' : 'Sluiten'}</button></div>`);
  renderRecipes();
}

function renderRecipes() {
  if (sheet?.kind !== 'recipes') return;
  const rem = remainingToday();
  $('#rec-rem').innerHTML = rem.kcal > 0
    ? `<span>Nog over vandaag:</span><b>${fmtNum(rem.kcal)} kcal</b><span><i class="dot p"></i>${fmtNum(Math.max(0, rem.p))} g eiwit</span>`
    : `<span>Je calorieën voor vandaag zijn op. Kies iets lichts of plan vooruit.</span>`;
  $('#rec-meals').innerHTML = [['all', 'Alle'], ...MEALS.filter((m) => m.id !== 'drinken').map((m) => [m.id, m.label])]
    .map(([id, l]) => `<button class="chip ${rec.meal === id ? 'on' : ''}" data-act="rec-meal" data-v="${id}">${l}</button>`).join('');
  $('#rec-tags').innerHTML = `<button class="chip ${rec.fit ? 'on' : ''}" data-act="rec-fit">Past nog vandaag</button>` +
    RECIPE_TAGS.map((t) => `<button class="chip ${rec.tags.has(t.id) ? 'on' : ''}" data-act="rec-tag" data-v="${t.id}">${t.label}</button>`).join('');
  const q = norm(rec.q);
  let list = allRecipes().filter((r) => (rec.meal === 'all' || !r.meal || r.meal === rec.meal) && [...rec.tags].every((t) => r.tags.includes(t)) &&
    (!q || norm(r.name).includes(q) || (r.own ? r.ownItems.some((it) => norm(it.name).includes(q)) : r.items.some((it) => norm(INGR[it.key].name).includes(q)))))
    .map((r) => ({ r, ...recipeFit(r, rem, rec.meal === 'all' ? null : rec.meal) }));
  if (rec.fit) list = list.sort((a, b) => b.score - a.score);
  else list = list.sort((a, b) => a.r.name.localeCompare(b.r.name));
  $('#rec-list').innerHTML = list.length
    ? `<div class="list">${list.map(({ r, fits }) => `
        <div class="row"><button class="row-main rec-row" data-act="rec-open" data-id="${r.id}">
          <span style="flex:1;min-width:0"><b>${esc(r.name)}</b>${r.own ? ' <span class="owntag">eigen</span>' : ''}
            <span class="sub">${r.own ? 'Mijn maaltijd' : (MEAL[r.meal]?.label || '') + ' · ' + r.minutes + ' min'} · <b class="${fits ? 'ok' : 'warn'}">${fmtNum(r.macros.kcal)} kcal</b> · E ${r.macros.p} · K ${r.macros.c} · V ${r.macros.f}</span>
            <span class="rtags">${r.tags.filter((t) => t !== 'groente').filter((t) => t !== 'eigen').map((t) => `<i>${RECIPE_TAGS.find((x) => x.id === t)?.label.replace(/ \(.*\)/, '') || t}</i>`).join('')}</span></span>
          <span class="muted">${icon('chevron-right') || '›'}</span></button></div>`).join('')}</div>`
    : '<div class="empty">Geen recepten met deze filters. Zet een filter uit.</div>';
}

function openOwnRecipe(r, servings) {
  const keep = sheet?.keep || null;
  sheet = { kind: 'recipe', id: r.id, servings, keep, own: true };
  const s = servings, m = r.macros, rem = remainingToday();
  const fits = m.kcal * s <= rem.kcal + 30;
  openSheet(`
    <h2>${esc(r.name)}</h2>
    <p class="muted small" style="margin:0 2px">Mijn maaltijd · ${r.ownItems.length} onderdelen</p>
    <div class="servings"><span>Porties</span>
      <button class="btn ghost" data-act="rec-serv" data-v="-0.5" ${s <= 0.5 ? 'disabled' : ''}>−</button><b>${fmtNum(s, 1)}</b><button class="btn ghost" data-act="rec-serv" data-v="0.5" ${s >= 6 ? 'disabled' : ''}>+</button></div>
    <div class="macroprev"><b class="${fits ? '' : 'warn'}">${fmtNum(m.kcal * s)} kcal</b><span><i class="dot p"></i>Eiwit ${fmtNum(m.p * s)} g</span><span><i class="dot c"></i>Koolh. ${fmtNum(m.c * s)} g</span><span><i class="dot f"></i>Vet ${fmtNum(m.f * s)} g</span>
      <span class="muted" style="flex-basis:100%">${rem.kcal > 0 ? (fits ? `Past bij wat je vandaag nog over hebt (${fmtNum(rem.kcal)} kcal).` : `${fmtNum(m.kcal * s - rem.kcal)} kcal meer dan je vandaag nog over hebt.`) : 'Je calorieën voor vandaag zijn op.'}</span></div>
    <h2>Onderdelen</h2>
    <div class="card"><ul class="ingr">${r.ownItems.map((it) => `<li><span>${esc(it.name)}</span><b>${fmtNum(it.amount * s)} ${esc(it.unit)}</b></li>`).join('')}</ul></div>
    <div class="btnrow"><button class="btn ghost" data-act="rec-back">Terug</button><button class="btn ghost" data-act="tpl-edit" data-id="${r.tplId}">Bewerken</button></div>
    <button class="btn ghost block" style="margin-top:10px" data-act="shop-add">Op boodschappenlijst</button>
    <button class="btn mint block" style="margin-top:10px" data-act="rec-log">Loggen${isToday(view.day) ? ' (nu)' : ''}</button>`);
}

function openRecipe(id, servings = 1) {
  if (String(id).startsWith('tpl:')) {
    const t = S.state.tpl.get(id.slice(4));
    if (t) openOwnRecipe(tplAsRecipe(t), servings);
    return;
  }
  const r = RECIPES.find((x) => x.id === id);
  if (!r) return;
  const keep = sheet?.keep || null;
  sheet = { kind: 'recipe', id, servings, keep };
  const s = servings;
  const m = r.macros;
  const rem = remainingToday();
  const fits = m.kcal * s <= rem.kcal + 30;
  const amt = (a, g) => {
    const n = a * s;
    const por = g.portion && Math.abs(n / g.portion.amount - Math.round(n / g.portion.amount)) < 0.15 && n >= g.portion.amount * 0.9
      ? ` <span class="muted">(${fmtNum(Math.round(n / g.portion.amount))} ${g.portion.name}${Math.round(n / g.portion.amount) > 1 && g.portion.name === 'ei' ? 'eren' : ''})</span>` : '';
    return `${fmtNum(n)} ${g.unit}${por}`;
  };
  openSheet(`
    <h2>${esc(r.name)}</h2>
    <p class="muted small" style="margin:0 2px">${MEAL[r.meal]?.label || ''} · ${r.minutes} min${r.tags.includes('mealprep') ? ' · geschikt voor meal prep' : ''}${r.tags.includes('vega') ? ' · vegetarisch' : ''}</p>
    <div class="servings"><span>Porties</span>
      <button class="btn ghost" data-act="rec-serv" data-v="-0.5" ${s <= 0.5 ? 'disabled' : ''}>−</button><b>${fmtNum(s, 1)}</b><button class="btn ghost" data-act="rec-serv" data-v="0.5" ${s >= 6 ? 'disabled' : ''}>+</button></div>
    <div class="macroprev"><b class="${fits ? '' : 'warn'}">${fmtNum(m.kcal * s)} kcal</b><span><i class="dot p"></i>Eiwit ${fmtNum(m.p * s)} g</span><span><i class="dot c"></i>Koolh. ${fmtNum(m.c * s)} g</span><span><i class="dot f"></i>Vet ${fmtNum(m.f * s)} g</span>
      ${r.veg || r.fruit ? `<span class="fvline">${[r.veg ? `${fmtNum(r.veg * s)} g groente` : '', r.fruit ? `${fmtNum(r.fruit * s)} g fruit` : ''].filter(Boolean).join(' · ')}</span>` : ''}
      <span class="muted" style="flex-basis:100%">${rem.kcal > 0 ? (fits ? `Past bij wat je vandaag nog over hebt (${fmtNum(rem.kcal)} kcal).` : `${fmtNum(m.kcal * s - rem.kcal)} kcal meer dan je vandaag nog over hebt.`) : 'Je calorieën voor vandaag zijn op.'}</span></div>
    <h2>Ingrediënten</h2>
    <div class="card"><ul class="ingr">${r.items.map((it) => { const g = INGR[it.key]; return `<li><span>${esc(g.name)}</span><b>${amt(it.amount, g)}</b></li>`; }).join('')}</ul></div>
    <h2>Bereiding</h2>
    <div class="card"><ol class="steps">${r.steps.map((st) => `<li>${esc(st)}</li>`).join('')}</ol></div>
    <p class="muted small" style="margin:10px 4px 0">Voedingswaarden zijn berekend uit gemiddelde productwaarden. Gebruik je een ander merk, pas het dan aan bij het product.</p>
    <div class="btnrow"><button class="btn ghost" data-act="rec-back">Terug</button><button class="btn ghost" data-act="rec-save">Bewaar als maaltijd</button></div>
    <button class="btn ghost block" style="margin-top:10px" data-act="shop-add">Op boodschappenlijst</button>
    <button class="btn mint block" style="margin-top:10px" data-act="rec-log">Loggen${isToday(view.day) ? ' (nu)' : ''}</button>`);
}

// Ingrediënt koppelen aan een product in je lijst (of het aanmaken met de receptwaarden).
async function foodForIngredient(key) {
  const g = INGR[key];
  let f = S.list('food').find((x) => norm(x.name) === norm(g.name));
  if (!f) {
    f = await S.save('food', { name: g.name, cat: g.cat, unit: g.unit, nutr: { ...g.nutr }, tags: [...g.tags], portion: g.portion, fav: false, uses: 0, lastUsed: 0, fromRecipe: true });
  } else if (!M.hasNutr(f)) {
    f.nutr = { ...(f.nutr || {}), ...g.nutr };
    await S.save('food', f);
  }
  return f;
}

// ---------- Klacht loggen ----------
function openSym(existing) {
  sheet = { kind: 'sym', type: existing?.type || null, sev: existing?.sev || null, id: existing?.id, notes: new Set(existing?.notes || []) };
  const ts = existing?.ts ?? defaultTs();
  openSheet(`
    <h2>${existing ? 'Klacht bewerken' : 'Hoe voel je je?'}</h2>
    ${timeRowHTML(ts, 'Begonnen om', false)}
    <div class="symgrid" id="sym-grid"></div>
    <div id="sym-other" class="otherbox" ${sheet.type === 'anders' ? '' : 'hidden'}>
      <label class="lab" for="sym-other-in" style="margin-top:0">Wat voel je?</label>
      <div class="searchrow">
        <input class="field" id="sym-other-in" placeholder="Bijv. duizelig, rugpijn, jeuk…" autocomplete="off" enterkeyhint="done">
        <button class="btn mint" data-act="sym-new-type">Toevoegen</button>
      </div>
      <p class="muted small" style="margin:6px 2px 0">Je klacht komt daarna bij de vaste keuzes te staan.</p>
    </div>
    <label class="lab">Hoe erg?</label>
    <div class="sev">${[1, 2, 3, 4, 5].map((i) => `<button class="${sheet.sev === i ? 'on' : ''}" data-act="sym-sev" data-v="${i}"><b>${i}</b><span>${SEV[i]}</span></button>`).join('')}</div>
    <label class="lab">Wat speelde er? <span class="muted">(optioneel, meerdere mogelijk)</span></label>
    <div class="chips" id="sym-notes"></div>
    <div class="searchrow" style="margin-top:10px">
      <input class="field" id="sym-note-new" placeholder="Zelf iets toevoegen…" autocomplete="off" enterkeyhint="done">
      <button class="btn ghost" data-act="sym-note-add" aria-label="Toevoegen als keuze">+ Keuze</button>
    </div>
    <label class="lab" for="sym-note">Extra toelichting <span class="muted">(optioneel)</span></label>
    <textarea class="field" id="sym-note" rows="2" placeholder="Beschrijf het in je eigen woorden">${esc(existing?.note || '')}</textarea>
    <div class="btnrow">
      ${existing ? `<button class="btn danger" data-act="del" data-k="sym" data-id="${existing.id}">Verwijderen</button>` : ''}
      <button class="btn mint" id="sym-save" data-act="sym-save" ${sheet.type && sheet.sev ? '' : 'disabled'}>Opslaan</button>
    </div>`);
  renderSymGrid();
  renderSymNotes();
}

function renderSymGrid() {
  const box = $('#sym-grid');
  if (!box || sheet?.kind !== 'sym') return;
  box.innerHTML = allSyms().map((s) => `<button class="${sheet.type === s.id ? 'on' : ''}" data-act="sym-type" data-v="${esc(s.id)}"><span>${s.e}</span>${esc(s.label)}</button>`).join('');
  $('#sym-other').hidden = sheet.type !== 'anders';
}

// 'Anders' invullen: wordt een eigen klachtsoort die voortaan tussen de vaste keuzes staat.
async function addSymType() {
  const inp = $('#sym-other-in');
  const v = inp.value.trim().replace(/\s+/g, ' ');
  if (!v) return false;
  const label = v.charAt(0).toUpperCase() + v.slice(1);
  const existing = allSyms().find((s) => s.label.toLowerCase() === label.toLowerCase() && s.id !== 'anders');
  let id = existing?.id;
  if (!id) {
    id = 'c-' + S.uid();
    await S.setSettings({ customSyms: [...customSyms(), { id, label, e: '' }] });
  }
  sheet.type = id;
  inp.value = '';
  renderSymGrid();
  renderSymNotes();
  $('#sym-save').disabled = !(sheet.type && sheet.sev);
  toast(existing ? `${existing.label} gekozen` : `“${label}” toegevoegd als klacht`);
  return true;
}

// Eigen tekst wordt een herbruikbare keuze en meteen aangevinkt.
async function addSymNote() {
  const inp = $('#sym-note-new');
  const v = inp.value.trim().replace(/\s+/g, ' ');
  if (!v) return;
  const label = v.charAt(0).toUpperCase() + v.slice(1);
  const st = S.settings();
  const known = [...COMMON_NOTES, ...Object.values(SYM_NOTES).flat(), ...(st.customNotes || [])];
  const existing = known.find((n) => n.toLowerCase() === label.toLowerCase());
  if (!existing) await S.setSettings({ customNotes: [...(st.customNotes || []), label] });
  sheet.notes.add(existing || label);
  inp.value = '';
  renderSymNotes();
  toast(existing ? `${existing} aangevinkt` : `“${label}” toegevoegd als keuze`);
}

// Suggesties: eerst passend bij de klacht, dan algemeen, dan je eigen keuzes; vaakst gebruikt eerst.
function renderSymNotes() {
  const box = $('#sym-notes');
  if (!box || sheet?.kind !== 'sym') return;
  const st = S.settings();
  const use = st.noteUse || {};
  const pool = [...(SYM_NOTES[sheet.type] || []), ...COMMON_NOTES, ...(st.customNotes || [])];
  const seen = new Set();
  const list = [...sheet.notes, ...pool].filter((n) => (seen.has(n.toLowerCase()) ? false : seen.add(n.toLowerCase())));
  const ordered = list
    .map((n, i) => ({ n, i, u: use[n] || 0 }))
    .sort((a, b) => (sheet.notes.has(b.n) - sheet.notes.has(a.n)) || b.u - a.u || a.i - b.i)
    .map((x) => x.n);
  box.innerHTML = ordered.map((n) => `<button class="chip ${sheet.notes.has(n) ? 'on' : ''}" data-act="sym-note" data-v="${esc(n)}">${esc(n)}</button>`).join('');
}

// ---------- Bewerken ----------
// ---------- Gezonde gewoontes ----------
function habitsCardHTML() {
  const h = SC.habitsOn(view.day);
  const sg = SC.stepGoal(), vg = SC.vegGoal(), fg = SC.fruitGoal();
  const chev = `<span class="hchev">${icon('chevron-right')}</span>`;
  const bar = (k, val, goal, unit, label, id) => `<div class="mrow tapcard ${val >= goal ? 'hit' : ''}" data-act="habit-info" data-v="${id}">
      <div class="mhead"><span>${label}</span><span><b>${fmtNum(val)}</b> / ${fmtNum(goal)} ${unit}${chev}</span></div>
      <div class="mbar ${k}"><i style="width:${Math.min(100, (val / (goal || 1)) * 100)}%"></i></div>
      <div class="mstat muted small">${val >= goal ? '<span class="ok">doel gehaald</span>' : `nog ${fmtNum(goal - val)} ${unit}`}</div></div>`;
  return `<div class="card habits">
    <div class="mrow tapcard ${h.steps != null && h.steps >= sg ? 'hit' : ''}" data-act="habit-info" data-v="steps">
      <div class="mhead"><span>Stappen</span><span class="stepin"><input id="steps" inputmode="numeric" placeholder="aantal" value="${h.steps ?? ''}" aria-label="Stappen vandaag"> / ${fmtNum(sg)}</span></div>
      <div class="mbar fib"><i style="width:${Math.min(100, ((h.steps || 0) / (sg || 1)) * 100)}%"></i></div>
      <div class="mstat muted small">${h.steps == null ? 'Neem je stappen over uit Gezondheid op je iPhone' : h.steps >= sg ? '<span class="ok">doel gehaald</span>' : `nog ${fmtNum(sg - h.steps)} stappen`}</div>
    </div>
    ${bar('p', h.veg, vg, 'g', 'Groente', 'veg')}
    ${bar('c', h.fruit, fg, 'g', 'Fruit', 'fruit')}
    <div class="habit tapcard ${h.lateCaf.length ? 'bad' : 'good'}" data-act="habit-info" data-v="caf"><span>Cafeïne na ${SC.CAF_HOUR}:00</span><b>${h.lateCaf.length ? `${esc(h.lateCaf[0].name)} om ${fmtTime(h.lateCaf[0].ts)}` : isToday(view.day) && new Date().getHours() < SC.CAF_HOUR ? 'nog niet van toepassing' : 'geen'}${chev}</b></div>
    <div class="habit tapcard ${h.alcohol ? 'bad' : 'good'}" data-act="habit-info" data-v="alc"><span>Alcoholvrij</span><b>${h.alcohol ? `nee · ${h.alcItems.length}× alcohol` : h.logged ? 'ja' : '–'}${chev}</b></div>
    <p class="muted small" style="margin:8px 0 0">Alles hierboven geldt voor ${isToday(view.day) ? 'vandaag' : 'deze dag'}. Tik op een regel om te zien waar het vandaan komt.</p>
  </div>`;
}

// Uitleg per gewoonte: waar komt het getal vandaan (alleen deze dag).
function openHabitInfo(day, kind) {
  const h = SC.habitsOn(day);
  const dayTxt = isToday(day) ? 'vandaag' : fmtDay(day);
  sheet = { kind: 'habit-info' };
  const row = (left, mid, right = '') => `<div class="bdrow"><span>${left}</span><span>${mid}</span><b>${right}</b></div>`;
  let title = '', body = '', rule = '';
  if (kind === 'veg' || kind === 'fruit') {
    const veg = kind === 'veg';
    const items = veg ? h.vegItems : h.fruitItems;
    const total = veg ? h.veg : h.fruit, goal = veg ? SC.vegGoal() : SC.fruitGoal();
    title = veg ? 'Groente' : 'Fruit';
    body = items.length
      ? items.map((x) => row(fmtTime(x.ts), `${esc(x.name)} · ${fmtNum(x.amount)} ${esc(x.unit)}${x.est ? ' <span class="muted">(schatting)</span>' : ''}`, `${fmtNum(x.g)} g`)).join('')
      : `<p class="muted small">Nog niets gelogd dat als ${veg ? 'groente' : 'fruit'} telt.</p>`;
    body += `<div class="bdtotal"><span>Totaal ${dayTxt}</span><b>${fmtNum(total)} / ${fmtNum(goal)} g</b></div>`;
    rule = veg
      ? `Producten uit de categorie Groente tellen volledig mee. Bij gescande producten gebruikt de app het groentegehalte per 100 g van Open Food Facts (bijv. pastasaus met 40% groente). Is dat door Open Food Facts geschat uit de ingrediënten, dan staat er "schatting". Dranken tellen nooit als groente. Doel: ${fmtNum(goal)} g per dag (Schijf van Vijf).`
      : `Producten uit de categorie Fruit tellen volledig mee. Bij gescande producten gebruikt de app het fruitgehalte per 100 g van Open Food Facts; bij sap alleen als dat is opgegeven. Doel: ${fmtNum(goal)} g per dag (ongeveer 2 stuks).`;
    rule += ' Klopt een product niet? Pas het aan via Meer → Mijn producten (velden Groente g / Fruit g).';
  } else if (kind === 'caf') {
    title = `Cafeïne na ${SC.CAF_HOUR}:00`;
    body = h.lateCaf.length ? h.lateCaf.map((x) => row(fmtTime(x.ts), esc(x.name))).join('') : `<p class="muted small">${isToday(day) && new Date().getHours() < SC.CAF_HOUR ? `Het is nog geen ${SC.CAF_HOUR}:00.` : `Geen cafeïne na ${SC.CAF_HOUR}:00 ${dayTxt}.`}</p>`;
    rule = `Telt alles wat je na ${SC.CAF_HOUR}:00 logt uit Koffie & thee, of producten met het kenmerk Cafeïne (zoals cola en energiedrank). Cafeïne laat in de middag kan je slaap verstoren.`;
  } else if (kind === 'alc') {
    title = 'Alcoholvrij';
    body = h.alcItems.length ? h.alcItems.map((x) => row(fmtTime(x.ts), `${esc(x.name)} · ${fmtNum(x.amount)} ${esc(x.unit)}`)).join('') : `<p class="muted small">${h.logged ? `Geen alcohol gelogd ${dayTxt}.` : `Nog niets gelogd ${dayTxt}.`}</p>`;
    body += `<div class="bdtotal"><span>${dayTxt[0].toUpperCase() + dayTxt.slice(1)}</span><b>${h.alcohol ? 'niet alcoholvrij' : h.logged ? 'alcoholvrij' : '–'}</b></div>`;
    rule = 'Een dag is alcoholvrij als je niets uit de categorie Alcohol hebt gelogd. Alcoholvrij bier zet je in de categorie Frisdrank & sap.';
  } else {
    const sg = SC.stepGoal();
    title = 'Stappen';
    body = `<div class="bdtotal"><span>${dayTxt[0].toUpperCase() + dayTxt.slice(1)}</span><b>${h.steps != null ? fmtNum(h.steps) : '–'} / ${fmtNum(sg)}</b></div>`;
    rule = 'Stappen vul je zelf in: neem het getal over uit de app Gezondheid op je iPhone. Je stappendoel pas je aan via Meer → Mijn doelen.';
  }
  openSheet(`
    <h2>${esc(title)} · ${esc(dayTxt)}</h2>
    <div class="card">${body}</div>
    <p class="muted small" style="margin:10px 2px 0">${rule}</p>
    <div class="btnrow"><button class="btn ghost" data-act="sheet-close">Sluiten</button></div>`);
}

// ---------- Supplementen ----------
const LEVEL = { advies: ['Advies voor jouw groep', 'lv-advies'], overweeg: ['Overweeg', 'lv-overweeg'], check: ['Laat checken', 'lv-check'], letop: ['Let op', 'lv-letop'], info: ['Goed om te weten', 'lv-info'] };
const shortD = (ts) => new Date(ts).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' });
const suppName = (x) => x.name || SP.SUPP[x.suppId]?.name || 'Supplement';

function openSupps() {
  sheet = { kind: 'supps' };
  const adv = SP.advice();
  const mine = SP.mySupps();
  const done = SP.profileDone();
  const using = new Set(mine.filter((x) => !x.stop && x.suppId).map((x) => x.suppId));
  const mineHTML = mine.length
    ? `<div class="list menu">${mine.map((x) => `<div class="row"><button class="row-main" data-act="supp-edit" data-id="${x.id}"><span>${esc(suppName(x))}<span class="sub">${esc([x.schedule === 'zo nodig' ? 'zo nodig' : 'dagelijks', x.dose, x.stop ? `gestopt ${shortD(x.stop)}` : `sinds ${shortD(x.start)}`].filter(Boolean).join(' · '))}</span></span><span class="muted">›</span></button></div>`).join('')}</div>`
    : '<p class="muted small" style="margin:0 2px">Nog geen supplementen. Voeg toe wat je gebruikt; dan kijkt de app ook of je klachten veranderen sinds je ermee begon.</p>';
  let advHTML = '';
  if (adv.blocked) {
    advHTML = `<div class="note">${adv.blocked === 'young' ? 'Je bent jonger dan 18. De app geeft dan geen supplementadvies; vraag het je huisarts of een diëtist.' : 'Bij zwangerschap, een kinderwens of borstvoeding gelden andere adviezen (bijvoorbeeld foliumzuur en vitamine D). De app geeft dan geen advies: vraag je verloskundige of huisarts.'}</div>`;
  } else {
    advHTML = `${adv.meds ? '<div class="note" style="margin-bottom:10px">Je gebruikt medicijnen of hebt een aandoening. Overleg <b>elk</b> supplement eerst met je apotheker of huisarts: sommige supplementen beïnvloeden de werking van medicijnen.</div>' : ''}
      ${adv.items.length ? adv.items.map((it) => `<div class="card suppadv tapcard" data-act="supp-info" data-v="${it.s.id}">
          <div class="bdh"><b>${esc(it.s.name)}</b><span class="lv ${using.has(it.s.id) ? 'lv-overweeg' : LEVEL[it.level][1]}">${using.has(it.s.id) ? 'Gebruik je al' : LEVEL[it.level][0]}</span></div>
          <ul class="why">${it.why.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>
          ${it.dose && ['advies', 'overweeg', 'check'].includes(it.level) ? `<p class="small" style="margin:6px 0 0"><b>Gebruikelijk:</b> ${esc(it.dose)}</p>` : ''}
          ${it.meds ? '<p class="small warn" style="margin:6px 0 0">Eerst overleggen met je apotheker.</p>' : ''}
          <p class="muted small" style="margin:6px 0 0">Bewijs: ${it.s.evidence} · tik voor meer uitleg</p></div>`).join('')
        : `<div class="card small muted">${done ? 'Op basis van je antwoorden en wat je logt, is er nu geen supplement dat je echt nodig hebt. Gevarieerd eten volgens de Schijf van Vijf is de basis.' : 'Vul eerst de vragen in, dan krijg je hier advies.'}</div>`}
      ${adv.ctx.loggedDays < 5 ? `<p class="muted small" style="margin:8px 2px 0">Advies over eiwit, vezels en groente komt zodra je minstens 5 dagen in de afgelopen 2 weken hebt gelogd (nu ${adv.ctx.loggedDays}).</p>` : ''}`;
  }
  openSheet(`
    <h2>Supplementen</h2>
    <h3 class="subh">Mijn supplementen</h3>
    ${mineHTML}
    <button class="btn ghost block" style="margin-top:10px" data-act="supp-add">+ Supplement toevoegen</button>
    <h3 class="subh">Advies voor jou</h3>
    ${done ? '' : `<div class="card" style="margin-bottom:10px"><p class="small" style="margin-top:0">Beantwoord 7 korte vragen (eetpatroon, vis, zuivel, buiten zijn, medicijnen). Daarmee wordt het advies persoonlijk.</p><button class="btn mint block" data-act="supp-quiz">Vragen invullen</button></div>`}
    ${advHTML}
    <h3 class="subh">Meestal niet nodig</h3>
    <div class="card small">${SP.NOT_NEEDED.map(([n, t]) => `<div class="kv" style="align-items:flex-start;gap:10px"><span><b>${esc(n)}</b></span><span class="muted" style="text-align:right">${esc(t)}</span></div>`).join('')}</div>
    <details class="card small" style="margin-top:10px"><summary>Alle supplementen in de app</summary><div class="chips" style="margin-top:8px">${SP.SUPPS.map((s) => `<button class="chip" data-act="supp-info" data-v="${s.id}">${esc(s.name)}</button>`).join('')}</div></details>
    <div class="note" style="margin-top:12px">Dit is algemene informatie op basis van Nederlandse en internationale richtlijnen, <b>geen medisch advies</b>. Een supplement vervangt geen gevarieerd eten. Twijfel je, heb je klachten of gebruik je medicijnen? Vraag je <b>huisarts, apotheker of diëtist</b>.</div>
    <div class="btnrow">${done ? '<button class="btn ghost" data-act="supp-quiz">Vragen aanpassen</button>' : ''}<button class="btn mint" data-act="sheet-close">Klaar</button></div>`);
}

function openSuppQuiz() {
  const prof = S.settings().profile || {};
  const cur = SP.suppProfile();
  sheet = { kind: 'supp-quiz', a: { ...cur, labs: { ...(cur.labs || {}) } } };
  openSheet(`
    <h2>Vragen voor je advies</h2>
    <p class="muted small" style="margin:0 2px 6px">Je antwoorden blijven versleuteld op je telefoon.</p>
    ${SP.QUESTIONS.filter((q) => !q.only || q.only(prof)).map((q) => `<label class="lab">${esc(q.label)}</label>
      <div class="chips">${q.opts.map(([v, l]) => `<button class="chip ${sheet.a[q.id] === v ? 'on' : ''}" data-act="sq-opt" data-q="${q.id}" data-v="${v}">${esc(l)}</button>`).join('')}</div>`).join('')}
    <details class="nutr" style="margin-top:14px" ${Object.keys(sheet.a.labs).length ? 'open' : ''}><summary>Bloedwaarden <span class="muted small">(optioneel, van een recente uitslag)</span></summary>
      <div class="nfgrid">${SP.LABS.map((l) => `<label class="nf"><span>${l.label} <small class="muted">${l.unit}</small></span><input inputmode="decimal" data-lab="${l.id}" value="${sheet.a.labs[l.id] ?? ''}" placeholder="–"></label>`).join('')}</div>
      <p class="muted small" style="margin:6px 0 0">Met bloedwaarden adviseert de app alleen iets bij een aangetoond tekort, bijvoorbeeld bij ijzer.</p></details>
    <div class="btnrow"><button class="btn ghost" data-act="supps">Terug</button><button class="btn mint" data-act="sq-save">Opslaan</button></div>`);
}

function openSuppInfo(id) {
  const s = SP.SUPP[id];
  if (!s) return;
  const back = sheet?.kind;
  sheet = { kind: 'supp-info', back };
  const sideNames = s.side.map((x) => symOf(x).label.toLowerCase());
  openSheet(`
    <h2>${esc(s.name)}</h2>
    <p class="muted small" style="margin:0 2px">Bewijs: ${s.evidence}</p>
    <div class="card small" style="margin-top:10px">
      <p style="margin-top:0">${esc(s.what)}</p>
      <p><b>Eerst via voeding:</b> ${esc(s.food)}</p>
      ${s.dose ? `<p><b>Gebruikelijk:</b> ${esc(s.dose)}</p>` : ''}
      <p><b>Let op:</b> ${esc(s.caution)}</p>
      <p style="margin-bottom:0"><b>Mogelijke bijwerkingen:</b> ${esc(s.sideText)}${sideNames.length ? ` De app let bij jouw klachten op: ${esc(sideNames.join(', '))}.` : ''}</p>
    </div>
    <p class="muted small" style="margin:8px 2px 0">Bronnen: ${s.src.map((x) => `<a href="${x.url}" target="_blank" rel="noopener">${esc(x.label)}</a>`).join(' · ')}</p>
    <div class="btnrow"><button class="btn ghost" data-act="supps">Terug</button><button class="btn mint" data-act="supp-add" data-v="${s.id}">Toevoegen aan mijn supplementen</button></div>`);
}

function openSuppEdit(id, preset) {
  const x = id ? S.state.supp.get(id) : null;
  const suppId = x?.suppId ?? preset ?? null;
  sheet = { kind: 'supp-edit', id: x?.id || null, suppId, schedule: x?.schedule || (suppId === 'cafeine' ? 'zo nodig' : 'dagelijks') };
  const start = x?.start ?? startOfDay(Date.now());
  const s = suppId ? SP.SUPP[suppId] : null;
  openSheet(`
    <h2>${x ? 'Supplement bewerken' : 'Supplement toevoegen'}</h2>
    ${x ? '' : `<label class="lab">Kies</label><div class="chips">${SP.SUPPS.map((o) => `<button class="chip ${suppId === o.id ? 'on' : ''}" data-act="se-pick" data-v="${o.id}">${esc(o.name)}</button>`).join('')}<button class="chip ${!suppId ? 'on' : ''}" data-act="se-pick" data-v="">Anders</button></div>`}
    <label class="lab" for="se-name">Naam</label>
    <input class="field" id="se-name" value="${esc(x?.name || s?.name || '')}" placeholder="Bijv. merk of product">
    <label class="lab" for="se-dose">Dosis <span class="muted">(optioneel)</span></label>
    <input class="field" id="se-dose" value="${esc(x?.dose || '')}" placeholder="${esc(s?.dose ? s.dose.split(/[.,(]/)[0] : 'Bijv. 5 g')}">
    <label class="lab">Wanneer</label>
    <div class="chips">${['dagelijks', 'zo nodig'].map((v) => `<button class="chip ${sheet.schedule === v ? 'on' : ''}" data-act="se-sched" data-v="${v}">${v === 'dagelijks' ? 'Elke dag' : 'Zo nu en dan'}</button>`).join('')}</div>
    <label class="lab" for="se-start">Begonnen op</label>
    <input class="field" type="date" id="se-start" value="${dayKey(start)}">
    <p class="muted small" style="margin:6px 2px 0">De startdatum is belangrijk: de app vergelijkt je klachten vóór en na deze datum.</p>
    ${x?.stop ? `<p class="small" style="margin:10px 2px 0">Gestopt op ${esc(fmtDay(x.stop))}.</p>` : ''}
    <div class="btnrow">
      ${x ? `<button class="btn ghost" data-act="se-stop">${x.stop ? 'Weer gestart' : 'Ik ben gestopt'}</button>` : '<button class="btn ghost" data-act="supps">Terug</button>'}
      <button class="btn mint" data-act="se-save">Opslaan</button></div>
    ${x ? '<button class="linkbtn danger" style="display:block;margin:12px auto 0" data-act="se-del">Verwijderen</button>' : ''}`);
}

function suppDayCardHTML() {
  const day = view.day;
  const act = SP.activeOn(day);
  if (!act.length) return '';
  const daily = act.filter((x) => x.schedule !== 'zo nodig'), loose = act.filter((x) => x.schedule === 'zo nodig');
  const taken = daily.filter((x) => SP.intakesOn(day, x.id).length).length;
  return `<h2>Supplementen</h2>
    <div class="card">
      ${daily.length ? `<div class="chips">${daily.map((x) => { const on = SP.intakesOn(day, x.id).length > 0; return `<button class="chip ${on ? 'on' : ''}" data-act="supp-take" data-id="${x.id}">${on ? icon('check') + ' ' : ''}${esc(suppName(x))}</button>`; }).join('')}</div>
        <p class="muted small" style="margin:8px 0 0">${taken} van ${daily.length} ingenomen. Tik om af te vinken.</p>` : ''}
      ${loose.length ? `<div class="chips" style="margin-top:${daily.length ? 10 : 0}px">${loose.map((x) => { const n = SP.intakesOn(day, x.id).length; return `<button class="chip" data-act="supp-take" data-id="${x.id}">+ ${esc(suppName(x))}${n ? ` <span class="muted">· ${n}×</span>` : ''}</button>`; }).join('')}</div>
        <p class="muted small" style="margin:8px 0 0">Zo nu en dan: tik op het moment dat je het neemt.</p>` : ''}
      <button class="linkbtn" style="margin-top:8px" data-act="supps">Supplementen en advies</button>
    </div>`;
}

function suppInsightHTML() {
  const mine = SP.mySupps();
  if (!mine.length) return '';
  const rows = mine.map((x) => {
    const r = SP.beforeAfter(x);
    let body;
    if (!r.ready) {
      body = `<span class="muted small">Nog te vroeg om te vergelijken: ${r.afterDays} ${r.afterDays === 1 ? 'dag' : 'dagen'} sinds de start en ${Math.max(0, r.beforeDays)} ${r.beforeDays === 1 ? 'dag' : 'dagen'} gelogd daarvóór. Van allebei zijn er minstens 5 nodig.</span>`;
    } else {
      const lines = r.rows.length ? r.rows.map((t) => {
        const worse = t.a >= t.b + 2, known = worse && r.side.includes(t.type);
        return `<div class="bdrow"><span></span><span>${esc(symOf(t.type).label)}${known ? ' <span class="lv lv-letop">bekende bijwerking</span>' : ''}</span><b class="${worse ? 'warn' : t.a < t.b ? 'ok' : ''}">${t.b} → ${t.a}</b></div>`;
      }).join('') : '';
      body = `<p class="small" style="margin:0">Dagen met klachten, ${r.n} dagen vóór → ${r.n} dagen na de start: <b class="${r.any.a >= r.any.b + 2 ? 'warn' : r.any.a < r.any.b ? 'ok' : ''}">${r.any.b} → ${r.any.a}</b></p>${lines}`;
    }
    const w = x.schedule === 'zo nodig' ? SP.intakeWindow(x) : null;
    const win = w && w.n ? `<p class="small" style="margin:6px 0 0">${w.hit} van de ${w.n} keer kwam er binnen ${w.hours} uur na inname een klacht.</p>` : '';
    return `<div class="lsrow"><b>${esc(suppName(x))}</b><span class="muted small" style="margin-bottom:4px">${x.stop ? `${shortD(x.start)} – ${shortD(x.stop)}` : `sinds ${shortD(x.start)}`}</span>${body}${win}</div>`;
  }).join('');
  return `<h2>Supplementen &amp; klachten</h2>
    <div class="card">${rows}
      <p class="muted small" style="margin:10px 0 0">Een supplement neem je meestal elke dag. Daarom vergelijkt de app het aantal dagen met klachten vóór en na de startdatum. Bekende bijwerkingen worden gemarkeerd. Ook dit is samenhang, geen bewijs: stop bij twijfel en overleg met je huisarts of apotheker.</p></div>`;
}

// ---------- Training / activiteit ----------
function trainCardHTML() {
  const mon = M.weekStart(view.day);
  const wa = SC.weekActs(mon);
  const tg = SC.trainGoal();
  const today = startOfDay(Date.now());
  const isTrain = (x) => (ACT[x.type] || ACT.anders).train;
  return `<div class="card train ${wa.trainings >= tg ? 'hit' : ''}">
    <div class="mhead"><span><b>${wa.trainings}</b> / ${tg} trainingen${wa.trainings >= tg ? ' · <span class="ok">doel gehaald</span>' : ''}</span><span class="muted">${wa.trainMin} min</span></div>
    <div class="wdays">${M.weekDays(mon).map((d) => {
      const a = wa.acts.filter((x) => x.ts >= d && x.ts < M.nextDay(d));
      const cls = a.some(isTrain) ? 'on' : a.length ? 'walk' : '';
      return `<div class="wday ${cls} ${d === today ? 'today' : ''}"><span>${a.length ? (ACT[(a.find(isTrain) || a[0]).type] || ACT.anders).e : ''}</span><small>${DOW[new Date(d).getDay()].slice(0, 2)}</small></div>`;
    }).join('')}</div>
    <div class="habit good" style="margin-top:6px"><span>Bewust bewogen deze week, inclusief wandelen en andere activiteiten</span><b>${wa.moveMin} min</b></div>
  </div>`;
}
function openAct(existing) {
  sheet = { kind: 'act', id: existing?.id, type: existing?.type || null, minutes: existing?.minutes || null, intensity: existing?.intensity || 2 };
  const ts = existing?.ts ?? defaultTs();
  openSheet(`
    <h2>${existing ? 'Activiteit bewerken' : 'Training loggen'}</h2>
    ${timeRowHTML(ts, 'Gedaan om', false)}
    <div class="symgrid">${ACTS.map((a) => `<button class="${sheet.type === a.id ? 'on' : ''}" data-act="act-type" data-v="${a.id}"><span>${a.e}</span>${esc(a.label)}</button>`).join('')}</div>
    <div id="act-other" class="otherbox" ${sheet.type === 'anders' ? '' : 'hidden'}>
      <input class="field" id="act-label" value="${esc(existing?.label || '')}" placeholder="Wat heb je gedaan? Bijv. padel, klimmen…">
    </div>
    <label class="lab" for="act-min">Hoe lang?</label>
    <div class="amountrow"><input id="act-min" inputmode="numeric" value="${sheet.minutes ?? ''}" placeholder="0"><span class="unit">min</span></div>
    <div class="chips" style="margin-top:10px">${[15, 30, 45, 60, 75, 90].map((m) => `<button class="chip ${sheet.minutes === m ? 'on' : ''}" data-act="act-min" data-v="${m}">${m} min</button>`).join('')}</div>
    <label class="lab">Intensiteit</label>
    <div class="sev three">${[1, 2, 3].map((i) => `<button class="${sheet.intensity === i ? 'on' : ''}" data-act="act-int" data-v="${i}"><b>${''.repeat(i)}</b><span>${INTENS[i]}</span></button>`).join('')}</div>
    <label class="lab" for="act-note">Notitie <span class="muted">(optioneel)</span></label>
    <input class="field" id="act-note" value="${esc(existing?.note || '')}" placeholder="Bijv. benen, 5 km, nieuw PR">
    <div class="btnrow">
      ${existing ? `<button class="btn danger" data-act="del" data-k="act" data-id="${existing.id}">Verwijderen</button>` : ''}
      <button class="btn mint" data-act="act-save">Opslaan</button>
    </div>`);
}

function openEdit(kind, id) {
  if (kind === 'act') return openAct(S.state.act.get(id));
  if (kind === 'sym') return openSym(S.state.sym.get(id));
  const l = S.state.log.get(id);
  if (!l) return;
  const f = S.state.food.get(l.foodId);
  const meal = M.mealOf(l);
  const m = M.macrosOfLog(l);
  sheet = { kind: 'edit-log', id, meal };
  openSheet(`
    <h2>${catE(f?.cat || l.cat)} ${esc(f?.name || l.name)}</h2>
    ${timeRowHTML(l.ts, isDrink(f || { cat: l.cat, unit: l.unit }) ? 'Gedronken om' : 'Gegeten om', false)}
    ${l.quick ? '' : `<label class="lab" for="el-n">Hoeveelheid</label>
    <div class="amountrow"><input id="el-n" inputmode="decimal" value="${l.amount != null ? fmtIn(l.amount, 1) : ''}" placeholder="${f?.portion ? fmtNum(f.portion.amount) : ''}"><span class="unit">${esc(l.unit || M.unitOf(f))}</span></div>`}
    <p class="muted small" style="margin:6px 2px 0">${m ? `${fmtNum(m.kcal)} kcal · E ${fmtNum(m.p, 1)} · K ${fmtNum(m.c, 1)} · V ${fmtNum(m.f, 1)}` : 'Geen voedingswaarde bekend.'} ${f ? `<button class="linkbtn" data-act="food-edit" data-id="${f.id}">Voedingswaarde product</button>` : ''}</p>
    <label class="lab">Maaltijd</label>
    <div class="chips">${MEALS.map((x) => `<button class="chip ${meal === x.id ? 'on' : ''}" data-act="el-meal" data-v="${x.id}">${x.e} ${x.label}</button>`).join('')}</div>
    <div class="btnrow">
      <button class="btn danger" data-act="del" data-k="log" data-id="${id}">Verwijderen</button>
      <button class="btn mint" data-act="log-save">Opslaan</button>
    </div>`);
}

// ---------- Macro's ----------
const mac = { mode: 'dag' };

// Doel gehaald: minimum-doelen (eiwit, vezels) als je erop of erboven zit; calorieën als je
// tussen 90% en 105% van je doel zit. Koolhydraten en vet zijn maxima: daar telt 'niet erover'.
function goalHit(k, val, goal) {
  if (!goal) return false;
  if (MACRO[k].kind === 'min') return val >= goal - 0.5;
  if (k === 'kcal') return val >= goal * 0.9 && val <= goal * 1.05;
  return false;
}

// Na het loggen: eerste keer vandaag een doel gehaald? Dan een felicitatie.
async function celebrate() {
  const today = startOfDay(Date.now());
  const t = M.totals(M.logsBetween(today, M.nextDay(today)));
  const g = M.goals().day;
  const dk = dayKey(today);
  const st = S.settings();
  const done = new Set(st.celebrated?.[dk] || []);
  const fresh = ['p', 'fib', 'kcal'].filter((k) => goalHit(k, t[k], g[k]) && !done.has(k));
  if (!fresh.length) return '';
  fresh.forEach((k) => done.add(k));
  await S.setSettings({ celebrated: { [dk]: [...done] } });
  navigator.vibrate?.([40, 60, 40]);
  return ' · ' + fresh.map((k) => ({ p: 'eiwitdoel', fib: 'vezeldoel', kcal: 'caloriedoel' }[k])).join(' en ') + ' gehaald!';
}

function macroBar(k, val, goal) {
  const m = MACRO[k];
  const pct = goal ? Math.min(100, (val / goal) * 100) : 0;
  const diff = goal - val;
  const over = diff < 0;
  const hit = goalHit(k, val, goal);
  const status = m.kind === 'min'
    ? (hit ? `<span class="ok">doel gehaald</span>` : `nog ${fmtNum(diff)} ${m.unit}`)
    : (over ? `<span class="warn">${fmtNum(-diff)} ${m.unit} boven doel</span>` : hit ? `<span class="ok">precies op doel</span>` : `nog ${fmtNum(diff)} ${m.unit}`);
  return `<div class="mrow ${hit ? 'hit' : ''}">
    <div class="mhead"><span><i class="dot ${k}"></i>${m.label}</span><span><b>${fmtNum(val)}</b> / ${fmtNum(goal)} ${m.unit}</span></div>
    <div class="mbar ${k} ${over && m.kind === 'max' ? 'over' : ''}"><i style="width:${pct}%"></i></div>
    <div class="mstat muted small">${status}</div>
  </div>`;
}

function macrosHTML() {
  const g = M.goals();
  const seg = `<div class="seg">${['dag', 'week'].map((x) => `<button class="${mac.mode === x ? 'on' : ''}" data-act="mac-mode" data-v="${x}">${x === 'dag' ? 'Dag' : 'Week'}</button>`).join('')}</div>`;
  const goalBtn = `<button class="btn ghost block" style="margin-top:16px" data-act="goals">Doelen per dag en week instellen</button>`;
  const hint = !g.custom ? `<div class="note" style="margin-bottom:12px">Dit zijn standaarddoelen. Stel je eigen doelen in via <b>Doelen</b> onderaan.</div>` : '';

  if (mac.mode === 'week') {
    const days = M.weekDays(view.day);
    const per = days.map((d) => ({ d, t: M.totals(M.logsBetween(d, M.nextDay(d))) }));
    const logged = per.filter((x) => x.t.count > 0);
    const wk = M.totals(M.logsBetween(days[0], M.nextDay(days[6])));
    const maxK = Math.max(g.day.kcal * 1.25, ...per.map((x) => x.t.kcal));
    const today = startOfDay(Date.now());
    const left = g.week.kcal - wk.kcal;
    const daysLeft = days.filter((d) => d > today).length + (days.includes(today) ? 1 : 0);
    const wno = (() => { const d = new Date(days[3]); const y = new Date(d.getFullYear(), 0, 4); return 1 + Math.round(((d - y) / DAY - 3 + ((y.getDay() + 6) % 7)) / 7); })();
    const short = (ts) => new Date(ts).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' });
    return `${seg}${hint}
      ${weekScoreCard(days[0])}
      <div class="card" style="margin-top:12px">
        <h3>Week ${wno} <span class="muted small" style="font-weight:400">· ${short(days[0])} – ${short(days[6])}</span></h3>
        <div class="kcalsum">
          <div><b>${fmtNum(g.week.kcal)}</b><span>Weekdoel</span></div><em>−</em>
          <div><b>${fmtNum(wk.kcal)}</b><span>Gegeten</span></div><em>=</em>
          <div class="rem ${left < 0 ? 'neg' : ''}"><b>${fmtNum(Math.abs(left))}</b><span>${left < 0 ? 'Te veel' : 'Over'}</span></div>
        </div>
        ${left > 0 && daysLeft > 0 && days.includes(today) ? `<p class="muted small" style="margin:8px 0 0;text-align:center">≈ ${fmtNum(left / daysLeft)} kcal per dag voor de rest van de week (incl. vandaag)</p>` : ''}
        <div class="wchart" role="img" aria-label="Calorieën per dag">
          <i class="goal" style="bottom:${(g.day.kcal / maxK) * 100}%"><span>${fmtNum(g.day.kcal)}</span></i>
          ${per.map((x) => `<button class="wcol ${x.d === today ? 'today' : ''} ${x.d === view.day ? 'sel' : ''}" data-act="mac-day" data-v="${x.d}">
            <span class="wv">${x.t.kcal ? fmtNum(x.t.kcal) : ''}</span>
            <span class="wb ${x.t.kcal > g.day.kcal * 1.05 ? 'over' : ''}" style="height:${(x.t.kcal / maxK) * 100}%"></span>
            <span class="wd">${DOW[new Date(x.d).getDay()].slice(0, 2)}</span></button>`).join('')}
        </div>
      </div>
      <h2>Macro's deze week</h2>
      <div class="card">
        ${MACROS.map((m) => macroBar(m.id, wk[m.id], g.week[m.id])).join('')}
      </div>
      <h2>Gemiddeld per dag</h2>
      <div class="card">
        <p class="muted small" style="margin:0 0 8px">Over ${logged.length} ${logged.length === 1 ? 'dag' : 'dagen'} met iets gelogd.</p>
        <table class="mtable"><thead><tr><th></th><th>Gem.</th><th>Dagdoel</th></tr></thead><tbody>
          ${MACROS.map((m) => { const avg = logged.length ? logged.reduce((s, x) => s + x.t[m.id], 0) / logged.length : 0; return `<tr><td><i class="dot ${m.id}"></i>${m.label}</td><td>${fmtNum(avg)} ${m.unit}</td><td>${fmtNum(g.day[m.id])} ${m.unit}</td></tr>`; }).join('')}
        </tbody></table>
      </div>
      ${wk.missing ? `<p class="muted small">${wk.missing} ${wk.missing === 1 ? 'item telt' : 'items tellen'} niet mee (geen hoeveelheid of voedingswaarde).</p>` : ''}
      ${goalBtn}`;
  }

  const logs = M.logsBetween(view.day, M.nextDay(view.day)).sort((a, b) => a.ts - b.ts);
  const t = M.totals(logs);
  const left = g.day.kcal - t.kcal;
  const kpct = Math.min(100, (t.kcal / g.day.kcal) * 100);
  const meals = MEALS.map((ml) => {
    const ls = logs.filter((l) => M.mealOf(l) === ml.id);
    const mt = M.totals(ls);
    return `<div class="card meal">
      <div class="mealhead"><span>${ml.e} <b>${ml.label}</b></span><span class="muted">${ls.length ? fmtNum(mt.kcal) + ' kcal' : ''}</span></div>
      ${ls.map((l) => {
        const f = S.state.food.get(l.foodId);
        const m = M.macrosOfLog(l);
        return `<button class="mitem" data-act="edit" data-k="log" data-id="${l.id}">
          <span>${esc(f?.name || l.name)}<span class="sub">${l.amount != null ? `${fmtNum(l.amount)} ${esc(l.unit || M.unitOf(f))}` : f?.portion ? `1 ${esc(f.portion.name)}` : 'hoeveelheid?'}${m ? ` · E ${fmtNum(m.p)} · K ${fmtNum(m.c)} · V ${fmtNum(m.f)}` : ''}</span></span>
          <span class="${m ? '' : 'warn'}">${m ? fmtNum(m.kcal) : ''}</span></button>`;
      }).join('')}
      <button class="addmeal" data-act="open-food-meal" data-v="${ml.id}">+ Eten toevoegen</button>
    </div>`;
  }).join('');

  return `${seg}${hint}
    <div class="card">
      <h3>Calorieën</h3>
      <div class="kcalsum">
        <div><b>${fmtNum(g.day.kcal)}</b><span>Doel</span></div><em>−</em>
        <div><b>${fmtNum(t.kcal)}</b><span>Gegeten</span></div><em>=</em>
        <div class="rem ${left < 0 ? 'neg' : ''}"><b>${fmtNum(Math.abs(left))}</b><span>${left < 0 ? 'Te veel' : 'Over'}</span></div>
      </div>
      <div class="mbar kcal ${left < 0 ? 'over' : ''}" style="margin-top:12px"><i style="width:${kpct}%"></i></div>
    </div>
    <h2>Macro's</h2>
    <div class="card">${MACROS.filter((m) => m.id !== 'kcal').map((m) => macroBar(m.id, t[m.id], g.day[m.id])).join('')}</div>
    ${t.missing ? `<p class="muted small" style="margin:8px 4px 0">${t.missing} ${t.missing === 1 ? 'item telt' : 'items tellen'} niet mee: tik erop om de hoeveelheid of voedingswaarde in te vullen.</p>` : ''}
    <h2>Per maaltijd</h2>
    ${meals}
    ${isToday(view.day) ? `<button class="btn mint block" style="margin-top:16px" data-act="recipes">Recepten die nog passen bij vandaag</button>` : ''}
    ${goalBtn}`;
}

// Score van de week die op `monday` begint: tussenstand (deze week) of definitief (afgerond).
function scoreFor(monday) {
  const now = Date.now();
  if (monday === M.weekStart(now)) return { ...(SC.weekScore(monday, startOfDay(now), firstLogDay()) || {}), live: true };
  if (monday > M.weekStart(now)) return null;
  const rec = S.state.week.get('week-' + dayKey(monday));
  return rec ? { ...rec, live: !rec.final } : SC.weekScore(monday, Infinity, firstLogDay());
}

function weekScoreCard(monday) {
  const w = scoreFor(monday);
  const recs = SC.weekRecords().filter((r) => r.final).slice(-8);
  const hist = recs.length
    ? `<div class="shist">${recs.map((r) => { const m = new Date(r.monday + 'T00:00:00').getTime(); return `<button class="scol ${m === monday ? 'sel' : ''}" data-act="week-recap" data-v="${r.monday}"><span class="sv">${r.score}</span><span class="sb" style="height:${Math.max(4, r.score)}%"></span><span class="sw">w${isoWeek(m)}</span></button>`; }).join('')}</div>`
    : '';
  if (!w || w.score == null) {
    return `<div class="card scorecard"><h3>Weekscore</h3><p class="muted small" style="margin:6px 0 0">${monday === M.weekStart(Date.now()) ? 'De tussenstand verschijnt vanaf morgen: dan is je eerste dag van deze week compleet.' : 'Voor deze week is nog niets gelogd.'}</p>${hist}</div>`;
  }
  return `<div class="card scorecard tapcard" data-act="week-breakdown" data-v="${dayKey(monday)}">
    <div class="scorehead">
      <div class="big">${w.score}<small>/100</small></div>
      <div><h3>${w.live ? 'Tussenstand' : 'Weekscore'}</h3><div class="lbl">${SC.scoreLabel(w.score)}</div><div class="muted small">${w.live ? `over ${w.days} ${w.days === 1 ? 'afgeronde dag' : 'afgeronde dagen'}` : 'definitief, gelogd'}</div></div>
      <button class="info" data-act="week-recap" data-v="${dayKey(monday)}" aria-label="Details">i</button>
    </div>
    ${SC.weekPartsDef().map((p) => `<div class="spart"><span>${p.label}</span><span class="mbar kcal"><i style="width:${((w.parts[p.id] ?? 0) / p.max) * 100}%"></i></span><span>${Math.round(((w.parts[p.id] ?? 0) / p.max) * 100)}%</span></div>`).join('')}<p class="muted small" style="margin:6px 0 0">Per onderdeel: hoeveel % van je dagdoel je haalde (100% = gehaald). Tik op dit blok om per onderdeel te zien waarop de score is gebaseerd.</p>
    ${hist ? `<div class="muted small" style="margin-top:12px">Afgeronde weken</div>${hist}` : ''}
  </div>`;
}

async function openWeekRecap(mondayKey) {
  await SC.syncWeekScores();
  const mon = new Date(mondayKey + 'T00:00:00').getTime();
  const w = scoreFor(mon);
  const prevMon = new Date(mon); prevMon.setDate(prevMon.getDate() - 7);
  const prev = S.state.week.get('week-' + dayKey(prevMon.getTime()));
  const st = SC.streak();
  const g = M.goals().day;
  sheet = { kind: 'week-recap' };
  if (!w || w.score == null) { toast('Nog geen score voor deze week'); return; }
  const delta = prev?.final ? w.score - prev.score : null;
  const weakest = SC.weekPartsDef().map((p) => ({ ...p, miss: p.max - (w.parts[p.id] ?? 0) })).sort((a, b) => b.miss - a.miss)[0];
  const tips = {
    log: 'Log elke dag minstens iets, ook op drukke dagen. Eén tik telt al.',
    kcal: `Probeer dichter bij je caloriedoel (${fmtNum(g.kcal)}) te blijven. Kijk 's middags even bij Macro's hoeveel je nog over hebt.`,
    p: `Je mist vooral eiwit. Een extra portie kwark, ei, kip of een shake helpt richting ${fmtNum(g.p)} g.`,
    water: `Drink meer water: zet een fles op je bureau en tik elk glas aan (doel ${SC.waterGoal()} glazen).`,
    steps: `Neem dagelijks je stappen over en loop een extra blokje om na het eten (doel ${fmtNum(SC.stepGoal())} stappen).`,
    times: 'Eet je hoofdmaaltijden rond vaste tijden; zet desnoods een herinnering in je agenda.',
    train: `Plan je ${SC.trainGoal()} trainingen nu al in je agenda, zoals een afspraak. Een korte training van 20 minuten telt ook.`,
    check: 'Vul elke dag je dagcheck (slaap en stress) in. Kost 2 tikken en helpt bij Inzicht.',
  };
  let weight = '';
  if (V.isUnlocked()) {
    const ws = (await V.list()).filter((e) => e.type === 'weight' && e.ts >= mon && e.ts < mon + 7 * DAY);
    if (ws.length >= 2) weight = `<div class="kv"><span>Gewicht deze week</span><b>${ws[ws.length - 1].kg - ws[0].kg <= 0 ? '−' : '+'}${fmtKg(Math.abs(ws[ws.length - 1].kg - ws[0].kg))} kg</b></div>`;
    else if (ws.length === 1) weight = `<div class="kv"><span>Gewicht</span><b>${fmtKg(ws[0].kg)} kg</b></div>`;
  }
  if (!w.live) await S.setSettings({ seenWeek: 'week-' + mondayKey });
  const short = (ts) => new Date(ts).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' });
  openSheet(`
    <h2>${w.live ? 'Tussenstand' : 'Weekafsluiting'} · week ${isoWeek(mon)}</h2>
    <p class="muted small" style="margin:0 2px 12px">${short(mon)} – ${short(mon + 6 * DAY)}${w.live ? ' · telt tot en met gisteren' : ''}</p>
    <div class="card scorecard tapcard" data-act="week-breakdown" data-v="${dayKey(mon)}">
      <div class="scorehead">
        <div class="big">${w.score}<small>/100</small></div>
        <div><div class="lbl">${SC.scoreLabel(w.score)}</div>${userName() ? `<div class="small">${esc(w.score >= 75 ? 'Sterke week' : w.score >= 60 ? 'Goed bezig' : w.live ? 'Er zit nog meer in' : 'Volgende week beter')}, ${esc(userName())}.</div>` : ''}${delta != null ? `<div class="small ${delta >= 0 ? 'ok' : 'warn'}">${delta >= 0 ? '▲' : '▼'} ${Math.abs(delta)} t.o.v. vorige week</div>` : ''}</div>
      </div>
      ${SC.weekPartsDef().map((p) => `<div class="spart"><span>${p.label}</span><span class="mbar kcal"><i style="width:${((w.parts[p.id] ?? 0) / p.max) * 100}%"></i></span><span>${Math.round(((w.parts[p.id] ?? 0) / p.max) * 100)}%</span></div>`).join('')}<p class="muted small" style="margin:6px 0 0">Per onderdeel: hoeveel % van je dagdoel je haalde (100% = gehaald). Tik op dit blok om per onderdeel te zien waarop de score is gebaseerd.</p>
    </div>
    <h2>Je week in cijfers</h2>
    <div class="card">
      <div class="kv"><span>Dagen gelogd</span><b>${w.loggedDays} / ${w.days}</b></div>
      <div class="kv"><span>Calorieën op doel (±10%)</span><b>${w.kcalOnTarget} ${w.kcalOnTarget === 1 ? 'dag' : 'dagen'}</b></div>
      <div class="kv"><span>Eiwitdoel gehaald</span><b>${w.pOnTarget} ${w.pOnTarget === 1 ? 'dag' : 'dagen'}</b></div>
      <div class="kv"><span>Gemiddeld per gelogde dag</span><b>${fmtNum(w.avgKcal)} kcal · ${fmtNum(w.avgP)} g eiwit</b></div>
      <div class="kv"><span>Trainingen</span><b>${w.trainings ?? 0} / ${SC.trainGoal()} · ${w.trainMin ?? 0} min</b></div>
      <div class="kv"><span>Bewust bewogen (incl. wandelen)</span><b>${w.moveMin ?? 0} min</b></div>
      <div class="kv"><span>Water gemiddeld</span><b>${fmtNum(w.avgWater, 1)} glazen</b></div>
      ${w.habits ? `
      <div class="kv"><span>Stappen gemiddeld</span><b>${w.habits.avgSteps != null ? fmtNum(w.habits.avgSteps) + ` · doel ${w.habits.stepDays}×` : '–'}</b></div>
      <div class="kv"><span>Groente-doel gehaald</span><b>${w.habits.vegDays} ${w.habits.vegDays === 1 ? 'dag' : 'dagen'}</b></div>
      <div class="kv"><span>Fruit-doel gehaald</span><b>${w.habits.fruitDays} ${w.habits.fruitDays === 1 ? 'dag' : 'dagen'}</b></div>
      <div class="kv"><span>Alcoholvrije dagen</span><b>${w.habits.alcoholFree} / ${w.habits.loggedDays}</b></div>
      <div class="kv"><span>Cafeïne na ${SC.CAF_HOUR}:00</span><b>${w.habits.lateCafDays} ${w.habits.lateCafDays === 1 ? 'dag' : 'dagen'}</b></div>` : ''}
      <div class="kv"><span>Huidige streak</span><b>${st.n} ${st.n === 1 ? 'dag' : 'dagen'}</b></div>
      ${weight}
    </div>
    ${weakest.miss > 1 ? `<h2>Grootste winst volgende week</h2><div class="photocard moti" style="--img:${imgUrl('motivatie-1')}"><b>${esc(weakest.label)}</b><span>${esc(tips[weakest.id])}</span></div>` : ''}
    ${scoreExplainHTML(true)}
    <div class="btnrow"><button class="btn mint" data-act="sheet-close">Sluiten</button></div>`);
}

// ---------- Snel calorieën ----------
function openQuick(keep) {
  const meal = keep.meal || M.mealFor(keep.ts);
  sheet = { kind: 'quick', keep, meal };
  const f = (k, l) => `<label class="nf"><span>${l}</span><input inputmode="decimal" data-q="${k}" placeholder="–"></label>`;
  openSheet(`
    <h2>Snel calorieën</h2>
    <p class="muted small" style="margin:0 2px">Voor als je geen product wilt opzoeken, bijvoorbeeld uit eten. Om ${fmtTime(keep.ts)}.</p>
    <label class="lab" for="q-name">Omschrijving <span class="muted">(optioneel)</span></label>
    <input class="field" id="q-name" placeholder="Bijv. lunch bij de zaak">
    <label class="lab">Voedingswaarde</label>
    <div class="nfgrid">${f('kcal', 'kcal *')}${f('p', 'Eiwit g')}${f('c', 'Koolh. g')}${f('f', 'Vet g')}${f('fib', 'Vezels g')}</div>
    <label class="lab">Maaltijd</label>
    <div class="chips">${MEALS.map((m) => `<button class="chip ${meal === m.id ? 'on' : ''}" data-act="q-meal" data-v="${m.id}">${m.e} ${m.label}</button>`).join('')}</div>
    <div class="btnrow"><button class="btn ghost" data-act="q-back">Terug</button><button class="btn mint" data-act="q-save">Toevoegen</button></div>`);
  setTimeout(() => $('[data-q="kcal"]')?.focus(), 60);
}

function openGoals(prefillDay) {
  const g0 = M.goals();
  const g = prefillDay ? { ...g0, day: { ...g0.day, ...prefillDay } } : g0;
  sheet = { kind: 'goals' };
  const row = (m) => `<div class="grow"><span><i class="dot ${m.id}"></i>${m.label}</span>
    <label><input inputmode="decimal" data-gd="${m.id}" value="${fmtIn(g.day[m.id])}"><small>${m.unit}/dag</small></label>
    <label><input inputmode="decimal" data-gw="${m.id}" value="${g.weekCustom[m.id] != null ? fmtIn(g.weekCustom[m.id]) : ''}" placeholder="${fmtNum(g.day[m.id] * 7)}"><small>${m.unit}/week</small></label></div>`;
  openSheet(`
    <h2>Doelen</h2>
    <p class="muted small" style="margin:0 2px 10px">Vul je dagdoelen in. Het weekdoel is standaard 7× het dagdoel; vul het alleen in als je per week anders wilt plannen (bijv. meer ruimte in het weekend).</p>
    <div class="goals">${MACROS.map(row).join('')}</div>
    <div id="goal-split" class="macroprev" style="margin-top:12px"></div>
    <h2>Groente &amp; fruit</h2>
    <div class="grow"><span>/</span>
      <label><input inputmode="numeric" id="g-veg" value="${SC.vegGoal()}"><small>g groente</small></label>
      <label><input inputmode="numeric" id="g-fruit" value="${SC.fruitGoal()}"><small>g fruit</small></label></div>
    <p class="muted small" style="margin:6px 4px 0">Schijf van Vijf: 250 g groente en 2 stuks fruit (± 200 g) per dag. Stappen, water en trainingen stel je in onder Meer.</p>
    <div class="btnrow"><button class="btn ghost" data-act="sheet-close">Annuleren</button><button class="btn mint" data-act="goals-save">Bewaren</button></div>`);
  updateGoalSplit();
}
function updateGoalSplit() {
  const v = (k) => parseNum($(`[data-gd="${k}"]`)?.value) || 0;
  const kp = v('p') * 4, kc = v('c') * 4, kf = v('f') * 9, sum = kp + kc + kf;
  const box = $('#goal-split');
  if (!box) return;
  box.innerHTML = sum
    ? `<span>Verdeling:</span><span><i class="dot p"></i>E ${Math.round((kp / sum) * 100)}%</span><span><i class="dot c"></i>K ${Math.round((kc / sum) * 100)}%</span><span><i class="dot f"></i>V ${Math.round((kf / sum) * 100)}%</span><span class="muted">= ${fmtNum(sum)} kcal uit macro's${Math.abs(sum - v('kcal')) > 150 ? ' (wijkt af van je caloriedoel)' : ''}</span>`
    : '';
}

// ---------- Inzicht ----------
function insightHTML() {
  const foods = S.state.food;
  const logs = S.list('log'), syms = S.list('sym');
  const r = analyzeAuto({ logs, syms, foods, type: ins.type });
  const rows = r[ins.by] || [];
  insRows = rows;
  const label = (k) =>
    ins.by === 'cat' ? (CAT[k]?.label || k)
      : ins.by === 'tag' ? (TAG[k]?.label || k)
      : (foods.get(k)?.name || logs.find((l) => l.foodId === k)?.name || '?');
  const symName = ins.type === 'all' ? 'klachten' : symOf(ins.type).label.toLowerCase();
  const pct = (x) => Math.round(x * 100) + '%';
  const symCount = (n) => `${n} ${n === 1 ? (ins.type === 'all' ? 'klacht' : symName) : symName}`;

  let findings = '';
  if (rows.length) {
    findings = rows.map((x, i) => `
        <div class="finding">
          <div class="hd"><span class="nm">${esc(label(x.key))}</span><span class="badge ${x.ev}">${x.ev} verband</span>
            <button class="info" data-act="ins-info" data-i="${i}" aria-label="Waarop is dit gebaseerd?">i</button></div>
          <div class="bars">
            <span>vóór ${esc(symName)}</span><span class="bar"><i style="width:${pct(x.rs)}"></i></span><span>${pct(x.rs)}</span>
            <span>klachtvrij</span><span class="bar c"><i style="width:${pct(x.rc)}"></i></span><span>${pct(x.rc)}</span>
          </div>
          <div class="muted small" style="margin-top:6px">${x.a} van de ${x.b} keer gegeten in de ${x.win} uur ervóór · ${x.lift.toFixed(1)}× zo vaak als op klachtvrije momenten</div>
        </div>`).join('');
  }
  const top = rows[0] && rows[0].ev !== 'zwak' ? rows[0] : null;
  const facts = `${r.days} ${r.days === 1 ? 'dag' : 'dagen'} met eten gelogd · ${symCount(r.nSym)}`;
  const empty = `<div class="photocard empty-photo" style="--img:${imgUrl('leeg-inzicht')}">${!r.nSym
    ? `<b>Nog geen ${esc(symName)}</b><span>Log een klacht zodra je hem voelt; de app zoekt dan zelf naar verbanden met wat je daarvoor at.</span>`
    : `<b>Nog geen verbanden</b><span>Log gewoon door. Zodra er iets opvalt, staat het hier.</span>`}<small>${facts}</small></div>`;

  const ctxCard = lifestyleCardHTML(syms, symName);

  return `
    <h2 style="margin-top:6px">Klacht</h2>
    <div class="chips scroll">${[{ id: 'all', label: 'Alle', e: '' }, ...allSyms()].map((s) => `<button class="chip ${ins.type === s.id ? 'on' : ''}" data-act="ins" data-f="type" data-v="${s.id}">${s.e} ${esc(s.label)}</button>`).join('')}</div>
    <h2>Bekijk per</h2>
    <div class="chips">
      <button class="chip ${ins.by === 'cat' ? 'on' : ''}" data-act="ins" data-f="by" data-v="cat">Categorie</button>
      <button class="chip ${ins.by === 'tag' ? 'on' : ''}" data-act="ins" data-f="by" data-v="tag">Kenmerk (gluten, lactose…)</button>
      <button class="chip ${ins.by === 'food' ? 'on' : ''}" data-act="ins" data-f="by" data-v="food">Product</button>
    </div>
    ${ins.by === 'tag' ? `<p class="muted small" style="margin:8px 2px 0">Kenmerken komen van gescande producten en wat je zelf bij een product aanvinkt (Meer → Producten).</p>` : ''}

    <h2>Gevonden verbanden</h2>
    ${findings ? `<div class="card">${findings}</div>` : empty}
    ${rows.length ? `<p class="muted small" style="margin:8px 4px 0">${facts}. Tik op <b>i</b> om te zien waarop een verband is gebaseerd.${r.days < 14 ? ' Met nog weinig dagen zijn verbanden vaak toeval; ze worden betrouwbaarder naarmate je langer logt.' : ''}</p>` : ''}

    ${top ? `<h2>Idee: weglaat-test</h2><div class="card small">
      Laat <b>${esc(label(top.key))}</b> twee weken weg en log gewoon door. Worden de ${esc(symName)} minder? Voer het daarna weer in en kijk of ze terugkomen.
      Test één ding tegelijk, en eet wel gevarieerd door.</div>` : ''}

    ${ctxCard}

    ${suppInsightHTML()}

    <h2>Goed om te weten</h2>
    <div class="note">Dit zijn <b>samenhangen (correlatie), geen diagnose</b>. Iets dat vaak vóór een klacht gegeten wordt, hoeft niet de oorzaak te zijn.
      Heb je aanhoudende of heftige maag- of darmklachten, of twijfel je? Neem contact op met je <b>huisarts of een diëtist</b>.</div>`;
}

// Leefstijl tegenover klachten en dagscore: per afgeronde dag vergelijken (slaap, stress, training, water).
function lifestyleCardHTML(syms, symName) {
  const today = startOfDay(Date.now());
  const first = firstLogDay();
  const symDays = new Set(syms.filter((s) => ins.type === 'all' || s.type === ins.type).map((s) => dayKey(s.ts)));
  const trainDays = new Set(S.list('act').filter((a) => (ACT[a.type] || ACT.anders).train).map((a) => dayKey(a.ts)));
  const days = [];
  for (let d = first; d < today; d = M.nextDay(d)) {
    const ctx = S.state.ctx.get('ctx-' + dayKey(d)) || {};
    const ds = SC.dayScoreValue(d);
    if (!ds.logged && !ctx.sleep && !symDays.has(dayKey(d))) continue;
    days.push({ k: dayKey(d), sleep: ctx.sleep, stress: ctx.stress, water: (ctx.water || 0) >= SC.waterGoal(), trained: trainDays.has(dayKey(d)), sym: symDays.has(dayKey(d)), score: ds.score });
  }
  const factors = [
    ['Slaap', 'slecht geslapen (1–2)', (d) => d.sleep && d.sleep <= 2, 'goed geslapen (4–5)', (d) => d.sleep >= 4],
    ['Stress', 'veel stress (4–5)', (d) => d.stress >= 4, 'weinig stress (1–2)', (d) => d.stress && d.stress <= 2],
    ['Training', 'dagen met training', (d) => d.trained, 'dagen zonder', (d) => !d.trained],
    ['Water', 'waterdoel gehaald', (d) => d.water, 'niet gehaald', (d) => !d.water],
  ];
  const pct = (a) => Math.round((a.filter((d) => d.sym).length / a.length) * 100);
  const avg = (a) => Math.round(a.reduce((s, d) => s + d.score, 0) / a.length);
  const rows = factors.map(([name, la, fa, lb, fb]) => {
    const A = days.filter(fa), B = days.filter(fb);
    if (A.length < 3 || B.length < 3) return `<div class="lsrow"><b>${name}</b><span class="muted small">Nog te weinig dagen om te vergelijken: ${A.length} ${A.length === 1 ? 'dag' : 'dagen'} ${la.replace(/^dagen /, '')} en ${B.length} ${B.length === 1 ? 'dag' : 'dagen'} ${lb.replace(/^dagen /, '')}. Van allebei zijn er minstens 3 nodig.</span></div>`;
    const pa = pct(A), pb = pct(B), sa = avg(A), sb = avg(B);
    const strong = Math.abs(pa - pb) >= 20;
    return `<div class="lsrow"><b>${name}</b>
      <div class="lscmp"><span>${la}<small>${A.length} dagen</small></span><span>${lb}<small>${B.length} dagen</small></span></div>
      <div class="lscmp vals"><span class="${pa > pb + 10 ? 'warn' : ''}">${pa}% ${esc(symName)}</span><span class="${pb > pa + 10 ? 'warn' : ''}">${pb}% ${esc(symName)}</span></div>
      <div class="lscmp vals"><span>dagscore ${sa}</span><span>dagscore ${sb}</span></div>
      ${strong ? `<p class="small" style="margin:4px 0 0">Op dagen met ${pa > pb ? la : lb} had je duidelijk vaker ${esc(symName)}.</p>` : ''}</div>`;
  }).join('');
  return `<h2>Leefstijl &amp; ${esc(symName)}</h2>
    <div class="card">${rows}
      <p class="muted small" style="margin:8px 0 0">Per dag vergeleken: hoe vaak had je ${esc(symName)}, en wat was je dagscore? Slaap en stress vul je in bij de dagcheck. Ook dit is samenhang, geen bewijs van oorzaak.</p></div>`;
}

function openInsInfo(i) {
  const x = insRows[i];
  if (!x) return;
  const foods = S.state.food;
  const logs = S.list('log'), syms = S.list('sym');
  const name = ins.by === 'cat' ? CAT[x.key]?.label || x.key
    : ins.by === 'tag' ? TAG[x.key]?.label || x.key
    : foods.get(x.key)?.name || logs.find((l) => l.foodId === x.key)?.name || '?';
  const what = ins.by === 'cat' ? 'iets uit deze categorie' : ins.by === 'tag' ? 'iets met dit kenmerk' : 'dit product';
  const symName = ins.type === 'all' ? 'klachten' : symOf(ins.type).label.toLowerCase();
  const detail = explain({ logs, syms, foods, type: ins.type, by: ins.by, key: x.key, windowH: x.win });
  const pct = (v) => Math.round(v * 100) + '%';
  const toeval = x.p < 0.01 ? 'kleiner dan 1%' : pct(x.p);
  const hrs = (h) => (h < 1 ? Math.round(h * 60) + ' min' : fmtNum(h, 1) + ' uur');
  const when = (ts) => new Date(ts).toLocaleDateString('nl-NL', { weekday: 'short', day: 'numeric', month: 'short' }) + ' ' + fmtTime(ts);
  const evText = {
    sterk: 'Komt vaak voor én is waarschijnlijk geen toeval. Wel nog steeds geen bewijs dat het de oorzaak is.',
    matig: x.p < 0.05
      ? 'Duidelijk verschil, maar gebaseerd op nog maar een paar klachten. Blijf loggen om het te bevestigen of te ontkrachten.'
      : 'Er is iets te zien, maar het kan ook toeval zijn. Blijf loggen om het te bevestigen of te ontkrachten.',
    zwak: 'Gebaseerd op weinig gevallen of een klein verschil. Grote kans op toeval.',
  }[x.ev];
  sheet = { kind: 'ins-info' };
  openSheet(`
    <h2>Waarop is dit gebaseerd?</h2>
    <div class="card">
      <h3>${esc(name)} <span class="badge ${x.ev}">${x.ev} verband</span></h3>
      <p class="small" style="margin:8px 0 0">In <b>${x.a} van de ${x.b}</b> keer dat je ${esc(symName)} logde (${pct(x.rs)}), had je ${what} gegeten in de <b>${x.win} uur</b> ervoor.</p>
      <p class="small" style="margin:8px 0 0">Op vergelijkbare momenten <b>zonder klacht</b> (zelfde tijd van de dag, op je andere gelogde dagen) was dat <b>${x.c} van de ${x.d}</b> keer (${pct(x.rc)}).</p>
      <p class="small" style="margin:8px 0 0">Dat is <b>${x.lift.toFixed(1)}× zo vaak</b> vóór een klacht. Kans dat dit puur toeval is: <b>${toeval}</b>.</p>
      <p class="muted small" style="margin:8px 0 0">${evText}</p>
    </div>
    <h2>Je ${esc(symName)} op een rij</h2>
    <div class="list">${detail.map((d) => {
      const sy = symOf(d.sym.type);
      return `<div class="exp ${d.hits.length ? 'hit' : ''}">
        <div class="exphd"><span>${sy.e} ${esc(sy.label)} <span class="muted small">· ernst ${d.sym.sev}</span></span><span class="muted small">${esc(when(d.sym.ts))}</span></div>
        <div class="small">${d.hits.length
          ? d.hits.map((h) => { const f = foods.get(h.log.foodId); return `${esc(f?.name || h.log.name)}${h.log.amount != null ? ` (${fmtNum(h.log.amount)} ${esc(h.log.unit || 'g')})` : ''} om ${fmtTime(h.log.ts)}, ${hrs(h.hours)} ervoor`; }).join('<br>')
          : `<span class="muted">– niet gegeten in de ${x.win} uur ervoor</span>`}</div>
        ${symNoteText(d.sym) ? `<div class="muted small" style="margin-top:3px">${esc(symNoteText(d.sym))}</div>` : ''}
      </div>`;
    }).join('')}</div>
    <h2>Hoe werkt dit?</h2>
    <div class="card small">
      De app kijkt bij elke klacht wat je in de 3, 6, 12 en 24 uur ervoor at, en vergelijkt dat met dezelfde tijdstippen op momenten dat je géén klacht had. Zo tellen vaste gewoontes (zoals elke ochtend koffie) niet als verband. Per item wordt het tijdvenster met het duidelijkste verschil getoond; daar wordt voor gecorrigeerd zodat er niet te snel een 'sterk' verband uitkomt.
    </div>
    <div class="note" style="margin-top:12px">Een verband is geen bewijs dat het de oorzaak is. Bij aanhoudende of heftige klachten: overleg met je huisarts of een diëtist.</div>
    <div class="btnrow"><button class="btn mint" data-act="sheet-close">Sluiten</button></div>`);
}

// ---------- Prestaties (bovenaan Resultaten) ----------
const scoreClass = (s) => (s >= 75 ? 'hi' : s >= 50 ? 'mid' : 'lo');
const shortDate = (ts) => new Date(ts).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' });

function perfHTML() {
  const now = Date.now();
  const today = startOfDay(now);
  if (!S.list('log').length) {
    return `<h2>Prestaties</h2><div class="card small muted">Zodra je begint met loggen, zie je hier elke dag je dagscore en elke week je weekscore, en hoe je de afgelopen dagen en weken presteerde.</div><h2>Foto's &amp; gewicht</h2>`;
  }
  const first = firstLogDay();
  const td = SC.dayScoreValue(today);
  const yTs = new Date(today); yTs.setDate(yTs.getDate() - 1);
  const yd = yTs.getTime() >= first ? SC.dayScoreValue(yTs.getTime()) : null;
  const mon = M.weekStart(now);
  const live = SC.weekScore(mon, today, first);
  const days = SC.recentDayScores(14, first, now);
  const done = days.filter((d) => !d.today);
  const avg = done.length ? Math.round(done.reduce((s, d) => s + d.score, 0) / done.length) : null;
  const finals = SC.weekRecords().filter((r) => r.final);
  const lastF = finals[finals.length - 1], prevF = finals[finals.length - 2];
  const weeks = [...finals.slice(-9).map((r) => ({ mon: new Date(r.monday + 'T00:00:00').getTime(), score: r.score, live: false })), ...(live ? [{ mon, score: live.score, live: true }] : [])];
  const bestDay = done.reduce((b, d) => (!b || d.score > b.score ? d : b), null);
  const bestWeek = finals.reduce((b, r) => (!b || r.score > b.score ? r : b), null);
  const last4 = finals.slice(-4);
  const avg4 = last4.length ? Math.round(last4.reduce((s, r) => s + r.score, 0) / last4.length) : null;
  const st = SC.streak();
  const trend = lastF && prevF ? lastF.score - prevF.score : null;

  return `
    <h2>Prestaties</h2>
    <div class="perfrow">
      ${(() => { const pc = SC.paceScore(now); return pc
        ? `<button class="perf" data-act="day-score" data-v="${today}"><span>Vandaag</span><b class="${scoreClass(pc.score)}">${pc.score}</b><small>op schema</small></button>`
        : `<button class="perf" data-act="day-score" data-v="${today}"><span>Vandaag</span><b class="${scoreClass(td.score)}">${td.score}</b><small>loopt nog</small></button>`; })()}
      <button class="perf" ${yd ? `data-act="day-score" data-v="${yTs.getTime()}"` : ''}><span>Gisteren</span><b class="${yd ? scoreClass(yd.score) : ''}">${yd ? yd.score : '–'}</b><small>${yd ? SC.scoreLabel(yd.score).toLowerCase() : 'geen data'}</small></button>
      <button class="perf" data-act="week-recap" data-v="${dayKey(mon)}"><span>Deze week</span><b class="${live ? scoreClass(live.score) : ''}">${live ? live.score : '–'}</b><small>${live ? 'tussenstand' : 'vanaf morgen'}</small></button>
    </div>

    <div class="card">
      <div class="mhead"><b class="os">Dagscores · 14 dagen</b><span class="muted small">${avg != null ? `gemiddeld <b style="color:var(--ink)">${avg}</b>` : ''}</span></div>
      <div class="pchart">
        ${avg != null ? `<i class="pavg" style="bottom:${avg}%"></i>` : ''}
        ${days.map((d) => `<button class="pcol ${d.today ? 'today' : ''}" data-act="day-score" data-v="${d.day}"><span class="pv">${d.score}</span><span class="pb ${scoreClass(d.score)}" style="height:${Math.max(3, d.score)}%"></span><span class="pd">${new Date(d.day).getDate()}</span></button>`).join('')}
      </div>
      <p class="muted small" style="margin:6px 0 0">Tik op een dag voor de opbouw. Vandaag telt nog niet mee in het gemiddelde.</p>
    </div>

    <div class="card" style="margin-top:12px">
      <div class="mhead"><b class="os">Weekscores</b><span class="muted small">${trend != null ? `<span class="${trend >= 0 ? 'ok' : 'warn'}">${trend >= 0 ? '▲' : '▼'} ${Math.abs(trend)}</span> t.o.v. week ervoor` : ''}</span></div>
      ${weeks.length ? `<div class="pchart weeks">
        ${weeks.map((w) => `<button class="pcol ${w.live ? 'today' : ''}" data-act="week-recap" data-v="${dayKey(w.mon)}"><span class="pv">${w.score}</span><span class="pb ${scoreClass(w.score)}" style="height:${Math.max(3, w.score)}%"></span><span class="pd">w${isoWeek(w.mon)}</span></button>`).join('')}
      </div>` : '<p class="muted small">Je eerste weekscore verschijnt morgen.</p>'}
      <p class="muted small" style="margin:6px 0 0">Gestippeld = deze week (tussenstand). Tik op een week voor de weekafsluiting.</p>
    </div>

    <div class="card" style="margin-top:12px">
      <b class="os">Records</b>
      <div class="kv"><span>Beste dag (14 dagen)</span><b>${bestDay ? `${bestDay.score} · ${shortDate(bestDay.day)}` : '–'}</b></div>
      <div class="kv"><span>Beste week</span><b>${bestWeek ? `${bestWeek.score} · week ${isoWeek(new Date(bestWeek.monday + 'T00:00:00').getTime())}` : '–'}</b></div>
      <div class="kv"><span>Gemiddelde laatste 4 weken</span><b>${avg4 ?? '–'}</b></div>
      <div class="kv"><span>Streak nu / record</span><b>${st.n} / ${st.best} dagen</b></div>
    </div>

    ${milestonesHTML()}

    <h2>Foto's &amp; gewicht</h2>`;
}

function milestonesHTML() {
  const ms = SC.milestones();
  const got = ms.filter((m) => m.got).length;
  return `<h2>Mijlpalen <span class="muted small" style="text-transform:none;letter-spacing:0">${got} van ${ms.length}</span></h2>
    <div class="badges">${ms.map((m) => `<div class="badge-m ${m.got ? 'got' : ''}"><b>${m.got ? 'Behaald' : `${fmtNum(Math.min(m.value, m.goal))}/${m.goal}`}</b><span>${esc(m.label)}</span>${m.got ? '' : `<span class="bar"><i style="width:${m.progress * 100}%"></i></span>`}</div>`).join('')}</div>`;
}

// ---------- Waar komen de punten vandaan? ----------
function partRule(id) {
  const tol = SC.kcalTolerance();
  return {
    kcal: `Vol tussen 95% en 105% van je caloriedoel. Daaronder loopt het af tot 0 bij ${Math.round(tol.lo * 100)}% te weinig, daarboven tot 0 bij ${Math.round(tol.hi * 100)}% te veel (afgestemd op je doel: ${SC.goalLabel()}).`,
    p: 'Naar rato van je eiwitdoel: op of boven je doel telt vol.',
    log: 'Per hoofdmaaltijd (ontbijt, lunch, diner) een derde. Tussendoortjes tellen niet mee voor dit onderdeel.',
    water: `Naar rato van je waterdoel (${SC.waterGoal()} glazen).`,
    steps: `Naar rato van je stappendoel (${fmtNum(SC.stepGoal())}). Niet ingevuld telt als 0.`,
    check: 'Slaap en stress in de dagcheck: elk de helft.',
    times: 'Per hoofdmaaltijd: binnen 1 uur van je gebruikelijke tijd (laatste 14 dagen) telt vol, binnen 2 uur half.',
    train: `Aantal trainingen deze week tegenover je doel van ${SC.trainGoal()} per week.`,
  }[id] || '';
}

function partDayText(day, id) {
  const d = SC.dayParts(day);
  const ctx = S.state.ctx.get('ctx-' + dayKey(day)) || {};
  const logs = M.logsBetween(day, M.nextDay(day));
  const pct = (a, b) => (b ? Math.round((a / b) * 100) + '%' : '–');
  switch (id) {
    case 'kcal': return d.logged ? `${fmtNum(d.kcal)} van ${fmtNum(d.goalKcal)} kcal (${pct(d.kcal, d.goalKcal)})` : 'niets gelogd';
    case 'p': return d.logged ? `${fmtNum(d.p)} van ${fmtNum(d.goalP)} g eiwit` : 'niets gelogd';
    case 'log': {
      const mains = ['ontbijt', 'lunch', 'diner'];
      const got = mains.filter((m) => logs.some((l) => M.mealOf(l) === m));
      const miss = mains.filter((m) => !got.includes(m));
      return got.length ? `${got.join(', ')}${miss.length ? ` · ${miss.join(', ')} ontbreekt` : ''}` : 'geen hoofdmaaltijd gelogd';
    }
    case 'water': return `${d.water} van ${SC.waterGoal()} glazen`;
    case 'steps': return d.steps == null ? 'niet ingevuld' : `${fmtNum(d.steps)} van ${fmtNum(SC.stepGoal())} stappen`;
    case 'check': return `slaap ${ctx.sleep ? 'ingevuld' : 'niet ingevuld'} · stress ${ctx.stress ? 'ingevuld' : 'niet ingevuld'}`;
    case 'times': return d.fr.times ? `${fmtNum(d.fr.times * 3, 1)} van 3 maaltijden op je vaste tijd` : 'geen hoofdmaaltijden op vaste tijd';
    default: return '';
  }
}

// Opbouw van de hele weekscore: per onderdeel de regel, de waarden per dag en de bijdrage.
function openWeekBreakdown(mondayKey) {
  const mon = new Date(mondayKey + 'T00:00:00').getTime();
  const now = Date.now();
  const live = mon === M.weekStart(now);
  const rec = S.state.week.get('week-' + mondayKey);
  const days = M.weekDays(mon).filter((d) => d >= firstLogDay() && d < (live ? startOfDay(now) : Infinity));
  const back = sheet?.kind === 'week-recap' ? mondayKey : null;
  sheet = { kind: 'week-breakdown', back };
  const dayLabel = (d) => `${DOW[new Date(d).getDay()].slice(0, 2)} ${new Date(d).getDate()}`;
  let total = 0;
  const sections = SC.weekPartsDef().map((def) => {
    let rows = '', frac = 0;
    if (def.id === 'train') {
      const wa = SC.weekActs(mon);
      const tr = wa.acts.filter((a) => (ACT[a.type] || ACT.anders).train).sort((a, b) => a.ts - b.ts);
      frac = Math.min(1, wa.trainings / (SC.trainGoal() || 1));
      rows = tr.length
        ? tr.map((a) => `<div class="bdrow"><span>${dayLabel(a.ts)}</span><span>${esc(a.label || (ACT[a.type] || ACT.anders).label)} · ${a.minutes} min</span><b></b></div>`).join('')
        : '<div class="bdrow"><span></span><span class="muted">nog geen trainingen deze week</span><b></b></div>';
      rows += `<div class="bdrow"><span></span><span>${wa.trainings} van ${SC.trainGoal()} trainingen</span><b>${Math.round(frac * 100)}%</b></div>`;
    } else {
      const fr = days.map((d) => ({ d, f: SC.dayParts(d).fr[def.id] || 0 }));
      frac = fr.length ? fr.reduce((s, x) => s + x.f, 0) / fr.length : 0;
      rows = fr.map((x) => `<div class="bdrow"><span>${dayLabel(x.d)}</span><span>${esc(partDayText(x.d, def.id))}</span><b class="${x.f >= 1 ? 'ok' : x.f < 0.5 ? 'warn' : ''}">${Math.round(x.f * 100)}%</b></div>`).join('')
        || '<div class="bdrow"><span></span><span class="muted">nog geen afgeronde dagen</span><b></b></div>';
    }
    const pts = frac * def.max;
    total += pts;
    return `<div class="bd">
      <div class="bdh"><b>${esc(def.label)}</b><span><b class="${frac >= 1 ? 'ok' : frac < 0.5 ? 'warn' : ''}">${Math.round(frac * 100)}%</b> <span class="muted">· weegt ${fmtNum(def.max)}%</span></span></div>
      <p class="muted small" style="margin:2px 0 6px">${esc(partRule(def.id))}</p>
      ${rows}
      <div class="bdsum">${def.id === 'train' ? '' : 'Gemiddeld '}${Math.round(frac * 100)}% × ${fmtNum(def.max)}% = <b>${fmtNum(pts, 1)} punten</b></div>
    </div>`;
  }).join('');
  openSheet(`
    <h2>Opbouw ${live ? 'tussenstand' : 'weekscore'} · week ${isoWeek(mon)}</h2>
    <p class="muted small" style="margin:0 2px 10px">Per onderdeel: hoeveel % van je dagdoel je haalde, en hoe zwaar dat meetelt voor je doel (${esc(SC.goalLabel())}).${live ? ' Vandaag telt pas mee als de dag voorbij is.' : ''}</p>
    <div class="card">${sections}
      <div class="bdtotal"><span>Totaal</span><b>${Math.round(total)} / 100</b></div></div>
    ${rec?.final && Math.abs((rec.score ?? 0) - Math.round(total)) >= 1 ? `<p class="muted small" style="margin:8px 2px 0">Deze week is afgesloten met ${rec.score}. De opbouw hierboven is berekend met je huidige doelen en kan daarom iets afwijken.</p>` : ''}
    <div class="btnrow"><button class="btn ghost" data-act="${back ? 'week-recap' : 'sheet-close'}" data-v="${mondayKey}">${back ? 'Terug' : 'Sluiten'}</button></div>`);
}

function openDayBreakdown(day) {
  sheet = { kind: 'day-breakdown' };
  let total = 0;
  const rows = SC.dayPartsDef().map((def) => {
    const f = SC.dayParts(day).fr[def.id] || 0;
    const pts = f * def.max;
    total += pts;
    return `<div class="bd">
      <div class="bdh"><b>${esc(def.label)}</b><span><b class="${f >= 1 ? 'ok' : f < 0.5 ? 'warn' : ''}">${Math.round(f * 100)}%</b> <span class="muted">· weegt ${fmtNum(def.max)}%</span></span></div>
      <div class="bdrow"><span></span><span>${esc(partDayText(day, def.id))}</span><b></b></div>
      <p class="muted small" style="margin:2px 0 0">${esc(partRule(def.id))}</p>
      <div class="bdsum">${Math.round(f * 100)}% × ${fmtNum(def.max)}% = <b>${fmtNum(pts, 1)} punten</b></div></div>`;
  }).join('');
  openSheet(`
    <h2>Opbouw dagscore · ${esc(fmtDay(day))}</h2>
    <p class="muted small" style="margin:0 2px 10px">Per onderdeel: hoeveel % van je dagdoel je haalde, en hoe zwaar dat meetelt voor je doel (${esc(SC.goalLabel())}).</p>
    <div class="card">${rows}<div class="bdtotal"><span>Totaal</span><b>${Math.round(total)} / 100</b></div></div>
    <div class="btnrow"><button class="btn ghost" data-act="day-score" data-v="${day}">Terug</button></div>`);
}

function scoreExplainHTML(week) {
  const goal = SC.scoringGoal();
  const parts = week ? SC.weekPartsDef() : SC.dayPartsDef();
  const dir = { af: ' Omdat je wilt afvallen, kost te veel eten meer punten dan iets te weinig.', spier: ' Omdat je spieren wilt opbouwen, kost te weinig eten meer punten dan iets te veel.', structuur: ' Vaste eettijden: je hoofdmaaltijden binnen een uur van je gebruikelijke tijd.', houden: '' }[goal];
  return `<p class="muted small" style="margin:12px 4px 0">Elk onderdeel toont hoeveel % van je dagdoel je haalde. Je totaalscore is het gewogen gemiddelde daarvan, afgestemd op je doel (${esc(SC.goalLabel())}): ${parts.map((p) => `${p.label.toLowerCase()} weegt ${fmtNum(p.max)}%`).join(', ')}.
    Elk onderdeel telt naar hoe dicht je bij je doel komt; calorieën tellen vol tussen 95% en 105% van je doel en daarbuiten geleidelijk minder.${dir}
    Volledig gelogd = ontbijt, lunch en diner. ${week ? 'Training telt per week, naar je trainingsdoel. Afgeronde weken blijven bewaard zoals ze toen telden.' : 'Training telt mee in je weekscore.'}</p>`;
}

function openDayScore(day) {
  const d = SC.dayScoreValue(day);
  const g = M.goals().day;
  sheet = { kind: 'day-score' };
  openSheet(`
    <h2>Dagscore · ${esc(fmtDay(day))}</h2>
    <div class="card scorecard tapcard" data-act="day-breakdown" data-v="${day}">
      <div class="scorehead">
        <div class="big">${d.score}<small>/100</small></div>
        <div><div class="lbl">${SC.scoreLabel(d.score)}</div><div class="muted small">${isToday(day) ? 'tot nu toe, de dag loopt nog' : 'afgeronde dag'}</div>
          ${isToday(day) && SC.paceScore() ? `<div class="small" style="margin-top:4px">Op schema voor dit tijdstip: <b class="${scoreClass(SC.paceScore().score)}">${SC.paceScore().score}</b></div>` : ''}</div>
      </div>
      ${SC.dayPartsDef().map((p) => `<div class="spart"><span>${p.label}</span><span class="mbar kcal"><i style="width:${(d.parts[p.id] / p.max) * 100}%"></i></span><span>${Math.round((d.parts[p.id] / p.max) * 100)}%</span></div>`).join('')}<p class="muted small" style="margin:6px 0 0">Per onderdeel: hoeveel % van je dagdoel je haalde (100% = gehaald). Tik op dit blok om per onderdeel te zien waarop de score is gebaseerd.</p>
    </div>
    <div class="card" style="margin-top:12px">
      <div class="kv"><span>Calorieën</span><b>${fmtNum(d.kcal)} / ${fmtNum(g.kcal)} kcal</b></div>
      <div class="kv"><span>Eiwit</span><b>${fmtNum(d.p)} / ${fmtNum(g.p)} g</b></div>
      <div class="kv"><span>Water</span><b>${d.water} / ${SC.waterGoal()} glazen</b></div>
    </div>
    ${scoreExplainHTML(false)}
    <div class="btnrow"><button class="btn ghost" data-act="day-open" data-v="${day}">Bekijk dagboek</button><button class="btn mint" data-act="sheet-close">Sluiten</button></div>`);
}

// ---------- Foto's ----------
function photoSched() {
  const s = S.settings();
  return { dow: s.photoDow ?? 0, time: s.photoTime || '09:00' };
}
function lastMoment(now = Date.now()) {
  const { dow, time } = photoSched();
  const [h, m] = time.split(':').map(Number);
  const d = new Date(now);
  d.setHours(h, m, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() - dow + 7) % 7));
  if (d.getTime() > now) d.setDate(d.getDate() - 7);
  return d.getTime();
}
function nextMoment() {
  const d = new Date(lastMoment());
  d.setDate(d.getDate() + 7);
  return d.getTime();
}
const photoDue = () => vaultExists && (S.settings().lastPhotoTs || 0) < lastMoment() - DAY;
const fmtDate = (ts) => new Date(ts).toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', year: 'numeric' });
const fmtKg = (kg) => kg.toLocaleString('nl-NL', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

async function renderPhotos() {
  const main = $('#main');
  const perf = perfHTML();
  if (!vaultExists) {
    main.innerHTML = perf + `
      <div class="card placeholder lockcard" style="--img:${imgUrl('kluis')}">
        <div class="big">${icon('camera')}</div>
        <h3>Je foto's blijven van jou</h3>
        <p class="muted small">Foto's en gewicht worden versleuteld met een <b>wachtwoordzin</b> die alleen jij kent. Ze gaan nooit naar internet of een AI-dienst, en omdat je ze in de app maakt, komen ze ook niet in je fotobibliotheek.</p>
        <button class="btn mint block" data-act="ph-setup">Wachtwoordzin instellen</button>
      </div>
      ${pendingVault ? `<div class="note" style="margin-top:12px">Er wachten ${pendingVault.length} foto's/metingen uit je back-up. Stel een wachtwoordzin in om ze terug te zetten.</div>` : ''}`;
    return;
  }
  if (!V.isUnlocked()) {
    main.innerHTML = perf + `
      <div class="card placeholder lockcard" style="--img:${imgUrl('kluis')}">
        <div class="big">${icon('lock')}</div>
        <h3>Fotokluis vergrendeld</h3>
        <p class="muted small">Vul je wachtwoordzin in om je foto's te bekijken of nieuwe te maken.</p>
        <input class="field" id="vault-pass" type="password" autocomplete="current-password" placeholder="Wachtwoordzin" style="margin:6px 0 10px">
        <p id="vault-err" class="small" style="color:var(--danger);min-height:1.2em;margin:0 0 6px"></p>
        <button class="btn mint block" data-act="ph-unlock">Ontgrendelen</button>
        <button class="btn ghost block" style="margin-top:10px;min-height:40px" data-act="ph-forgot">Wachtwoordzin vergeten?</button>
      </div>
      ${photoDue() ? `<div class="note" style="margin-top:12px">Het is tijd voor je weekfoto.</div>` : ''}`;
    return;
  }
  if (pendingVault) {
    const n = await V.importPlain(pendingVault);
    pendingVault = null;
    toast(`${n} foto's/metingen teruggezet`);
  }
  const all = await V.list();
  if (view.tab !== 'fotos' || !V.isUnlocked()) return;
  const photos = all.filter((e) => e.type === 'photo');
  const weights = all.filter((e) => e.type === 'weight');
  const { dow, time } = photoSched();
  const due = photoDue();

  let wcard;
  if (weights.length) {
    const last = weights[weights.length - 1], first = weights[0];
    const diff = last.kg - first.kg;
    wcard = `<div class="card">
      <div class="kv" style="align-items:baseline"><span>Gewicht <span class="muted small">· ${esc(fmtDate(last.ts))}</span></span><b style="font:700 1.5rem Oswald">${fmtKg(last.kg)} kg</b></div>
      ${weights.length > 1 ? `<div class="muted small">${diff <= 0 ? '−' : '+'}${fmtKg(Math.abs(diff))} kg sinds ${esc(fmtDate(first.ts))}</div>${sparkline(weights)}` : ''}
      <div class="btnrow" style="margin-top:10px"><button class="btn ghost" data-act="ph-weights">Alle metingen</button><button class="btn ghost" data-act="ph-weight">+ Gewicht</button></div>
    </div>`;
  } else {
    wcard = `<div class="card small">Weeg je ook? Gewicht is optioneel, maar samen met de foto's zie je trends beter. <button class="btn ghost block" style="margin-top:10px" data-act="ph-weight">+ Gewicht toevoegen</button></div>`;
  }

  const shown = photos.filter((p) => ph.pose === 'all' || p.pose === ph.pose).reverse();
  const groups = [];
  for (const p of shown) {
    const k = dayKey(p.ts);
    if (!groups.length || groups[groups.length - 1].k !== k) groups.push({ k, ts: p.ts, items: [] });
    groups[groups.length - 1].items.push(p);
  }

  main.innerHTML = perf + `
    ${adaptCardHTML(weights)}
    <div class="card photo-hero ${due ? 'due' : ''}">
      <h3>${due ? 'Tijd voor je weekfoto' : 'Deze week gedaan'}</h3>
      <p class="small" style="margin:4px 0 12px">Elke ${DOW[dow]} om ${esc(time)} · volgende: ${esc(fmtDay(nextMoment()))}</p>
      <button class="btn ${due ? 'mint' : 'ghost'} block" data-act="ph-session">Foto's maken</button>
    </div>
    <h2>Gewicht</h2>
    ${wcard}
    ${photos.length >= 2 ? `<button class="btn block" style="margin-top:14px" data-act="ph-compare">↔︎ Vergelijk voor &amp; na</button>` : ''}
    <h2>Foto's</h2>
    <div class="chips">${[{ id: 'all', label: 'Alle' }, ...POSES].map((p) => `<button class="chip ${ph.pose === p.id ? 'on' : ''}" data-act="ph-pose" data-v="${p.id}">${esc(p.label)}</button>`).join('')}</div>
    ${groups.length ? groups.map((g) => `
      <h3 class="pdate">${esc(fmtDate(g.ts))}${kgNear(weights, g.ts) ? ` <span class="muted">· ${fmtKg(kgNear(weights, g.ts))} kg</span>` : ''}</h3>
      <div class="pgrid">${g.items.map((p) => `<button class="pthumb" data-act="ph-view" data-id="${p.id}"><img src="${p.thumb}" alt="${esc(POSE[p.pose]?.label || '')}"><span>${esc(POSE[p.pose]?.label || '')}</span></button>`).join('')}</div>`).join('')
      : `<div class="card empty" style="margin-top:10px">Nog geen foto's. Tip: zelfde plek, zelfde licht, zelfde tijdstip; dan zie je het verschil het best.</div>`}
  `;
}

function kgNear(weights, ts) {
  let best = null;
  for (const w of weights) if (Math.abs(w.ts - ts) <= 3 * DAY && (!best || Math.abs(w.ts - ts) < Math.abs(best.ts - ts))) best = w;
  return best?.kg ?? null;
}

function sparkline(ws) {
  const W = 300, Hh = 56, pts = ws.slice(-26);
  const min = Math.min(...pts.map((w) => w.kg)), max = Math.max(...pts.map((w) => w.kg));
  const t0 = pts[0].ts, t1 = pts[pts.length - 1].ts || t0 + 1;
  const xy = pts.map((w) => [((w.ts - t0) / Math.max(1, t1 - t0)) * (W - 8) + 4, Hh - 6 - ((w.kg - min) / Math.max(0.1, max - min)) * (Hh - 12)]);
  return `<svg class="spark" viewBox="0 0 ${W} ${Hh}" preserveAspectRatio="none" aria-label="Gewichtsverloop">
    <polyline points="${xy.map((p) => p.join(',')).join(' ')}" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>
    ${xy.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.5" fill="currentColor"/>`).join('')}</svg>`;
}

async function latestPhoto(pose) {
  const all = await V.list();
  for (let i = all.length - 1; i >= 0; i--) if (all[i].type === 'photo' && all[i].pose === pose) return all[i];
  return null;
}

function openSession() {
  const prev = sheet?.kind === 'ph-session' ? sheet : null;
  sheet = { kind: 'ph-session', shots: prev?.shots || {}, kg: prev?.kg || '' };
  renderSession();
}
async function renderSession() {
  const ws = (await V.list()).filter((e) => e.type === 'weight');
  const lastKg = ws.length ? fmtKg(ws[ws.length - 1].kg) : '';
  openSheet(`
    <h2>Weekfoto's</h2>
    <p class="muted small" style="margin:0 2px">Maak één of meer foto's. Het spookbeeld van je vorige foto helpt je dezelfde houding aan te nemen.</p>
    <label class="lab" for="ph-kg">Gewicht in kg <span class="muted">(optioneel, wel handig)</span></label>
    <input class="field" id="ph-kg" inputmode="decimal" placeholder="${lastKg ? 'Vorige keer ' + lastKg : 'Bijv. 78,4'}" value="${esc(sheet.kg)}">
    <div class="posegrid">${POSES.map((p) => {
      const s = sheet.shots[p.id];
      return `<div class="posetile ${s ? 'done' : ''}">
        <button class="posemain" data-act="ph-shoot" data-pose="${p.id}">${s ? `<img src="${s.url}" alt="">` : `<span class="big">${icon('camera')}</span>`}<b>${esc(p.label)}</b></button>
        <button class="posepick" data-act="ph-pick" data-pose="${p.id}">Uit bibliotheek</button>
      </div>`;
    }).join('')}</div>
    <input type="file" id="ph-file" accept="image/*" hidden>
    <div class="btnrow"><button class="btn mint" data-act="ph-done">Klaar</button></div>`);
}

let saving = Promise.resolve();
function storeShot(pose, out) {
  if (!out) return saving;
  if (sheet?.kind === 'ph-session') {
    const tile = document.querySelector(`[data-act="ph-shoot"][data-pose="${pose}"] b`);
    if (tile) tile.textContent = 'Opslaan…';
  }
  saving = saving.then(() => storeShotNow(pose, out)).catch((e) => toast('Opslaan mislukt: ' + e.message));
  return saving;
}
async function storeShotNow(pose, out) {
  const prev = sheet?.shots?.[pose];
  if (prev) { await V.remove(prev.id); URL.revokeObjectURL(prev.url); }
  const id = await V.add({ type: 'photo', ts: Date.now(), pose }, out.full, out.thumb);
  await S.setSettings({ lastPhotoTs: Date.now() });
  if (sheet?.kind === 'ph-session') {
    sheet.shots[pose] = { id, url: URL.createObjectURL(out.thumb) };
    renderSession();
  }
}

async function openPhotoView(id) {
  const all = await V.list();
  const p = all.find((e) => e.id === id);
  if (!p) return;
  const kg = kgNear(all.filter((e) => e.type === 'weight'), p.ts);
  sheet = { kind: 'ph-view', id };
  openSheet(`
    <h2>${esc(POSE[p.pose]?.label || 'Foto')}</h2>
    <p class="muted small" style="margin:0 2px 10px">${esc(fmtDate(p.ts))} om ${fmtTime(p.ts)}${kg ? ` · ${fmtKg(kg)} kg` : ''}</p>
    <img class="pfull" id="pv-img" src="${p.thumb}" alt="">
    <div class="btnrow"><button class="btn danger" data-act="ph-del" data-id="${id}">Verwijderen</button><button class="btn mint" data-act="sheet-close">Sluiten</button></div>`);
  const u = await V.fullUrl(id);
  if (u && $('#pv-img')) $('#pv-img').src = u;
}

async function openCompare(state) {
  const photos = (await V.list()).filter((e) => e.type === 'photo');
  const weights = (await V.list()).filter((e) => e.type === 'weight');
  let pose = state?.pose || POSES.find((p) => photos.filter((x) => x.pose === p.id).length >= 2)?.id || 'voor';
  const list = photos.filter((x) => x.pose === pose);
  const a = list.find((x) => x.id === state?.a) || list[0];
  const b = list.find((x) => x.id === state?.b) || list[list.length - 1];
  const mode = state?.mode || 'side';
  sheet = { kind: 'ph-cmp', pose, a: a?.id, b: b?.id, mode };
  const opt = (sel) => list.map((x) => `<option value="${x.id}" ${x.id === sel ? 'selected' : ''}>${esc(new Date(x.ts).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short', year: 'numeric' }))}</option>`).join('');
  const cap = (x) => { const kg = kgNear(weights, x.ts); return `${esc(fmtDate(x.ts))}${kg ? ` · ${fmtKg(kg)} kg` : ''}`; };
  const weeks = a && b ? Math.round((b.ts - a.ts) / (7 * DAY)) : 0;
  openSheet(`
    <h2>Vergelijken</h2>
    <div class="chips">${POSES.map((p) => `<button class="chip ${pose === p.id ? 'on' : ''}" data-act="cmp-pose" data-v="${p.id}">${esc(p.label)}</button>`).join('')}</div>
    ${list.length < 2 ? `<div class="empty">Nog geen twee foto's van de ${esc(POSE[pose].label.toLowerCase())}.</div>` : `
    <div class="cmp-sel">
      <select class="field" id="cmp-a">${opt(a.id)}</select>
      <select class="field" id="cmp-b">${opt(b.id)}</select>
    </div>
    <div class="chips" style="margin:10px 0">
      <button class="chip ${mode === 'side' ? 'on' : ''}" data-act="cmp-mode" data-v="side">Naast elkaar</button>
      <button class="chip ${mode === 'slide' ? 'on' : ''}" data-act="cmp-mode" data-v="slide">Schuifregelaar</button>
      <span class="muted small" style="align-self:center">${weeks} ${weeks === 1 ? 'week' : 'weken'} verschil</span>
    </div>
    ${mode === 'side'
      ? `<div class="cmp-side"><figure><img id="cmp-ia" src="${a.thumb}" alt=""><figcaption>${cap(a)}</figcaption></figure><figure><img id="cmp-ib" src="${b.thumb}" alt=""><figcaption>${cap(b)}</figcaption></figure></div>`
      : `<div class="cmp-slide"><img id="cmp-ib" src="${b.thumb}" alt=""><img id="cmp-ia" class="top" src="${a.thumb}" alt="" style="clip-path:inset(0 50% 0 0)"><i class="cmp-line" style="left:50%"></i></div>
         <input type="range" id="cmp-range" min="0" max="100" value="50" style="width:100%;margin-top:10px" aria-label="Schuif tussen voor en na">
         <div class="kv small muted"><span>◀ ${cap(a)}</span><span>${cap(b)} ▶</span></div>`}`}
    <div class="btnrow"><button class="btn mint" data-act="sheet-close">Sluiten</button></div>`);
  if (a && b && list.length >= 2) {
    const [ua, ub] = await Promise.all([V.fullUrl(a.id), V.fullUrl(b.id)]);
    if ($('#cmp-ia') && ua) $('#cmp-ia').src = ua;
    if ($('#cmp-ib') && ub) $('#cmp-ib').src = ub;
  }
}

function openPhotoSettings() {
  const { dow, time } = photoSched();
  sheet = { kind: 'ph-settings' };
  openSheet(`
    <h2>Fotomoment</h2>
    <p class="muted small" style="margin:0 2px">Elke week op hetzelfde moment, dan zijn je foto's het best te vergelijken.</p>
    <label class="lab">Dag</label>
    <div class="chips">${[1, 2, 3, 4, 5, 6, 0].map((d) => `<button class="chip ${dow === d ? 'on' : ''}" data-act="ph-dow" data-v="${d}">${DOW[d].slice(0, 2)}</button>`).join('')}</div>
    <label class="lab" for="ph-time">Tijd</label>
    <input class="field" type="time" id="ph-time" value="${esc(time)}" style="max-width:140px">
    <h2>Herinnering</h2>
    <p class="muted small" style="margin:0 2px 10px">Open je de app op of na dit moment, dan krijg je één keer een melding dat het tijd is voor je weekfoto.</p>
    <h2>Kluis</h2>
    <button class="btn ghost block" data-act="ph-lock">Nu vergrendelen</button>
    <button class="btn danger block" style="margin-top:10px" data-act="ph-forgot">Wachtwoordzin vergeten: foto's wissen</button>
    <div class="btnrow"><button class="btn mint" data-act="sheet-close">Klaar</button></div>`);
}

function openWeights(adding) {
  sheet = { kind: 'ph-weights' };
  V.list().then((all) => {
    const ws = all.filter((e) => e.type === 'weight').reverse();
    openSheet(`
      <h2>${adding ? 'Gewicht toevoegen' : 'Gewicht'}</h2>
      <div class="searchrow">
        <input class="field" id="w-kg" inputmode="decimal" placeholder="kg, bijv. 78,4">
        <button class="btn mint" data-act="ph-wsave">Opslaan</button>
      </div>
      ${ws.length ? `<div class="list" style="margin-top:14px">${ws.map((w) => `<div class="row"><span class="row-main"><span>${fmtKg(w.kg)} kg<span class="sub">${esc(fmtDate(w.ts))}</span></span></span><button class="star" data-act="ph-wdel" data-id="${w.id}" aria-label="Verwijderen">${icon('x')}</button></div>`).join('')}</div>` : ''}
      <div class="btnrow"><button class="btn ghost" data-act="sheet-close">Sluiten</button></div>`);
    if (adding) setTimeout(() => $('#w-kg')?.focus(), 60);
  });
}

const parseKg = (v) => { const n = parseFloat(String(v).replace(',', '.')); return n >= 25 && n <= 350 ? Math.round(n * 10) / 10 : null; };

// ---------- Meer ----------
function moreHTML() {
  const st = S.settings();
  const last = st.lastBackup ? new Date(st.lastBackup).toLocaleDateString('nl-NL', { day: 'numeric', month: 'long' }) : null;
  const old = !st.lastBackup || Date.now() - st.lastBackup > 14 * DAY;
  const liters = (SC.waterGoal() * SC.glassMl()) / 1000;
  return `
    <h2>Mijn doelen</h2>
    <div class="card goalset">
      <label class="gs"><span>Je naam</span><input class="nameinp" data-profile="name" value="${esc(userName())}" placeholder="Voornaam" autocomplete="given-name"></label>
      <label class="gs"><span>Stappen per dag</span><input inputmode="numeric" data-goal="steps" value="${SC.stepGoal()}"></label>
      <label class="gs"><span>Water per dag <small class="muted">(liter)</small></span><input inputmode="decimal" data-goal="water" value="${fmtIn(liters, 2)}"></label>
      <label class="gs"><span>Trainingen per week</span><input inputmode="numeric" data-goal="train" value="${SC.trainGoal()}"></label>
      <label class="gs"><span>Inhoud van een glas <small class="muted">(ml)</small></span><input inputmode="numeric" data-goal="glass" value="${SC.glassMl()}"></label>
      <p class="muted small" style="margin:8px 0 0">Water ${fmtIn(liters, 2)} L = ${SC.waterGoal()} glazen van ${SC.glassMl()} ml. Wijzigingen worden direct bewaard.</p>
      <button class="btn mint block" style="margin-top:12px" data-act="onboard">Doel &amp; profiel opnieuw instellen</button>
      <button class="btn ghost block" style="margin-top:10px" data-act="goals">Voedingsdoelen (calorieën, macro's, groente, fruit)</button>
    </div>

    <h2>Back-up</h2>
    ${old && S.list('log').length ? `<div class="note" style="margin-bottom:10px">${last ? `Laatste back-up: ${last}.` : 'Je hebt nog geen back-up gemaakt.'} Je gegevens staan alleen op dit toestel; maak regelmatig een back-up.</div>` : ''}
    <div class="list menu">
      <div class="row"><button class="row-main" data-act="backup"><span>Versleutelde back-up maken${last ? `<span class="sub">Laatste: ${esc(last)}</span>` : ''}</span><span class="muted">›</span></button></div>
      <div class="row"><button class="row-main" data-act="restore"><span>Back-up terugzetten</span><span class="muted">›</span></button></div>
    </div>
    <input type="file" id="restore-file" accept=".json,application/json" hidden>

    <h2>Mijn lijsten</h2>
    <div class="list menu">
      <div class="row"><button class="row-main" data-act="manage-food"><span>Producten <span class="sub">${S.list('food').length} in je lijst</span></span><span class="muted">›</span></button></div>
      <div class="row"><button class="row-main" data-act="manage-tpl"><span>Mijn maaltijden <span class="sub">${S.list('tpl').length} opgeslagen</span></span><span class="muted">›</span></button></div>
      <div class="row"><button class="row-main" data-act="custom-choices"><span>Eigen klachten &amp; notities <span class="sub">${customSyms().filter((s) => !s.hidden).length} klachten · ${(S.settings().customNotes || []).length} notitie-keuzes</span></span><span class="muted">›</span></button></div>
      <div class="row"><button class="row-main" data-act="supps"><span>Supplementen <span class="sub">${SP.mySupps().filter((x) => !x.stop).length} in gebruik · advies op basis van je gegevens</span></span><span class="muted">›</span></button></div>
      <div class="row"><button class="row-main" data-act="shop-open"><span>Boodschappenlijst <span class="sub">${(S.settings().shop?.plan || []).length} recepten gepland</span></span><span class="muted">›</span></button></div>
    </div>

    <h2>Privacy</h2>
    <div class="card small">
      <p style="margin-top:0">Alles staat <b>alleen op dit toestel</b>, versleuteld met een sleutel die deze app nergens naartoe stuurt. Er is geen server en geen account.</p>
      <p>Foto's, gewicht en back-ups versleutel je met een <b>wachtwoordzin</b>. Ben je die kwijt, dan zijn ze niet meer te openen: niemand kan ze herstellen. De fotokluis gaat vanzelf op slot als de app 2 minuten op de achtergrond staat.</p>
      <p>Bij het scannen gaat alleen het barcodenummer naar Open Food Facts.</p>
      <p style="margin-bottom:0">Op iPhone: zet de app op je beginscherm (Delen → Zet op beginscherm). Dan blijft je data bewaard en werken herinneringen.</p>
    </div>

    <h2>Opnieuw beginnen</h2>
    <button class="btn danger block" data-act="wipe">Alle gegevens op dit toestel wissen</button>
    <p class="muted small" style="text-align:center">Fit tracker · versie 0.9</p>`;
}

function openManageFood() {
  sheet = { kind: 'manage-food', q: '' };
  openSheet(`<h2>Producten</h2>
    <input class="search" id="mf-q" type="search" placeholder="Zoeken…" autocomplete="off">
    <div id="mf-list" style="margin-top:10px"></div>
    <div class="btnrow"><button class="btn mint" data-act="sheet-close">Klaar</button></div>`);
  renderManageFood();
}
function renderManageFood() {
  const q = norm(sheet.q || '');
  const foods = S.list('food').filter((f) => !q || norm(f.name).includes(q)).sort((a, b) => a.name.localeCompare(b.name));
  $('#mf-list').innerHTML = `<div class="list">${foods.map((f) => `<div class="row"><button class="row-main" data-act="food-edit" data-id="${f.id}"><span class="e">${catE(f.cat)}</span><span>${esc(f.name)}<span class="sub">${esc(CAT[f.cat]?.label || '')} · ${f.uses || 0}× gelogd</span></span></button><button class="star ${f.fav ? 'on' : ''}" data-act="food-fav" data-id="${f.id}">★</button></div>`).join('')}</div>`;
}
function openFoodEdit(id) {
  const f = S.state.food.get(id);
  const back = sheet?.kind === 'edit-log' ? sheet.id : null;
  sheet = { kind: 'food-edit', id, cat: f.cat, tags: new Set(f.tags || []), unit: M.unitOf(f), backLog: back };
  const n = f.nutr || {};
  const nfield = (k, label) => `<label class="nf"><span>${label}</span><input inputmode="decimal" data-n="${k}" value="${n[k] ?? ''}" placeholder="–"></label>`;
  openSheet(`<h2>Product bewerken</h2>
    <label class="lab" for="fe-name">Naam</label><input class="field" id="fe-name" value="${esc(f.name)}">
    ${f.barcode ? `<p class="muted small" style="margin:6px 2px 0">${esc(f.brand || '')} · barcode ${esc(f.barcode)}</p>` : ''}
    <label class="lab">Voedingswaarde per 100 <span class="unitsw inline">${['g', 'ml'].map((u) => `<button class="${sheet.unit === u ? 'on' : ''}" data-act="fe-unit" data-v="${u}">${u}</button>`).join('')}</span>${f.nutrEstimate ? ' <span class="muted small">(schatting)</span>' : ''}</label>
    <div class="nutr"><div class="nfgrid">${nfield('kcal', 'kcal')}${nfield('p', 'Eiwit g')}${nfield('c', 'Koolh. g')}${nfield('f', 'Vet g')}${nfield('fib', 'Vezels g')}</div>
      <div class="nfgrid" style="margin-top:8px">${nfield('veg', 'Groente g')}${nfield('fruit', 'Fruit g')}<span class="muted small" style="align-self:end">per 100${n.fvEst ? ' · schatting' : ''}</span></div>
    <div class="nfgrid" style="margin-top:8px">
      <label class="nf" style="grid-column:span 2"><span>Portienaam</span><input id="am-pname" value="${esc(f.portion?.name || '')}" placeholder="bijv. boterham"></label>
      <label class="nf"><span>Portie</span><input id="am-pamt" inputmode="decimal" value="${f.portion?.amount ?? ''}" placeholder="–"></label>
    </div></div>
    <label class="lab">Categorie</label>
    <div class="chips" id="fe-cats">${CATS.map((c) => `<button class="chip ${f.cat === c.id ? 'on' : ''}" data-act="fe-cat" data-v="${c.id}">${c.e} ${esc(c.label)}</button>`).join('')}</div>
    <label class="lab">Kenmerken</label>
    <div class="chips">${TAGS.map((t) => `<button class="chip ${sheet.tags.has(t.id) ? 'on' : ''}" data-act="fe-tag" data-v="${t.id}">${t.e} ${esc(t.label)}</button>`).join('')}</div>
    <div class="btnrow"><button class="btn danger" data-act="fe-del">Verwijderen</button><button class="btn mint" data-act="fe-save">Bewaren</button></div>`);
}
function openManageTpl() {
  sheet = { kind: 'manage-tpl' };
  const tpls = S.list('tpl').sort((a, b) => a.name.localeCompare(b.name));
  openSheet(`<h2>Mijn maaltijden</h2>
    <div class="list">${tpls.map((t) => `<div class="row"><button class="row-main" data-act="tpl-edit" data-id="${t.id}"><span class="e"></span><span>${esc(t.name)}<span class="sub">${(t.items || []).map((it) => S.state.food.get(it.foodId)?.name).filter(Boolean).map(esc).join(', ')}</span></span></button></div>`).join('') || '<div class="empty">Nog geen maaltijden.</div>'}</div>
    <div class="btnrow"><button class="btn ghost" data-act="sheet-close">Sluiten</button><button class="btn mint" data-act="tpl-new">+ Nieuwe maaltijd</button></div>`);
}

// ---------- Wachtwoordzin ----------
function askPassphrase({ title, confirm, intro, warn = 'Vergeet je deze wachtwoordzin, dan kan niemand deze back-up meer openen. Bewaar hem bijvoorbeeld in je wachtwoordmanager.' }) {
  return new Promise((resolve) => {
    sheet = { kind: 'pass', resolve };
    openSheet(`<h2>${esc(title)}</h2>
      <p class="muted small" style="margin:0 2px">${intro}</p>
      <label class="lab" for="pp1">Wachtwoordzin</label>
      <input class="field" id="pp1" type="password" autocomplete="new-password" placeholder="Bijv. vier losse woorden">
      ${confirm ? `<label class="lab" for="pp2">Nog een keer</label><input class="field" id="pp2" type="password" autocomplete="new-password">
      <div class="note" style="margin-top:12px">${warn}</div>` : ''}
      <p id="pp-err" class="small" style="color:var(--danger);min-height:1.2em"></p>
      <div class="btnrow"><button class="btn ghost" data-act="pp-cancel">Annuleren</button><button class="btn mint" data-act="pp-ok">Doorgaan</button></div>`);
    sheet.confirm = confirm;
    setTimeout(() => $('#pp1')?.focus(), 50);
  });
}

async function doBackup() {
  const pass = await askPassphrase({
    title: 'Back-up versleutelen',
    confirm: true,
    intro: 'De back-up wordt versleuteld met deze wachtwoordzin. Je kunt het bestand daarna veilig in OneDrive of iCloud zetten.',
  });
  closeSheet();
  if (!pass) return;
  const extra = {};
  if (vaultExists && V.isUnlocked()) {
    if (confirm("Foto's en gewicht ook in de back-up zetten? Het bestand wordt dan groter.")) {
      toast("Foto's verzamelen…");
      extra.vault = await V.exportPlain();
    }
  } else if (vaultExists) {
    alert("Let op: je fotokluis is vergrendeld, dus foto's en gewicht gaan niet mee in deze back-up. Ontgrendel eerst de kluis (tab Resultaten) als je ze wel wilt meenemen.");
  }
  toast('Back-up maken…');
  const text = await S.makeBackup(pass, extra);
  const name = `fittracker-backup-${dayKey(Date.now())}.json`;
  const file = new File([text], name, { type: 'application/json' });
  let done = false;
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: 'Fit tracker back-up' }); done = true; } catch (e) { if (e.name === 'AbortError') { toast('Back-up geannuleerd'); return; } }
  }
  if (!done) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  await S.setSettings({ lastBackup: Date.now() });
  toast('Back-up gemaakt');
  render();
}

async function doRestore(fileObj) {
  const text = await fileObj.text();
  const pass = await askPassphrase({ title: 'Back-up terugzetten', confirm: false, intro: 'Vul de wachtwoordzin in waarmee deze back-up is gemaakt. Bestaande gegevens blijven staan; nieuwere versies uit de back-up worden toegevoegd.' });
  closeSheet();
  if (!pass) return;
  toast('Back-up openen…');
  try {
    const { n, vault } = await S.restoreBackup(text, pass);
    if (vault?.length) {
      if (V.isUnlocked()) {
        const m = await V.importPlain(vault);
        toast(`${n} items en ${m} foto's/metingen teruggezet`);
      } else {
        pendingVault = vault;
        toast(`${n} items teruggezet`);
        alert(`De back-up bevat ${vault.length} foto's/metingen. Ga naar de tab Resultaten en ${vaultExists ? 'ontgrendel je kluis' : 'stel een wachtwoordzin in'}; daarna worden ze automatisch teruggezet.`);
      }
    } else toast(`${n} items teruggezet`);
  } catch (e) {
    toast(e.message);
  }
  render();
}

// ---------- Toast ----------
let toastTimer;
function toast(msg, undo) {
  const el = $('#toast');
  el.innerHTML = `<span>${esc(msg)}</span>${undo ? '<button data-act="undo">Ongedaan maken</button>' : ''}`;
  el.hidden = false;
  el._undo = undo;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.hidden = true), undo ? 5000 : 2600);
}

// ---------- Acties ----------
document.addEventListener('click', async (ev) => {
  const el = ev.target.closest('[data-act]');
  if (!el) return;
  if (el.classList.contains('tapcard') && ev.target.closest('input, select, textarea')) return; // invoerveld in een aanklikbaar blok
  const act = el.dataset.act;
  const id = el.dataset.id;
  switch (act) {
    case 'habit-info': openHabitInfo(view.day, el.dataset.v); break;
    case 'supps': openSupps(); break;
    case 'supp-quiz': openSuppQuiz(); break;
    case 'supp-info': openSuppInfo(el.dataset.v); break;
    case 'supp-add': openSuppEdit(null, el.dataset.v || null); break;
    case 'supp-edit': openSuppEdit(id); break;
    case 'sq-opt':
      sheet.a[el.dataset.q] = el.dataset.v;
      el.parentElement.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === el));
      break;
    case 'sq-save': {
      document.querySelectorAll('[data-lab]').forEach((i) => { const v = parseNum(i.value); if (v == null) delete sheet.a.labs[i.dataset.lab]; else sheet.a.labs[i.dataset.lab] = v; });
      await S.setSettings({ suppProfile: sheet.a });
      openSupps();
      toast('Antwoorden bewaard');
      break;
    }
    case 'se-pick': {
      const v = el.dataset.v || null;
      const nameEl = $('#se-name');
      const oldDefault = sheet.suppId ? SP.SUPP[sheet.suppId]?.name : '';
      sheet.suppId = v;
      if (!nameEl.value.trim() || nameEl.value === oldDefault) nameEl.value = v ? SP.SUPP[v].name : '';
      if (v === 'cafeine') { sheet.schedule = 'zo nodig'; document.querySelectorAll('[data-act="se-sched"]').forEach((b) => b.classList.toggle('on', b.dataset.v === 'zo nodig')); }
      el.parentElement.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === el));
      break;
    }
    case 'se-sched':
      sheet.schedule = el.dataset.v;
      el.parentElement.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === el));
      break;
    case 'se-save': {
      const name = $('#se-name').value.trim();
      if (!name) { $('#se-name').focus(); toast('Geef het supplement een naam'); break; }
      const sv = $('#se-start').value;
      const start = sv ? new Date(sv + 'T00:00:00').getTime() : startOfDay(Date.now());
      const cur = sheet.id ? S.state.supp.get(sheet.id) : {};
      await S.save('supp', { ...cur, suppId: sheet.suppId, name, dose: $('#se-dose').value.trim(), schedule: sheet.schedule, start });
      openSupps();
      toast(cur.id ? 'Bewaard' : `${name} toegevoegd`);
      break;
    }
    case 'se-stop': {
      const x = S.state.supp.get(sheet.id);
      if (x.stop) delete x.stop; else x.stop = Date.now();
      await S.save('supp', x);
      openSupps();
      toast(x.stop ? `${suppName(x)}: gestopt` : `${suppName(x)}: weer gestart`);
      break;
    }
    case 'se-del': {
      const x = S.state.supp.get(sheet.id);
      if (!confirm(`${suppName(x)} en alle afgevinkte innames verwijderen?`)) break;
      for (const t of S.list('stake').filter((t) => t.suppRef === x.id)) await S.remove('stake', t.id);
      await S.remove('supp', x.id);
      openSupps();
      break;
    }
    case 'supp-take': {
      const x = S.state.supp.get(id);
      const day = view.day;
      if (x.schedule === 'zo nodig') {
        const t = await S.save('stake', { ts: defaultTs(), suppRef: x.id, name: suppName(x) });
        render();
        toast(`${suppName(x)} om ${fmtTime(t.ts)}`, async () => { await S.remove('stake', t.id); render(); });
      } else {
        const ex = SP.intakesOn(day, x.id);
        if (ex.length) for (const t of ex) await S.remove('stake', t.id);
        else await S.save('stake', { ts: defaultTs(), suppRef: x.id, name: suppName(x) });
        render();
      }
      break;
    }
    case 'tab':
      view.tab = el.dataset.tab;
      if (view.tab === 'vandaag') view.day = startOfDay(Date.now());
      render();
      scrollTo(0, 0);
      break;
    case 'day': {
      const d = +el.dataset.d * (view.tab === 'macros' && mac.mode === 'week' ? 7 : 1);
      view.day = d === 0 ? startOfDay(Date.now()) : startOfDay(view.day + d * DAY + 2 * 3600e3);
      if (view.day > startOfDay(Date.now())) view.day = startOfDay(Date.now());
      render();
      break;
    }
    case 'ctx': {
      const c = ctxFor(view.day);
      const v = +el.dataset.v;
      c[el.dataset.f] = c[el.dataset.f] === v ? null : v;
      await S.save('ctx', c);
      render();
      break;
    }
    case 'sheet-close':
      if (sheet?.kind === 'pass') { sheet.resolve(null); }
      if (sheet?.kind === 'ask-name') { const done = sheet.onDone; await S.setSettings({ nameAsked: true }); closeSheet(); done?.(); break; }
      closeSheet();
      break;
    case 'rel': {
      const t = Date.now() - +el.dataset.m * 60e3;
      $('#t-time').value = fmtTime(t);
      if (startOfDay(t) !== view.day) view.day = startOfDay(t);
      el.parentElement.querySelectorAll('.chip').forEach((c) => c.classList.toggle('on', c === el));
      break;
    }
    case 'open-food': openFood(); break;
    case 'open-food-meal': openFood({ meal: el.dataset.v, ts: defaultTs() }); break;
    case 'mac-mode': mac.mode = el.dataset.v; render(); break;
    case 'mac-day': view.day = +el.dataset.v; mac.mode = 'dag'; render(); break;
    case 'goals': openGoals(); break;
    case 'week-recap': openWeekRecap(el.dataset.v); break;
    case 'day-score': openDayScore(+el.dataset.v); break;
    case 'name-save':
    case 'name-skip': {
      const v = act === 'name-save' ? $('#ask-name').value.trim().replace(/\s+/g, ' ') : '';
      if (act === 'name-save' && !v) { $('#ask-name').focus(); break; }
      const done = sheet.onDone;
      await S.setSettings({ nameAsked: true, ...(v ? { name: v.charAt(0).toUpperCase() + v.slice(1) } : {}) });
      closeSheet();
      if (v) toast(`Fijn je te ontmoeten, ${userName()}`);
      done?.();
      break;
    }
    case 'week-breakdown': openWeekBreakdown(el.dataset.v); break;
    case 'day-breakdown': openDayBreakdown(+el.dataset.v); break;
    case 'custom-choices': openCustomChoices(); break;
    case 'shop-open': openShop(); break;
    case 'shop-add': {
      const st = shopState();
      const ex = st.plan.find((p) => p.id === sheet.id);
      const plan = ex ? st.plan.map((p) => (p === ex ? { ...p, servings: (p.servings || 1) + sheet.servings } : p)) : [...st.plan, { id: sheet.id, servings: sheet.servings }];
      await S.setSettings({ shop: { ...st, plan } });
      toast(ex ? `Extra portie op je boodschappenlijst (${fmtNum((ex.servings || 1) + sheet.servings, 1)} porties)` : `Op je boodschappenlijst (${plan.length} ${plan.length === 1 ? 'recept' : 'recepten'})`);
      break;
    }
    case 'shop-rm': {
      const st = shopState();
      const plan = st.plan.filter((_, i) => i !== +el.dataset.i);
      await S.setSettings({ shop: { ...st, plan } });
      openShop();
      break;
    }
    case 'shop-check': {
      const st = shopState();
      const set = new Set(st.checked || []);
      if (set.has(el.dataset.v)) set.delete(el.dataset.v); else set.add(el.dataset.v);
      await S.setSettings({ shop: { ...st, checked: [...set] } });
      el.classList.toggle('done', set.has(el.dataset.v));
      break;
    }
    case 'shop-clear':
      if (confirm('Boodschappenlijst leegmaken?')) { await S.setSettings({ shop: { plan: [], checked: [] } }); openShop(); }
      break;
    case 'shop-share': {
      const st = shopState();
      const checked = new Set(st.checked || []);
      const items = shopItems().filter((it) => !checked.has(it.key));
      const text = 'Boodschappen\n' + AISLES.map(([label, cats]) => {
        const its = items.filter((it) => (cats ? cats.includes(it.cat) : !AISLES.some(([, c]) => c && c.includes(it.cat))));
        return its.length ? `\n${label}\n` + its.map((it) => `- ${it.name}: ${fmtShopAmount(it)}`).join('\n') : '';
      }).join('\n');
      try {
        if (navigator.share) await navigator.share({ title: 'Boodschappen', text });
        else { await navigator.clipboard.writeText(text); toast('Lijst gekopieerd'); }
      } catch (e) { if (e.name !== 'AbortError') toast('Delen lukte niet'); }
      break;
    }
    case 'adapt-accept': {
      const g = M.goals();
      await S.setSettings({ goals: { day: SC.macrosForKcal(+el.dataset.v), week: S.settings().goals?.week || {} }, adaptDismissed: null });
      render();
      toast(`Caloriedoel bijgesteld naar ${fmtNum(+el.dataset.v)} kcal`);
      break;
    }
    case 'adapt-edit': openGoals(SC.macrosForKcal(+el.dataset.v)); break;
    case 'adapt-later':
      await S.setSettings({ adaptDismissed: { until: Date.now() + 7 * DAY, suggested: +el.dataset.v } });
      render();
      toast('Ik kijk over een week opnieuw');
      break;
    case 'cs-del': {
      const s = customSyms().find((x) => x.id === el.dataset.v);
      if (!s || !confirm(`Klacht "${s.label}" uit je keuzes verwijderen? Eerder gelogde klachten blijven staan.`)) break;
      await S.setSettings({ customSyms: customSyms().map((x) => (x.id === s.id ? { ...x, hidden: true } : x)) });
      openCustomChoices();
      break;
    }
    case 'cn-del': {
      const notes = [...(S.settings().customNotes || [])];
      const n = notes[+el.dataset.v];
      if (n == null || !confirm(`Notitie-keuze "${n}" verwijderen? Eerder gelogde notities blijven staan.`)) break;
      notes.splice(+el.dataset.v, 1);
      await S.setSettings({ customNotes: notes });
      openCustomChoices();
      break;
    }
    case 'copy-yesterday': {
      const g = yesterdayGroups().find((x) => x.meal.id === el.dataset.v);
      if (!g) break;
      const ts = readTs();
      const logs = [];
      for (const l of g.logs) {
        if (l.quick) { logs.push(await S.save('log', { ts, foodId: null, name: l.name, cat: 'overig', quick: { ...l.quick }, meal: g.meal.id })); continue; }
        const f = S.state.food.get(l.foodId);
        if (f) logs.push(await logFood(f, ts, l.amount, g.meal.id));
      }
      sheet.added.push(...logs.map((l) => l.name));
      sheet.addedLogs.push(...logs.map((l) => l.id));
      toast(`${g.meal.label} van gisteren gelogd (${logs.length})${await celebrate()}`, () => undoLogs(logs));
      renderFoodList();
      break;
    }
    case 'recipes': openRecipes(sheet?.kind === 'food' ? { ts: readTs(), added: sheet.added, addedLogs: sheet.addedLogs, meal: sheet.meal } : null); break;
    case 'rec-meal': rec.meal = el.dataset.v; renderRecipes(); break;
    case 'rec-tag': { const v = el.dataset.v; if (rec.tags.has(v)) rec.tags.delete(v); else rec.tags.add(v); renderRecipes(); break; }
    case 'rec-fit': rec.fit = !rec.fit; renderRecipes(); break;
    case 'rec-open': openRecipe(id); break;
    case 'rec-to-food': openFood(sheet.keep); break;
    case 'rec-back': { const keep = sheet.keep; openRecipes(keep, false); break; }
    case 'rec-serv': openRecipe(sheet.id, Math.min(6, Math.max(0.5, sheet.servings + +el.dataset.v))); break;
    case 'rec-log': {
      const own = sheet.own;
      const r = own ? tplAsRecipe(S.state.tpl.get(sheet.id.slice(4))) : RECIPES.find((x) => x.id === sheet.id);
      const s = sheet.servings, keep = sheet.keep;
      const ts = keep?.ts ?? defaultTs();
      const meal = keep?.meal || r.meal || M.mealFor(ts);
      const logs = [];
      if (own) for (const it of r.ownItems) logs.push(await logFood(S.state.food.get(it.foodId), ts, Math.round(it.amount * s * 10) / 10, meal));
      else for (const it of r.items) logs.push(await logFood(await foodForIngredient(it.key), ts, Math.round(it.amount * s * 10) / 10, meal));
      if (keep) { keep.added.push(r.name); (keep.addedLogs = keep.addedLogs || []).push(...logs.map((l) => l.id)); openFood(keep); } else closeSheet();
      toast(`${r.name} gelogd (${logs.length} ingrediënten)${await celebrate()}`, () => undoLogs(logs));
      break;
    }
    case 'rec-save': {
      const r = RECIPES.find((x) => x.id === sheet.id);
      const s = sheet.servings;
      const items = [];
      for (const it of r.items) items.push({ foodId: (await foodForIngredient(it.key)).id, amount: Math.round(it.amount * s * 10) / 10 });
      const keep = sheet.keep;
      sheet = keep ? { kind: 'food', added: keep.added, addedLogs: keep.addedLogs, meal: keep.meal } : null;
      openTpl(null, items, r.name);
      break;
    }
    case 'onboard': openOnboarding({ again: true, onDone: (saved) => { render(); if (saved) toast('Doelen bijgewerkt'); } }); break;
    case 'day-open': { const d = +el.dataset.v; closeSheet(); view.tab = 'vandaag'; view.day = startOfDay(d); render(); scrollTo(0, 0); break; }
    case 'open-act': openAct(); break;
    case 'act-type':
      sheet.type = el.dataset.v;
      el.parentElement.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === el));
      $('#act-other').hidden = sheet.type !== 'anders';
      if (sheet.type === 'anders') $('#act-label').focus();
      break;
    case 'act-min':
      $('#act-min').value = el.dataset.v;
      el.parentElement.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === el));
      break;
    case 'act-int':
      sheet.intensity = +el.dataset.v;
      el.parentElement.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === el));
      break;
    case 'act-save': {
      if (!sheet.type) { toast('Kies wat voor training het was'); break; }
      const minutes = Math.round(parseNum($('#act-min').value) || 0);
      if (minutes <= 0) { $('#act-min').focus(); toast('Vul in hoe lang het duurde'); break; }
      const wasNew = !sheet.id;
      const mon = M.weekStart(readTs());
      const before = SC.weekActs(mon).trainings;
      const rec = {
        ...(sheet.id ? S.state.act.get(sheet.id) : {}), ts: readTs(), type: sheet.type, minutes, intensity: sheet.intensity,
        label: sheet.type === 'anders' ? $('#act-label').value.trim() : '', note: $('#act-note').value.trim(),
      };
      const saved = await S.save('act', rec);
      closeSheet();
      const after = SC.weekActs(mon).trainings;
      const a = ACT[saved.type];
      const extra = before < SC.trainGoal() && after >= SC.trainGoal() ? ' · weekdoel trainingen gehaald!' : '';
      if (extra) navigator.vibrate?.([40, 60, 40]);
      toast(`Opgeslagen: ${saved.label || a.label} · ${minutes} min${extra}`, wasNew ? async () => { await S.remove('act', saved.id); render(); } : null);
      break;
    }
    case 'notice-ok':
      closeSheet();
      if (noticeQueue.length) setTimeout(nextNotice, 250);
      break;
    case 'notice-go': {
      const n = sheet.n;
      noticeQueue = []; // overige meldingen komen bij de volgende keer openen
      closeSheet();
      if (n.act === 'tab') { view.tab = n.tab; render(); scrollTo(0, 0); }
      else if (n.act === 'week-recap') openWeekRecap(n.v);
      else if (n.act === 'open-food') { view.tab = 'vandaag'; view.day = startOfDay(Date.now()); render(); openFood(); }
      else if (n.act === 'backup') { view.tab = 'meer'; render(); doBackup(); }
      break;
    }
    case 'water': {
      const c = ctxFor(view.day);
      const v = +el.dataset.v;
      const before = c.water || 0;
      c.water = before === v ? v - 1 : v;
      await S.save('ctx', c);
      render();
      if (before < SC.waterGoal() && c.water >= SC.waterGoal()) { navigator.vibrate?.([40, 60, 40]); toast('Waterdoel gehaald! Sterk.'); }
      break;
    }
    case 'quick': openQuick({ ts: readTs(), added: sheet.added, addedLogs: sheet.addedLogs, meal: sheet.meal }); break;
    case 'q-meal':
      sheet.meal = el.dataset.v;
      el.parentElement.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === el));
      break;
    case 'q-back': openFood(sheet.keep); break;
    case 'q-save': {
      const q = {};
      document.querySelectorAll('[data-q]').forEach((i) => { q[i.dataset.q] = parseNum(i.value); });
      if (q.kcal == null || q.kcal < 0) { $('[data-q="kcal"]').focus(); toast('Vul in elk geval de calorieën in'); break; }
      const name = $('#q-name').value.trim() || 'Snel toegevoegd';
      const { keep, meal } = sheet;
      const log = await S.save('log', { ts: keep.ts, foodId: null, name, cat: 'overig', quick: q, meal });
      keep.added.push(name);
      openFood(keep);
      toast(`${name}: ${fmtNum(q.kcal)} kcal${await celebrate()}`, async () => { await S.remove('log', log.id); if (sheet?.kind === 'food') renderFoodList(); else render(); });
      break;
    }
    case 'ins-info': openInsInfo(+el.dataset.i); break;
    case 'goals-save': {
      const day = {}, week = {};
      for (const m of MACROS) {
        const d = parseNum($(`[data-gd="${m.id}"]`).value);
        if (d == null || d < 0) { toast(`Vul een dagdoel in voor ${m.label.toLowerCase()}`); return; }
        day[m.id] = d;
        const w = parseNum($(`[data-gw="${m.id}"]`).value);
        if (w != null && w >= 0) week[m.id] = w;
      }
      await S.setSettings({
        goals: { day, week },
        vegGoal: parseNum($('#g-veg').value) > 0 ? Math.round(parseNum($('#g-veg').value)) : 250,
        fruitGoal: parseNum($('#g-fruit').value) > 0 ? Math.round(parseNum($('#g-fruit').value)) : 200,
      });
      closeSheet();
      toast('Doelen bewaard');
      break;
    }
    case 'open-sym': openSym(); break;
    case 'food-log':
      openAmount(S.state.food.get(id), { ts: readTs(), added: sheet.added, addedLogs: sheet.addedLogs, meal: sheet.meal });
      break;
    case 'am-set':
      $('#am-n').value = fmtIn(+el.dataset.v, 1);
      updateAmountPreview();
      break;
    case 'am-unit':
      sheet.unit = el.dataset.v;
      el.parentElement.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === el));
      break;
    case 'am-meal':
      sheet.meal = el.dataset.v;
      el.parentElement.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === el));
      break;
    case 'am-rename': {
      const food = S.state.food.get(sheet.foodId);
      $('#am-namebox').innerHTML = `<label class="lab" for="am-name" style="margin-top:0">Productnaam</label><input class="field" id="am-name" value="${esc(food.name)}" autocomplete="off">`;
      const inp = $('#am-name'); inp.focus(); inp.select();
      break;
    }
    case 'am-back': openFood(sheet.keep); break;
    case 'am-save': {
      const food = S.state.food.get(sheet.foodId);
      const amount = parseNum($('#am-n').value);
      if (amount == null || amount <= 0) { $('#am-n').focus(); toast('Vul een hoeveelheid in'); break; }
      const n = readNutrFields(food);
      if (n) { food.nutr = n; if ($('.nutr').open) food.nutrEstimate = false; if (sheet.fvEdited) food.nutr.fvEst = false; }
      food.unit = sheet.unit;
      const pamt = parseNum($('#am-pamt')?.value), pname = $('#am-pname')?.value.trim();
      if (pamt) food.portion = { name: pname || 'portie', amount: pamt };
      const newName = $('#am-name')?.value.trim();
      if (newName) food.name = newName;
      const { keep, meal } = sheet;
      const log = await logFood(food, keep.ts, amount, meal);
      keep.added.push(food.name);
      (keep.addedLogs = keep.addedLogs || []).push(log.id);
      openFood(keep);
      toast(`${fmtNum(amount)} ${food.unit} ${food.name}${await celebrate()}`, () => undoLogs([log]));
      break;
    }
    case 'food-fav': {
      const f = S.state.food.get(id);
      f.fav = !f.fav;
      await S.save('food', f);
      if (sheet?.kind === 'food') renderFoodList(); else if (sheet?.kind === 'manage-food') renderManageFood();
      break;
    }
    case 'food-new':
      sheet.creating = true;
      renderFoodList();
      break;
    case 'food-create': {
      const name = sheet.q.trim();
      if (!name) break;
      const f = await S.save('food', { name: name.charAt(0).toUpperCase() + name.slice(1), cat: el.dataset.cat, fav: false, uses: 0, lastUsed: 0 });
      openAmount(f, { ts: readTs(), added: sheet.added, addedLogs: sheet.addedLogs, meal: sheet.meal });
      break;
    }
    case 'tpl-log': {
      const t = S.state.tpl.get(id);
      const ts = readTs();
      const logs = [];
      for (const it of t.items || []) {
        const f = S.state.food.get(it.foodId);
        if (f) { const lg = await logFood(f, ts, it.amount ?? M.defaultAmount(f), sheet.meal); logs.push(lg); sheet.added.push(f.name); sheet.addedLogs.push(lg.id); }
      }
      toast(`${t.name} (${logs.length}) om ${fmtTime(ts)}${await celebrate()}`, () => undoLogs(logs));
      renderFoodList();
      break;
    }
    case 'tpl-new': openTpl(); break;
    case 'tpl-edit': openTpl(id); break;
    case 'tpl-add': {
      const f = S.state.food.get(id);
      sheet.items.push({ foodId: id, amount: M.defaultAmount(f) });
      sheet.q = ''; sheet.creating = false; $('#tpl-q').value = '';
      renderTpl();
      break;
    }
    case 'tpl-por': sheet.items[+el.dataset.i].amount = +el.dataset.v; renderTpl(); break;
    case 'tpl-new-food': sheet.creating = true; renderTplList(); break;
    case 'tpl-create': {
      const name = sheet.q.trim();
      if (!name) break;
      const f = await S.save('food', { name: name.charAt(0).toUpperCase() + name.slice(1), cat: el.dataset.cat, fav: false, uses: 0, lastUsed: 0 });
      sheet.items.push({ foodId: f.id, amount: 100 });
      sheet.q = ''; sheet.creating = false; $('#tpl-q').value = '';
      renderTpl();
      toast(`${f.name} toegevoegd. Vul de voedingswaarde aan via Meer → Producten of als je het logt.`);
      break;
    }
    case 'tpl-rm': sheet.items.splice(+el.dataset.i, 1); renderTpl(); break;
    case 'tpl-cancel': { const keep = sheet.keep; if (keep) openFood(keep); else closeSheet(); break; }
    case 'tpl-save': {
      const name = $('#tpl-name').value.trim();
      if (!name) { $('#tpl-name').focus(); toast('Geef de maaltijd een naam'); break; }
      if (!sheet.items.length) { toast('Voeg minstens één product toe'); break; }
      const keep = sheet.keep;
      await S.save('tpl', { id: sheet.id, name, items: sheet.items.map((x) => ({ foodId: x.foodId, amount: x.amount })) });
      toast(`${name} bewaard bij Mijn maaltijden`);
      if (keep) openFood(keep); else closeSheet();
      break;
    }
    case 'tpl-from-added': {
      const items = (sheet.addedLogs || []).map((lid) => S.state.log.get(lid)).filter((l) => l && l.foodId).map((l) => ({ foodId: l.foodId, amount: l.amount }));
      if (items.length < 2) { toast('Voeg eerst minstens twee producten toe'); break; }
      openTpl(null, items);
      break;
    }
    case 'tpl-del':
      if (confirm('Deze maaltijd verwijderen? Eerder gelogde items blijven staan.')) { await S.remove('tpl', sheet.id); closeSheet(); }
      break;
    case 'sym-type':
    case 'sym-sev': {
      const v = act === 'sym-sev' ? +el.dataset.v : el.dataset.v;
      if (act === 'sym-sev') sheet.sev = v; else sheet.type = v;
      el.parentElement.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === el));
      $('#sym-save').disabled = !(sheet.type && sheet.sev);
      if (act === 'sym-type') {
        renderSymNotes();
        $('#sym-other').hidden = v !== 'anders';
        if (v === 'anders') $('#sym-other-in').focus();
      }
      break;
    }
    case 'sym-new-type':
      if (!(await addSymType())) $('#sym-other-in').focus();
      break;
    case 'sym-note': {
      const v = el.dataset.v;
      if (sheet.notes.has(v)) sheet.notes.delete(v); else sheet.notes.add(v);
      el.classList.toggle('on', sheet.notes.has(v));
      break;
    }
    case 'sym-note-add':
      if (!$('#sym-note-new').value.trim()) { $('#sym-note-new').focus(); break; }
      await addSymNote();
      break;
    case 'sym-save': {
      if (sheet.type === 'anders' && $('#sym-other-in').value.trim()) await addSymType(); // niets verloren laten gaan
      if ($('#sym-note-new').value.trim()) await addSymNote();
      const notes = [...sheet.notes];
      const rec = { ...(sheet.id ? S.state.sym.get(sheet.id) : {}), ts: readTs(), type: sheet.type, sev: sheet.sev, notes, note: $('#sym-note').value.trim() };
      if (notes.length) {
        const use = { ...(S.settings().noteUse || {}) };
        for (const n of notes) use[n] = (use[n] || 0) + 1;
        await S.setSettings({ noteUse: use });
      }
      const saved = await S.save('sym', rec);
      const wasNew = !sheet.id;
      closeSheet();
      toast(`${symOf(saved.type).label} om ${fmtTime(saved.ts)}`, wasNew ? async () => { await S.remove('sym', saved.id); render(); } : null);
      break;
    }
    case 'edit': openEdit(el.dataset.k, id); break;
    case 'log-save': {
      const l = S.state.log.get(sheet.id);
      l.ts = readTs();
      const amt = parseNum($('#el-n')?.value);
      if (amt != null && amt > 0) l.amount = amt;
      l.meal = sheet.meal;
      await S.save('log', l);
      closeSheet();
      toast('Aangepast');
      break;
    }
    case 'el-meal':
      sheet.meal = el.dataset.v;
      el.parentElement.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === el));
      break;
    case 'del': {
      const k = el.dataset.k;
      const rec = { ...S.state[k].get(id) };
      if (k === 'log') await undoLogs([rec]); else await S.remove(k, id);
      closeSheet();
      toast('Verwijderd', async () => { await S.save(k, rec); if (k === 'log') { const f = S.state.food.get(rec.foodId); if (f) { f.uses++; await S.save('food', f); } } render(); });
      break;
    }
    case 'undo': {
      const t = $('#toast');
      const fn = t._undo;
      t.hidden = true;
      t._undo = null;
      if (fn) { await fn(); toast('Ongedaan gemaakt'); }
      break;
    }
    case 'ins':
      ins[el.dataset.f] = el.dataset.v;
      render();
      break;
    case 'backup': doBackup(); break;
    case 'restore': $('#restore-file').click(); break;
    case 'pp-cancel': sheet.resolve(null); closeSheet(); break;
    case 'pp-ok': {
      const p1 = $('#pp1').value;
      const err = $('#pp-err');
      if (p1.length < 10) { err.textContent = 'Gebruik minstens 10 tekens (liefst een paar losse woorden).'; break; }
      if (sheet.confirm && p1 !== $('#pp2').value) { err.textContent = 'De twee wachtwoordzinnen zijn niet gelijk.'; break; }
      const r = sheet.resolve;
      sheet = null;
      r(p1);
      break;
    }
    case 'scan': openScan(); break;
    case 'scan-back': { const keep = sheet.keep; await stopScanner(); openFood(keep); break; }
    case 'scan-manual': {
      const code = $('#scan-manual').value.replace(/\D/g, '');
      if (code.length < 8) { toast('Een barcode heeft 8 tot 14 cijfers'); break; }
      await stopScanner();
      handleCode(code);
      break;
    }
    case 'sr-cat':
      sheet.cat = el.dataset.v;
      el.parentElement.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === el));
      break;
    case 'sr-tag':
    case 'fe-tag': {
      const v = el.dataset.v;
      if (sheet.tags.has(v)) sheet.tags.delete(v); else sheet.tags.add(v);
      el.classList.toggle('on', sheet.tags.has(v));
      break;
    }
    case 'sr-save': {
      const name = $('#sr-name').value.trim();
      if (!name) { $('#sr-name').focus(); toast('Geef het product een naam'); break; }
      const { keep, code, p } = sheet;
      const f = await S.save('food', {
        name, cat: sheet.cat, tags: [...sheet.tags], barcode: code, brand: p?.brand || '',
        nutr: p?.nutr?.kcal != null ? p.nutr : null, unit: p?.unit || 'g', portion: p?.portion || null,
        fav: false, uses: 0, lastUsed: 0,
      });
      openAmount(f, keep);
      break;
    }
    case 'ph-setup': {
      const pass = await askPassphrase({
        title: 'Fotokluis instellen',
        confirm: true,
        intro: "Met deze wachtwoordzin worden je foto's en gewicht versleuteld. Je typt hem alleen in als je foto's bekijkt of maakt.",
        warn: "Vergeet je deze wachtwoordzin, dan zijn je foto's <b>voorgoed onleesbaar</b>: niemand kan ze herstellen. Bewaar hem in je wachtwoordmanager.",
      });
      if (!pass) break;
      toast('Kluis aanmaken…');
      await V.setup(pass);
      vaultExists = true;
      closeSheet();
      toast('Fotokluis klaar');
      break;
    }
    case 'ph-unlock': {
      const inp = $('#vault-pass');
      if (!inp.value) { inp.focus(); break; }
      el.disabled = true;
      el.textContent = 'Openen…';
      try {
        await V.unlock(inp.value);
        render();
      } catch (e) {
        $('#vault-err').textContent = e.message;
        el.disabled = false;
        el.textContent = 'Ontgrendelen';
      }
      break;
    }
    case 'ph-lock': V.lock(); if (sheet) closeSheet(); else render(); toast('Vergrendeld'); break;
    case 'ph-forgot':
      if (confirm("Zonder wachtwoordzin kan niemand je foto's en gewicht nog openen. Wil je de fotokluis wissen en opnieuw beginnen? Je eten- en klachtendagboek blijft gewoon staan.") &&
          confirm("Laatste check: alle foto's en gewichtsmetingen definitief wissen?")) {
        await V.reset();
        vaultExists = false;
        if (sheet) closeSheet(); else render();
        toast('Fotokluis gewist');
      }
      break;
    case 'ph-session': openSession(); break;
    case 'ph-shoot': {
      const pose = el.dataset.pose;
      const prev = await latestPhoto(pose);
      const ghostUrl = prev && prev.id !== sheet.shots[pose]?.id ? await V.fullUrl(prev.id) : null;
      const out = await openCamera({ title: POSE[pose].label, ghostUrl });
      await storeShot(pose, out);
      break;
    }
    case 'ph-pick': {
      const inp = $('#ph-file');
      inp.dataset.pose = el.dataset.pose;
      inp.click();
      break;
    }
    case 'ph-done': {
      el.disabled = true;
      await saving;
      el.disabled = false;
      const raw = $('#ph-kg').value.trim();
      if (raw) {
        const kg = parseKg(raw);
        if (!kg) { toast('Dat gewicht klopt niet helemaal'); break; }
        await V.add({ type: 'weight', ts: Date.now(), kg });
      }
      const n = Object.keys(sheet.shots).length;
      closeSheet();
      if (n || raw) toast(`${n ? n + " foto's" : ''}${n && raw ? ' en ' : ''}${raw ? 'gewicht' : ''} versleuteld bewaard`);
      break;
    }
    case 'ph-pose': ph.pose = el.dataset.v; render(); break;
    case 'ph-view': openPhotoView(id); break;
    case 'ph-del':
      if (confirm('Deze foto definitief verwijderen?')) { await V.remove(id); closeSheet(); toast('Foto verwijderd'); }
      break;
    case 'ph-compare': openCompare(); break;
    case 'cmp-pose': openCompare({ pose: el.dataset.v }); break;
    case 'cmp-mode': openCompare({ ...sheet, mode: el.dataset.v }); break;
    case 'ph-settings': openPhotoSettings(); break;
    case 'ph-dow': {
      await S.setSettings({ photoDow: +el.dataset.v });
      el.parentElement.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === el));
      break;
    }
    case 'ph-weight': openWeights(true); break;
    case 'ph-weights': openWeights(false); break;
    case 'ph-wsave': {
      const kg = parseKg($('#w-kg').value);
      if (!kg) { toast('Vul een gewicht in kg in, bijv. 78,4'); break; }
      await V.add({ type: 'weight', ts: Date.now(), kg });
      toast(`${fmtKg(kg)} kg bewaard`);
      openWeights(false);
      break;
    }
    case 'ph-wdel':
      if (confirm('Deze meting verwijderen?')) { await V.remove(id); openWeights(false); }
      break;
    case 'manage-food': openManageFood(); break;
    case 'manage-tpl': openManageTpl(); break;
    case 'food-edit': openFoodEdit(id); break;
    case 'fe-cat':
      sheet.cat = el.dataset.v;
      el.parentElement.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === el));
      break;
    case 'fe-save': {
      const f = S.state.food.get(sheet.id);
      const name = $('#fe-name').value.trim();
      if (name) f.name = name;
      f.cat = sheet.cat;
      f.tags = [...sheet.tags];
      f.unit = sheet.unit;
      const before = JSON.stringify(f.nutr || null);
      f.nutr = readNutrFields(f);
      if (f.nutr && sheet.fvEdited) f.nutr.fvEst = false;
      if (JSON.stringify(f.nutr) !== before) f.nutrEstimate = false;
      const pamt = parseNum($('#am-pamt').value);
      f.portion = pamt ? { name: $('#am-pname').value.trim() || 'portie', amount: pamt } : null;
      await S.save('food', f);
      if (sheet.backLog) openEdit('log', sheet.backLog); else openManageFood();
      break;
    }
    case 'fe-unit':
      sheet.unit = el.dataset.v;
      el.parentElement.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === el));
      break;
    case 'fe-del': {
      const f = S.state.food.get(sheet.id);
      if (!confirm(`“${f.name}” uit je lijst verwijderen? Eerder gelogde keren blijven in je dagboek staan.`)) break;
      await S.remove('food', f.id);
      for (const t of S.list('tpl')) if ((t.items || []).some((x) => x.foodId === f.id)) { t.items = t.items.filter((x) => x.foodId !== f.id); await S.save('tpl', t); }
      openManageFood();
      break;
    }
    case 'wipe':
      if (confirm('Weet je het zeker? Alle eten, klachten en instellingen op dit toestel worden gewist. Dit kan niet ongedaan worden gemaakt (alleen met een back-up).') &&
          confirm('Laatste check: echt alles wissen?')) {
        await S.wipeAll();
        await S.init();
        toast('Alles gewist');
        render();
      }
      break;
  }
});

document.addEventListener('input', (ev) => {
  const t = ev.target;
  if (t.id === 'food-q' && sheet?.kind === 'food') { sheet.q = t.value; sheet.creating = false; renderFoodList(); }
  else if (t.id === 'tpl-q' && sheet?.kind === 'tpl') { sheet.q = t.value; sheet.creating = false; renderTplList(); }
  else if (t.id === 'mf-q' && sheet?.kind === 'manage-food') { sheet.q = t.value; renderManageFood(); }
  else if (t.id === 't-time') { t.closest('.timebox').querySelectorAll('.chip').forEach((c) => c.classList.remove('on')); }
  else if (t.id === 'ph-kg' && sheet?.kind === 'ph-session') sheet.kg = t.value;
  if (sheet && (t.dataset.n === 'veg' || t.dataset.n === 'fruit')) sheet.fvEdited = true;
  if (sheet?.kind === 'amount' && (t.id === 'am-n' || t.dataset.n)) updateAmountPreview();
  else if (sheet?.kind === 'goals' && t.dataset.gd) updateGoalSplit();
  else if (sheet?.kind === 'tpl' && t.dataset.tplI != null) { sheet.items[+t.dataset.tplI].amount = parseNum(t.value); tplTotals(); }
  else if (t.id === 'cmp-range') {
    const v = +t.value;
    $('#cmp-ia').style.clipPath = `inset(0 ${100 - v}% 0 0)`;
    $('.cmp-line').style.left = v + '%';
  }
});

document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Enter' && ev.target.id === 'food-q' && sheet?.kind === 'food' && sheet.q.trim()) {
    ev.preventDefault();
    const q = norm(sheet.q);
    const exact = S.list('food').find((f) => norm(f.name) === q);
    if (exact) $(`[data-act="food-log"][data-id="${exact.id}"]`)?.click();
    else { sheet.creating = true; renderFoodList(); ev.target.blur(); }
  }
  if (ev.key === 'Enter' && (ev.target.id === 'pp1' || ev.target.id === 'pp2')) $('[data-act="pp-ok"]')?.click();
  if (ev.key === 'Enter' && ev.target.id === 'vault-pass') $('[data-act="ph-unlock"]')?.click();
  if (ev.key === 'Enter' && ev.target.id === 'scan-manual') $('[data-act="scan-manual"]')?.click();
  if (ev.key === 'Enter' && ev.target.id === 'sym-other-in') { ev.preventDefault(); $('[data-act="sym-new-type"]')?.click(); }
  if (ev.key === 'Enter' && ev.target.id === 'sym-note-new') { ev.preventDefault(); $('[data-act="sym-note-add"]')?.click(); }
  if (ev.key === 'Enter' && ev.target.id === 'steps') ev.target.blur();
  if (ev.key === 'Enter' && ev.target.id === 'ask-name') $('[data-act="name-save"]')?.click();
  if (ev.key === 'Enter' && ev.target.id === 'w-kg') $('[data-act="ph-wsave"]')?.click();
  if (ev.key === 'Escape' && sheet) $('[data-act="sheet-close"]')?.click();
});

document.addEventListener('change', (ev) => {
  const t = ev.target;
  if (t.id === 'restore-file' && t.files[0]) {
    doRestore(t.files[0]);
    t.value = '';
  } else if (t.id === 'ph-file' && t.files[0]) {
    const pose = t.dataset.pose, file = t.files[0];
    t.value = '';
    const tile = document.querySelector(`[data-act="ph-shoot"][data-pose="${pose}"] b`);
    if (tile) tile.textContent = 'Inlezen…';
    saving = saving.then(() => fromFile(file)).then((out) => storeShotNow(pose, out)).catch(() => toast('Deze foto kon niet worden gelezen'));
  } else if ((t.id === 'cmp-a' || t.id === 'cmp-b') && sheet?.kind === 'ph-cmp') {
    openCompare({ ...sheet, [t.id === 'cmp-a' ? 'a' : 'b']: t.value });
  } else if (t.dataset.cs != null || t.dataset.cn != null) {
    const v = t.value.trim().replace(/\s+/g, ' ');
    if (!v) { toast('Een naam mag niet leeg zijn'); openCustomChoices(); return; }
    const label = v.charAt(0).toUpperCase() + v.slice(1);
    if (t.dataset.cs != null) {
      S.setSettings({ customSyms: customSyms().map((x) => (x.id === t.dataset.cs ? { ...x, label } : x)) }).then(() => toast('Naam aangepast'));
    } else {
      const notes = [...(S.settings().customNotes || [])];
      const old = notes[+t.dataset.cn];
      notes[+t.dataset.cn] = label;
      // Ook in eerder gelogde klachten de notitie hernoemen.
      (async () => {
        await S.setSettings({ customNotes: notes });
        for (const s of S.list('sym')) if ((s.notes || []).includes(old)) { s.notes = s.notes.map((n) => (n === old ? label : n)); await S.save('sym', s); }
        toast('Naam aangepast');
      })();
    }
  } else if (t.dataset.profile === 'name') {
    const v = t.value.trim().replace(/\s+/g, ' ');
    S.setSettings({ name: v ? v.charAt(0).toUpperCase() + v.slice(1) : '', nameAsked: true }).then(() => { render(); toast(v ? 'Naam bewaard' : 'Naam verwijderd'); });
  } else if (t.dataset.goal) {
    const v = parseNum(t.value);
    const k = t.dataset.goal;
    if (v == null || v <= 0) { toast('Vul een getal groter dan 0 in'); render(); return; }
    const ml = SC.glassMl();
    const liters = (SC.waterGoal() * ml) / 1000;
    const patch =
      k === 'steps' ? { stepGoal: Math.round(v) }
      : k === 'train' ? { trainGoal: Math.round(v) }
      : k === 'water' ? { waterGoal: Math.max(1, Math.round((v * 1000) / ml)) }
      : { glassMl: Math.round(v), waterGoal: Math.max(1, Math.round((liters * 1000) / Math.round(v))) };
    S.setSettings(patch).then(() => { render(); toast('Doel bewaard'); });
  } else if (t.id === 'steps') {
    const c = ctxFor(view.day);
    const v = parseNum(t.value);
    const before = c.steps ?? 0;
    c.steps = v == null ? null : Math.max(0, Math.round(v));
    S.save('ctx', c).then(() => {
      render();
      if (before < SC.stepGoal() && (c.steps ?? 0) >= SC.stepGoal()) { navigator.vibrate?.([40, 60, 40]); toast('Stappendoel gehaald!'); }
    });
  } else if (t.id === 'ph-time' && t.value) {
    S.setSettings({ photoTime: t.value });
  }
});

// Na lang op de achtergrond: terug naar vandaag als de dag is verstreken.
let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); return; }
  // Fotokluis automatisch op slot na 2 minuten op de achtergrond.
  if (V.isUnlocked() && hiddenAt && Date.now() - hiddenAt > 2 * 60e3 && !document.querySelector('.cam')) {
    V.lock();
    if (sheet && sheet.kind.startsWith('ph-')) closeSheet(); else if (view.tab === 'fotos') render();
  }
  if (!sheet && hiddenAt && Date.now() - hiddenAt > 30 * 60e3) {
    view.day = startOfDay(Date.now());
    render();
  }
  // Terug in de app: eventuele nieuwe meldingen één keer tonen.
  if (hiddenAt && Date.now() - hiddenAt > 60e3) SC.syncWeekScores().catch(() => {}).then(() => setTimeout(showNotices, 300));
});

boot();
