// Admin panel logic: view/update orders, add/edit products
import { initRecipes } from "./recipes.js";
import { initDaily } from "./daily.js";
import { initImport } from "./import.js";
import { initReports } from "./reports.js";
import { cropPhoto } from "./cropper.js";
import { SEED_BAKERY_ITEMS } from "./seed-data.js";
import { initFirebase, $, money, esc, toast, formatDate, authError, ORDER_STATUSES, SAMPLE_PRODUCTS, emojiFor, photoUrl } from "./firebase.js";
import { CLOUD_NAME, UPLOAD_PRESET } from "./cloudinary-config.js";
import { stockFor } from "./stock-photos.js";

let fb, orders = [], products = [], team = [], photos = {}, photoTarget = null, statusFilter = "active";
let me = { uid: null, role: null };
let unsubs = [];

const views = ["login-view", "noadmin-view", "admin-view", "config-view"];
const show = (id) => views.forEach((v) => (document.getElementById(v).hidden = v !== id));

async function start() {
  try { fb = await initFirebase(); } catch (e) { console.error(e); }
  if (!fb) return show("config-view");

  const { A, F, auth, db } = fb;
  bindEvents();

  A.onAuthStateChanged(auth, async (u) => {
    unsubs.forEach((f) => f()); unsubs = [];
    if (!u) return show("login-view");
    const adminDoc = await F.getDoc(F.doc(db, "admins", u.uid)).catch(() => null);
    if (!adminDoc?.exists()) {
      $("#my-uid").textContent = u.uid;
      return show("noadmin-view");
    }
    // Role: "manager" (full access) or "staff" (data entry). Old docs without a role = manager.
    me = { uid: u.uid, name: adminDoc.data().name || u.email, role: adminDoc.data().role === "staff" ? "staff" : "manager" };
    applyRole();
    show("admin-view");
    listen();
  });
}

function applyRole() {
  const isManager = me.role === "manager";
  const badge = $("#role-badge");
  badge.textContent = isManager ? "Manager" : "Staff";
  badge.className = "role-badge " + me.role;
  document.querySelectorAll("[data-manager]").forEach((el) => (el.hidden = !isManager));
  // Start on the Daily entry tab
  document.querySelector('[data-tab="daily"]').click();
}

function listen() {
  const { F, db } = fb;
  unsubs.push(...initDaily(fb, me));
  if (me.role === "manager") {
    unsubs.push(F.onSnapshot(F.collection(db, "admins"), (snap) => {
      team = snap.docs.map((d) => ({ uid: d.id, ...d.data() }));
      renderTeam();
    }, (e) => toast(e.message, true)));
    unsubs.push(...initRecipes(fb));
    initImport(fb, me);
    initReports(fb);
  }
  unsubs.push(F.onSnapshot(
    F.query(F.collection(db, "orders"), F.orderBy("createdAt", "desc"), F.limit(200)),
    (snap) => {
      // Notify when a new order arrives
      snap.docChanges().forEach((c) => {
        if (c.type === "added" && orders.length && c.doc.data().status === "pending") toast("🔔 New order received!");
      });
      orders = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      renderOrders();
    },
    (e) => toast(e.message, true)
  ));
  unsubs.push(F.onSnapshot(F.collection(db, "products"), (snap) => {
    products = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    renderProducts();
  }, (e) => toast(e.message, true)));
  unsubs.push(F.onSnapshot(F.collection(db, "productImages"), (snap) => {
    photos = Object.fromEntries(snap.docs.map((d) => [d.id, d.data()]));
    renderProducts();
  }, (e) => toast(e.message, true)));
}

// ---------- Orders ----------
function renderOrders() {
  const pending = orders.filter((o) => o.status === "pending").length;
  $("#pending-count").textContent = pending ? `(${pending})` : "";

  const filters = ["active", ...ORDER_STATUSES, "all"];
  $("#status-filters").innerHTML = filters
    .map((s) => `<button class="chip ${s === statusFilter ? "active" : ""}" data-status="${s}">${s === "active" ? "Active" : s === "all" ? "All" : s}</button>`)
    .join("");

  const list = orders.filter((o) =>
    statusFilter === "all" ? true :
    statusFilter === "active" ? ["pending", "preparing", "ready"].includes(o.status) :
    o.status === statusFilter);

  $("#orders").innerHTML = list.length ? list.map((o) => `
    <div class="order-card">
      <div class="row">
        <strong>#${o.id.slice(0, 6).toUpperCase()} · ${esc(o.customerName)}</strong>
        <span class="status ${esc(o.status)}">${esc(o.status)}</span>
      </div>
      <div class="muted small">${formatDate(o.createdAt)} · ${o.type === "delivery" ? "🚚 Delivery" : "🏪 Pickup"}</div>
      <div class="small" style="margin:8px 0">
        📞 <a href="tel:${esc(o.phone)}">${esc(o.phone)}</a>
        ${o.address ? `<br />📍 ${esc(o.address)}` : ""}
        ${o.note ? `<br />📝 ${esc(o.note)}` : ""}
      </div>
      <ul class="small" style="margin-left:18px">
        ${(o.items || []).map((i) => `<li>${esc(i.name)} × ${i.qty} — ${money(i.qty * i.price)}</li>`).join("")}
      </ul>
      <div class="row" style="margin-top:10px;align-items:center">
        <span class="price">${money(o.total)}</span>
        <select data-order="${o.id}">
          ${ORDER_STATUSES.map((s) => `<option value="${s}" ${s === o.status ? "selected" : ""}>${s}</option>`).join("")}
        </select>
      </div>
    </div>`).join("") : `<p class="muted">No orders.</p>`;
}

async function updateStatus(id, status) {
  try {
    await fb.F.updateDoc(fb.F.doc(fb.db, "orders", id), { status });
    toast(`Status → ${status}`);
  } catch (e) { toast(e.message, true); }
}

// ---------- Products ----------
function renderProducts() {
  $("#seed-btn").hidden = products.length > 0;
  $("#cat-list").innerHTML = [...new Set(products.map((p) => p.category))].map((c) => `<option value="${esc(c)}">`).join("");
  const sorted = [...products].sort((a, b) => (a.category || "").localeCompare(b.category || "") || a.name.localeCompare(b.name));
  $("#product-list").innerHTML = sorted.length ? sorted.map((p) => `
    <div class="prod-row ${p.available ? "" : "off"}">
      <button class="thumb ${photos[p.id] || p.image ? "" : "stock"}" data-photo="${p.id}" title="${photos[p.id] ? "Change photo" : "Upload your own photo"}">${photos[p.id] || p.image
        ? `<img src="${esc(photoUrl(photos[p.id], 160, 120) || p.image)}" alt="" />`
        : stockFor(p, 160, 120) ? `<img src="${esc(stockFor(p, 160, 120))}" alt="" /><em>stock</em>` : `<span>${emojiFor(p.category)}</span><em>📷 Add</em>`}</button>
      <div class="prod-info"><strong>${esc(p.name)}</strong>${p.hero ? ' <span class="hero-tag">★ Top</span>' : ""} <span class="muted small">· ${esc(p.category)}</span><br /><span class="price">${money(p.price)}</span>${p.available ? "" : ' <span class="muted small">(hidden)</span>'}</div>
      <div class="actions">
        <button class="btn btn-ghost sm ${p.hero ? "on" : ""}" data-hero="${p.id}" title="Show this item in Top Products on the website (up to 6)">${p.hero ? "★" : "☆"} Top</button>
        ${photos[p.id] ? `<button class="btn btn-ghost sm" data-photo-adjust="${p.id}" title="Move or zoom the photo">✂ Adjust</button>
          <button class="btn btn-ghost sm" data-photo-del="${p.id}" title="Remove photo">🗑</button>` : ""}
        <button class="btn btn-ghost sm" data-toggle="${p.id}">${p.available ? "Hide" : "Show"}</button>
        <button class="btn btn-blue sm" data-edit="${p.id}">Edit</button>
        <button class="btn btn-brown sm" data-del="${p.id}">✕</button>
      </div>
    </div>`).join("") : `<p class="muted">No products.</p>`;
}

function editProduct(id) {
  const p = products.find((x) => x.id === id);
  const f = $("#product-form");
  f.id.value = p.id; f.name.value = p.name; f.category.value = p.category || "";
  f.price.value = p.price; f.description.value = p.description || "";
  f.available.checked = !!p.available;
  $("#form-title").textContent = "Edit product";
  $("#cancel-edit").hidden = false;
  f.scrollIntoView({ behavior: "smooth" });
}

function resetForm() {
  $("#product-form").reset();
  $("#product-form").id.value = "";
  $("#form-title").textContent = "New product";
  $("#cancel-edit").hidden = true;
}

async function saveProduct(f) {
  const { F, db } = fb;
  const data = {
    name: f.name.value.trim(),
    category: f.category.value.trim(),
    price: Number(f.price.value),
    description: f.description.value.trim(),
    available: f.available.checked,
  };
  try {
    if (f.id.value) await F.updateDoc(F.doc(db, "products", f.id.value), data);
    else await F.addDoc(F.collection(db, "products"), data);
    toast("Saved ✓");
    resetForm();
  } catch (e) { toast(e.message, true); }
}

// ---------- Photos ----------
function choosePhoto(productId) {
  photoTarget = productId;
  $("#photo-input").value = "";
  $("#photo-input").click();
}

// Shrinks big phone photos before upload (saves Cloudinary credits and upload time)
async function shrinkForUpload(file, maxSide = 1600) {
  if (!file.type.startsWith("image/")) throw new Error("Please choose a photo (JPG or PNG).");
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error("This photo could not be opened.")); i.src = url; });
    const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.round(img.naturalWidth * scale); c.height = Math.round(img.naturalHeight * scale);
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.9);
  } finally { URL.revokeObjectURL(url); }
}

async function uploadToCloudinary(dataUrl) {
  const form = new FormData();
  form.append("file", dataUrl);
  form.append("upload_preset", UPLOAD_PRESET);
  const res = await fetch(`https://api.cloudinary.com/v1_1/${CLOUD_NAME}/image/upload`, { method: "POST", body: form });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error("Cloudinary: " + (out.error?.message || res.status));
  return { url: out.secure_url, publicId: out.public_id, width: out.width, height: out.height };
}

const cropFields = (choice) => (choice.auto ? { crop: null } : { crop: choice.crop });

async function uploadPhoto(file) {
  const { F, db } = fb;
  const p = products.find((x) => x.id === photoTarget);
  if (!p) return;
  try {
    const dataUrl = await shrinkForUpload(file);
    const choice = await cropPhoto(dataUrl, p.name);
    if (!choice) return; // cancelled
    toast(`Uploading photo for ${p.name}…`);
    const up = await uploadToCloudinary(dataUrl);
    await F.setDoc(F.doc(db, "productImages", p.id), { ...up, ...cropFields(choice), updatedAt: F.serverTimestamp() });
    toast(`Photo saved for ${p.name} ✓`);
  } catch (e) { toast(e.message, true); }
}

async function adjustPhoto(productId) {
  const { F, db } = fb;
  const p = products.find((x) => x.id === productId);
  const rec = photos[productId];
  if (!p || !rec) return;
  try {
    if (rec.url) {
      // Cloudinary photo: only the crop changes, the photo itself stays the same
      const choice = await cropPhoto(rec.url, p.name);
      if (!choice) return;
      await F.updateDoc(F.doc(db, "productImages", productId), { ...cropFields(choice), updatedAt: F.serverTimestamp() });
    } else {
      // older photo kept in the database: move it to Cloudinary now
      const choice = await cropPhoto(rec.data, p.name);
      if (!choice) return;
      toast(`Uploading photo for ${p.name}…`);
      const up = await uploadToCloudinary(rec.data);
      await F.setDoc(F.doc(db, "productImages", productId), { ...up, ...cropFields(choice), updatedAt: F.serverTimestamp() });
    }
    toast(`Photo updated for ${p.name} ✓`);
  } catch (e) { toast(e.message, true); }
}

async function toggleHero(productId) {
  const p = products.find((x) => x.id === productId);
  if (!p) return;
  if (!p.hero && products.filter((x) => x.hero).length >= 6) return toast("Only 6 items can be in Top Products. Remove ★ from one first.", true);
  try { await fb.F.updateDoc(fb.F.doc(fb.db, "products", productId), { hero: !p.hero }); }
  catch (e) { toast(e.message, true); }
}

// Replace the sample website items with the real bakery items from the Excel file
async function seedBakeryItems() {
  const { F, db } = fb;
  const sampleNames = new Set(SAMPLE_PRODUCTS.map((p) => p.name));
  const samples = products.filter((p) => sampleNames.has(p.name));
  const existing = new Set(products.map((p) => p.name));
  const toAdd = SEED_BAKERY_ITEMS.filter((p) => !existing.has(p.name));
  if (!toAdd.length && !samples.length) return toast("All bakery items are already loaded.");
  if (!confirm(`Add ${toAdd.length} bakery items from the Excel file` + (samples.length ? ` and remove ${samples.length} sample items?` : "?"))) return;
  const batch = F.writeBatch(db);
  samples.forEach((p) => batch.delete(F.doc(db, "products", p.id)));
  toAdd.forEach((p) => {
    const order = SEED_BAKERY_ITEMS.indexOf(p);
    batch.set(F.doc(F.collection(db, "products")), { description: "", image: "", available: true, ...p, order });
  });
  try { await batch.commit(); toast("Bakery items loaded ✓"); } catch (e) { toast(e.message, true); }
}

async function seed() {
  const { F, db } = fb;
  const batch = F.writeBatch(db);
  SAMPLE_PRODUCTS.forEach((p) => batch.set(F.doc(F.collection(db, "products")), { ...p, image: "", available: true }));
  try { await batch.commit(); toast("Sample products added ✓"); } catch (e) { toast(e.message, true); }
}

// ---------- Team (manager only) ----------
function renderTeam() {
  const sorted = [...team].sort((a, b) => (a.name || "").localeCompare(b.name || ""));
  $("#team-list").innerHTML = sorted.map((t) => {
    const role = t.role === "staff" ? "staff" : "manager";
    const isMe = t.uid === me.uid;
    return `
    <div class="prod-row">
      <div><strong>${esc(t.name || "(no name)")}</strong> ${isMe ? '<span class="muted small">(you)</span>' : ""}<br />
        <span class="muted small" style="font-family:monospace">${esc(t.uid)}</span></div>
      <div class="actions">
        <span class="role-badge ${role}">${role === "manager" ? "Manager" : "Staff"}</span>
        ${isMe ? "" : `<button class="btn btn-brown sm" data-remove="${esc(t.uid)}">Remove</button>`}
      </div>
    </div>`;
  }).join("") || `<p class="muted">No team members.</p>`;
}

async function saveTeamMember(f) {
  const { F, db } = fb;
  const uid = f.uid.value.trim();
  if (!/^[A-Za-z0-9]{20,40}$/.test(uid)) return toast("That doesn't look like a valid UID.", true);
  if (uid === me.uid && f.role.value !== "manager") return toast("You can't remove your own manager access.", true);
  try {
    await F.setDoc(F.doc(db, "admins", uid), { name: f.name.value.trim(), role: f.role.value }, { merge: true });
    toast("Saved ✓");
    f.reset();
  } catch (e) { toast(e.message, true); }
}

// ---------- Events ----------
function bindEvents() {
  const { A, F, auth, db } = fb;

  $("#login-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const { email, password } = Object.fromEntries(new FormData(e.target));
    try { await A.signInWithEmailAndPassword(auth, email, password); } catch (err) { toast(authError(err), true); }
  });
  $("#logout").addEventListener("click", () => A.signOut(auth));
  $("#logout-2").addEventListener("click", () => A.signOut(auth));
  $("#product-form").addEventListener("submit", (e) => { e.preventDefault(); saveProduct(e.target); });
  $("#cancel-edit").addEventListener("click", resetForm);
  $("#photo-input").addEventListener("change", (e) => { const f = e.target.files[0]; if (f) uploadPhoto(f); });
  $("#seed-btn").addEventListener("click", seed);
  $("#seed-items-btn").addEventListener("click", seedBakeryItems);
  $("#team-form").addEventListener("submit", (e) => { e.preventDefault(); saveTeamMember(e.target); });

  document.addEventListener("change", (e) => {
    if (e.target.dataset.order) updateStatus(e.target.dataset.order, e.target.value);
  });

  document.addEventListener("click", async (e) => {
    const t = e.target.closest("button");
    if (!t) return;
    if (t.dataset.tab) {
      document.querySelectorAll("[data-tab]").forEach((b) => b.classList.toggle("active", b === t));
      ["daily", "orders", "products", "ingredients", "recipes", "reports", "import", "team"].forEach((name) => ($("#tab-" + name).hidden = t.dataset.tab !== name));
    } else if (t.dataset.status) { statusFilter = t.dataset.status; renderOrders(); }
    else if (t.dataset.photo) choosePhoto(t.dataset.photo);
    else if (t.dataset.photoDel) removePhoto(t.dataset.photoDel);
    else if (t.dataset.photoAdjust) adjustPhoto(t.dataset.photoAdjust);
    else if (t.dataset.hero) toggleHero(t.dataset.hero);
    else if (t.dataset.edit) editProduct(t.dataset.edit);
    else if (t.dataset.toggle) {
      const p = products.find((x) => x.id === t.dataset.toggle);
      await F.updateDoc(F.doc(db, "products", p.id), { available: !p.available }).catch((err) => toast(err.message, true));
    } else if (t.dataset.remove) {
      const m = team.find((x) => x.uid === t.dataset.remove);
      if (confirm(`Remove ${m?.name || "this person"} from the team?`)) await F.deleteDoc(F.doc(db, "admins", t.dataset.remove)).catch((err) => toast(err.message, true));
    } else if (t.dataset.del) {
      const p = products.find((x) => x.id === t.dataset.del);
      if (confirm(`Delete "${p.name}"?`)) { await F.deleteDoc(F.doc(db, "products", p.id)).catch((err) => toast(err.message, true)); if (photos[p.id]) F.deleteDoc(F.doc(db, "productImages", p.id)).catch(() => {}); }
    }
  });
}

start();
