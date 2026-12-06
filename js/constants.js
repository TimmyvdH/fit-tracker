import { icon } from './icons.js';
// Vaste lijsten: categorieën, klachten, startproducten.

export const CATS = [
  { id: 'brood', label: 'Brood & granen', e: '🍞' },
  { id: 'zuivel', label: 'Zuivel', e: '🧀' },
  { id: 'vlees', label: 'Vlees, vis & ei', e: '🍗' },
  { id: 'vega', label: 'Vega & peulvruchten', e: '🫘' },
  { id: 'groente', label: 'Groente', e: '🥦' },
  { id: 'fruit', label: 'Fruit', e: '🍎' },
  { id: 'zetmeel', label: 'Aardappel, pasta & rijst', e: '🍝' },
  { id: 'zoet', label: 'Snoep, koek & gebak', e: '🍪' },
  { id: 'snack', label: 'Snacks & chips', e: '🍟' },
  { id: 'fastfood', label: 'Fastfood', e: '🍔' },
  { id: 'kant', label: 'Kant-en-klaar', e: '🍲' },
  { id: 'noten', label: 'Noten & zaden', e: '🥜' },
  { id: 'koffie', label: 'Koffie & thee', e: '☕' },
  { id: 'fris', label: 'Frisdrank & sap', e: '🥤' },
  { id: 'alcohol', label: 'Alcohol', e: '🍷' },
  { id: 'water', label: 'Water', e: '💧' },
  { id: 'overig', label: 'Overig', e: '🍽️' },
];
export const CAT = Object.fromEntries(CATS.map((c) => [c.id, c]));

export const SYMS = [
  { id: 'dip', label: 'Energiedip', e: '🪫' },
  { id: 'buik', label: 'Buikpijn / opgeblazen', e: '😣' },
  { id: 'moe', label: 'Moe', e: '😴' },
  { id: 'hoofd', label: 'Hoofdpijn', e: '🤕' },
  { id: 'misselijk', label: 'Misselijk', e: '🤢' },
  { id: 'anders', label: 'Anders', e: '⚠️' },
];
export const SYM = Object.fromEntries(SYMS.map((s) => [s.id, s]));

export const SEV = ['', 'licht', 'merkbaar', 'vervelend', 'flink', 'heftig'];

// Activiteiten. train: telt als training; alles telt mee als beweegminuten.
export const ACTS = [
  { id: 'kracht', label: 'Krachttraining', e: '🏋️', train: true },
  { id: 'hardlopen', label: 'Hardlopen', e: '🏃', train: true },
  { id: 'fietsen', label: 'Fietsen', e: '🚴', train: true },
  { id: 'cardio', label: 'Cardio / HIIT', e: '🔥', train: true },
  { id: 'zwemmen', label: 'Zwemmen', e: '🏊', train: true },
  { id: 'sport', label: 'Sport / team', e: '⚽', train: true },
  { id: 'yoga', label: 'Yoga / mobiliteit', e: '🧘', train: true },
  { id: 'wandelen', label: 'Wandelen', e: '🚶', train: false },
  { id: 'anders', label: 'Anders', e: '✨', train: true },
];
export const ACT = Object.fromEntries(ACTS.map((a) => [a.id, a]));
export const INTENS = ['', 'Licht', 'Gemiddeld', 'Zwaar'];

// Notitie-suggesties bij een klacht: eerst per soort, daarna algemeen.
export const SYM_NOTES = {
  dip: ['Na de lunch', 'Na iets zoets', 'Middagdip', 'Lang niet gegeten'],
  buik: ['Na het eten', 'Opgeblazen', 'Krampen', 'Winderig', 'Zuurbranden', 'Diarree', 'Verstopping'],
  moe: ['Kort geslapen', 'Na sporten', 'Lang niet gegeten'],
  hoofd: ['Weinig gedronken', 'Veel schermwerk', 'Spanning nek/schouders'],
  misselijk: ['Na het eten', 'Lege maag'],
  anders: [],
};
export const COMMON_NOTES = ['Druk / stress', 'Slecht geslapen', 'Weinig water gedronken', 'Snel gegeten', 'Grote maaltijd', 'Veel koffie', 'Alcohol gisteren', 'Weinig bewogen'];

// Macro's. kind: 'max' = niet overschrijden, 'min' = minimaal halen.
export const MACROS = [
  { id: 'kcal', label: 'Calorieën', short: 'kcal', unit: 'kcal', kind: 'max' },
  { id: 'p', label: 'Eiwit', short: 'E', unit: 'g', kind: 'min' },
  { id: 'c', label: 'Koolhydraten', short: 'K', unit: 'g', kind: 'max' },
  { id: 'f', label: 'Vet', short: 'V', unit: 'g', kind: 'max' },
  { id: 'fib', label: 'Vezels', short: 'Vz', unit: 'g', kind: 'min' },
];
export const MACRO = Object.fromEntries(MACROS.map((m) => [m.id, m]));
export const DEFAULT_GOALS = { kcal: 2200, p: 140, c: 250, f: 70, fib: 30 };

export const MEALS = [
  { id: 'ontbijt', label: 'Ontbijt', e: '🌅' },
  { id: 'lunch', label: 'Lunch', e: '🥪' },
  { id: 'diner', label: 'Diner', e: '🍽️' },
  { id: 'snack', label: 'Tussendoor', e: '🍎' },
  { id: 'drinken', label: 'Drinken', e: '🥤' },
];
export const MEAL = Object.fromEntries(MEALS.map((m) => [m.id, m]));

// Dranken: categorieën die standaard als 'Drinken' worden gelogd (niet als maaltijd).
export const DRINK_CATS = ['fris', 'koffie', 'alcohol', 'water'];
export const isDrink = (food) => !!food && (DRINK_CATS.includes(food.cat) || food.unit === 'ml');

// Standaardportie per categorie, als een product zelf geen portie heeft.
export const CAT_PORTION = {
  brood: { name: 'boterham', amount: 35 },
  zuivel: { name: 'schaaltje', amount: 150 },
  vlees: { name: 'portie', amount: 100 },
  vega: { name: 'portie', amount: 100 },
  groente: { name: 'portie', amount: 150 },
  fruit: { name: 'stuk', amount: 130 },
  zetmeel: { name: 'portie', amount: 200 },
  zoet: { name: 'stuk', amount: 30 },
  snack: { name: 'handje', amount: 30 },
  noten: { name: 'handje', amount: 25 },
  koffie: { name: 'kopje', amount: 150 },
  fris: { name: 'glas', amount: 250 },
  alcohol: { name: 'glas', amount: 250 },
  water: { name: 'glas', amount: 250 },
};

// Geschatte voedingswaarden per 100 g/ml voor de startproducten (pas aan naar je eigen producten).
// [eenheid, kcal, eiwit, koolh, vet, vezels, portienaam, portie in g/ml]
export const SEED_NUTR = {
  'Koffie': ['ml', 2, 0.1, 0, 0, 0, 'kopje', 125], 'Koffie met melk': ['ml', 15, 0.8, 1.2, 0.7, 0, 'kopje', 150],
  'Thee': ['ml', 1, 0, 0.2, 0, 0, 'mok', 250], 'Water': ['ml', 0, 0, 0, 0, 0, 'glas', 250],
  'Boterham met kaas': ['g', 280, 15, 27, 12, 4, 'boterham', 55], 'Boterham met pindakaas': ['g', 330, 12, 30, 17, 5, 'boterham', 50],
  'Boterham met hagelslag': ['g', 300, 8, 50, 7, 4, 'boterham', 45], 'Broodje (lunch)': ['g', 260, 11, 33, 9, 3, 'broodje', 120],
  'Havermout': ['g', 370, 13, 60, 7, 10, 'portie droog', 50], 'Muesli': ['g', 370, 10, 60, 8, 8, 'portie', 50],
  'Yoghurt / kwark': ['g', 60, 6, 4, 2, 0, 'schaaltje', 150], 'Melk': ['ml', 47, 3.5, 4.8, 1.5, 0, 'glas', 200],
  'Kaas (blokje)': ['g', 360, 25, 0, 29, 0, 'blokje', 20], 'Ei': ['g', 140, 12.5, 0.5, 9.5, 0, 'ei', 55],
  'Kip': ['g', 165, 31, 0, 4, 0, 'portie', 120], 'Vis': ['g', 150, 22, 0, 6, 0, 'portie', 125], 'Gehakt': ['g', 240, 18, 0, 18, 0, 'portie', 100],
  'Salade': ['g', 20, 1.3, 2.5, 0.3, 1.5, 'bakje', 100], 'Groente (warm)': ['g', 30, 2, 4, 0.3, 2.5, 'portie', 200],
  'Soep': ['ml', 40, 2, 5, 1.5, 1, 'kom', 250], 'Appel': ['g', 55, 0.3, 12, 0.2, 2, 'appel', 150], 'Banaan': ['g', 95, 1.1, 21, 0.3, 2, 'banaan', 120],
  'Aardappelen': ['g', 80, 2, 17, 0.1, 1.5, 'portie', 200], 'Pasta': ['g', 150, 5.5, 29, 1, 1.8, 'portie gekookt', 200],
  'Rijst': ['g', 130, 2.7, 28, 0.3, 0.4, 'portie gekookt', 180], 'Koek': ['g', 450, 6, 68, 17, 2, 'koekje', 15],
  'Chocolade': ['g', 540, 7, 55, 32, 3, 'reep', 25], 'Snoep': ['g', 340, 3, 80, 0, 0, 'zakje', 25], 'Chips': ['g', 530, 6, 52, 33, 4, 'zakje', 25],
  'Pizza': ['g', 250, 11, 30, 9, 2, 'halve pizza', 175], 'Noten': ['g', 600, 20, 12, 52, 8, 'handje', 25],
  'Frisdrank': ['ml', 42, 0, 10.6, 0, 0, 'blikje', 330], 'Energiedrank': ['ml', 45, 0, 11, 0, 0, 'blikje', 250],
  'Sinaasappelsap': ['ml', 45, 0.7, 10, 0.1, 0.2, 'glas', 200], 'Bier': ['ml', 43, 0.4, 3.5, 0, 0, 'glas', 250], 'Wijn': ['ml', 75, 0, 2.5, 0, 0, 'glas', 125],
};

// Kenmerken die los van de categorie vaak met klachten te maken hebben.
export const TAGS = [
  { id: 'gluten', label: 'Gluten', e: '🌾' },
  { id: 'lactose', label: 'Melk / lactose', e: '🥛' },
  { id: 'cafeine', label: 'Cafeïne', e: '⚡' },
  { id: 'suiker', label: 'Veel suiker', e: '🍬' },
  { id: 'vet', label: 'Vet / gefrituurd', e: '🧈' },
  { id: 'pittig', label: 'Pittig', e: '🌶️' },
  { id: 'uiknoflook', label: 'Ui / knoflook', e: '🧅' },
  { id: 'peul', label: 'Peulvruchten', e: '🫘' },
  { id: 'zoetstof', label: 'Zoetstoffen', e: '🧪' },
  { id: 'soja', label: 'Soja', e: '🌱' },
  { id: 'ei', label: 'Ei', e: '🥚' },
  { id: 'noten', label: 'Noten / pinda', e: '🥜' },
];
export const TAG = Object.fromEntries(TAGS.map((t) => [t.id, t]));

// Standaardkenmerken voor de startproducten.
export const SEED_TAGS = {
  'Koffie': ['cafeine'], 'Koffie met melk': ['cafeine', 'lactose'], 'Thee': ['cafeine'],
  'Boterham met kaas': ['gluten', 'lactose'], 'Boterham met pindakaas': ['gluten', 'noten'],
  'Boterham met hagelslag': ['gluten', 'suiker'], 'Broodje (lunch)': ['gluten'], 'Havermout': ['gluten'],
  'Muesli': ['gluten', 'suiker'], 'Yoghurt / kwark': ['lactose'], 'Melk': ['lactose'], 'Kaas (blokje)': ['lactose', 'vet'],
  'Ei': ['ei'], 'Pasta': ['gluten'], 'Koek': ['gluten', 'suiker'], 'Chocolade': ['suiker', 'vet', 'lactose'],
  'Snoep': ['suiker'], 'Chips': ['vet'], 'Pizza': ['gluten', 'lactose', 'vet'], 'Noten': ['noten'],
  'Frisdrank': ['suiker'], 'Energiedrank': ['cafeine', 'suiker'], 'Sinaasappelsap': ['suiker'], 'Bier': ['gluten'],
};

export const SEED_FOODS = [
  ['Koffie', 'koffie'], ['Koffie met melk', 'koffie'], ['Thee', 'koffie'], ['Water', 'water'],
  ['Boterham met kaas', 'brood'], ['Boterham met pindakaas', 'brood'], ['Boterham met hagelslag', 'brood'],
  ['Broodje (lunch)', 'brood'], ['Havermout', 'brood'], ['Muesli', 'brood'],
  ['Yoghurt / kwark', 'zuivel'], ['Melk', 'zuivel'], ['Kaas (blokje)', 'zuivel'],
  ['Ei', 'vlees'], ['Kip', 'vlees'], ['Vis', 'vlees'], ['Gehakt', 'vlees'],
  ['Salade', 'groente'], ['Groente (warm)', 'groente'], ['Soep', 'groente'],
  ['Appel', 'fruit'], ['Banaan', 'fruit'],
  ['Aardappelen', 'zetmeel'], ['Pasta', 'zetmeel'], ['Rijst', 'zetmeel'],
  ['Koek', 'zoet'], ['Chocolade', 'zoet'], ['Snoep', 'zoet'],
  ['Chips', 'snack'], ['Pizza', 'fastfood'], ['Noten', 'noten'],
  ['Frisdrank', 'fris'], ['Energiedrank', 'fris'], ['Sinaasappelsap', 'fris'],
  ['Bier', 'alcohol'], ['Wijn', 'alcohol'],
];

// ---------- Iconen (variant C) ----------
// Lijn-iconen alleen waar ze helpen herkennen: categorieën, klachten en trainingen. Kenmerken en maaltijden zonder icoon.
const CAT_ICON = { brood: 'croissant', zuivel: 'milk', vlees: 'beef', vega: 'bean', groente: 'carrot', fruit: 'apple', zetmeel: 'cooking-pot', zoet: 'cookie', snack: 'popcorn', fastfood: 'pizza', kant: 'soup', noten: 'nut', koffie: 'coffee', fris: 'cup-soda', alcohol: 'wine', water: 'glass-water', overig: 'utensils-crossed' };
const SYM_ICON = { dip: 'battery-low', buik: 'frown', moe: 'moon', hoofd: 'brain', misselijk: 'annoyed', anders: 'circle-help' };
const ACT_ICON = { kracht: 'dumbbell', hardlopen: 'timer', fietsen: 'bike', cardio: 'heart-pulse', zwemmen: 'waves', sport: 'trophy', yoga: 'person-standing', wandelen: 'footprints', anders: 'sparkles' };
CATS.forEach((c) => (c.e = icon(CAT_ICON[c.id] || 'utensils-crossed')));
SYMS.forEach((s) => (s.e = icon(SYM_ICON[s.id] || 'circle-dot')));
ACTS.forEach((a) => (a.e = icon(ACT_ICON[a.id] || 'sparkles')));
TAGS.forEach((t) => (t.e = ''));
MEALS.forEach((m) => (m.e = ''));
export const CUSTOM_SYM_ICON = icon('circle-dot');