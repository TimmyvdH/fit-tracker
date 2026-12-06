// Supplementen: kennisbank, persoonlijke adviesregels en de vóór/na-analyse bij klachten.
// De kennis staat vast in dit bestand (geen AI, geen server). Bronnen staan per supplement.
// Advies is algemene informatie, geen medisch advies. Bij medicijnen, zwangerschap of jonger
// dan 18 geeft de app geen advies maar verwijst naar huisarts, apotheker of verloskundige.

import * as S from './store.js';
import * as M from './macros.js';
import * as SC from './score.js';
import { dayKey } from './analysis.js';

const SRC = {
  gr: { label: 'Gezondheidsraad', url: 'https://www.gezondheidsraad.nl' },
  vc: { label: 'Voedingscentrum', url: 'https://www.voedingscentrum.nl' },
  issn: { label: 'ISSN-standpunt (sportvoeding)', url: 'https://jissn.biomedcentral.com' },
  efsa: { label: 'EFSA', url: 'https://www.efsa.europa.eu' },
  nih: { label: 'NIH Office of Dietary Supplements', url: 'https://ods.od.nih.gov' },
};

// side: klacht-id's uit de app die een bekende bijwerking kunnen zijn.
export const SUPPS = [
  {
    id: 'vitd', name: 'Vitamine D', evidence: 'sterk',
    what: 'Nodig voor sterke botten en spieren. Je maakt het vooral zelf aan onder invloed van zonlicht.',
    food: 'Vette vis, eieren, en (met vitamine D verrijkte) halvarine en margarine. Dagelijks 15–30 minuten buiten met hoofd en handen onbedekt.',
    caution: 'Neem niet meer dan de geadviseerde hoeveelheid; te veel vitamine D stapelt zich op. Bovengrens voor volwassenen: 100 microgram per dag.',
    side: [], sideText: 'Bij de geadviseerde dosis zelden bijwerkingen.',
    src: [SRC.gr, SRC.vc],
  },
  {
    id: 'b12', name: 'Vitamine B12', evidence: 'sterk',
    what: 'Nodig voor je bloed en zenuwstelsel. Zit vrijwel alleen in dierlijke producten.',
    food: 'Vlees, vis, zuivel en eieren. Veganisten: verrijkte producten zijn meestal niet genoeg.',
    caution: 'Een tekort ontwikkelt zich langzaam. Moe, tintelingen of een bleke huid? Laat je bloed controleren bij de huisarts.',
    side: [], sideText: 'Zelden bijwerkingen.',
    src: [SRC.vc, SRC.nih],
  },
  {
    id: 'omega3', name: 'Omega-3 (visolie of algenolie)', evidence: 'matig',
    what: 'De vetzuren EPA en DHA, goed voor hart en bloedvaten.',
    food: 'Eet 1× per week vette vis, zoals zalm, makreel of haring (Gezondheidsraad).',
    caution: 'Gebruik je bloedverdunners? Overleg dan eerst met je huisarts of apotheker.',
    side: ['misselijk', 'buik'], sideText: 'Oprispingen met vissmaak, misselijkheid of een onrustige maag. Innemen bij de maaltijd helpt vaak.',
    src: [SRC.gr, SRC.efsa],
  },
  {
    id: 'creatine', name: 'Creatine (monohydraat)', evidence: 'sterk',
    what: 'Het best onderzochte sportsupplement: meer kracht en spiermassa bij krachttraining.',
    food: 'Zit in kleine hoeveelheden in vlees en vis; met voeding haal je de effectieve hoeveelheid niet.',
    caution: 'Drink voldoende. Heb je een nieraandoening? Overleg eerst met je huisarts. Je weegt in het begin 1–2 kg meer door vocht in je spieren; dat is geen vet.',
    side: ['buik'], sideText: 'Opgeblazen gevoel of buikklachten, vooral bij grote porties tegelijk. Verdeel dan over de dag.',
    dose: '3–5 gram per dag, elke dag (ook op rustdagen). Een oplaadfase is niet nodig.',
    src: [SRC.issn, SRC.efsa],
  },
  {
    id: 'eiwit', name: 'Eiwitpoeder (wei of plantaardig)', evidence: 'sterk',
    what: 'Geen wondermiddel: gewoon een makkelijke manier om je eiwitdoel te halen.',
    food: 'Kwark, skyr, eieren, kip, vis, peulvruchten, tofu. Eerst met gewone producten proberen.',
    caution: 'Lactose-intolerant? Kies wei-isolaat of een plantaardige variant.',
    side: ['buik'], sideText: 'Opgeblazen gevoel of winderigheid, vooral bij wei-concentraat (lactose).',
    dose: '20–30 gram per portie, wanneer het je uitkomt.',
    src: [SRC.issn],
  },
  {
    id: 'vezels', name: 'Psylliumvezels', evidence: 'matig',
    what: 'Oplosbare vezels: goed voor je darmen en een verzadigd gevoel.',
    food: 'Volkoren brood, havermout, peulvruchten, groente, fruit met schil, noten.',
    caution: 'Drink er altijd een groot glas water bij. Neem medicijnen minstens 2 uur apart.',
    side: ['buik'], sideText: 'Winderig of opgeblazen, vooral in het begin. Bouw rustig op.',
    dose: 'Begin met 1 theelepel (±5 g) per dag in een groot glas water.',
    src: [SRC.vc, SRC.efsa],
  },
  {
    id: 'ijzer', name: 'IJzer', evidence: 'sterk',
    what: 'Nodig voor zuurstoftransport in je bloed. Alleen nuttig bij een aangetoond tekort.',
    food: 'Vlees, peulvruchten, volkoren, groene groente. Vitamine C bij de maaltijd helpt de opname.',
    caution: 'Neem nooit ijzer zonder bloedonderzoek: te veel ijzer is schadelijk.',
    side: ['buik', 'misselijk'], sideText: 'Verstopping, misselijkheid, buikpijn en zwarte ontlasting.',
    src: [SRC.vc, SRC.nih],
  },
  {
    id: 'magnesium', name: 'Magnesium', evidence: 'zwak',
    what: 'Wordt vaak genoemd voor slaap en spierkrampen, maar het bewijs daarvoor is zwak.',
    food: 'Noten, zaden, volkoren, peulvruchten, groene groente, pure chocolade.',
    caution: 'Bovengrens uit supplementen: 250 mg per dag (EFSA). Nierproblemen? Overleg eerst.',
    side: ['buik'], sideText: 'Diarree en buikkrampen, vooral bij magnesiumoxide en -citraat.',
    src: [SRC.efsa, SRC.nih],
  },
  {
    id: 'jodium', name: 'Jodium', evidence: 'sterk',
    what: 'Nodig voor je schildklier. In Nederland zit het vooral in brood (bakkerszout).',
    food: 'Brood met jodiumhoudend bakkerszout (meeste bakkersbrood), zuivel, eieren, vis.',
    caution: 'Niet meer dan 150 microgram per dag extra zonder overleg.',
    side: [], sideText: 'Bij normale dosis zelden bijwerkingen.',
    src: [SRC.vc],
  },
  {
    id: 'calcium', name: 'Calcium', evidence: 'matig',
    what: 'Bouwstof voor botten en tanden.',
    food: '2–3 porties zuivel per dag, of verrijkte sojadrank en -yoghurt.',
    caution: 'Liever uit voeding dan uit pillen. Niet tegelijk innemen met ijzer.',
    side: ['buik'], sideText: 'Verstopping of een opgeblazen gevoel.',
    src: [SRC.vc],
  },
  {
    id: 'cafeine', name: 'Cafeïne / pre-workout', evidence: 'sterk',
    what: 'Verbetert prestaties en alertheid. Pre-workouts bevatten vaak veel cafeïne.',
    food: 'Koffie (±80 mg per kop) werkt net zo goed als een pre-workout.',
    caution: 'Niet meer dan 400 mg per dag. Niet na 15:00 als je slecht slaapt.',
    side: ['hoofd', 'misselijk', 'moe'], sideText: 'Hoofdpijn, hartkloppingen, onrust, slechter slapen (en daardoor moe).',
    src: [SRC.efsa, SRC.issn],
  },
  {
    id: 'multi', name: 'Multivitamine', evidence: 'zwak',
    what: 'Een verzekeringspolis, maar geen vervanging van gevarieerd eten.',
    food: 'Gevarieerd eten volgens de Schijf van Vijf geeft je bijna alles wat je nodig hebt.',
    caution: 'Let op dubbelingen als je ook losse vitamines neemt (vooral vitamine D, A en ijzer).',
    side: ['misselijk'], sideText: 'Misselijk bij inname op een lege maag.',
    src: [SRC.vc],
  },
];
export const SUPP = Object.fromEntries(SUPPS.map((s) => [s.id, s]));

// Supplementen die voor de meeste mensen niet nodig zijn.
export const NOT_NEEDED = [
  ['BCAA / EAA', 'Haal je je eiwitdoel, dan voegen losse aminozuren niets toe.'],
  ['Vetverbranders', 'Geen goed bewijs; vaak veel cafeïne of soms verboden stoffen.'],
  ['Testosteron-boosters', 'Geen effect bij gezonde mannen.'],
  ['Detox-producten', 'Je lever en nieren doen dit zelf.'],
  ['Collageen voor spieren', 'Voor spieropbouw minder geschikt dan gewoon eiwit.'],
];

// ---------- Vragenlijst ----------
export const QUESTIONS = [
  { id: 'diet', label: 'Wat eet je?', opts: [['alles', 'Alles'], ['vega', 'Vegetarisch'], ['vegan', 'Veganistisch']] },
  { id: 'fish', label: 'Hoe vaak eet je vette vis (zalm, makreel, haring)?', opts: [['0', 'Bijna nooit'], ['1', '1× per week'], ['2', '2× of vaker']] },
  { id: 'dairy', label: 'Porties zuivel per dag (melk, yoghurt, kaas)?', opts: [['0', '0'], ['1', '1'], ['2', '2'], ['3', '3 of meer']] },
  { id: 'outdoor', label: 'Ben je dagelijks minstens 15–30 minuten buiten?', opts: [['ja', 'Ja'], ['weinig', 'Nee, weinig']] },
  { id: 'skin', label: 'Heb je een donkere huidskleur?', opts: [['nee', 'Nee'], ['ja', 'Ja']] },
  { id: 'meds', label: 'Gebruik je medicijnen of heb je een chronische aandoening?', opts: [['nee', 'Nee'], ['ja', 'Ja']] },
  { id: 'preg', label: 'Ben je zwanger, wil je zwanger worden of geef je borstvoeding?', opts: [['nee', 'Nee'], ['ja', 'Ja']], only: (p) => p.sex !== 'm' },
];
export const LABS = [
  { id: 'vitd', label: 'Vitamine D', unit: 'nmol/L', low: 50 },
  { id: 'ferritine', label: 'Ferritine', unit: 'µg/L', low: 30 },
  { id: 'b12', label: 'Vitamine B12', unit: 'pmol/L', low: 150 },
];

export const suppProfile = () => S.settings().suppProfile || {};
export const profileDone = () => QUESTIONS.every((q) => (q.only && !q.only(S.settings().profile || {})) || suppProfile()[q.id] != null);

// ---------- Jouw gegevens uit de app (laatste 14 dagen) ----------
export function dataContext(now = Date.now()) {
  const today = new Date(now); today.setHours(0, 0, 0, 0);
  const days = [];
  for (let i = 14; i >= 1; i--) { const d = new Date(today); d.setDate(d.getDate() - i); days.push(d.getTime()); }
  const logged = days.filter((d) => M.logsBetween(d, M.nextDay(d)).length >= 2);
  const g = M.goals().day;
  const avg = (fn) => (logged.length ? logged.reduce((s, d) => s + fn(d), 0) / logged.length : null);
  const tot = (d) => M.totals(M.logsBetween(d, M.nextDay(d)));
  const sleeps = days.map((d) => S.state.ctx.get('ctx-' + dayKey(d))?.sleep).filter((v) => v);
  const acts = S.list('act').filter((a) => a.ts >= days[0] && a.ts < today.getTime());
  return {
    loggedDays: logged.length,
    avgP: avg((d) => tot(d).p), goalP: g.p,
    avgFib: avg((d) => tot(d).fib), goalFib: g.fib,
    avgVeg: avg((d) => SC.habitsOn(d).veg),
    lateCafDays: days.filter((d) => SC.habitsOn(d).lateCaf.length).length,
    avgSleep: sleeps.length >= 3 ? sleeps.reduce((a, b) => a + b, 0) / sleeps.length : null,
    strength: acts.filter((a) => a.type === 'kracht').length / 2, // per week
    trainings: acts.length / 2,
  };
}

// ---------- Adviesregels ----------
// level: 'advies' (officieel advies voor jouw groep), 'overweeg', 'letop', 'check' (laat bloed prikken), 'info'.
// Geeft per supplement { s, level, why[], dose } of niets.
export function advice() {
  const p = S.settings().profile || {};
  const q = suppProfile();
  const labs = q.labs || {};
  const ctx = dataContext();
  const out = [];
  const add = (id, level, why, dose) => out.push({ s: SUPP[id], level, why: why.filter(Boolean), dose: dose || SUPP[id].dose || '' });

  if (p.age != null && p.age < 18) return { blocked: 'young', items: [], ctx };
  if (q.preg === 'ja') return { blocked: 'preg', items: [], ctx };
  const meds = q.meds === 'ja';

  // Vitamine D (Gezondheidsraad): 70+ 20 µg; vrouwen 50+, donkere huid of weinig buiten 10 µg.
  const lowD = labs.vitd != null && labs.vitd < 50;
  if (p.age >= 70) add('vitd', 'advies', ['Je bent 70 of ouder.'], '20 microgram per dag, het hele jaar.');
  else if (p.sex === 'v' && p.age >= 50) add('vitd', 'advies', ['Vrouwen vanaf 50 jaar krijgen dit advies.'], '10 microgram per dag, het hele jaar.');
  else if (q.skin === 'ja' || q.outdoor === 'weinig') add('vitd', 'advies', [q.skin === 'ja' ? 'Je hebt een donkere huidskleur.' : '', q.outdoor === 'weinig' ? 'Je bent weinig buiten.' : ''], '10 microgram per dag, het hele jaar.');
  if (lowD) add('vitd', 'check', [`Je vitamine D-waarde (${labs.vitd} nmol/L) is lager dan 50.`], 'Bespreek de dosis met je huisarts.');

  // B12
  if (q.diet === 'vegan') add('b12', 'advies', ['Je eet veganistisch: B12 zit vrijwel alleen in dierlijke producten.'], 'Volgens het Voedingscentrum: dagelijks een supplement, bijvoorbeeld 25–100 microgram.');
  else if (q.diet === 'vega' && +q.dairy <= 1) add('b12', 'overweeg', ['Je eet vegetarisch en weinig zuivel.'], 'Bijvoorbeeld 25–100 microgram per dag.');
  if (labs.b12 != null && labs.b12 < 150) add('b12', 'check', [`Je B12-waarde (${labs.b12} pmol/L) is laag.`], 'Bespreek dit met je huisarts.');

  // Omega-3
  if (q.fish === '0') add('omega3', 'overweeg', ['Je eet bijna nooit vette vis.', q.diet === 'vegan' || q.diet === 'vega' ? 'Kies dan algenolie (plantaardig).' : 'Eerst proberen: 1× per week vette vis.'], '250–500 mg EPA+DHA per dag.');

  // Creatine
  if (p.goal === 'spier' || ctx.strength >= 2) add('creatine', 'overweeg', [p.goal === 'spier' ? 'Je doel is spieropbouw.' : '', ctx.strength ? `Je deed de laatste 2 weken gemiddeld ${fmt(ctx.strength)}× per week krachttraining.` : '']);

  // Eiwit
  if (ctx.loggedDays >= 5 && ctx.avgP != null && ctx.goalP && ctx.avgP < 0.85 * ctx.goalP) {
    add('eiwit', 'overweeg', [`Je at de laatste 2 weken gemiddeld ${Math.round(ctx.avgP)} g eiwit per dag, je doel is ${Math.round(ctx.goalP)} g.`, 'Probeer eerst eiwitrijke producten (zie Recepten).']);
  }

  // Vezels
  if (ctx.loggedDays >= 5 && ctx.avgFib != null && ctx.goalFib && ctx.avgFib < 0.7 * ctx.goalFib) {
    add('vezels', 'overweeg', [`Je at gemiddeld ${Math.round(ctx.avgFib)} g vezels per dag, je doel is ${Math.round(ctx.goalFib)} g.`, 'Eerst: volkoren, havermout, peulvruchten en groente.']);
  }

  // IJzer: alleen met bloedwaarde
  if (labs.ferritine != null && labs.ferritine < 30) add('ijzer', 'check', [`Je ferritine (${labs.ferritine} µg/L) is laag.`], 'Neem alleen ijzer in overleg met je huisarts.');
  else if (q.diet === 'vegan' && p.sex === 'v') add('ijzer', 'check', ['Vrouwen die veganistisch eten hebben vaker een ijzertekort.'], 'Laat bij klachten (moe, duizelig) je ijzer prikken. Niet op eigen houtje slikken.');

  // Jodium en calcium bij veganisten / weinig zuivel
  if (q.diet === 'vegan') add('jodium', 'overweeg', ['Je eet veganistisch: zuivel en vis vallen weg als bron van jodium.', 'Eet je dagelijks bakkersbrood, dan krijg je meestal genoeg.'], '150 microgram per dag.');
  if (q.dairy === '0' && q.diet !== 'alles') add('calcium', 'overweeg', ['Je neemt geen zuivel.', 'Eerst: verrijkte sojadrank of -yoghurt.'], 'Aanvullen tot ±1000 mg per dag uit voeding en supplement samen.');
  else if (q.dairy === '0') add('calcium', 'info', ['Je neemt geen zuivel. Probeer 2–3 porties zuivel of verrijkte sojaproducten per dag.']);

  // Cafeïne: let op bij laat drinken of slecht slapen
  if (ctx.lateCafDays >= 3 || (ctx.avgSleep != null && ctx.avgSleep < 3 && ctx.lateCafDays)) {
    add('cafeine', 'letop', [`Je had de laatste 2 weken op ${ctx.lateCafDays} dagen cafeïne na 15:00.`, ctx.avgSleep != null ? `Je slaap scoort gemiddeld ${fmt(ctx.avgSleep)} van 5.` : '', 'Neem geen pre-workout of koffie meer in de middag.']);
  }

  // Magnesium bij slechte slaap: eerlijk over zwak bewijs
  if (ctx.avgSleep != null && ctx.avgSleep < 3) add('magnesium', 'info', [`Je slaap scoort gemiddeld ${fmt(ctx.avgSleep)} van 5.`, 'Magnesium wordt vaak aangeraden voor slaap, maar het bewijs is zwak. Begin liever met vaste bedtijden en geen cafeïne na 15:00.']);

  // Multivitamine: alleen als info bij weinig groente
  if (ctx.loggedDays >= 5 && ctx.avgVeg != null && ctx.avgVeg < 150) add('multi', 'info', [`Je at gemiddeld ${Math.round(ctx.avgVeg)} g groente per dag (doel ${SC.vegGoal()} g).`, 'Een multivitamine vervangt geen groente: probeer eerst bij elke warme maaltijd een flinke portie.']);

  // Medicijnen: alles wordt 'overleg eerst'
  const items = out.map((x) => (meds && ['advies', 'overweeg'].includes(x.level) ? { ...x, meds: true } : x));
  return { blocked: null, items, ctx, meds };
}

const fmt = (n) => (Math.round(n * 10) / 10).toString().replace('.', ',');

// ---------- Mijn supplementen ----------
export const mySupps = () => S.list('supp').sort((a, b) => (a.stop ? 1 : 0) - (b.stop ? 1 : 0) || (a.start || 0) - (b.start || 0));
export const activeOn = (day) => S.list('supp').filter((x) => x.start <= day + 864e5 - 1 && (!x.stop || x.stop > day));
export const intakesOn = (day, ref) => S.list('stake').filter((t) => t.ts >= day && t.ts < M.nextDay(day) && (!ref || t.suppRef === ref));
export const sideOf = (supp) => SUPP[supp.suppId]?.side || [];

// ---------- Vóór/na-analyse ----------
// Supplementen neem je vaak elke dag; dan zegt "wat nam je vóór een klacht" niets.
// Daarom vergelijkt de app dagen met klachten vóór en na de start (max. 14 dagen per kant).
export function beforeAfter(supp, now = Date.now()) {
  const DAY = 864e5;
  const start = new Date(supp.start); start.setHours(0, 0, 0, 0);
  const s = start.getTime();
  const end = Math.min(supp.stop || now, now);
  const afterDays = Math.floor((end - s) / DAY);
  const syms = S.list('sym');
  const firstData = Math.min(...[...S.list('log'), ...syms].map((x) => x.ts), now);
  const fd = new Date(firstData); fd.setHours(0, 0, 0, 0);
  const beforeDays = Math.floor((s - fd.getTime()) / DAY);
  const n = Math.min(14, afterDays, beforeDays);
  if (n < 5) return { ready: false, afterDays, beforeDays, need: 5 };
  const inRange = (a, b) => syms.filter((x) => x.ts >= a && x.ts < b);
  const before = inRange(s - n * DAY, s), after = inRange(s, s + n * DAY);
  const daysWith = (list, type) => new Set(list.filter((x) => !type || x.type === type).map((x) => dayKey(x.ts))).size;
  const types = [...new Set([...before, ...after].map((x) => x.type))];
  const rows = types.map((t) => ({ type: t, b: daysWith(before, t), a: daysWith(after, t) }))
    .sort((x, y) => (y.a - y.b) - (x.a - x.b));
  return { ready: true, n, any: { b: daysWith(before), a: daysWith(after) }, rows, side: sideOf(supp) };
}

// Losse innames ('zo nodig'): hoe vaak volgde binnen 6 uur een klacht?
export function intakeWindow(supp, hours = 6) {
  const takes = S.list('stake').filter((t) => t.suppRef === supp.id);
  const syms = S.list('sym');
  const hit = takes.filter((t) => syms.some((x) => x.ts > t.ts && x.ts <= t.ts + hours * 36e5));
  return { n: takes.length, hit: hit.length, hours };
}
