// Welkomstflow bij eerste gebruik (en later opnieuw te doorlopen via Meer).
import * as S from './store.js';
import * as V from './vault.js';
import { icon } from './icons.js';
import { GOALS, ACTIVITY, LOSS_PACE, GAIN_PACE, bmi, suggestTarget, computePlan, fmt } from './plan.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (v) => { const n = parseFloat(String(v ?? '').replace(',', '.')); return isNaN(n) ? null : n; };

export function openOnboarding({ onDone, again = false } = {}) {
  const st = S.settings();
  const prev = st.profile || {};
  const p = {
    name: st.name || '', goal: prev.goal || null, sex: prev.sex || null, age: prev.age ?? null, height: prev.height ?? null, weight: prev.weight ?? null,
    activity: prev.activity || 'zit', trainings: st.trainGoal ?? prev.trainings ?? 3, steps: st.stepGoal ?? 8000,
    water: Math.round(((st.waterGoal ?? 8) * (st.glassMl ?? 250)) / 100) / 10 || 2, target: prev.target ?? null, pace: prev.pace || null,
  };
  let step = 0;
  let plan = null; // berekend voorstel (stap 4), aanpasbaar
  const STEPS = ['Doel', 'Over jou', 'Gewoontes', 'Gewicht', "Macro's"];

  const el = document.createElement('div');
  el.className = 'onb';
  document.body.appendChild(el);
  document.body.classList.add('onb-open');

  const finish = async (save) => {
    if (save) {
      const glass = st.glassMl ?? 250;
      const patch = {
        onboarded: true,
        profile: { ...p, name: undefined, change: plan && !plan.skip ? plan.change : 0, updated: Date.now() },
        trainGoal: Math.max(0, Math.round(p.trainings)),
        stepGoal: Math.max(1000, Math.round(p.steps)),
        waterGoal: Math.max(1, Math.round((p.water * 1000) / glass)),
      };
      if (plan?.day && !plan.skip) patch.goals = { day: plan.day, week: {} };
      await S.setSettings(patch);
      if (V.isUnlocked() && p.weight) await V.add({ type: 'weight', ts: Date.now(), kg: Math.round(p.weight * 10) / 10 });
    } else {
      await S.setSettings({ onboarded: true });
    }
    const nm = (p.name || '').trim();
    if (nm) await S.setSettings({ name: nm.charAt(0).toUpperCase() + nm.slice(1), nameAsked: true });
    el.remove();
    document.body.classList.remove('onb-open');
    onDone?.(save);
  };

  const young = () => p.age != null && p.age < 18;
  const lowBmi = () => (bmi(p.weight, p.height) ?? 20) < 18.5;

  function view() {
    const b = bmi(p.weight, p.height);
    let body = '', canNext = true;
    if (step === 0) {
      body = `
        <h1>${again ? 'Je doelen opnieuw instellen' : 'Welkom bij Fit tracker'}</h1>
        <p class="lead">Een paar vragen, dan stel ik je doelen voor. Alles blijft op je telefoon.</p>
        <label class="lab" for="onb-name">Hoe mag ik je noemen?</label>
        <input class="field" id="onb-name" data-i="name" value="${esc(p.name || '')}" placeholder="Je voornaam" autocomplete="given-name">
        <label class="lab">Wat is je belangrijkste doel?</label>
        <div class="goalcards">${GOALS.map((g) => `<button class="goalcard ${p.goal === g.id ? 'on' : ''}" data-o="goal" data-v="${g.id}">${icon(g.icon)}<span><b>${g.label}</b><small>${g.sub}</small></span></button>`).join('')}</div>`;
      canNext = !!p.goal;
    } else if (step === 1) {
      body = `
        <h1>Over jou</h1>
        <p class="lead">Nodig om je energiebehoefte te berekenen.</p>
        <label class="lab">Geslacht</label>
        <div class="chips">${[['m', 'Man'], ['v', 'Vrouw'], ['x', 'Zeg ik liever niet']].map(([v, l]) => `<button class="chip ${p.sex === v ? 'on' : ''}" data-o="sex" data-v="${v}">${l}</button>`).join('')}</div>
        <div class="onbgrid">
          <label class="nf"><span>Leeftijd</span><input inputmode="numeric" data-i="age" value="${p.age ?? ''}" placeholder="jaar"></label>
          <label class="nf"><span>Lengte (cm)</span><input inputmode="numeric" data-i="height" value="${p.height ?? ''}" placeholder="180"></label>
          <label class="nf"><span>Gewicht (kg)</span><input inputmode="decimal" data-i="weight" value="${p.weight ?? ''}" placeholder="80"></label>
        </div>
        <label class="lab">Hoe actief ben je buiten het sporten?</label>
        <div class="goalcards">${ACTIVITY.map((a) => `<button class="goalcard small ${p.activity === a.id ? 'on' : ''}" data-o="activity" data-v="${a.id}"><span><b>${a.label}</b><small>${a.sub}</small></span></button>`).join('')}</div>
        ${young() ? '<div class="note" style="margin-top:12px">Je bent jonger dan 18. Ik bereken dan geen calorie- of gewichtsdoelen; daarvoor kun je het beste een diëtist of je huisarts raadplegen.</div>' : ''}`;
      canNext = !!p.sex && p.age >= 12 && p.age <= 100 && p.height >= 120 && p.height <= 230 && p.weight >= 35 && p.weight <= 300;
    } else if (step === 2) {
      body = `
        <h1>Gewoontes</h1>
        <p class="lead">Je weekdoelen. Je kunt ze later aanpassen onder Meer.</p>
        <label class="lab">Hoe vaak per week wil je trainen?</label>
        <div class="chips">${[0, 1, 2, 3, 4, 5, 6, 7].map((n) => `<button class="chip ${p.trainings === n ? 'on' : ''}" data-o="trainings" data-v="${n}">${n}×</button>`).join('')}</div>
        <p class="muted small" style="margin:6px 2px 0">Advies: minstens 2× per week spierversterkend, plus 150 minuten bewegen.</p>
        <div class="onbgrid two">
          <label class="nf"><span>Stappen per dag</span><input inputmode="numeric" data-i="steps" value="${p.steps}"></label>
          <label class="nf"><span>Water per dag (liter)</span><input inputmode="decimal" data-i="water" value="${String(p.water).replace('.', ',')}"></label>
        </div>
        <p class="muted small" style="margin:6px 2px 0">Advies: 8.000–10.000 stappen en ongeveer 2 liter water per dag (meer als je veel sport of het warm is).</p>`;
      canNext = p.steps > 0 && p.water > 0;
    } else if (step === 3) {
      const s = suggestTarget(p);
      if (p.target == null && s.kg != null) p.target = s.kg;
      const bmiTxt = b ? `Je BMI is <b>${fmt(b, 1)}</b>${b < 18.5 ? ' (ondergewicht)' : b < 25 ? ' (gezond)' : b < 30 ? ' (overgewicht)' : ' (obesitas)'}. BMI zegt niet alles: bij veel spiermassa ligt het vaak hoger.` : '';
      if (p.goal === 'af' || p.goal === 'spier') {
        const paces = p.goal === 'af' ? LOSS_PACE : GAIN_PACE;
        if (!p.pace) p.pace = p.goal === 'af' ? 'gemiddeld' : 'rustig';
        const pace = paces.find((x) => x.id === p.pace);
        const perWeek = (p.weight * pace.pct) / 100;
        const diff = Math.abs((p.target ?? p.weight) - p.weight);
        const weeks = perWeek ? Math.ceil(diff / perWeek) : 0;
        body = `
          <h1>Je gewichtsdoel</h1>
          <p class="lead">${bmiTxt}</p>
          ${s.warn ? `<div class="note">${esc(s.warn)}</div>` : `
          <div class="card small">${esc(s.note)}</div>
          <div class="onbgrid two">
            <label class="nf"><span>Nu (kg)</span><input disabled value="${fmt(p.weight, 1)}"></label>
            <label class="nf"><span>Streefgewicht (kg)</span><input inputmode="decimal" data-i="target" value="${p.target != null ? String(p.target).replace('.', ',') : ''}"></label>
          </div>
          <label class="lab">Tempo</label>
          <div class="chips">${paces.map((x) => `<button class="chip ${p.pace === x.id ? 'on' : ''}" data-o="pace" data-v="${x.id}">${x.label} · ${fmt((p.weight * x.pct) / 100, 2)} kg/week</button>`).join('')}</div>
          <p class="muted small" style="margin:8px 2px 0">${diff >= 0.5 ? `Met dit tempo bereik je je doel in ongeveer <b>${weeks} weken</b>.` : ''} ${p.goal === 'af' ? 'Gezond afvallen is 0,25–1% van je gewicht per week; sneller kost vaak spiermassa.' : 'Sneller aankomen levert vooral extra vet op, niet meer spier.'}</p>`}`;
        canNext = true;
      } else {
        body = `
          <h1>Je gewicht</h1>
          <p class="lead">${bmiTxt}</p>
          <div class="card small">${p.goal === 'structuur' ? 'Bij structuur inbouwen houden we je gewicht stabiel. Wil je later toch af- of aankomen, dan pas je je doel aan onder Meer.' : 'We richten je calorieën op stabiel blijven, terwijl je fitter wordt.'}</div>`;
        p.target = p.weight;
      }
    } else {
      const noCalc = young() || (p.goal === 'af' && lowBmi());
      if (noCalc) {
        plan = { skip: true };
        body = `
          <h1>Je doelen</h1>
          <div class="note">${young() ? 'Omdat je jonger bent dan 18,' : 'Omdat je BMI onder 18,5 ligt,'} geef ik geen calorie- of macro-advies. Bespreek je doelen met je huisarts of een diëtist. Je stappen-, water- en trainingsdoelen worden wel bewaard.</div>`;
      } else {
        if (!plan || plan.skip || plan.inputs !== JSON.stringify(p)) plan = { ...computePlan(p), inputs: JSON.stringify(p) };
        const d = plan.day;
        const dir = plan.change < 0 ? `een tekort van ± ${fmt(plan.tdee - d.kcal)} kcal per dag (± ${fmt(-plan.change, 2)} kg per week)` : plan.change > 0 ? `een overschot van ± ${fmt(d.kcal - plan.tdee)} kcal per dag` : 'gelijk aan je verbruik, zodat je gewicht stabiel blijft';
        const field = (k, label, unit) => `<label class="nf"><span>${label} (${unit})</span><input inputmode="numeric" data-m="${k}" value="${d[k]}"></label>`;
        body = `
          <h1>Voorstel per dag</h1>
          <p class="lead">Op basis van je antwoorden. Je kunt alles nog aanpassen.</p>
          <div class="onbgrid">${field('kcal', 'Calorieën', 'kcal')}${field('p', 'Eiwit', 'g')}${field('c', 'Koolhydraten', 'g')}${field('f', 'Vet', 'g')}${field('fib', 'Vezels', 'g')}</div>
          <div class="card small" style="margin-top:12px">
            <b class="os">Zo is het berekend</b>
            <ul class="why">
              <li>Rustverbranding ± <b>${fmt(plan.bmr)} kcal</b> (formule van Mifflin-St Jeor).</li>
              <li>Totaal verbruik ± <b>${fmt(plan.tdee)} kcal</b> per dag met je activiteit en ${p.trainings}× sporten per week.</li>
              <li>Calorieën: ${dir}.</li>
              <li>Eiwit: ${fmt(plan.pPerKg, 1)} g per kg ${plan.refKg !== Math.round(p.weight) ? `streefgewicht (${plan.refKg} kg)` : 'lichaamsgewicht'}${p.goal === 'spier' || p.goal === 'af' ? ', om spieren op te bouwen of te behouden (advies 1,6–2,2 g/kg)' : ''}.</li>
              <li>Vet: ± 27% van je calorieën; koolhydraten: de rest, als brandstof voor je trainingen.</li>
              <li>Vezels: ${d.fib} g volgens de Gezondheidsraad (30–40 g).</li>
            </ul>
          </div>
          ${plan.warn ? `<div class="note" style="margin-top:10px">${esc(plan.warn)}</div>` : ''}
          <p class="muted small" style="margin:10px 2px 0">Dit is een schatting (± 10%). Kijk na 2–3 weken naar je gewichtsverloop en stel bij. Dit is geen medisch advies; heb je een aandoening, ben je zwanger of twijfel je, overleg dan met je huisarts of een diëtist.</p>`;
      }
    }
    el.innerHTML = `
      <div class="onb-top">
        <div class="onb-steps">${STEPS.map((s, i) => `<i class="${i <= step ? 'on' : ''}"></i>`).join('')}</div>
        <button class="onb-skip" data-o="skip">${again ? 'Annuleren' : 'Overslaan'}</button>
      </div>
      <div class="onb-body">${body}</div>
      <div class="onb-foot">
        ${step > 0 ? '<button class="btn ghost" data-o="back">Terug</button>' : '<span></span>'}
        <button class="btn mint" data-o="next" ${canNext ? '' : 'disabled'}>${step === STEPS.length - 1 ? 'Doelen opslaan' : 'Volgende'}</button>
      </div>`;
  }

  el.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-o]');
    if (!b || b.disabled) return;
    const o = b.dataset.o, v = b.dataset.v;
    if (o === 'skip') {
      if (again || confirm('De welkomstvragen overslaan? Je kunt ze later alsnog invullen onder Meer.')) finish(false);
      return;
    }
    if (o === 'back') { step--; view(); el.querySelector('.onb-body').scrollTop = 0; return; }
    if (o === 'next') {
      if (step === STEPS.length - 1) { finish(true); return; }
      step++; view(); el.querySelector('.onb-body').scrollTop = 0; return;
    }
    if (o === 'trainings') p.trainings = +v;
    else if (o === 'goal') { if (p.goal !== v) { p.target = null; p.pace = null; } p.goal = v; }
    else p[o] = v;
    view();
  });
  el.addEventListener('input', (ev) => {
    const t = ev.target;
    if (t.dataset.i === 'name') { p.name = t.value.trim(); return; }
    if (t.dataset.i) {
      p[t.dataset.i] = num(t.value);
      // Alleen de knop bijwerken, zodat het toetsenbord open blijft.
      const next = el.querySelector('[data-o="next"]');
      if (step === 1) next.disabled = !(p.sex && p.age >= 12 && p.age <= 100 && p.height >= 120 && p.height <= 230 && p.weight >= 35 && p.weight <= 300);
      if (step === 2) next.disabled = !(p.steps > 0 && p.water > 0);
      if (t.dataset.i === 'weight' || t.dataset.i === 'height') { p.target = null; }
    }
    if (t.dataset.m && plan?.day) { const n = num(t.value); if (n != null) plan.day[t.dataset.m] = Math.round(n); }
  });
  el.addEventListener('change', (ev) => { if (ev.target.dataset.i && (step === 1 || step === 3)) view(); });
  view();
}
