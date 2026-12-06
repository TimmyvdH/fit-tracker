// Berekeningen voor de welkomstflow: energiebehoefte, gezond gewichtsdoel en macro's.
// Gebaseerd op gangbare, onderbouwde richtlijnen. Het blijven schattingen (± 10%):
// evalueer na 2–3 weken op basis van je gewichtsverloop.

export const GOALS = [
  { id: 'spier', label: 'Spieropbouw', sub: 'Sterker worden en spiermassa opbouwen', icon: 'dumbbell' },
  { id: 'af', label: 'Afvallen', sub: 'Vet verliezen en spieren behouden', icon: 'heart-pulse' },
  { id: 'structuur', label: 'Structuur inbouwen', sub: 'Regelmaat in eten, bewegen en slapen', icon: 'calendar-days' },
  { id: 'houden', label: 'Op gewicht blijven', sub: 'Fitter worden zonder af of aan te komen', icon: 'trophy' },
];

export const ACTIVITY = [
  { id: 'zit', label: 'Vooral zittend', sub: 'Kantoor, weinig lopen', pal: 1.2 },
  { id: 'licht', label: 'Licht actief', sub: 'Veel staan of lopen', pal: 1.3 },
  { id: 'actief', label: 'Actief', sub: 'Fysiek werk', pal: 1.45 },
];

// Tempo's als percentage van je lichaamsgewicht per week.
export const LOSS_PACE = [
  { id: 'rustig', label: 'Rustig', pct: 0.25 },
  { id: 'gemiddeld', label: 'Gemiddeld (aanbevolen)', pct: 0.5 },
  { id: 'stevig', label: 'Stevig', pct: 0.75 },
];
export const GAIN_PACE = [
  { id: 'rustig', label: 'Rustig (aanbevolen)', pct: 0.25 },
  { id: 'gemiddeld', label: 'Gemiddeld', pct: 0.4 },
];

export const bmi = (kg, cm) => (kg && cm ? kg / (cm / 100) ** 2 : null);

// Mifflin-St Jeor (meest gebruikte formule voor rustverbranding).
export function bmr({ sex, age, height, weight }) {
  const base = 10 * weight + 6.25 * height - 5 * age;
  if (sex === 'm') return base + 5;
  if (sex === 'v') return base - 161;
  return base - 78; // gemiddelde als je het liever niet zegt
}

// Totale energiebehoefte: rustverbranding × activiteitsniveau (+ sporten).
export function tdee(p) {
  const act = ACTIVITY.find((a) => a.id === p.activity)?.pal ?? 1.2;
  const pal = Math.min(1.9, act + 0.05 * (p.trainings || 0));
  return { tdee: bmr(p) * pal, pal };
}

// Gezond streefgewicht voorstellen.
export function suggestTarget(p) {
  const b = bmi(p.weight, p.height);
  const kgAt = (x) => x * (p.height / 100) ** 2;
  if (p.goal === 'af') {
    if (b < 18.5) return { kg: null, warn: 'Je BMI is lager dan 18,5. Afvallen raad ik dan niet aan; overleg met je huisarts of een diëtist.' };
    // Eerste mijlpaal: 5–10% lichter geeft al aantoonbare gezondheidswinst; niet onder BMI 22.
    const tenPct = p.weight * 0.92;
    const floor = kgAt(22);
    const kg = Math.max(tenPct, floor);
    const tooClose = kg >= p.weight - 0.5;
    return {
      kg: tooClose ? null : Math.round(kg * 2) / 2,
      note: tooClose
        ? 'Je gewicht zit al in een gezond bereik. Kies liever Op gewicht blijven of Spieropbouw, of stel zelf een klein doel.'
        : `Een eerste doel van ongeveer 8% lichter (5–10% geeft al duidelijke gezondheidswinst). Een gezond BMI ligt tussen 18,5 en 25: voor jouw lengte is dat ${fmt(kgAt(18.5))}–${fmt(kgAt(25))} kg.`,
    };
  }
  if (p.goal === 'spier') {
    if (b >= 30) return { kg: p.weight, note: 'Met je huidige BMI raad ik aan eerst op gewicht te blijven of licht af te vallen terwijl je traint ("recomp"): je bouwt dan toch spier op.' };
    return { kg: Math.round((p.weight + 3) * 2) / 2, note: 'Ongeveer +3 kg in 3 tot 4 maanden is een gezond tempo voor vooral spiermassa en weinig vet.' };
  }
  return { kg: p.weight, note: 'Je streefgewicht is je huidige gewicht.' };
}

// Dagelijkse doelen berekenen.
export function computePlan(p) {
  const { tdee: t, pal } = tdee(p);
  const b = bmi(p.weight, p.height);
  const base = bmr(p);
  let kcal = t, change = 0, warn = '';
  if (p.goal === 'af' && b >= 18.5) {
    const pace = LOSS_PACE.find((x) => x.id === p.pace) || LOSS_PACE[1];
    change = -(p.weight * pace.pct) / 100; // kg per week
    let deficit = (-change * 7700) / 7;
    deficit = Math.min(deficit, t * 0.25); // maximaal 25% onder je behoefte
    kcal = t - deficit;
    const min = p.sex === 'm' ? 1500 : 1200;
    if (kcal < Math.max(base, min)) { kcal = Math.max(base, min); warn = 'Je calorieën zijn begrensd op je rustverbranding: lager eten is niet verstandig zonder begeleiding.'; }
  } else if (p.goal === 'spier' && b < 30) {
    const pace = GAIN_PACE.find((x) => x.id === p.pace) || GAIN_PACE[0];
    change = (p.weight * pace.pct) / 100;
    kcal = t + Math.min(400, Math.max(150, ((change * 7700) / 7) * 0.6)); // klein overschot: vooral spier, weinig vet
  }
  // Eiwit: per kg lichaamsgewicht; bij een hoog BMI per kg 'referentiegewicht' (BMI 25).
  const refKg = b >= 30 ? 25 * (p.height / 100) ** 2 : p.weight;
  const pPerKg = p.goal === 'spier' || p.goal === 'af' ? 1.8 : 1.4;
  const protein = refKg * pPerKg;
  // Vet: ± 27% van je calorieën, minimaal 0,6 g/kg.
  const fat = Math.max((kcal * 0.27) / 9, refKg * 0.6);
  // Koolhydraten: de rest.
  const carbs = Math.max(50, (kcal - protein * 4 - fat * 9) / 4);
  const fiber = p.sex === 'm' ? 40 : p.sex === 'v' ? 30 : 35;
  const r = (x, s = 5) => Math.round(x / s) * s;
  return {
    bmr: Math.round(base), tdee: Math.round(t), pal: Math.round(pal * 100) / 100, change,
    day: { kcal: r(kcal, 10), p: r(protein), c: r(carbs), f: r(fat), fib: fiber },
    pPerKg, refKg: Math.round(refKg), warn,
  };
}

export const fmt = (n, d = 0) => Number(n).toLocaleString('nl-NL', { maximumFractionDigits: d });
