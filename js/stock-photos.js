// Free stock photos from Unsplash (https://unsplash.com/license — free for commercial use).
// They are shown until you upload your own photo for an item in the admin panel.
// To change one: find a photo on unsplash.com, open it, copy the "photo-..." part of the image address.

export const SITE_PHOTOS = {
  hero: "photo-1628809643534-b3d1faffe8d2",       // sliced bread on black cloth
  about: "photo-1668723929634-7bb1d3946a1f",      // breads on a wooden board
  promoLeft: "photo-1514435390218-898a0e01517a",  // slice of cake
  promoRight: "photo-1623334044303-241021148842", // croissants
};

// Item name → photo
export const ITEM_PHOTOS = {
  "Bread 450g": "photo-1549931319-a545dcf3bc73",
  "Bread (Rs.100)": "photo-1598373182308-3270495d2f58",
  "Bread (special price)": "photo-1598373182308-3270495d2f58",
  "Tray bread": "photo-1534620808146-d33bb39128b2",
  "Sandwich bread": "photo-1507638940746-7b17d6b55b8f",
  "Roast bread": "photo-1588861472194-6883d8b5e552",
  "Toasted roast bread": "photo-1612539466296-4ecf1db303e3",
  "Half roast bread": "photo-1651604033534-e66b281f1981",
  "Half roast bread (toasted)": "photo-1592148121354-383fe3029e10",
  "Tea bun": "photo-1632552544552-3ca612a328ac",
  "Sugar bun": "photo-1618426703783-6624a83b1311",
  "Susal bun": "photo-1530006261244-0ae043004358",
  "Kimbula bun": "photo-1763207291761-e27bb059d851",
  "Kimbula bun (small)": "photo-1691480162735-9b91238080f6",
  "Jam bun": "photo-1629320119721-5a2aa9ce9dbf",
  "Sausage bun": "photo-1743012492397-c6680eaa2c5d",
  "Sausage roll": "photo-1783196736270-4902f85f06f7",
  "Egg bun": "photo-1591538001662-0d5a25234305",
  "Omelette bun": "photo-1592811773343-9abf0b1a6920",
  "Fish bun": "photo-1608198093002-ad4e005484ec",
  "Seeni sambol bun": "photo-1604908552986-eb22824b2150",
  "Cream bun": "photo-1595437034774-4df383d9b7cd",
  "Tea bun packet": "photo-1577595927087-dedbe84f0e4d",
  "Sponge": "photo-1713274787482-ce7835f90162",
  "Cake": "photo-1564988209213-c0de88d3c8ea",
  "Cup cake": "photo-1563729784474-d77dbb933a9e",
  "Wiskirinya": "photo-1558961363-fa8fdf82db35",
  "Hulan biscuits": "photo-1576717585968-8ea8166b89b8",
  "Nanakatha": "photo-1589988802149-7f9cb13a468e",
  "Rusks": "photo-1613703155029-7323926e221c",
  "Cutlet": "photo-1674480367370-4e4bd64eb3c5",
  "Rolls": "photo-1787273670681-b1886c2807a3",
  "Patties": "photo-1769254870299-338bfd99aabd",
  "Fish rolls": "photo-1768701544400-dfa8ca509d10",
  "Nescafe": "photo-1771736385651-c071580a9d78",
  "Nestea": "photo-1491720731493-223f97d92c21",
  "Plain tea": "photo-1544787219-7f47ccb76574",
};

// Fallback by category, for new items without their own photo
export const CATEGORY_PHOTOS = {
  Bread: "photo-1549931319-a545dcf3bc73",
  Buns: "photo-1632552544552-3ca612a328ac",
  "Cakes & sweets": "photo-1564988209213-c0de88d3c8ea",
  "Short eats": "photo-1674480367370-4e4bd64eb3c5",
  Drinks: "photo-1771736385651-c071580a9d78",
};

export function unsplash(id, w = 800, h = 600) {
  return id ? `https://images.unsplash.com/${id}?auto=format&fit=crop&w=${w}&h=${h}&q=75` : "";
}

export function stockFor(product, w, h) {
  return unsplash(ITEM_PHOTOS[product.name] || CATEGORY_PHOTOS[product.category], w, h);
}
