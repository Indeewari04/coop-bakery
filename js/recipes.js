// Ingredients & Recipes pages (manager only)
import { $, esc, money, toast } from "./firebase.js";
import { SEED_INGREDIENTS, SEED_RECIPES } from "./seed-data.js";

const UNITS = ["kg", "g", "L", "ml", "nos", "min", "cup", "pack"];

let fb;
let ingredients = [];
let recipes = [];
let selectedId = null; // recipe being edited ("new" for a new one)
let draft = null;      // editable copy of the selected recipe
let testFlour = null;  // flour kg used in the preview
let bound = false;

// ---------- Shared calculation (also used by the daily entry page later) ----------
export const fmtQty = (n) => (Math.round(Number(n || 0) * 1000) / 1000).toString();

/**
 * Works out every ingredient quantity and cost for one batch.
 * flourKg is only used for "dough" recipes.
 */
export function calcRecipe(recipe, flourKg, ingredientList) {
  const byId = Object.fromEntries(ingredientList.map((i) => [i.id, i]));
  const lines = [];
  if (recipe.type === "dough" && recipe.flourId) {
    const ing = byId[recipe.flourId];
    lines.push({ ingredientId: recipe.flourId, name: ing?.name || "?", unit: ing?.unit || "", qty: Number(flourKg || 0), price: Number(ing?.price || 0) });
  }
  (recipe.items || []).forEach((it) => {
    const ing = byId[it.ingredientId];
    const qty = it.mode === "ratio" && recipe.type === "dough" ? Number(it.value || 0) * Number(flourKg || 0) : Number(it.value || 0);
    lines.push({ ingredientId: it.ingredientId, name: ing?.name || "?", unit: ing?.unit || "", qty, price: Number(ing?.price || 0) });
  });
  lines.forEach((l) => (l.cost = l.qty * l.price));
  return { lines, total: lines.reduce((s, l) => s + l.cost, 0) };
}

// ---------- Start ----------
export function initRecipes(firebase) {
  fb = firebase;
  const { F, db } = fb;
  if (!bound) { bindEvents(); bound = true; }
  const u1 = F.onSnapshot(F.collection(db, "ingredients"), (snap) => {
    ingredients = snap.docs.map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (a.order ?? 999) - (b.order ?? 999) || a.name.localeCompare(b.name));
    renderIngredients();
    renderEditor();
  }, (e) => toast(e.message, true));
  const u2 = F.onSnapshot(F.collection(db, "recipes"), (snap) => {
    recipes = snap.docs.map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (a.order ?? 999) - (b.order ?? 999) || a.name.localeCompare(b.name));
    renderRecipeList();
    renderIngredients(); // refresh the "Used in recipes" counts
  }, (e) => toast(e.message, true));
  return [u1, u2];
}

function renderSeedButtons() {
  const empty = ingredients.length === 0 && recipes.length === 0;
  document.querySelectorAll("[data-seed-excel]").forEach((b) => (b.hidden = !empty));
}

// ---------- Ingredients ----------
function renderIngredients() {
  renderSeedButtons();
  const usedIn = (id) => recipes.filter((r) => r.flourId === id || (r.items || []).some((i) => i.ingredientId === id)).length;
  $("#ingredient-rows").innerHTML = ingredients.length ? ingredients.map((i) => `
    <tr data-ing-row="${esc(i.id)}">
      <td><input class="cell" name="name" value="${esc(i.name)}" /></td>
      <td><select class="cell" name="unit">${UNITS.map((u) => `<option ${u === i.unit ? "selected" : ""}>${u}</option>`).join("")}</select></td>
      <td><input class="cell num" name="price" type="number" min="0" step="0.01" value="${esc(i.price)}" /></td>
      <td class="muted small">${usedIn(i.id) || "—"}</td>
      <td class="nowrap">
        <button class="btn btn-blue sm" data-ing-save="${esc(i.id)}">Save</button>
        <button class="btn btn-ghost sm" data-ing-del="${esc(i.id)}" title="Delete">✕</button>
      </td>
    </tr>`).join("")
    : `<tr><td colspan="5" class="muted">No ingredients yet. Click "Load from November Excel" to start.</td></tr>`;
}

async function saveIngredient(id) {
  const row = document.querySelector(`[data-ing-row="${CSS.escape(id)}"]`);
  const name = row.querySelector('[name="name"]').value.trim();
  const unit = row.querySelector('[name="unit"]').value;
  const price = Number(row.querySelector('[name="price"]').value);
  if (!name) return toast("Name is required.", true);
  if (!(price >= 0)) return toast("Enter a valid price.", true);
  try {
    await fb.F.updateDoc(fb.F.doc(fb.db, "ingredients", id), { name, unit, price, updatedAt: fb.F.serverTimestamp() });
    toast(`${name} saved ✓`);
  } catch (e) { toast(e.message, true); }
}

async function addIngredient(form) {
  const name = form.name.value.trim();
  const price = Number(form.price.value);
  if (ingredients.some((i) => i.name === name)) return toast("An ingredient with this name already exists.", true);
  try {
    await fb.F.addDoc(fb.F.collection(fb.db, "ingredients"), {
      name, unit: form.unit.value, price, order: 999, updatedAt: fb.F.serverTimestamp(),
    });
    form.reset();
    toast(`${name} added ✓`);
  } catch (e) { toast(e.message, true); }
}

async function deleteIngredient(id) {
  const ing = ingredients.find((i) => i.id === id);
  const used = recipes.filter((r) => r.flourId === id || (r.items || []).some((i) => i.ingredientId === id));
  if (used.length) return toast(`Can't delete — used in: ${used.map((r) => r.name).join(", ")}`, true);
  if (!confirm(`Delete "${ing.name}"?`)) return;
  try { await fb.F.deleteDoc(fb.F.doc(fb.db, "ingredients", id)); } catch (e) { toast(e.message, true); }
}

// ---------- Recipe list ----------
function renderRecipeList() {
  $("#recipe-list").innerHTML = recipes.map((r) => `
    <button class="recipe-item ${r.id === selectedId ? "active" : ""}" data-recipe="${esc(r.id)}">
      <strong>${esc(r.name)}</strong>
      <span class="muted small">${r.type === "dough" ? "Flour batch" : "Filling / other"} · ${(r.items || []).length + (r.type === "dough" ? 1 : 0)} ingredients</span>
    </button>`).join("") || `<p class="muted">No recipes yet.</p>`;
}

function selectRecipe(id) {
  selectedId = id;
  if (id === "new") {
    draft = { name: "", type: "dough", flourId: ingredients.find((i) => i.id === "flour")?.id || ingredients[0]?.id || "", defaultFlour: 10, products: [], items: [] };
  } else {
    const r = recipes.find((x) => x.id === id);
    draft = JSON.parse(JSON.stringify(r));
  }
  testFlour = draft.defaultFlour || 10;
  renderRecipeList();
  renderEditor();
}

// ---------- Recipe editor ----------
const ingOptions = (selected) =>
  ingredients.map((i) => `<option value="${esc(i.id)}" ${i.id === selected ? "selected" : ""}>${esc(i.name)} (${esc(i.unit)})</option>`).join("");

function renderEditor() {
  const box = $("#recipe-editor");
  if (!box) return;
  if (!draft) {
    box.innerHTML = `<p class="muted">Select a recipe on the left, or create a new one.</p>`;
    return;
  }
  const dough = draft.type === "dough";
  box.innerHTML = `
    <div class="form">
      <label class="field"><span>Recipe name</span><input data-d="name" value="${esc(draft.name)}" placeholder="e.g. Bread 450g" /></label>
      <label class="field"><span>Type</span>
        <select data-d="type">
          <option value="dough" ${dough ? "selected" : ""}>Flour batch — ingredients calculated from flour kg</option>
          <option value="other" ${!dough ? "selected" : ""}>Filling / other — fixed quantities</option>
        </select>
      </label>
      ${dough ? `
      <div class="two-col">
        <label class="field"><span>Main flour</span><select data-d="flourId">${ingOptions(draft.flourId)}</select></label>
        <label class="field"><span>Usual flour per day (kg)</span><input data-d="defaultFlour" type="number" step="0.1" min="0" value="${esc(draft.defaultFlour)}" /></label>
      </div>` : ""}
      <label class="field"><span>Products made from this (comma separated)</span>
        <input data-d="products" value="${esc((draft.products || []).join(", "))}" placeholder="e.g. Tea bun, Sugar bun" /></label>
    </div>

    <h4 style="margin:22px 0 10px">Ingredients</h4>
    <table class="table">
      <thead><tr><th>Ingredient</th>${dough ? "<th>How</th>" : ""}<th>${dough ? "Amount" : "Quantity per batch"}</th><th></th></tr></thead>
      <tbody>
        ${(draft.items || []).map((it, idx) => `
        <tr>
          <td><select class="cell" data-item="${idx}" data-f="ingredientId">${ingOptions(it.ingredientId)}</select></td>
          ${dough ? `<td><select class="cell" data-item="${idx}" data-f="mode">
              <option value="ratio" ${it.mode === "ratio" ? "selected" : ""}>per 1 kg flour</option>
              <option value="fixed" ${it.mode !== "ratio" ? "selected" : ""}>fixed per batch</option>
            </select></td>` : ""}
          <td><input class="cell num" type="number" step="any" min="0" data-item="${idx}" data-f="value" value="${esc(it.value)}" /></td>
          <td><button class="icon-btn" data-item-del="${idx}" title="Remove">✕</button></td>
        </tr>`).join("")}
      </tbody>
    </table>
    <button class="btn btn-ghost sm" id="add-item" style="margin-top:10px">+ Add ingredient</button>

    <div class="preview">
      <div class="preview-head">
        <h4>Preview${dough ? "" : " (one batch)"}</h4>
        ${dough ? `<label class="field inline"><span>If flour is</span><input id="test-flour" type="number" step="0.1" min="0" value="${esc(testFlour)}" /><span>kg</span></label>` : ""}
      </div>
      <div id="recipe-preview"></div>
    </div>

    <div class="editor-actions">
      <button class="btn btn-blue" id="save-recipe">Save recipe →</button>
      ${selectedId !== "new" ? `<button class="btn btn-ghost" id="delete-recipe">Delete</button>` : ""}
    </div>`;
  renderPreview();
}

function renderPreview() {
  const box = $("#recipe-preview");
  if (!box || !draft) return;
  const { lines, total } = calcRecipe(draft, testFlour, ingredients);
  box.innerHTML = `
    <table class="table compact">
      <thead><tr><th>Ingredient</th><th class="r">Quantity</th><th class="r">Price</th><th class="r">Cost</th></tr></thead>
      <tbody>${lines.map((l) => `
        <tr><td>${esc(l.name)}</td><td class="r">${fmtQty(l.qty)} ${esc(l.unit)}</td><td class="r">${money(l.price)}</td><td class="r">${money(l.cost)}</td></tr>`).join("")}
      </tbody>
      <tfoot><tr><th colspan="3">Total batch cost</th><th class="r">${money(total)}</th></tr></tfoot>
    </table>`;
}

function updateDraftField(el) {
  if (el.dataset.d) {
    const k = el.dataset.d;
    if (k === "products") draft.products = el.value.split(",").map((s) => s.trim()).filter(Boolean);
    else if (k === "defaultFlour") draft.defaultFlour = Number(el.value);
    else draft[k] = el.value;
    if (k === "type") {
      if (draft.type === "other") draft.items.forEach((it) => (it.mode = "fixed"));
      renderEditor();
      return;
    }
  } else if (el.dataset.item !== undefined) {
    const it = draft.items[Number(el.dataset.item)];
    it[el.dataset.f] = el.dataset.f === "value" ? Number(el.value) : el.value;
  }
  renderPreview();
}

async function saveRecipe() {
  const { F, db } = fb;
  const name = (draft.name || "").trim();
  if (!name) return toast("Recipe name is required.", true);
  if (draft.items.some((i) => !i.ingredientId)) return toast("Choose an ingredient on every row.", true);
  const data = {
    name,
    type: draft.type,
    products: draft.products || [],
    items: draft.items.map((i) => ({ ingredientId: i.ingredientId, mode: draft.type === "dough" ? i.mode : "fixed", value: Number(i.value || 0) })),
    order: draft.order ?? 999,
    updatedAt: F.serverTimestamp(),
  };
  if (draft.type === "dough") {
    data.flourId = draft.flourId;
    data.defaultFlour = Number(draft.defaultFlour || 0);
  } else {
    data.flourId = F.deleteField();
    data.defaultFlour = F.deleteField();
  }
  try {
    if (selectedId === "new") {
      delete data.flourId; delete data.defaultFlour;
      if (draft.type === "dough") { data.flourId = draft.flourId; data.defaultFlour = Number(draft.defaultFlour || 0); }
      const ref = await F.addDoc(F.collection(db, "recipes"), data);
      selectedId = ref.id;
    } else {
      await F.updateDoc(F.doc(db, "recipes", selectedId), data);
    }
    toast(`${name} saved ✓`);
    renderRecipeList();
  } catch (e) { toast(e.message, true); }
}

async function deleteRecipe() {
  if (!confirm(`Delete recipe "${draft.name}"?`)) return;
  try {
    await fb.F.deleteDoc(fb.F.doc(fb.db, "recipes", selectedId));
    selectedId = null; draft = null;
    renderEditor(); renderRecipeList();
  } catch (e) { toast(e.message, true); }
}

// ---------- Load starting data from the November Excel ----------
async function seedFromExcel() {
  if (!confirm("Load the ingredient prices and recipes from the November Excel file?")) return;
  const { F, db } = fb;
  const batch = F.writeBatch(db);
  SEED_INGREDIENTS.forEach((i, idx) => {
    const { id, ...rest } = i;
    batch.set(F.doc(db, "ingredients", id), { ...rest, order: idx, updatedAt: F.serverTimestamp() });
  });
  SEED_RECIPES.forEach((r) => {
    const { id, ...rest } = r;
    batch.set(F.doc(db, "recipes", id), { ...rest, updatedAt: F.serverTimestamp() });
  });
  try {
    await batch.commit();
    toast(`Loaded ${SEED_INGREDIENTS.length} ingredients and ${SEED_RECIPES.length} recipes ✓`);
  } catch (e) { toast(e.message, true); }
}

// ---------- Events ----------
function bindEvents() {
  $("#add-ingredient-form").addEventListener("submit", (e) => { e.preventDefault(); addIngredient(e.target); });
  $("#new-recipe").addEventListener("click", () => selectRecipe("new"));

  document.addEventListener("click", (e) => {
    const t = e.target.closest("button");
    if (!t) return;
    if (t.dataset.seedExcel !== undefined) seedFromExcel();
    else if (t.dataset.ingSave) saveIngredient(t.dataset.ingSave);
    else if (t.dataset.ingDel) deleteIngredient(t.dataset.ingDel);
    else if (t.dataset.recipe) selectRecipe(t.dataset.recipe);
    else if (t.id === "add-item") {
      draft.items.push({ ingredientId: ingredients[0]?.id || "", mode: draft.type === "dough" ? "ratio" : "fixed", value: 0 });
      renderEditor();
    } else if (t.dataset.itemDel !== undefined) {
      draft.items.splice(Number(t.dataset.itemDel), 1);
      renderEditor();
    } else if (t.id === "save-recipe") saveRecipe();
    else if (t.id === "delete-recipe") deleteRecipe();
  });

  const editor = $("#recipe-editor");
  editor.addEventListener("input", (e) => {
    if (e.target.id === "test-flour") { testFlour = Number(e.target.value); renderPreview(); }
    else if (e.target.matches("input[data-d], input[data-item]")) updateDraftField(e.target);
  });
  editor.addEventListener("change", (e) => {
    if (e.target.matches("select[data-d], select[data-item]")) updateDraftField(e.target);
  });
}
