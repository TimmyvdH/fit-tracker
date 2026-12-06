// Receptenbibliotheek. Voedingswaarden per 100 g/ml zijn afgeronde gemiddelden van gangbare
// supermarktproducten (NEVO-niveau). Macro's per recept worden hieruit berekend.

// key: [naam, categorie, eenheid, kcal, eiwit, koolh, vet, vezels, kenmerken, vlees/vis?, portie [naam, g]]
const I = {
  havermout: ['Havermout', 'brood', 'g', 370, 13, 59, 7, 10, ['gluten']],
  granola: ['Granola', 'brood', 'g', 450, 9, 62, 17, 6, ['gluten', 'suiker']],
  brood: ['Volkoren brood', 'brood', 'g', 240, 10, 40, 3.5, 7, ['gluten'], false, ['snee', 35]],
  wrap: ['Volkoren wrap', 'brood', 'g', 310, 10, 48, 7, 6, ['gluten'], false, ['wrap', 40]],
  crackers: ['Volkoren crackers', 'brood', 'g', 400, 12, 62, 9, 10, ['gluten']],
  rijstwafel: ['Rijstwafel', 'brood', 'g', 380, 8, 80, 3, 3, [], false, ['rijstwafel', 10]],
  kwark: ['Magere kwark', 'zuivel', 'g', 59, 10, 3.8, 0.2, 0, ['lactose']],
  skyr: ['Skyr', 'zuivel', 'g', 63, 11, 4, 0.2, 0, ['lactose']],
  gyoghurt: ['Griekse yoghurt 0%', 'zuivel', 'g', 60, 10, 4, 0.2, 0, ['lactose']],
  huttenkase: ['Hüttenkäse', 'zuivel', 'g', 98, 12, 3, 4.3, 0, ['lactose']],
  melk: ['Melk', 'zuivel', 'ml', 46, 3.5, 4.7, 1.5, 0, ['lactose']],
  feta: ['Feta', 'zuivel', 'g', 265, 14, 1, 22, 0, ['lactose', 'vet']],
  kaas: ['Geraspte kaas 30+', 'zuivel', 'g', 300, 28, 0, 20, 0, ['lactose']],
  hardekaas: ['Italiaanse harde kaas', 'zuivel', 'g', 400, 35, 0, 28, 0, ['lactose']],
  whey: ['Eiwitpoeder (whey)', 'zuivel', 'g', 380, 78, 8, 5, 0, ['lactose']],
  ei: ['Ei', 'vlees', 'g', 140, 12.5, 0.5, 9.5, 0, ['ei'], false, ['ei', 55]],
  kip: ['Kipfilet', 'vlees', 'g', 110, 23, 0, 1.7, 0, [], true],
  kipbeleg: ['Kipfilet (beleg)', 'vlees', 'g', 105, 21, 1, 1.5, 0, [], true],
  kalkoen: ['Kalkoenfilet', 'vlees', 'g', 105, 24, 0, 1, 0, [], true],
  gehakt: ['Rundergehakt mager', 'vlees', 'g', 135, 21, 0, 5.5, 0, [], true],
  biefreep: ['Runderreepjes', 'vlees', 'g', 130, 22, 0, 4.5, 0, [], true],
  zalm: ['Zalmfilet', 'vlees', 'g', 200, 20, 0, 13, 0, [], true],
  gerooktezalm: ['Gerookte zalm', 'vlees', 'g', 180, 22, 0, 10, 0, [], true],
  tonijn: ['Tonijn in water', 'vlees', 'g', 105, 24, 0, 1, 0, [], true, ['blikje', 110]],
  kabeljauw: ['Kabeljauwfilet', 'vlees', 'g', 80, 18, 0, 0.7, 0, [], true],
  garnalen: ['Garnalen', 'vlees', 'g', 75, 17, 0, 1, 0, [], true],
  tofu: ['Tofu', 'vega', 'g', 125, 13, 1.5, 7.5, 1, ['soja']],
  kikkererwten: ['Kikkererwten (blik)', 'vega', 'g', 120, 7, 16, 2.5, 5, ['peul']],
  linzen: ['Rode linzen (droog)', 'vega', 'g', 340, 24, 50, 1.5, 11, ['peul']],
  zwartebonen: ['Zwarte bonen (blik)', 'vega', 'g', 110, 7, 15, 0.5, 7, ['peul']],
  kidney: ['Kidneybonen (blik)', 'vega', 'g', 105, 8, 14, 0.5, 6, ['peul']],
  edamame: ['Edamame', 'vega', 'g', 120, 11, 6, 5, 5, ['soja', 'peul']],
  hummus: ['Hummus', 'vega', 'g', 280, 7, 12, 22, 6, ['peul', 'uiknoflook']],
  zilvervlies: ['Zilvervliesrijst (droog)', 'zetmeel', 'g', 355, 8, 73, 2.5, 3.5, []],
  basmati: ['Basmatirijst (droog)', 'zetmeel', 'g', 350, 8, 77, 0.8, 1.5, []],
  pasta: ['Volkoren pasta (droog)', 'zetmeel', 'g', 350, 13, 64, 2.5, 8, ['gluten']],
  quinoa: ['Quinoa (droog)', 'zetmeel', 'g', 370, 14, 64, 6, 7, []],
  couscous: ['Volkoren couscous (droog)', 'zetmeel', 'g', 350, 12, 68, 2, 8, ['gluten']],
  aardappel: ['Aardappelen', 'zetmeel', 'g', 80, 2, 17, 0.1, 1.5, []],
  zoeteaardappel: ['Zoete aardappel', 'zetmeel', 'g', 86, 1.6, 20, 0.1, 3, []],
  wokgroente: ['Wokgroente', 'groente', 'g', 30, 1.8, 4, 0.3, 2.5, []],
  broccoli: ['Broccoli', 'groente', 'g', 34, 3, 4, 0.4, 2.6, []],
  spinazie: ['Spinazie', 'groente', 'g', 23, 2.9, 1.4, 0.4, 2.2, []],
  paprika: ['Paprika', 'groente', 'g', 31, 1, 5, 0.3, 2, []],
  komkommer: ['Komkommer', 'groente', 'g', 12, 0.6, 2, 0.1, 0.7, []],
  tomaat: ['Tomaat', 'groente', 'g', 18, 0.9, 3, 0.2, 1.2, []],
  tomblik: ['Tomatenblokjes (blik)', 'groente', 'g', 22, 1, 3.5, 0.1, 1, []],
  courgette: ['Courgette', 'groente', 'g', 17, 1.2, 2.5, 0.3, 1, []],
  ui: ['Ui', 'groente', 'g', 40, 1.1, 8, 0.1, 1.7, ['uiknoflook']],
  knoflook: ['Knoflook', 'groente', 'g', 150, 6, 30, 0.5, 2, ['uiknoflook']],
  champignons: ['Champignons', 'groente', 'g', 22, 3, 1, 0.3, 1.5, []],
  sperzie: ['Sperziebonen', 'groente', 'g', 30, 2, 4.5, 0.2, 3, []],
  wortel: ['Wortel', 'groente', 'g', 41, 0.9, 8, 0.2, 2.8, []],
  sla: ['Sla / rucola', 'groente', 'g', 18, 1.5, 2, 0.3, 1.5, []],
  mais: ['Maïs (blik)', 'groente', 'g', 85, 3, 15, 1.2, 3, []],
  blauwebes: ['Blauwe bessen', 'fruit', 'g', 57, 0.7, 12, 0.3, 2.4, []],
  aardbei: ['Aardbeien', 'fruit', 'g', 32, 0.7, 6, 0.3, 2, []],
  roodfruit: ['Rood fruit (diepvries)', 'fruit', 'g', 45, 1, 8, 0.3, 3, []],
  banaan: ['Banaan', 'fruit', 'g', 95, 1.1, 21, 0.3, 2, [], false, ['banaan', 120]],
  appel: ['Appel', 'fruit', 'g', 55, 0.3, 12, 0.2, 2, [], false, ['appel', 150]],
  mango: ['Mango (diepvries)', 'fruit', 'g', 60, 0.8, 13, 0.4, 1.6, []],
  avocado: ['Avocado', 'overig', 'g', 160, 2, 2, 15, 7, ['vet']],
  chia: ['Chiazaad', 'noten', 'g', 486, 17, 8, 31, 34, []],
  walnoot: ['Walnoten', 'noten', 'g', 654, 15, 7, 65, 7, ['noten']],
  amandel: ['Amandelen', 'noten', 'g', 600, 21, 7, 52, 12, ['noten']],
  pindakaas: ['Pindakaas', 'noten', 'g', 620, 25, 13, 50, 7, ['noten']],
  olie: ['Olijfolie', 'overig', 'ml', 820, 0, 0, 92, 0, ['vet']],
  soja: ['Sojasaus', 'overig', 'ml', 60, 8, 6, 0, 0, ['soja', 'gluten']],
  pesto: ['Pesto', 'overig', 'g', 450, 5, 6, 45, 1, ['noten', 'lactose', 'vet']],
  kokos: ['Kokosmelk light', 'overig', 'ml', 75, 0.7, 2, 7, 0, ['vet']],
  curry: ['Currypasta', 'overig', 'g', 120, 2, 10, 8, 2, ['pittig']],
  bouillon: ['Groentebouillon', 'overig', 'ml', 5, 0.3, 0.5, 0.2, 0, []],
};

export const INGR = Object.fromEntries(Object.entries(I).map(([k, v]) => [k, {
  key: k, name: v[0], cat: v[1], unit: v[2],
  nutr: { kcal: v[3], p: v[4], c: v[5], f: v[6], fib: v[7] },
  tags: v[8] || [], meat: !!v[9], portion: v[10] ? { name: v[10][0], amount: v[10][1] } : null,
}]));

// [id, naam, maaltijd, minuten, [[ingrediënt, hoeveelheid], ...], [stappen], extra tags]
const R = [
  // ---------- Ontbijt ----------
  ['overnight-oats', 'Eiwitrijke overnight oats', 'ontbijt', 5, [['havermout', 50], ['kwark', 250], ['melk', 50], ['blauwebes', 100], ['chia', 10]],
    ['Meng alles in een bakje of pot.', 'Sluit af en zet een nacht in de koelkast.', 'Koud eten of 1 minuut opwarmen.'], ['mealprep']],
  ['skyr-granola', 'Skyr met granola en aardbeien', 'ontbijt', 3, [['skyr', 250], ['granola', 30], ['aardbei', 125]],
    ['Skyr in een kom.', 'Aardbeien in stukjes en granola erover.']],
  ['omelet-spinazie', 'Omelet met spinazie en feta', 'ontbijt', 10, [['ei', 165], ['spinazie', 75], ['feta', 20], ['brood', 70], ['olie', 5]],
    ['Klop de eieren los met peper.', 'Laat de spinazie slinken in de olie, giet de eieren erover en verkruimel de feta erop.', 'Bak op laag vuur gaar en eet met 2 sneetjes brood.']],
  ['brood-huttenkase', 'Volkoren brood met hüttenkäse en tomaat', 'ontbijt', 5, [['brood', 105], ['huttenkase', 150], ['tomaat', 100]],
    ['Beleg 3 sneetjes met hüttenkäse.', 'Leg er plakjes tomaat op, met peper en eventueel basilicum.']],
  ['eiwitpannenkoekjes', 'Eiwitpannenkoekjes met bessen', 'ontbijt', 15, [['havermout', 40], ['banaan', 120], ['ei', 110], ['whey', 15], ['olie', 5], ['blauwebes', 75]],
    ['Prak de banaan en meng met eieren, havermout en eiwitpoeder.', 'Bak kleine pannenkoekjes in de olie, 2 minuten per kant.', 'Serveer met de bessen.']],
  ['yoghurt-mango', 'Griekse yoghurt met mango en amandelen', 'ontbijt', 3, [['gyoghurt', 200], ['mango', 100], ['amandel', 15]],
    ['Yoghurt in een kom, mango erop (diepvries even laten ontdooien).', 'Amandelen grof hakken en erover strooien.']],
  ['roerei-avocado', 'Roerei op toast met avocado', 'ontbijt', 10, [['ei', 110], ['brood', 70], ['avocado', 50], ['tomaat', 80]],
    ['Rooster het brood.', 'Maak roerei van de eieren op laag vuur.', 'Beleg de toast met avocado, roerei en tomaat.']],
  ['havermoutpap-appel', 'Havermoutpap met appel en kaneel', 'ontbijt', 10, [['havermout', 60], ['melk', 250], ['appel', 100], ['walnoot', 10]],
    ['Breng melk met havermout zachtjes aan de kook, 4–5 minuten roeren.', 'Schep de appelblokjes erdoor, met kaneel en de walnoten erop.']],
  ['ontbijtsmoothie', 'Eiwitrijke ontbijtsmoothie', 'ontbijt', 5, [['banaan', 120], ['roodfruit', 100], ['skyr', 150], ['melk', 200], ['havermout', 20]],
    ['Doe alles in de blender en mix glad.', 'Te dik? Een scheutje water of melk erbij.'], []],
  ['crackers-zalm', 'Crackers met gerookte zalm en komkommer', 'ontbijt', 5, [['crackers', 40], ['kwark', 50], ['gerooktezalm', 75], ['komkommer', 75]],
    ['Besmeer de crackers met kwark (met peper en dille).', 'Beleg met zalm en plakjes komkommer.']],

  // ---------- Lunch ----------
  ['wrap-tonijn', 'Volkoren wraps met tonijn en hummus', 'lunch', 10, [['wrap', 80], ['tonijn', 110], ['hummus', 30], ['komkommer', 75], ['paprika', 50], ['spinazie', 25]],
    ['Besmeer de wraps met hummus.', 'Verdeel tonijn en groente erover en rol ze op.']],
  ['kip-quinoa-salade', 'Kipsalade met quinoa en feta', 'lunch', 20, [['quinoa', 50], ['kip', 125], ['sla', 75], ['tomaat', 100], ['komkommer', 75], ['feta', 20], ['olie', 10]],
    ['Kook de quinoa en laat afkoelen.', 'Bak de kip in de helft van de olie gaar en snijd in reepjes.', 'Meng alles met de rest van de olie, peper en citroensap.'], ['mealprep']],
  ['linzensoep', 'Linzensoep met wortel en tomaat', 'lunch', 25, [['linzen', 60], ['ui', 50], ['wortel', 100], ['tomblik', 150], ['bouillon', 300], ['olie', 5], ['brood', 35]],
    ['Fruit de ui in de olie, bak de wortel 2 minuten mee.', 'Voeg linzen, tomaat en bouillon toe en kook 15 minuten.', 'Pureer half en eet met een snee brood.'], ['mealprep']],
  ['broodjes-kip-ei', 'Volkoren broodjes kipfilet en ei', 'lunch', 10, [['brood', 105], ['kipbeleg', 50], ['ei', 55], ['sla', 25], ['tomaat', 60]],
    ['Kook het ei 8 minuten en snijd in plakjes.', 'Beleg 3 sneetjes met kipfilet, ei, sla en tomaat.']],
  ['couscous-kikkererwten', 'Couscoussalade met kikkererwten en feta', 'lunch', 15, [['couscous', 60], ['kikkererwten', 100], ['paprika', 75], ['komkommer', 75], ['feta', 30], ['olie', 10]],
    ['Wel de couscous met heet water (5 minuten).', 'Meng met kikkererwten, groente, feta en olie. Op smaak met citroen en munt.'], ['mealprep']],
  ['poke-zalm', 'Poké bowl met zalm en edamame', 'lunch', 20, [['basmati', 60], ['zalm', 100], ['edamame', 60], ['komkommer', 50], ['wortel', 50], ['soja', 10]],
    ['Kook de rijst.', 'Bak of gril de zalm en verdeel in stukken.', 'Bouw de bowl op met rijst, zalm, edamame en groente; sojasaus erover.']],
  ['kippensoep', 'Kippensoep met groente', 'lunch', 25, [['kip', 100], ['wortel', 75], ['ui', 50], ['champignons', 75], ['bouillon', 400], ['brood', 35]],
    ['Breng de bouillon aan de kook en pocheer de kip 12 minuten; haal eruit en trek in stukjes.', 'Kook de groente 6 minuten in de bouillon en doe de kip terug.', 'Eet met een snee brood.'], ['mealprep']],
  ['zoete-aardappel-bonen', 'Zoete aardappel met zwarte bonen', 'lunch', 25, [['zoeteaardappel', 200], ['zwartebonen', 100], ['mais', 50], ['tomaat', 75], ['gyoghurt', 50], ['avocado', 40]],
    ['Prik de zoete aardappel in en gaar 8–10 minuten in de magnetron (of 40 min oven).', 'Verwarm bonen en maïs, met komijn en paprikapoeder.', 'Snijd de aardappel open en vul met bonen, tomaat, yoghurt en avocado.']],
  ['eiersalade', 'Eiersalade op volkoren brood', 'lunch', 15, [['ei', 110], ['gyoghurt', 40], ['brood', 70], ['komkommer', 50], ['sla', 20]],
    ['Kook de eieren 9 minuten, pel en prak fijn.', 'Meng met yoghurt, mosterd en peper.', 'Op 2 sneetjes met sla en komkommer.']],
  ['bonensalade-tonijn', 'Bonensalade met tonijn', 'lunch', 10, [['kidney', 100], ['tonijn', 110], ['ui', 25], ['paprika', 75], ['sla', 50], ['olie', 10]],
    ['Spoel de bonen af.', 'Meng met tonijn, fijngesneden rode ui, paprika en sla.', 'Olie, azijn en peper erover.']],

  // ---------- Diner ----------
  ['kip-wok', 'Kip-groente wok met zilvervliesrijst', 'diner', 20, [['kip', 150], ['zilvervlies', 75], ['wokgroente', 250], ['olie', 10], ['soja', 15]],
    ['Kook de rijst.', 'Bak de kip in de olie gaar en roerbak de groente 4–5 minuten mee.', 'Blus af met sojasaus.']],
  ['pasta-linzen', 'Volkoren pasta met linzen-tomatensaus', 'diner', 25, [['pasta', 75], ['linzen', 50], ['tomblik', 200], ['courgette', 100], ['ui', 50], ['olie', 5], ['hardekaas', 20]],
    ['Fruit de ui in de olie en bak de courgette 3 minuten mee.', 'Voeg tomaat, linzen en 150 ml water toe; 15 minuten zachtjes koken.', 'Kook de pasta en serveer met de kaas. Vegetarisch? Parmezaan bevat dierlijk stremsel; kies een harde kaas met "vegetarisch" op de verpakking.'], ['mealprep']],
  ['zalm-broccoli', 'Zalm met broccoli en aardappelen', 'diner', 25, [['zalm', 125], ['broccoli', 200], ['aardappel', 200], ['olie', 5]],
    ['Kook de aardappelen 15–20 minuten.', 'Stoom of kook de broccoli 5 minuten.', 'Bak de zalm in de olie, 3–4 minuten per kant.']],
  ['chili', 'Chili con carne met rijst', 'diner', 30, [['gehakt', 125], ['kidney', 100], ['tomblik', 200], ['ui', 50], ['paprika', 75], ['zilvervlies', 60], ['olie', 5]],
    ['Bak ui en gehakt rul in de olie, met komijn, paprikapoeder en chili.', 'Voeg paprika, tomaat en bonen toe en laat 15 minuten pruttelen.', 'Serveer met rijst.'], ['mealprep']],
  ['kabeljauw-sperzie', 'Kabeljauw met sperziebonen en zoete aardappel', 'diner', 25, [['kabeljauw', 150], ['sperzie', 200], ['zoeteaardappel', 200], ['olie', 10]],
    ['Rooster blokjes zoete aardappel met de helft van de olie 25 minuten op 200 °C.', 'Kook de sperziebonen 6 minuten.', 'Bak de vis in de rest van de olie, 3 minuten per kant.']],
  ['tofu-curry', 'Tofu-curry met kokos en broccoli', 'diner', 25, [['tofu', 150], ['kokos', 100], ['curry', 15], ['broccoli', 150], ['paprika', 75], ['basmati', 60]],
    ['Kook de rijst. Bak de tofublokjes goudbruin. Tip: kies een vegetarische currypasta; sommige bevatten garnalen of vissaus.', 'Bak de currypasta kort, voeg kokosmelk en groente toe en laat 8 minuten garen.', 'Tofu erdoor en serveer met de rijst.']],
  ['pasta-pesto-kip', 'Volkoren pasta pesto met kip en spinazie', 'diner', 20, [['pasta', 75], ['kip', 125], ['pesto', 20], ['spinazie', 100], ['tomaat', 75]],
    ['Kook de pasta.', 'Bak de kip gaar en laat de spinazie meeslinken.', 'Meng met pasta, pesto en tomaat.']],
  ['ovenschotel-gehakt', 'Ovenschotel gehakt, courgette en aardappel', 'diner', 40, [['gehakt', 125], ['courgette', 150], ['tomblik', 150], ['aardappel', 200], ['kaas', 20], ['ui', 50]],
    ['Kook de aardappelen 10 minuten voor en snijd in plakjes.', 'Bak ui en gehakt rul, voeg courgette en tomaat toe.', 'Laag om laag in een ovenschaal, kaas erover; 20 minuten op 200 °C.'], ['mealprep']],
  ['garnalen-broccoli', 'Garnalen met knoflook, broccoli en rijst', 'diner', 20, [['garnalen', 150], ['broccoli', 200], ['knoflook', 5], ['basmati', 60], ['soja', 10], ['olie', 5]],
    ['Kook de rijst en de broccoli.', 'Bak knoflook en garnalen 3 minuten in de olie.', 'Schep de broccoli erdoor en blus af met sojasaus.']],
  ['kalkoen-quinoa', 'Kalkoen met quinoa en geroosterde groente', 'diner', 30, [['kalkoen', 150], ['quinoa', 60], ['courgette', 100], ['paprika', 100], ['ui', 50], ['olie', 10]],
    ['Rooster de groente met de helft van de olie 20 minuten op 200 °C.', 'Kook de quinoa.', 'Bak de kalkoen in de rest van de olie gaar.']],
  ['burrito-bowl', 'Burrito bowl met kip', 'diner', 25, [['kip', 125], ['zilvervlies', 60], ['zwartebonen', 75], ['mais', 50], ['tomaat', 100], ['gyoghurt', 50]],
    ['Kook de rijst.', 'Bak de kip met taco- of paprikakruiden.', 'Bouw de bowl op met rijst, kip, bonen, maïs, tomaat en een schep yoghurt.'], ['mealprep']],
  ['shakshuka', 'Shakshuka met volkoren brood', 'diner', 25, [['ei', 165], ['tomblik', 250], ['paprika', 75], ['ui', 50], ['olie', 5], ['brood', 70]],
    ['Fruit ui en paprika in de olie, met komijn en paprikapoeder.', 'Voeg tomaat toe en laat 8 minuten inkoken.', 'Maak kuiltjes, breek de eieren erin en gaar met deksel 6–8 minuten. Eet met brood.']],
  ['biefstukreepjes', 'Runderreepjes met sperziebonen en aardappelen', 'diner', 20, [['biefreep', 150], ['sperzie', 200], ['aardappel', 200], ['olie', 10]],
    ['Kook aardappelen en sperziebonen.', 'Bak de runderreepjes kort en heet in de olie, 2–3 minuten.']],
  ['dahl', 'Linzen-dahl met spinazie en rijst', 'diner', 30, [['linzen', 70], ['kokos', 75], ['tomblik', 100], ['spinazie', 100], ['ui', 50], ['curry', 10], ['basmati', 50]],
    ['Fruit de ui met de currypasta (kies een vegetarische; sommige bevatten garnalen of vissaus).', 'Voeg linzen, tomaat, kokosmelk en 200 ml water toe; 20 minuten zachtjes koken.', 'Spinazie erdoor laten slinken en serveer met rijst.'], ['mealprep']],

  // ---------- Tussendoor ----------
  ['kwark-appel', 'Kwark met appel, walnoten en kaneel', 'snack', 3, [['kwark', 200], ['appel', 150], ['walnoot', 15]],
    ['Kwark in een kom, appel in blokjes erover.', 'Walnoten en kaneel erop.']],
  ['rijstwafel-pindakaas', 'Rijstwafels met pindakaas en banaan', 'snack', 3, [['rijstwafel', 20], ['pindakaas', 15], ['banaan', 60]],
    ['Besmeer 2 rijstwafels met pindakaas.', 'Leg er plakjes banaan op.']],
  ['huttenkase-groente', 'Hüttenkäse met komkommer en tomaat', 'snack', 3, [['huttenkase', 150], ['komkommer', 75], ['tomaat', 75]],
    ['Snijd de groente in blokjes en meng met de hüttenkäse.', 'Peper en eventueel bieslook erover.']],
  ['edamame', 'Edamame met zeezout', 'snack', 5, [['edamame', 120]],
    ['Kook of magnetron de edamame 3–4 minuten.', 'Bestrooi met een beetje zeezout.']],
  ['eiwitshake-banaan', 'Eiwitshake met banaan', 'snack', 2, [['whey', 30], ['melk', 250], ['banaan', 100]],
    ['Doe alles in een shaker of blender en mix.']],
  ['groente-hummus', 'Groentesticks met hummus', 'snack', 5, [['wortel', 100], ['paprika', 75], ['komkommer', 75], ['hummus', 50]],
    ['Snijd de groente in reepjes.', 'Dip in de hummus.']],
];

const meatFree = (items) => items.every(([k]) => !INGR[k].meat);

export const RECIPES = R.map(([id, name, meal, minutes, items, steps, extra = []]) => {
  const tot = { kcal: 0, p: 0, c: 0, f: 0, fib: 0 };
  let veg = 0, fruit = 0;
  for (const [k, amt] of items) {
    const g = INGR[k];
    for (const m of Object.keys(tot)) tot[m] += (g.nutr[m] * amt) / 100;
    if (g.cat === 'groente') veg += amt;
    if (g.cat === 'fruit') fruit += amt;
  }
  for (const m of Object.keys(tot)) tot[m] = Math.round(tot[m]);
  const tags = new Set(extra);
  if (minutes <= 15) tags.add('snel');
  if (meatFree(items)) tags.add('vega');
  if (tot.p >= 30 || (tot.p * 4) / Math.max(1, tot.kcal) >= 0.3) tags.add('eiwitrijk');
  if ((meal === 'snack' && tot.kcal <= 200) || (meal !== 'snack' && tot.kcal <= 450)) tags.add('licht');
  if (veg >= 200) tags.add('groente');
  return { id, name, meal, minutes, items: items.map(([k, amount]) => ({ key: k, amount })), steps, tags: [...tags], macros: tot, veg, fruit };
});

export const RECIPE_TAGS = [
  { id: 'eigen', label: 'Mijn maaltijden' },
  { id: 'eiwitrijk', label: 'Eiwitrijk' },
  { id: 'snel', label: 'Snel (≤ 15 min)' },
  { id: 'licht', label: 'Licht' },
  { id: 'vega', label: 'Vegetarisch' },
  { id: 'mealprep', label: 'Meal prep' },
  { id: 'groente', label: 'Veel groente' },
];
