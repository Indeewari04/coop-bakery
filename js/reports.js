// Monthly reports (manager only): account, daily costs, sales, leftovers, bulk orders, ingredients used + Excel export
import { $, esc, money, toast } from "./firebase.js";
import { fmtQty } from "./recipes.js";

let fb, bound = false;
let month = null;     // "YYYY-MM"
let days = [];        // dailyRecords of the month
let closing = {};     // monthlyClosings/{month}: { dieselBill }
let report = null;

const OH = [["labour", "Labour"], ["generator", "Generator"], ["electricity", "Electricity"], ["oil", "Oil"], ["other", "Other"]];
const n = (v) => (isNaN(Number(v)) ? 0 : Number(v || 0));
const r2 = (v) => Math.round(v * 100) / 100;

function thisMonth() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}
function daysInMonth(m) { const [y, mo] = m.split("-").map(Number); return new Date(y, mo, 0).getDate(); }
function monthLabel(m) { const [y, mo] = m.split("-").map(Number); return new Date(y, mo - 1, 1).toLocaleDateString("en-GB", { month: "long", year: "numeric" }); }

export function initReports(firebase) {
  fb = firebase;
  if (!bound) { bindEvents(); bound = true; }
  if (!month) {
    // Start on last month if this month has just started
    const d = new Date();
    month = d.getDate() <= 5 ? `${d.getFullYear() - (d.getMonth() === 0 ? 1 : 0)}-${String(d.getMonth() === 0 ? 12 : d.getMonth()).padStart(2, "0")}` : thisMonth();
  }
  $("#report-month").value = month;
  return [];
}

async function load() {
  const { F, db } = fb;
  $("#report-body").innerHTML = `<p class="muted">Loading ${monthLabel(month)}…</p>`;
  try {
    const q = F.query(F.collection(db, "dailyRecords"), F.where("date", ">=", `${month}-01`), F.where("date", "<=", `${month}-31`));
    const [snap, cl] = await Promise.all([F.getDocs(q), F.getDoc(F.doc(db, "monthlyClosings", month))]);
    days = snap.docs.map((d) => d.data()).sort((a, b) => a.date.localeCompare(b.date));
    closing = cl.exists() ? cl.data() : {};
  } catch (e) {
    $("#report-body").innerHTML = `<p class="muted">Could not load: ${esc(e.message)}</p>`;
    return;
  }
  build();
  render();
}

// ---------- Work out every figure ----------
function build() {
  const nDays = daysInMonth(month);
  const dayNums = Array.from({ length: nDays }, (_, i) => i + 1);
  const byDay = Object.fromEntries(days.map((d) => [Number(d.date.slice(-2)), d]));

  // Daily rows
  const daily = dayNums.map((dn) => {
    const d = byDay[dn];
    if (!d) return { day: dn, missing: true };
    const lines = (d.batches || []).flatMap((b) => b.lines || []);
    const diesel = lines.filter((l) => l.ingredientId === "diesel").reduce((s, l) => s + n(l.cost), 0);
    const production = (d.batches || []).reduce((s, b) => s + n(b.cost), 0);
    const oh = Object.fromEntries(OH.map(([k]) => [k, n(d.overheads?.[k])]));
    const ohTotal = Object.values(oh).reduce((a, b) => a + b, 0);
    const sales = (d.sales || []).reduce((s, x) => s + n(x.sold) * n(x.price), 0);
    const bulk = (d.bulkOrders || []).reduce((s, x) => s + n(x.qty) * n(x.price), 0);
    const leftoverValue = (d.sales || []).reduce((s, x) => s + n(x.leftover) * n(x.unitCost), 0);
    return { day: dn, date: d.date, production, diesel, ingredients: production - diesel, oh, ohTotal, sales, bulk,
      totalCost: production + ohTotal, income: sales + bulk, profit: sales + bulk - production - ohTotal, leftoverValue };
  });
  const present = daily.filter((d) => !d.missing);
  const sum = (k) => present.reduce((s, d) => s + d[k], 0);
  const sumOh = Object.fromEntries(OH.map(([k]) => [k, present.reduce((s, d) => s + d.oh[k], 0)]));

  // Items: sales and leftovers per day
  const items = new Map();
  days.forEach((d) => {
    const dn = Number(d.date.slice(-2));
    (d.sales || []).forEach((s) => {
      const it = items.get(s.product) || { name: s.product, category: s.category || "Other", sold: {}, left: {}, value: 0, leftValue: 0, prices: new Set() };
      it.sold[dn] = (it.sold[dn] || 0) + n(s.sold);
      it.left[dn] = (it.left[dn] || 0) + n(s.leftover);
      it.value += n(s.sold) * n(s.price);
      it.leftValue += n(s.leftover) * n(s.unitCost);
      if (n(s.sold)) it.prices.add(n(s.price));
      items.set(s.product, it);
    });
  });
  const itemList = [...items.values()].map((it) => ({
    ...it, totalSold: Object.values(it.sold).reduce((a, b) => a + b, 0), totalLeft: Object.values(it.left).reduce((a, b) => a + b, 0),
    priceText: [...it.prices].sort((a, b) => a - b).map((p) => money(p).replace("Rs. ", "")).join(" / "),
  }));

  // Bulk orders
  const bulk = days.flatMap((d) => (d.bulkOrders || []).map((o) => ({ date: d.date, ...o, value: n(o.qty) * n(o.price) })));

  // Ingredients used
  const ing = new Map();
  days.forEach((d) => (d.batches || []).forEach((b) => (b.lines || []).forEach((l) => {
    if (!n(l.qty)) return;
    const e = ing.get(l.ingredientId) || { name: l.name, unit: l.unit, qty: 0, cost: 0 };
    e.qty += n(l.qty); e.cost += n(l.cost);
    ing.set(l.ingredientId, e);
  })));

  // Account: use the real diesel bill (if entered) instead of the oven-minute estimate
  const dieselEstimate = sum("diesel");
  const dieselBill = closing.dieselBill !== undefined && closing.dieselBill !== null && closing.dieselBill !== "" ? n(closing.dieselBill) : null;
  const diesel = dieselBill ?? dieselEstimate;
  const ingredients = sum("ingredients");
  const sales = sum("sales"), bulkTotal = sum("bulk");
  const totalCost = ingredients + diesel + Object.values(sumOh).reduce((a, b) => a + b, 0);
  report = {
    nDays, dayNums, daily, present, sumOh, itemList, bulk, ingredientsUsed: [...ing.values()].sort((a, b) => b.cost - a.cost),
    account: { sales, bulk: bulkTotal, income: sales + bulkTotal, ingredients, dieselEstimate, dieselBill, diesel,
      totalCost, profit: sales + bulkTotal - totalCost, leftoverValue: sum("leftoverValue") },
    totals: { production: sum("production"), ohTotal: sum("ohTotal"), totalCost: sum("totalCost"), sales, bulk: bulkTotal, income: sum("income"), profit: sum("profit") },
  };
}

// ---------- Screen ----------
function render() {
  const R = report, A = R.account;
  if (!R.present.length) {
    $("#report-body").innerHTML = `<p class="muted">No days saved for ${monthLabel(month)} yet.</p>`;
    $("#report-export").disabled = true;
    return;
  }
  $("#report-export").disabled = false;
  const missing = R.daily.filter((d) => d.missing).map((d) => d.day);
  const dayHead = R.dayNums.map((d) => `<th class="r">${d}</th>`).join("");
  const grid = (map) => R.dayNums.map((d) => `<td class="r">${map[d] ? fmtQty(map[d]) : ""}</td>`).join("");
  const cats = [...new Set(R.itemList.map((i) => i.category))];

  $("#report-body").innerHTML = `
    <p class="muted small">${R.present.length} of ${R.nDays} days entered${missing.length ? ` — missing: ${missing.join(", ")}` : " ✓"}</p>

    <section class="day-section">
      <h3>Account — ${monthLabel(month)}</h3>
      <div class="report-grid">
        <div class="summary">
          <div><span>Sales</span><strong>${money(A.sales)}</strong></div>
          <div><span>Bulk orders</span><strong>${money(A.bulk)}</strong></div>
          <div class="line"><span>Total income</span><strong>${money(A.income)}</strong></div>
          <div><span>Ingredients</span><strong>${money(A.ingredients)}</strong></div>
          <div><span>Diesel ${A.dieselBill === null ? '<em class="muted small">(estimate — enter the bill)</em>' : '<em class="muted small">(bill)</em>'}</span><strong>${money(A.diesel)}</strong></div>
          ${OH.map(([k, l]) => R.sumOh[k] ? `<div><span>${l}</span><strong>${money(R.sumOh[k])}</strong></div>` : "").join("")}
          <div class="line"><span>Total cost</span><strong>${money(A.totalCost)}</strong></div>
          <div class="big ${A.profit >= 0 ? "pos" : "neg"}"><span>${A.profit >= 0 ? "Profit" : "Loss"}</span><strong>${money(Math.abs(A.profit))}</strong></div>
          <div class="muted"><span>Leftovers (value at cost)</span><strong>${money(A.leftoverValue)}</strong></div>
        </div>
        <div class="diesel-box">
          <h4>Diesel bill for the month</h4>
          <p class="muted small">Daily costs use an estimate from oven minutes (${money(A.dieselEstimate)} this month). Enter the real bill here and the account uses it instead, so diesel is not counted twice.</p>
          <div class="add-row" style="border:0;padding:0;margin-top:10px">
            <input id="diesel-bill" type="number" min="0" step="0.01" placeholder="Bill amount (Rs.)" value="${A.dieselBill ?? ""}" />
            <button class="btn btn-blue sm" id="save-diesel">Save</button>
          </div>
        </div>
      </div>
    </section>

    <section class="day-section">
      <h3>Daily costs and income</h3>
      <div class="table-wrap"><table class="table compact">
        <thead><tr><th>Date</th><th class="r">Production cost</th>${OH.map(([, l]) => `<th class="r">${l}</th>`).join("")}<th class="r">Total cost</th><th class="r">Sales</th><th class="r">Bulk orders</th><th class="r">Profit / loss</th></tr></thead>
        <tbody>${R.daily.map((d) => d.missing
          ? `<tr class="muted"><td>${d.day}</td><td colspan="${OH.length + 5}" class="small">not entered</td></tr>`
          : `<tr><td><a href="#" data-open-day="${d.date}">${d.day}</a></td><td class="r">${money(d.production)}</td>${OH.map(([k]) => `<td class="r">${d.oh[k] ? money(d.oh[k]) : ""}</td>`).join("")}
              <td class="r">${money(d.totalCost)}</td><td class="r">${money(d.sales)}</td><td class="r">${d.bulk ? money(d.bulk) : ""}</td>
              <td class="r ${d.profit < 0 ? "neg-text" : ""}">${money(d.profit)}</td></tr>`).join("")}
        </tbody>
        <tfoot><tr><th>Total</th><th class="r">${money(R.totals.production)}</th>${OH.map(([k]) => `<th class="r">${money(R.sumOh[k])}</th>`).join("")}
          <th class="r">${money(R.totals.totalCost)}</th><th class="r">${money(R.totals.sales)}</th><th class="r">${money(R.totals.bulk)}</th><th class="r">${money(R.totals.profit)}</th></tr></tfoot>
      </table></div>
      <p class="muted small">This table uses the daily diesel estimate. The account above uses the diesel bill when entered.</p>
    </section>

    <section class="day-section">
      <h3>Sales by item</h3>
      <div class="table-wrap"><table class="table compact grid-table">
        <thead><tr><th class="sticky">Item</th>${dayHead}<th class="r">Total</th><th class="r">Price</th><th class="r">Value</th></tr></thead>
        <tbody>${cats.map((c) => `<tr class="cat-row"><td class="sticky" colspan="${R.nDays + 4}">${esc(c)}</td></tr>` +
          R.itemList.filter((i) => i.category === c && i.totalSold).map((i) => `<tr><td class="sticky">${esc(i.name)}</td>${grid(i.sold)}
            <td class="r"><strong>${fmtQty(i.totalSold)}</strong></td><td class="r small">${i.priceText}</td><td class="r">${money(i.value)}</td></tr>`).join("")).join("")}
        </tbody>
        <tfoot><tr><th class="sticky">Total</th>${R.dayNums.map(() => "<th></th>").join("")}<th></th><th></th><th class="r">${money(R.totals.sales)}</th></tr></tfoot>
      </table></div>
    </section>

    <section class="day-section">
      <h3>Leftovers by item</h3>
      <div class="table-wrap"><table class="table compact grid-table">
        <thead><tr><th class="sticky">Item</th>${dayHead}<th class="r">Total</th><th class="r">Value at cost</th></tr></thead>
        <tbody>${R.itemList.filter((i) => i.totalLeft).map((i) => `<tr><td class="sticky">${esc(i.name)}</td>${grid(i.left)}
            <td class="r"><strong>${fmtQty(i.totalLeft)}</strong></td><td class="r">${money(i.leftValue)}</td></tr>`).join("")}
        </tbody>
        <tfoot><tr><th class="sticky">Total</th>${R.dayNums.map(() => "<th></th>").join("")}<th></th><th class="r">${money(A.leftoverValue)}</th></tr></tfoot>
      </table></div>
    </section>

    <section class="day-section">
      <h3>Bulk orders</h3>
      ${R.bulk.length ? `<div class="table-wrap"><table class="table compact">
        <thead><tr><th>Date</th><th>Item</th><th class="r">Quantity</th><th class="r">Price</th><th class="r">Value</th></tr></thead>
        <tbody>${R.bulk.map((o) => `<tr><td>${esc(o.date)}</td><td>${esc(o.product)}</td><td class="r">${fmtQty(o.qty)}</td><td class="r">${money(o.price)}</td><td class="r">${money(o.value)}</td></tr>`).join("")}</tbody>
        <tfoot><tr><th colspan="4">Total</th><th class="r">${money(A.bulk)}</th></tr></tfoot>
      </table></div>` : `<p class="muted small">No bulk orders this month.</p>`}
    </section>

    <section class="day-section">
      <h3>Ingredients used</h3>
      <div class="table-wrap"><table class="table compact">
        <thead><tr><th>Ingredient</th><th class="r">Quantity</th><th class="r">Cost</th></tr></thead>
        <tbody>${R.ingredientsUsed.map((i) => `<tr><td>${esc(i.name)}</td><td class="r">${fmtQty(i.qty)} ${esc(i.unit)}</td><td class="r">${money(i.cost)}</td></tr>`).join("")}</tbody>
        <tfoot><tr><th colspan="2">Total</th><th class="r">${money(R.totals.production)}</th></tr></tfoot>
      </table></div>
    </section>`;
}

// ---------- Excel export ----------
async function exportExcel() {
  const btn = $("#report-export");
  btn.disabled = true;
  try {
    const XLSX = window.XLSX || (await loadSheetJS());
    const R = report, A = R.account;
    const title = `Co-op Bakery — ${monthLabel(month)}`;
    const wb = XLSX.utils.book_new();
    const add = (name, rows, widths) => {
      const ws = XLSX.utils.aoa_to_sheet(rows);
      if (widths) ws["!cols"] = widths.map((w) => ({ wch: w }));
      XLSX.utils.book_append_sheet(wb, ws, name);
    };

    add("Account", [
      [title], [],
      ["Income"], ["Sales", r2(A.sales)], ["Bulk orders", r2(A.bulk)], ["Total income", r2(A.income)], [],
      ["Costs"], ["Ingredients", r2(A.ingredients)], [A.dieselBill === null ? "Diesel (estimate)" : "Diesel (bill)", r2(A.diesel)],
      ...OH.filter(([k]) => R.sumOh[k]).map(([k, l]) => [l, r2(R.sumOh[k])]),
      ["Total cost", r2(A.totalCost)], [],
      [A.profit >= 0 ? "Profit" : "Loss", r2(A.profit)], [],
      ["Leftovers (value at cost)", r2(A.leftoverValue)],
      ["Days entered", `${R.present.length} of ${R.nDays}`],
    ], [32, 18]);

    add("Daily costs", [
      [title + " — daily costs and income"], [],
      ["Date", "Production cost", ...OH.map(([, l]) => l), "Total cost", "Sales", "Bulk orders", "Profit / loss"],
      ...R.daily.map((d) => d.missing ? [`${month}-${String(d.day).padStart(2, "0")}`, "not entered"]
        : [d.date, r2(d.production), ...OH.map(([k]) => r2(d.oh[k])), r2(d.totalCost), r2(d.sales), r2(d.bulk), r2(d.profit)]),
      ["Total", r2(R.totals.production), ...OH.map(([k]) => r2(R.sumOh[k])), r2(R.totals.totalCost), r2(R.totals.sales), r2(R.totals.bulk), r2(R.totals.profit)],
    ], [12, 16, 12, 12, 12, 10, 10, 14, 14, 14, 14]);

    const gridRows = (key, extra) => R.itemList.filter((i) => (key === "sold" ? i.totalSold : i.totalLeft))
      .map((i) => [i.name, ...R.dayNums.map((d) => i[key][d] || ""), ...extra(i)]);
    add("Sales", [
      [title + " — sales by item"], [],
      ["Item", ...R.dayNums, "Total", "Price", "Value"],
      ...gridRows("sold", (i) => [i.totalSold, i.priceText, r2(i.value)]),
      ["Total", ...R.dayNums.map(() => ""), "", "", r2(R.totals.sales)],
    ], [24, ...R.dayNums.map(() => 5), 8, 10, 14]);

    add("Leftovers", [
      [title + " — leftovers by item"], [],
      ["Item", ...R.dayNums, "Total", "Value at cost"],
      ...gridRows("left", (i) => [i.totalLeft, r2(i.leftValue)]),
      ["Total", ...R.dayNums.map(() => ""), "", r2(A.leftoverValue)],
    ], [24, ...R.dayNums.map(() => 5), 8, 14]);

    add("Bulk orders", [
      [title + " — bulk orders"], [],
      ["Date", "Item", "Quantity", "Price", "Value"],
      ...R.bulk.map((o) => [o.date, o.product, o.qty, o.price, r2(o.value)]),
      ["Total", "", "", "", r2(A.bulk)],
    ], [12, 24, 10, 10, 14]);

    add("Ingredients used", [
      [title + " — ingredients used"], [],
      ["Ingredient", "Quantity", "Unit", "Cost"],
      ...R.ingredientsUsed.map((i) => [i.name, Math.round(i.qty * 1000) / 1000, i.unit, r2(i.cost)]),
      ["Total", "", "", r2(R.totals.production)],
    ], [34, 12, 8, 14]);

    XLSX.writeFile(wb, `Co-op Bakery ${month}.xlsx`);
  } catch (e) {
    toast("Could not create the Excel file: " + e.message, true);
  } finally {
    btn.disabled = false;
  }
}

function loadSheetJS() {
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js";
    s.onload = () => resolve(window.XLSX);
    s.onerror = () => reject(new Error("Excel library did not load. Check the internet connection."));
    document.head.appendChild(s);
  });
}

async function saveDieselBill() {
  const { F, db } = fb;
  const v = $("#diesel-bill").value.trim();
  try {
    await F.setDoc(F.doc(db, "monthlyClosings", month), { dieselBill: v === "" ? null : Number(v), updatedAt: F.serverTimestamp() }, { merge: true });
    closing.dieselBill = v === "" ? null : Number(v);
    build(); render();
    toast("Diesel bill saved ✓");
  } catch (e) { toast(e.message, true); }
}

function bindEvents() {
  $("#report-month").addEventListener("change", (e) => { if (e.target.value) { month = e.target.value; load(); } });
  $("#report-load").addEventListener("click", () => load());
  $("#report-export").addEventListener("click", exportExcel);
  $("#report-body").addEventListener("click", (e) => {
    if (e.target.id === "save-diesel") saveDieselBill();
    const a = e.target.closest("[data-open-day]");
    if (a) {
      e.preventDefault();
      document.querySelector('[data-tab="daily"]').click();
      const input = $("#daily-date");
      input.value = a.dataset.openDay;
      input.dispatchEvent(new Event("change"));
    }
  });
  // Load when the tab is first opened
  document.querySelector('[data-tab="reports"]').addEventListener("click", () => { if (!report) load(); });
}
