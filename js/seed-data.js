// Starting data taken from the November 2026 Excel file (sheet 2026.11.30).
// Used only once, by the "Load from November Excel" button. After that, edit everything in the admin panel.

// Ingredients: id → { name, unit, price (Rs. per unit) }
export const SEED_INGREDIENTS = [
  { id: "flour", name: "Flour", unit: "kg", price: 208 },
  { id: "flour_cake", name: "Cake flour", unit: "kg", price: 216 },
  { id: "sugar", name: "Sugar", unit: "kg", price: 244 },
  { id: "margarine", name: "Margarine", unit: "kg", price: 1020 },
  { id: "yeast", name: "Yeast", unit: "kg", price: 2200 },
  { id: "yeast_bun", name: "Yeast (buns)", unit: "kg", price: 1730 },
  { id: "salt", name: "Salt", unit: "kg", price: 170 },
  { id: "egg", name: "Eggs", unit: "nos", price: 43 },
  { id: "bun_improver", name: "Bun improver", unit: "kg", price: 1450 },
  { id: "calcium_propionate", name: "Calcium propionate", unit: "kg", price: 2200 },
  { id: "diesel", name: "Diesel (oven, per minute)", unit: "min", price: 33.33 },
  { id: "potato", name: "Potato", unit: "kg", price: 225 },
  { id: "salmon", name: "Salmon", unit: "kg", price: 410 },
  { id: "fish_kelawalla", name: "Fish (kelawalla)", unit: "kg", price: 410 },
  { id: "green_chilli", name: "Green chilli", unit: "kg", price: 500 },
  { id: "leeks", name: "Leeks", unit: "kg", price: 300 },
  { id: "onion", name: "Big onion", unit: "kg", price: 280 },
  { id: "spices", name: "Spices (salt, chilli flakes, pepper)", unit: "kg", price: 720 },
  { id: "fish_chilli", name: "Banana pepper", unit: "kg", price: 800 },
  { id: "carrot", name: "Carrot", unit: "kg", price: 320 },
  { id: "sausage", name: "Sausages", unit: "nos", price: 16.67 },
  { id: "coconut_oil", name: "Coconut oil", unit: "L", price: 480 },
  { id: "breadcrumbs", name: "Breadcrumbs", unit: "kg", price: 300 },
  { id: "milk_powder", name: "Milk powder", unit: "kg", price: 1290 },
  { id: "vanilla", name: "Vanilla", unit: "ml", price: 1.96 },
  { id: "baking_powder", name: "Baking powder", unit: "kg", price: 1450 },
  { id: "oil_paper", name: "Oil paper", unit: "nos", price: 0.94 },
  { id: "nescafe", name: "Nescafe", unit: "cup", price: 55 },
  { id: "nestea", name: "Nestea", unit: "cup", price: 55 },
  { id: "plain_tea", name: "Plain tea", unit: "cup", price: 20 },
];

// Recipes (batches)
//  type "dough": made from flour. Items with mode "ratio" = kg per 1 kg of flour (auto-calculated).
//  type "other": fillings etc. All items are fixed quantities per batch.
//  mode "fixed" = a default quantity per batch (e.g. oven minutes), can be changed each day.
const r = (ingredientId, value) => ({ ingredientId, mode: "ratio", value });
const f = (ingredientId, value) => ({ ingredientId, mode: "fixed", value });

export const SEED_RECIPES = [
  {
    id: "bread_450", order: 1, type: "dough", name: "Bread 450g", flourId: "flour", defaultFlour: 40,
    products: ["Bread 450g"],
    items: [r("sugar", 0.02), r("margarine", 0.02), r("yeast", 0.01), r("salt", 0.015), f("diesel", 60)],
  },
  {
    id: "bread_300", order: 2, type: "dough", name: "Bread 300g", flourId: "flour", defaultFlour: 22,
    products: ["Bread (Rs.100)"],
    items: [r("sugar", 0.02), r("margarine", 0.02), r("yeast", 0.0095), r("salt", 0.015), f("diesel", 60)],
  },
  {
    id: "tray_bread", order: 3, type: "dough", name: "Tray bread / Roast bread", flourId: "flour", defaultFlour: 47,
    products: ["Tray bread", "Roast bread", "Toasted roast bread", "Half roast bread", "Half roast bread (toasted)"],
    items: [r("sugar", 0.05), r("margarine", 0.05), r("yeast", 0.0083), r("salt", 0.015), f("diesel", 60)],
  },
  {
    id: "sandwich_bread", order: 4, type: "dough", name: "Sandwich bread", flourId: "flour", defaultFlour: 10,
    products: ["Sandwich bread"],
    items: [r("sugar", 0.05), r("salt", 0.015), r("margarine", 0.05), r("yeast", 0.01), r("calcium_propionate", 0.003), f("diesel", 60)],
  },
  {
    id: "sweet_buns", order: 5, type: "dough", name: "Sweet buns (Tea, Sugar, Susal)", flourId: "flour", defaultFlour: 11,
    products: ["Tea bun", "Sugar bun", "Susal bun"],
    items: [r("sugar", 0.45), r("margarine", 0.1), r("yeast_bun", 0.015), r("salt", 0.015), r("egg", 1), r("bun_improver", 0.003), f("diesel", 30)],
  },
  {
    id: "kimbula_bun", order: 6, type: "dough", name: "Kimbula bun", flourId: "flour", defaultFlour: 21,
    products: ["Kimbula bun"],
    items: [r("sugar", 0.15), r("margarine", 0.15), r("yeast", 0.01), r("salt", 0.015), r("egg", 1), f("diesel", 30)],
  },
  {
    id: "filled_buns", order: 7, type: "dough", name: "Filled buns (Jam, Egg, Sausage, Omelette)", flourId: "flour", defaultFlour: 12.3,
    products: ["Jam bun", "Egg bun", "Sausage bun", "Sausage roll", "Omelette bun"],
    items: [r("sugar", 0.15), r("margarine", 0.13), r("yeast", 0.01), r("salt", 0.01), r("egg", 1), r("bun_improver", 0.0012), f("diesel", 30)],
  },
  {
    id: "fish_seeni_buns", order: 8, type: "dough", name: "Fish bun & Seeni sambol bun", flourId: "flour", defaultFlour: 11,
    products: ["Fish bun", "Seeni sambol bun"],
    items: [r("sugar", 0.122), r("margarine", 0.098), r("yeast", 0.0145), r("salt", 0.015), r("egg", 1), r("bun_improver", 0.003), f("diesel", 20)],
  },
  {
    id: "cake", order: 9, type: "dough", name: "Cake", flourId: "flour_cake", defaultFlour: 5,
    products: ["Cake"],
    items: [r("sugar", 1), r("margarine", 1), r("milk_powder", 0.028), r("salt", 0.002), r("vanilla", 5), r("egg", 20.4), r("baking_powder", 0.004), f("diesel", 50)],
  },
  {
    id: "cup_cake", order: 10, type: "other", name: "Cup cake", products: ["Cup cake"],
    items: [f("flour_cake", 0), f("sugar", 0), f("margarine", 0), f("baking_powder", 0), f("milk_powder", 0), f("vanilla", 0), f("egg", 0), f("diesel", 0), f("oil_paper", 0)],
  },
  {
    id: "fish_curry", order: 11, type: "other", name: "Fish bun curry", products: ["Fish bun"],
    items: [f("potato", 4.5), f("salmon", 1.5), f("green_chilli", 0.3), f("leeks", 0.5), f("onion", 0.3), f("spices", 0.35)],
  },
  {
    id: "seeni_sambol", order: 12, type: "other", name: "Seeni sambol", products: ["Seeni sambol bun"],
    items: [f("onion", 3.5), f("spices", 0.25)],
  },
  {
    id: "sausage_filling", order: 13, type: "other", name: "Sausage filling", products: ["Sausage bun", "Sausage roll"],
    items: [f("sausage", 100), f("fish_chilli", 0.2), f("onion", 0.2)],
  },
  {
    id: "egg_filling", order: 14, type: "other", name: "Egg bun filling", products: ["Egg bun", "Omelette bun"],
    items: [f("egg", 27), f("carrot", 0), f("fish_chilli", 0.2), f("onion", 0.2)],
  },
  {
    id: "cutlet", order: 15, type: "other", name: "Cutlet", products: ["Cutlet"],
    items: [f("potato", 3), f("salmon", 1), f("green_chilli", 0.2), f("coconut_oil", 0.5), f("breadcrumbs", 0.5), f("onion", 0.2)],
  },
  {
    id: "rolls", order: 16, type: "other", name: "Rolls", products: ["Rolls"],
    items: [f("potato", 1), f("salmon", 0.5), f("onion", 0.15), f("green_chilli", 0.15), f("flour", 0.5), f("coconut_oil", 0.5), f("breadcrumbs", 0.5)],
  },
  {
    id: "patties", order: 17, type: "other", name: "Patties", products: ["Patties"],
    items: [f("potato", 0), f("egg", 0), f("onion", 0), f("green_chilli", 0), f("flour", 0), f("coconut_oil", 0)],
  },
  {
    id: "fish_rolls", order: 18, type: "other", name: "Fish rolls", products: ["Fish rolls"],
    items: [f("potato", 0), f("fish_kelawalla", 0), f("onion", 0), f("green_chilli", 0), f("carrot", 0), f("leeks", 0), f("flour", 0), f("coconut_oil", 0), f("breadcrumbs", 0)],
  },
];

// Bakery items sold each day (from the Excel sales list, prices from the "NEW PRICE" sheet, 2026.12.01).
// excelName is kept only so the November Excel can be imported later.
export const SEED_BAKERY_ITEMS = [
  { name: "Bread 450g", category: "Bread", price: 140, excelName: "පාන් 450" },
  { name: "Bread (Rs.100)", category: "Bread", price: 100, excelName: "පාන් (100/=)" },
  { name: "Tray bread", category: "Bread", price: 100, excelName: "තැටි පාන්" },
  { name: "Sandwich bread", category: "Bread", price: 190, excelName: "සැන්විච් පාන්" },
  { name: "Roast bread", category: "Bread", price: 40, excelName: "අමු රොස් පාන්" },
  { name: "Toasted roast bread", category: "Bread", price: 40, excelName: "රොස්ට් රොස් පාන්" },
  { name: "Half roast bread", category: "Bread", price: 60, excelName: "1/2  රොස් පාන්" },
  { name: "Half roast bread (toasted)", category: "Bread", price: 60, excelName: "1/2 රොස්ට් පාන්" },
  { name: "Tea bun", category: "Buns", price: 50, excelName: "ටී බනිස්" },
  { name: "Sugar bun", category: "Buns", price: 50, excelName: "සීනී බනිස්" },
  { name: "Susal bun", category: "Buns", price: 50, excelName: "සුසල් බනිස්" },
  { name: "Kimbula bun", category: "Buns", price: 50, excelName: "කිඹුලා බනිස්" },
  { name: "Kimbula bun (small)", category: "Buns", price: 25, excelName: "කිඹුලා බනිස්-පොඩි" },
  { name: "Jam bun", category: "Buns", price: 60, excelName: "ජෑම් බනිස්" },
  { name: "Sausage bun", category: "Buns", price: 100, excelName: "සොසෙජස් බනිස්" },
  { name: "Sausage roll", category: "Buns", price: 80, excelName: "සොසෙජස් රොල්ස්" },
  { name: "Egg bun", category: "Buns", price: 100, excelName: "බිත්තර බනිස්" },
  { name: "Omelette bun", category: "Buns", price: 120, excelName: "ඹම්ලට් බනිස්" },
  { name: "Fish bun", category: "Buns", price: 70, excelName: "මාලු බනිස්" },
  { name: "Seeni sambol bun", category: "Buns", price: 70, excelName: "සීනී සම්බල් බනිස්" },
  { name: "Cream bun", category: "Buns", price: 80, excelName: "ක්‍රීම් බනිස්" },
  { name: "Tea bun packet", category: "Buns", price: 90, excelName: "ටී බනිස්  පැකට්" },
  { name: "Sponge", category: "Cakes & sweets", price: 60, excelName: "ස්පන්චි" },
  { name: "Cake", category: "Cakes & sweets", price: 880, unit: "kg", excelName: "කෙක්" },
  { name: "Cup cake", category: "Cakes & sweets", price: 70, excelName: "CUP CAKE" },
  { name: "Wiskirinya", category: "Cakes & sweets", price: 90, excelName: "විස්කිරිඤ්ඤා" },
  { name: "Hulan biscuits", category: "Cakes & sweets", price: 80, excelName: "හුලං විස්කොත්තු" },
  { name: "Nanakatha", category: "Cakes & sweets", price: 50, excelName: "ඤාණකතා" },
  { name: "Rusks", category: "Cakes & sweets", price: 100, excelName: "RUKS" },
  { name: "Cutlet", category: "Short eats", price: 50, excelName: "කට්ලට්" },
  { name: "Rolls", category: "Short eats", price: 70, excelName: "රොල්ස්" },
  { name: "Patties", category: "Short eats", price: 80, excelName: "පැටිස්" },
  { name: "Fish rolls", category: "Short eats", price: 80, excelName: "FISH ROLLS" },
  { name: "Nescafe", category: "Drinks", price: 100, excelName: "නෙස්කැෆේ" },
  { name: "Nestea", category: "Drinks", price: 100, excelName: "නෙස්ටී" },
  { name: "Plain tea", category: "Drinks", price: 40, excelName: "ප්ලෙන්ටී" },
];

// Daily fixed costs (from the bottom of each daily sheet)
export const SEED_OVERHEADS = { labour: 27153.43, electricity: 1000, generator: 3500, oil: 3400, other: 0 };
