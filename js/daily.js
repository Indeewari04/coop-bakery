// Daily entry page: production, sales, leftovers, bulk orders and (manager only) daily costs.
// One Firestore document per day: dailyRecords/YYYY-MM-DD
import { $, esc, money, toast } from "./firebase.js";
import { calcRecipe, fmtQty } from "./recipes.js";
import { SEED_OVERHEADS } from "./seed-data.js";

const OVERHEAD_FIELDS = [
  ["labour", "Labour (daily wages)"],
  ["electricity", "Electricity"],
  ["generator", "Generator hire"],
  ["oil", "Oil"],
  ["other", "Other"],
];

let fb, me;
let ingredients = [], recipes = [], products = [];
let defaultOverheads = { ...SEED_OVERHEADS };
let bound = false;

// Current day being edited
let date = todayStr();
let loadedDate = null;
let state = null;   // { batches: {recipeId: {...}}, sales: {name: {...}}, bulk: [...], overheads: {...} }
let dirty = false;

// ---------- Helpers ----------
function todayStr(d = new Date()) {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
function shiftDate(str, days) {
  const [y, m, d] = str.split("-").map(Number);
  return todayStr(new Date(y, m - 1, d + days));
}
const num = (v) => (v === "" || v === null || v === undefined || isNaN(Number(v)) ? 0 : Number(v));
const isManager = () => me.role === "manager";
const prettyDate = (str) => {
  const [y, m, d] = str.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
};

// ---------- Start ----------
export function initDaily(firebase, user) {
  fb = firebase; me = user;
  const { F, db } = fb;
  if (!bound) { bindEvents(); bound = true; }
  document.body.classList.toggle("is-staff", !isManager());
  $("#daily-date").value = date;

  const ready = { ing: false, rec: false, prod: false, oh: !isManager() };
  const maybeLoad = () => { if (ready.ing && ready.rec && ready.prod && ready.oh && loadedDate === null) loadDay(date); };

  const unsubs = [
    F.onSnapshot(F.collection(db, "ingredients"), (snap) => {
      ingredients = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      ready.ing = true; maybeLoad(); if (state) recalcAll();
    }, (e) => toast(e.message, true)),
    F.onSnapshot(F.collection(db, "recipes"), (snap) => {
      recipes = snap.docs.map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => (a.order ?? 999) - (b.order ?? 999) || a.name.localeCompare(b.name));
      ready.rec = true; maybeLoad();
    }, (e) => toast(e.message, true)),
    F.onSnapshot(F.collection(db, "products"), (snap) => {
      products = snap.docs.map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => (a.order ?? 999) - (b.order ?? 999) || a.name.localeCompare(b.name));
      ready.prod = true; maybeLoad();
    }, (e) => toast(e.message, true)),
  ];
  if (isManager()) {
    unsubs.push(F.onSnapshot(F.doc(db, "settings", "overheads"), (snap) => {
      if (snap.exists()) defaultOverheads = { ...SEED_OVERHEADS, ...snap.data() };
      ready.oh = true; maybeLoad();
    }, () => { ready.oh = true; maybeLoad(); }));
  }
  loadedDate = null;
  return unsubs;
}

// ---------- Load a day ----------
async function loadDay(newDate) {
  const { F, db } = fb;
  date = newDate;
  $("#daily-date").value = date;
  $("#daily-title").textContent = prettyDate(date);
  $("#daily-body").innerHTML = `<p class="muted">Loading…</p>`;
  let rec = null;
  try {
    const snap = await F.getDoc(F.doc(db, "dailyRecords", date));
    rec = snap.exists() ? snap.data() : null;
  } catch (e) { toast(e.message, true); }
  loadedDate = date;
  $("#daily-status").innerHTML = rec
    ? `<span class="status ready">Saved</span> <span class="muted small">Last saved by ${esc(rec.updatedByName || "—")}</span>`
    : `<span class="status pending">New day — not saved yet</span>`;

  // Build editable state from the saved record (or empty)
  state = { batches: {}, sales: {}, bulk: [], overheads: {} };
  (rec?.batches || []).forEach((b) => {
    state.batches[b.recipeId] = {
      flourKg: b.flourKg ?? "", units: b.units ?? "",
      overrides: Object.fromEntries((b.lines || []).filter((l) => l.manual).map((l) => [l.ingredientId, l.qty])),
      prices: Object.fromEntries((b.lines || []).map((l) => [l.ingredientId, l.price])),
      products: b.products,
      lineInfo: Object.fromEntries((b.lines || []).map((l) => [l.ingredientId, { name: l.name, unit: l.unit }])),
    };
  });
  (rec?.sales || []).forEach((s) => (state.sales[s.product] = { sold: s.sold ?? "", leftover: s.leftover ?? "", price: s.price }));
  state.bulk = (rec?.bulkOrders || []).map((o) => ({ ...o }));
  state.overheads = rec?.overheads ? { ...rec.overheads } : { ...defaultOverheads };
  dirty = false;
  render();
}

// ---------- Calculations ----------
function batchState(rid) {
  return (state.batches[rid] ||= { flourKg: "", units: "", overrides: {}, prices: {} });
}

/** Ingredient lines for one batch, using saved prices for past days and manual overrides. */
function batchLines(recipe) {
  const b = batchState(recipe.id);
  const ingWithPrices = ingredients.map((i) => (b.prices[i.id] !== undefined ? { ...i, price: b.prices[i.id] } : i));
  const { lines } = calcRecipe(recipe, num(b.flourKg), ingWithPrices);
  lines.forEach((l) => {
    if (b.overrides[l.ingredientId] !== undefined && !(recipe.type === "dough" && l.ingredientId === recipe.flourId)) {
      l.qty = num(b.overrides[l.ingredientId]);
      l.manual = true;
    }
    l.cost = l.qty * l.price;
  });
  // Ingredients used that day but not in the recipe (e.g. imported from Excel)
  Object.entries(b.overrides).forEach(([ingId, qty]) => {
    if (lines.some((l) => l.ingredientId === ingId)) return;
    const ing = ingredients.find((i) => i.id === ingId);
    const info = b.lineInfo?.[ingId] || {};
    const price = b.prices[ingId] ?? ing?.price ?? 0;
    lines.push({ ingredientId: ingId, name: ing?.name || info.name || "?", unit: ing?.unit || info.unit || "",
      qty: num(qty), price, cost: num(qty) * price, manual: true, extra: true });
  });
  return lines;
}

function isBatchUsed(recipe) {
  const b = state.batches[recipe.id];
  return !!b && (num(b.flourKg) > 0 || num(b.units) > 0 || Object.keys(b.overrides).length > 0);
}

function batchCost(recipe) {
  return isBatchUsed(recipe) ? batchLines(recipe).reduce((s, l) => s + l.cost, 0) : 0;
}

/** Cost of one unit of a product = sum of (batch cost / units made) for every recipe that makes it. */
function unitCost(productName) {
  let total = 0, found = false;
  recipes.forEach((r) => {
    if (!(state.batches[r.id]?.products || r.products || []).includes(productName)) return;
    const units = num(state.batches[r.id]?.units);
    if (units > 0 && isBatchUsed(r)) { total += batchCost(r) / units; found = true; }
  });
  return found ? total : null;
}

function productPrice(name) {
  return state.sales[name]?.price ?? products.find((p) => p.name === name)?.price ?? 0;
}

function totals() {
  const productionCost = recipes.reduce((s, r) => s + batchCost(r), 0);
  let revenue = 0, leftoverValue = 0, unitsSold = 0;
  products.forEach((p) => {
    const s = state.sales[p.name];
    if (!s) return;
    revenue += num(s.sold) * productPrice(p.name);
    unitsSold += num(s.sold);
    const uc = unitCost(p.name);
    if (uc !== null) leftoverValue += num(s.leftover) * uc;
  });
  const bulkRevenue = state.bulk.reduce((s, o) => s + num(o.qty) * num(o.price), 0);
  const overheadCost = OVERHEAD_FIELDS.reduce((s, [k]) => s + num(state.overheads[k]), 0);
  const totalCost = productionCost + overheadCost;
  const income = revenue + bulkRevenue;
  return { productionCost, revenue, bulkRevenue, income, leftoverValue, overheadCost, totalCost, profit: income - totalCost, unitsSold };
}

// ---------- Render ----------
function render() {
  if (!recipes.length) {
    $("#daily-body").innerHTML = `<p class="muted">No recipes yet. A manager must first load them in the Recipes tab.</p>`;
    return;
  }
  const categories = [...new Set(products.map((p) => p.category || "Other"))];
  $("#daily-body").innerHTML = `
    <!-- 1. PRODUCTION -->
    <section class="day-section">
      <h3>1. Production</h3>
      <p class="muted small">Enter the flour used and how many units were made. Other ingredients fill in automatically — open "Ingredients" to change any amount.</p>
      <div class="batch-list">
        ${recipes.map((r) => renderBatch(r)).join("")}
      </div>
    </section>

    <!-- 2. SALES -->
    <section class="day-section">
      <h3>2. Sales &amp; leftovers</h3>
      <p class="muted small">Total for all three branches together.</p>
      <div class="table-wrap">
        <table class="table sales-table">
          <thead><tr>
            <th>Item</th><th class="r">Price</th><th class="r">Sold</th><th class="r">Sales value</th><th class="r">Leftover</th>
            <th class="r mgr">Unit cost</th><th class="r mgr">Leftover value</th>
          </tr></thead>
          <tbody>
            ${categories.map((c) => `
              <tr class="cat-row"><td colspan="7">${esc(c)}</td></tr>
              ${products.filter((p) => (p.category || "Other") === c).map((p) => renderSaleRow(p)).join("")}
            `).join("")}
          </tbody>
          <tfoot><tr><th>Total</th><th></th><th class="r" id="t-units"></th><th class="r" id="t-revenue"></th><th></th><th class="mgr"></th><th class="r mgr" id="t-leftover"></th></tr></tfoot>
        </table>
      </div>
    </section>

    <!-- 3. BULK ORDERS -->
    <section class="day-section">
      <h3>3. Bulk orders</h3>
      <p class="muted small">Large orders sold separately (e.g. 800 fish buns for an event).</p>
      <div id="bulk-rows"></div>
      <button class="btn btn-ghost sm" id="add-bulk" style="margin-top:10px">+ Add bulk order</button>
    </section>

    <!-- 4. DAILY COSTS (manager) -->
    <section class="day-section mgr">
      <h3>4. Daily fixed costs</h3>
      <div class="overhead-grid">
        ${OVERHEAD_FIELDS.map(([k, label]) => `
          <label class="field"><span>${label} (Rs.)</span>
            <input class="cell num-wide" type="number" min="0" step="0.01" data-oh="${k}" value="${esc(state.overheads[k] ?? "")}" /></label>`).join("")}
      </div>
      <button class="btn btn-ghost sm" id="save-oh-default" style="margin-top:10px">Use these amounts as the default for new days</button>
    </section>

    <!-- 5. SUMMARY (manager) -->
    <section class="day-section mgr">
      <h3>5. Day summary</h3>
      <div class="summary" id="day-summary"></div>
    </section>`;
  renderBulk();
  recalcAll();
}

function renderBatch(r) {
  const b = batchState(r.id);
  const dough = r.type === "dough";
  const lines = batchLines(r);
  return `
    <div class="batch ${isBatchUsed(r) ? "used" : ""}" data-batch="${esc(r.id)}">
      <div class="batch-main">
        <div class="batch-name"><strong>${esc(r.name)}</strong>
          <span class="muted small">${esc((b.products || r.products || []).join(", "))}</span></div>
        ${dough
          ? `<label class="mini"><span>Flour (kg)</span><input class="cell num" type="number" min="0" step="0.1" data-b="${esc(r.id)}" data-k="flourKg" value="${esc(b.flourKg)}" placeholder="0" /></label>`
          : `<span class="mini muted small">Fixed amounts</span>`}
        <label class="mini"><span>Units made</span><input class="cell num" type="number" min="0" step="any" data-b="${esc(r.id)}" data-k="units" value="${esc(b.units)}" placeholder="0" /></label>
        <div class="mini mgr"><span>Batch cost</span><strong data-bcost="${esc(r.id)}">—</strong></div>
      </div>
      <details>
        <summary>Ingredients</summary>
        <table class="table compact">
          <thead><tr><th>Ingredient</th><th class="r">Quantity</th><th class="mgr r">Price</th><th class="mgr r">Cost</th><th></th></tr></thead>
          <tbody>
            ${lines.map((l) => {
              const isFlour = dough && l.ingredientId === r.flourId;
              return `<tr>
                <td>${esc(l.name)}</td>
                <td class="r nowrap">${isFlour ? `<span data-lq="${esc(r.id)}:${esc(l.ingredientId)}">${fmtQty(l.qty)}</span>`
                  : `<input class="cell num ${l.manual ? "manual" : ""}" type="number" min="0" step="any" data-b="${esc(r.id)}" data-ing="${esc(l.ingredientId)}" value="${fmtQty(l.qty)}" />`} ${esc(l.unit)}</td>
                <td class="mgr r">${money(l.price)}</td>
                <td class="mgr r" data-lc="${esc(r.id)}:${esc(l.ingredientId)}">${money(l.cost)}</td>
                <td>${isFlour ? "" : `<button class="icon-btn small" title="Back to the recipe amount" data-reset="${esc(r.id)}:${esc(l.ingredientId)}">↺</button>`}</td>
              </tr>`;
            }).join("")}
          </tbody>
        </table>
        <p class="muted small">Amounts you change by hand are highlighted. ↺ puts it back to the recipe amount.</p>
      </details>
    </div>`;
}

function renderSaleRow(p) {
  const s = state.sales[p.name] || {};
  return `<tr data-sale="${esc(p.name)}">
    <td>${esc(p.name)}${p.unit ? ` <span class="muted small">(per ${esc(p.unit)})</span>` : ""}</td>
    <td class="r">${money(productPrice(p.name))}</td>
    <td class="r"><input class="cell num" type="number" min="0" step="any" data-s="${esc(p.name)}" data-k="sold" value="${esc(s.sold ?? "")}" placeholder="0" /></td>
    <td class="r" data-srev="${esc(p.name)}"></td>
    <td class="r"><input class="cell num" type="number" min="0" step="any" data-s="${esc(p.name)}" data-k="leftover" value="${esc(s.leftover ?? "")}" placeholder="0" /></td>
    <td class="r mgr" data-suc="${esc(p.name)}"></td>
    <td class="r mgr" data-slv="${esc(p.name)}"></td>
  </tr>`;
}

function renderBulk() {
  $("#bulk-rows").innerHTML = state.bulk.length ? `
    <table class="table">
      <thead><tr><th>Item</th><th class="r">Quantity</th><th class="r">Price</th><th class="r">Value</th><th></th></tr></thead>
      <tbody>${state.bulk.map((o, i) => `
        <tr>
          <td><select class="cell" data-bulk="${i}" data-k="product">${products.map((p) => `<option ${p.name === o.product ? "selected" : ""}>${esc(p.name)}</option>`).join("")}</select></td>
          <td class="r"><input class="cell num" type="number" min="0" step="any" data-bulk="${i}" data-k="qty" value="${esc(o.qty)}" /></td>
          <td class="r"><input class="cell num" type="number" min="0" step="any" data-bulk="${i}" data-k="price" value="${esc(o.price)}" /></td>
          <td class="r" data-bval="${i}">${money(num(o.qty) * num(o.price))}</td>
          <td><button class="icon-btn" data-bulk-del="${i}">✕</button></td>
        </tr>`).join("")}
      </tbody>
    </table>` : `<p class="muted small">No bulk orders today.</p>`;
}

/** Update every calculated number on screen without re-drawing the inputs. */
function recalcAll() {
  if (!state || !$("#daily-body .batch-list")) return;
  recipes.forEach((r) => {
    const lines = batchLines(r);
    const used = isBatchUsed(r);
    const el = document.querySelector(`[data-batch="${CSS.escape(r.id)}"]`);
    if (el) el.classList.toggle("used", used);
    const bc = document.querySelector(`[data-bcost="${CSS.escape(r.id)}"]`);
    if (bc) bc.textContent = used ? money(lines.reduce((s, l) => s + l.cost, 0)) : "—";
    lines.forEach((l) => {
      const key = `${r.id}:${l.ingredientId}`;
      const input = document.querySelector(`input[data-b="${CSS.escape(r.id)}"][data-ing="${CSS.escape(l.ingredientId)}"]`);
      if (input && document.activeElement !== input) { input.value = fmtQty(l.qty); input.classList.toggle("manual", !!l.manual); }
      const q = document.querySelector(`[data-lq="${CSS.escape(key)}"]`); if (q) q.textContent = fmtQty(l.qty);
      const c = document.querySelector(`[data-lc="${CSS.escape(key)}"]`); if (c) c.textContent = money(l.cost);
    });
  });
  products.forEach((p) => {
    const s = state.sales[p.name] || {};
    const set = (attr, v) => { const el = document.querySelector(`[${attr}="${CSS.escape(p.name)}"]`); if (el) el.textContent = v; };
    set("data-srev", num(s.sold) ? money(num(s.sold) * productPrice(p.name)) : "");
    const uc = unitCost(p.name);
    set("data-suc", uc === null ? "—" : money(uc));
    set("data-slv", uc !== null && num(s.leftover) ? money(num(s.leftover) * uc) : "");
  });
  state.bulk.forEach((o, i) => { const el = document.querySelector(`[data-bval="${i}"]`); if (el) el.textContent = money(num(o.qty) * num(o.price)); });

  const t = totals();
  $("#t-units").textContent = fmtQty(t.unitsSold);
  $("#t-revenue").textContent = money(t.revenue);
  $("#t-leftover").textContent = money(t.leftoverValue);
  const sum = $("#day-summary");
  if (sum) sum.innerHTML = `
    <div><span>Production cost (ingredients)</span><strong>${money(t.productionCost)}</strong></div>
    <div><span>Daily fixed costs</span><strong>${money(t.overheadCost)}</strong></div>
    <div class="line"><span>Total cost</span><strong>${money(t.totalCost)}</strong></div>
    <div><span>Sales</span><strong>${money(t.revenue)}</strong></div>
    <div><span>Bulk orders</span><strong>${money(t.bulkRevenue)}</strong></div>
    <div class="line"><span>Total income</span><strong>${money(t.income)}</strong></div>
    <div class="big ${t.profit >= 0 ? "pos" : "neg"}"><span>${t.profit >= 0 ? "Profit" : "Loss"}</span><strong>${money(Math.abs(t.profit))}</strong></div>
    <div class="muted"><span>Value of leftovers (at cost)</span><strong>${money(t.leftoverValue)}</strong></div>`;
}

// ---------- Save ----------
async function save() {
  const { F, db } = fb;
  const btn = $("#daily-save");
  const batches = recipes.filter(isBatchUsed).map((r) => {
    const b = state.batches[r.id];
    const lines = batchLines(r).map((l) => ({
      ingredientId: l.ingredientId, name: l.name, unit: l.unit,
      qty: Math.round(l.qty * 10000) / 10000, price: l.price, cost: Math.round(l.cost * 100) / 100, manual: !!l.manual,
    }));
    return {
      recipeId: r.id, name: r.name, type: r.type, products: b.products || r.products || [],
      flourKg: num(b.flourKg), units: num(b.units),
      lines, cost: Math.round(lines.reduce((s, l) => s + l.cost, 0) * 100) / 100,
    };
  });
  const sales = products
    .filter((p) => num(state.sales[p.name]?.sold) || num(state.sales[p.name]?.leftover))
    .map((p) => {
      const s = state.sales[p.name], price = productPrice(p.name), uc = unitCost(p.name);
      return { product: p.name, category: p.category || "Other", price, sold: num(s.sold), leftover: num(s.leftover),
        revenue: num(s.sold) * price, unitCost: uc === null ? null : Math.round(uc * 100) / 100 };
    });
  const bulkOrders = state.bulk.filter((o) => num(o.qty) > 0).map((o) => ({ product: o.product, qty: num(o.qty), price: num(o.price), value: num(o.qty) * num(o.price) }));
  const t = totals();
  const data = {
    date, batches, sales, bulkOrders,
    totals: {
      productionCost: Math.round(t.productionCost * 100) / 100,
      revenue: t.revenue, bulkRevenue: t.bulkRevenue,
      leftoverValue: Math.round(t.leftoverValue * 100) / 100,
    },
    updatedAt: F.serverTimestamp(), updatedBy: me.uid, updatedByName: me.name || "",
  };
  if (isManager()) data.overheads = Object.fromEntries(OVERHEAD_FIELDS.map(([k]) => [k, num(state.overheads[k])]));
  btn.disabled = true;
  try {
    await F.setDoc(F.doc(db, "dailyRecords", date), data, { merge: true });
    dirty = false;
    toast(`${prettyDate(date)} saved ✓`);
    $("#daily-status").innerHTML = `<span class="status ready">Saved</span> <span class="muted small">just now</span>`;
  } catch (e) { toast("Could not save: " + e.message, true); }
  finally { btn.disabled = false; }
}

async function saveOverheadDefaults() {
  const { F, db } = fb;
  const data = Object.fromEntries(OVERHEAD_FIELDS.map(([k]) => [k, num(state.overheads[k])]));
  try {
    await F.setDoc(F.doc(db, "settings", "overheads"), data);
    defaultOverheads = { ...data };
    toast("Default daily costs saved ✓");
  } catch (e) { toast(e.message, true); }
}

function goTo(newDate) {
  if (!newDate || newDate === date && loadedDate === date) return;
  if (dirty && !confirm("You have unsaved changes for this day. Leave without saving?")) {
    $("#daily-date").value = date;
    return;
  }
  loadDay(newDate);
}

// ---------- Events ----------
function bindEvents() {
  $("#daily-date").addEventListener("change", (e) => goTo(e.target.value));
  $("#daily-prev").addEventListener("click", () => goTo(shiftDate(date, -1)));
  $("#daily-next").addEventListener("click", () => goTo(shiftDate(date, 1)));
  $("#daily-today").addEventListener("click", () => goTo(todayStr()));
  $("#daily-save").addEventListener("click", save);
  window.addEventListener("beforeunload", (e) => { if (dirty) { e.preventDefault(); e.returnValue = ""; } });

  const body = $("#daily-body");
  body.addEventListener("input", (e) => {
    const el = e.target;
    if (!state) return;
    if (el.dataset.b && el.dataset.k) batchState(el.dataset.b)[el.dataset.k] = el.value;
    else if (el.dataset.b && el.dataset.ing) { batchState(el.dataset.b).overrides[el.dataset.ing] = el.value; el.classList.add("manual"); }
    else if (el.dataset.s) (state.sales[el.dataset.s] ||= {})[el.dataset.k] = el.value;
    else if (el.dataset.bulk !== undefined) state.bulk[Number(el.dataset.bulk)][el.dataset.k] = el.value;
    else if (el.dataset.oh) state.overheads[el.dataset.oh] = el.value;
    else return;
    dirty = true;
    recalcAll();
  });
  body.addEventListener("change", (e) => {
    const el = e.target;
    if (el.matches("select[data-bulk]")) {
      const o = state.bulk[Number(el.dataset.bulk)];
      o.product = el.value;
      o.price = products.find((p) => p.name === el.value)?.price ?? o.price;
      dirty = true;
      renderBulk(); recalcAll();
    }
  });
  body.addEventListener("click", (e) => {
    const t = e.target.closest("button");
    if (!t) return;
    if (t.id === "add-bulk") {
      const p = products[0];
      state.bulk.push({ product: p?.name || "", qty: "", price: p?.price ?? 0 });
      dirty = true; renderBulk(); recalcAll();
    } else if (t.dataset.bulkDel !== undefined) {
      state.bulk.splice(Number(t.dataset.bulkDel), 1);
      dirty = true; renderBulk(); recalcAll();
    } else if (t.dataset.reset) {
      const [rid, ingId] = t.dataset.reset.split(":");
      delete batchState(rid).overrides[ingId];
      dirty = true; recalcAll();
    } else if (t.id === "save-oh-default") saveOverheadDefaults();
  });
}
