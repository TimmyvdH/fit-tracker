// Open Food Facts: productgegevens bij een barcode. Alleen de barcode wordt verstuurd.

const FIELDS = 'product_name,product_name_nl,generic_name_nl,brands,quantity,product_quantity_unit,serving_size,serving_quantity,packaging_tags,categories_tags,allergens_tags,traces_tags,ingredients_analysis_tags,additives_tags,nutriments';

export async function lookupBarcode(code) {
  const url = `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json?fields=${FIELDS}`;
  let res;
  try {
    res = await fetch(url, { headers: { Accept: 'application/json' } });
  } catch {
    throw new Error('Geen verbinding met Open Food Facts.');
  }
  if (res.status === 404) return null;
  if (!res.ok) throw new Error('Open Food Facts gaf een fout (' + res.status + ').');
  const data = await res.json();
  if (data.status !== 1 || !data.product) return null;
  const p = data.product;
  const name = (p.product_name_nl || p.product_name || p.generic_name_nl || '').trim();
  const brand = (p.brands || '').split(',')[0].trim();
  const cats = p.categories_tags || [];
  const n = p.nutriments || {};
  const cat = guessCat(cats);
  const qty = String(p.quantity || '').toLowerCase();
  const unit = p.product_quantity_unit === 'ml' || /\d\s*(ml|cl|l)\b/.test(qty) || ['fris', 'koffie', 'alcohol', 'water'].includes(cat) ? 'ml' : 'g';
  const num = (v) => (v == null || v === '' || isNaN(+v) ? null : Math.round(+v * 10) / 10);
  const kcal = num(n['energy-kcal_100g']) ?? (n['energy-kj_100g'] != null ? Math.round(n['energy-kj_100g'] / 4.184) : null);
  const serving = num(p.serving_quantity);
  const pack = packUnit(qty, unit, cat, p.packaging_tags || []);
  // Groente/fruit/peulvruchten per 100 g: opgegeven door de fabrikant, anders de schatting
  // van Open Food Facts op basis van de ingrediënten. Bij fruit en sap telt het als fruit.
  const declared = num(n['fruits-vegetables-legumes_100g'] ?? n['fruits-vegetables-nuts_100g']);
  const estimate = num(n['fruits-vegetables-legumes-estimate-from-ingredients_100g'] ?? n['fruits-vegetables-nuts-estimate-from-ingredients_100g']);
  const fv = declared ?? estimate;
  const asFruit = ['fruit', 'fris'].includes(cat);
  const noFV = ['alcohol', 'koffie', 'water'].includes(cat); // bier is geen groente
  return {
    name: cleanName(name),
    brand,
    quantity: p.quantity || '',
    cat,
    unit,
    tags: guessTags(p, cats),
    nutr: {
      kcal,
      p: num(n.proteins_100g),
      c: num(n.carbohydrates_100g),
      f: num(n.fat_100g),
      fib: num(n.fiber_100g),
      sug: num(n.sugars_100g),
      veg: fv != null && !asFruit && !noFV ? fv : null,
      fruit: fv != null && asFruit && !noFV ? fv : null,
      fvEst: fv != null && declared == null,
    },
    // Eén blikje/flesje/stuk gaat voor; anders de portie van de fabrikant.
    portion: pack || (serving ? { name: 'portie' + (p.serving_size ? ` (${p.serving_size})` : ''), amount: serving } : null),
  };
}

// "Bavaria Pilsener 6-pack" → "Bavaria Pilsener": verpakkingsaanduidingen uit de naam.
function cleanName(s) {
  return s
    .replace(/\(?\b\d+\s*[x×]\s*[\d.,]+\s*(ml|cl|l|g|kg)\b\)?/gi, '')
    .replace(/\b\d+[\s-]*(pack|pak|stuks?|blikken|flessen)\b/gi, '')
    .replace(/\b(multipack|sixpack|six-pack|tray|krat)\b/gi, '')
    .replace(/\s{2,}/g, ' ').replace(/[\s,·-]+$/, '').trim() || s;
}

const toBase = (v, u) => {
  const n = parseFloat(String(v).replace(',', '.'));
  if (isNaN(n)) return null;
  return { ml: n, cl: n * 10, l: n * 1000, g: n, kg: n * 1000 }[u] ?? null;
};

// Portie van één eenheid: bij "6 x 33 cl" is dat 330 ml; bij een losse drank tot 1 liter het hele blikje/flesje.
function packUnit(qty, unit, cat, packaging) {
  const drink = unit === 'ml';
  const pk = packaging.join(' ');
  const what = /can|blik/.test(pk) ? 'blikje' : /bottle|fles/.test(pk) ? 'flesje' : drink ? (cat === 'alcohol' || cat === 'fris' ? 'blikje/flesje' : 'flesje') : 'stuk';
  let m = qty.match(/(\d+)\s*[x×]\s*([\d.,]+)\s*(ml|cl|l|g|kg)\b/);
  if (m) {
    const a = toBase(m[2], m[3]);
    if (a) return { name: what, amount: Math.round(a) };
  }
  m = qty.match(/^\s*([\d.,]+)\s*(ml|cl|l)\b/);
  if (drink && m) {
    const a = toBase(m[1], m[2]);
    if (a && a <= 1000) return { name: what, amount: Math.round(a) };
  }
  return null;
}

const CAT_RULES = [
  ['alcohol', ['alcoholic-beverages', 'beers', 'wines', 'spirits']],
  ['koffie', ['coffees', 'teas', 'coffee-drinks', 'tea-based-beverages']],
  ['water', ['waters', 'mineral-waters']],
  ['fris', ['sodas', 'juices', 'fruit-juices', 'energy-drinks', 'soft-drinks', 'sweetened-beverages', 'iced-teas']],
  ['zuivel', ['dairies', 'cheeses', 'yogurts', 'milks', 'fermented-milk-products', 'desserts-lacte']],
  ['noten', ['nuts', 'peanuts', 'seeds', 'nut-butters', 'peanut-butters']],
  ['zoet', ['biscuits', 'cakes', 'chocolates', 'confectioneries', 'candies', 'sweet-snacks', 'pastries', 'spreads-sweet', 'sweet-spreads', 'ice-creams']],
  ['snack', ['chips', 'crisps', 'salty-snacks', 'appetizers', 'popcorn']],
  ['fastfood', ['fast-food', 'burgers', 'hamburgers', 'french-fries', 'fries', 'kebabs', 'hot-dogs', 'chicken-nuggets']],
  ['kant', ['meals', 'prepared-meals', 'ready-meals', 'microwave-meals', 'frozen-meals', 'pizzas', 'sandwiches', 'salads-meals']],
  ['brood', ['breads', 'breakfast-cereals', 'cereals-and-their-products', 'crackers', 'rusks', 'flakes', 'oat']],
  ['zetmeel', ['pastas', 'rices', 'potatoes', 'noodles']],
  ['vega', ['legumes', 'plant-based-foods-and-beverages-meat-alternatives', 'meat-analogues', 'tofu', 'hummus']],
  ['vlees', ['meats', 'fishes', 'seafood', 'eggs', 'poultries', 'sausages', 'hams']],
  ['fruit', ['fruits', 'dried-fruits', 'fruit-based']],
  ['groente', ['vegetables', 'soups', 'salads', 'vegetable-based']],
];

function guessCat(tags) {
  const plain = tags.map((t) => t.replace(/^[a-z]{2}:/, ''));
  for (const [cat, keys] of CAT_RULES) if (plain.some((t) => keys.some((k) => t === k || t.startsWith(k + '-') || t.endsWith('-' + k)))) return cat;
  return 'overig';
}

function guessTags(p, cats) {
  const al = [...(p.allergens_tags || [])].map((t) => t.replace(/^[a-z]{2}:/, ''));
  const out = new Set();
  if (al.includes('gluten')) out.add('gluten');
  if (al.includes('milk')) out.add('lactose');
  if (al.includes('soybeans')) out.add('soja');
  if (al.includes('eggs')) out.add('ei');
  if (al.includes('nuts') || al.includes('peanuts')) out.add('noten');
  const n = p.nutriments || {};
  if ((n.sugars_100g ?? 0) >= 15) out.add('suiker');
  if ((n.fat_100g ?? 0) >= 20) out.add('vet');
  const adds = (p.additives_tags || []).join(' ');
  if (/e950|e951|e952|e954|e955|e960|e961|e962|e965|e966|e967|e968/.test(adds)) out.add('zoetstof');
  const plain = cats.map((t) => t.replace(/^[a-z]{2}:/, '')).join(' ');
  if (/coffee|energy-drinks|colas|teas/.test(plain)) out.add('cafeine');
  if (/legumes|beans|lentils|chickpeas|hummus/.test(plain)) out.add('peul');
  return [...out];
}
