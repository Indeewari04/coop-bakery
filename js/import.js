// Import past days from a prepared file (e.g. november-2026.json made from the Excel workbook). Manager only.
import { $, esc, money, toast } from "./firebase.js";

let fb, me, data = null, existing = new Set(), bound = false;

export function initImport(firebase, user) {
  fb = firebase; me = user;
  if (!bound) { bindEvents(); bound = true; }
  return [];
}

async function readFile(file) {
  try {
    data = JSON.parse(await file.text());
    if (!Array.isArray(data.days)) throw new Error("This file has no days in it.");
  } catch (e) {
    data = null;
    $("#import-preview").innerHTML = `<p class="muted">Could not read the file: ${esc(e.message)}</p>`;
    return;
  }
  // Which of these days are already in the database?
  const { F, db } = fb;
  existing = new Set();
  await Promise.all(data.days.map(async (d) => {
    const snap = await F.getDoc(F.doc(db, "dailyRecords", d.date));
    if (snap.exists()) existing.add(d.date);
  }));
  renderPreview();
}

function renderPreview() {
  const days = data.days;
  const sum = (k) => days.reduce((s, d) => s + (d.totals?.[k] || 0), 0);
  const oh = days.reduce((s, d) => s + Object.values(d.overheads || {}).reduce((a, b) => a + Number(b || 0), 0), 0);
  $("#import-preview").innerHTML = `
    <div class="import-summary">
      <div><span>Days</span><strong>${days.length}</strong></div>
      <div><span>Production cost</span><strong>${money(sum("productionCost"))}</strong></div>
      <div><span>Daily fixed costs</span><strong>${money(oh)}</strong></div>
      <div><span>Sales</span><strong>${money(sum("revenue"))}</strong></div>
      <div><span>Bulk orders</span><strong>${money(sum("bulkRevenue"))}</strong></div>
    </div>
    ${existing.size ? `<p class="warn">${existing.size} of these days are already saved in the system.
      <label class="check" style="margin-top:6px"><input type="checkbox" id="import-overwrite" /> Replace those days with the data from the file</label></p>` : ""}
    ${(data.warnings || []).length ? `<details class="import-notes"><summary>${data.warnings.length} notes about the Excel file</summary>
      <ul>${data.warnings.map((w) => `<li>${esc(w)}</li>`).join("")}</ul></details>` : ""}
    <div class="table-wrap">
      <table class="table compact">
        <thead><tr><th>Date</th><th class="r">Batches</th><th class="r">Production cost</th><th class="r">Sales</th><th class="r">Bulk orders</th><th>Status</th></tr></thead>
        <tbody>${days.map((d) => `
          <tr><td>${esc(d.date)}</td><td class="r">${(d.batches || []).length}</td>
            <td class="r">${money(d.totals?.productionCost)}</td><td class="r">${money(d.totals?.revenue)}</td><td class="r">${money(d.totals?.bulkRevenue)}</td>
            <td>${existing.has(d.date) ? '<span class="status pending">Already saved</span>' : '<span class="status ready">New</span>'}</td></tr>`).join("")}
        </tbody>
      </table>
    </div>
    <button class="btn btn-blue" id="import-go" style="margin-top:16px">Import →</button>`;
}

async function runImport() {
  const { F, db } = fb;
  const overwrite = $("#import-overwrite")?.checked;
  const days = data.days.filter((d) => overwrite || !existing.has(d.date));
  if (!days.length) return toast("Nothing to import — all days already exist.", true);
  if (!confirm(`Import ${days.length} days into the system?`)) return;
  const btn = $("#import-go");
  btn.disabled = true;
  try {
    // 1. Ingredients, recipes and items that appear in the Excel file but not in the system yet
    const extras = data.extras || {};
    const [ingSnap, recSnap, prodSnap] = await Promise.all([
      F.getDocs(F.collection(db, "ingredients")), F.getDocs(F.collection(db, "recipes")), F.getDocs(F.collection(db, "products")),
    ]);
    const haveIng = new Set(ingSnap.docs.map((d) => d.id));
    const haveRec = new Set(recSnap.docs.map((d) => d.id));
    const haveProd = new Set(prodSnap.docs.map((d) => d.data().name));
    const setup = F.writeBatch(db);
    let added = 0;
    (extras.ingredients || []).filter((i) => !haveIng.has(i.id)).forEach(({ id, ...rest }) => {
      setup.set(F.doc(db, "ingredients", id), { ...rest, order: 900, updatedAt: F.serverTimestamp() }); added++;
    });
    (extras.recipes || []).filter((r) => !haveRec.has(r.id)).forEach(({ id, ...rest }) => {
      setup.set(F.doc(db, "recipes", id), { ...rest, updatedAt: F.serverTimestamp() }); added++;
    });
    (extras.products || []).filter((p) => !haveProd.has(p.name)).forEach((p) => {
      setup.set(F.doc(F.collection(db, "products")), { description: "", image: "", order: 900, available: true, ...p }); added++;
    });
    if (added) await setup.commit();

    // 2. The days (in groups, Firestore allows up to 500 writes at once)
    for (let i = 0; i < days.length; i += 100) {
      const batch = F.writeBatch(db);
      days.slice(i, i + 100).forEach((d) => {
        batch.set(F.doc(db, "dailyRecords", d.date), {
          ...d, updatedAt: F.serverTimestamp(), updatedBy: me.uid, updatedByName: `Import (${me.name || "manager"})`,
        });
      });
      await batch.commit();
      btn.textContent = `Importing… ${Math.min(i + 100, days.length)}/${days.length}`;
    }
    toast(`Imported ${days.length} days ✓`);
    days.forEach((d) => existing.add(d.date));
    renderPreview();
  } catch (e) {
    toast("Import failed: " + e.message, true);
    btn.disabled = false;
  }
}

function bindEvents() {
  $("#import-file").addEventListener("change", (e) => { const f = e.target.files[0]; if (f) readFile(f); });
  document.addEventListener("click", (e) => { if (e.target.id === "import-go") runImport(); });
}
