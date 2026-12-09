// Customer website logic (menu, cart, login, orders)
import { initFirebase, $, money, esc, toast, emojiFor, formatDate, authError, SAMPLE_PRODUCTS } from "./firebase.js";

let fb = null;
let user = null;
let products = [];
let photos = {};
let filter = "All";
let authMode = "signup";
let cart = loadCart();

// ---------- Cart storage (in the browser) ----------
function loadCart() {
  try { return JSON.parse(localStorage.getItem("cart") || "{}"); } catch { return {}; }
}
function saveCart() {
  try { localStorage.setItem("cart", JSON.stringify(cart)); } catch {}
}

// ---------- Start ----------
async function start() {
  $("#year").textContent = new Date().getFullYear();
  bindEvents();
  renderCart();

  try {
    fb = await initFirebase();
  } catch (e) {
    console.error(e);
    toast("Could not load Firebase. Check your internet connection.", true);
  }

  if (!fb) {
    // Demo mode
    $("#demo-banner").hidden = false;
    products = SAMPLE_PRODUCTS.map((p, i) => ({ id: "demo" + i, available: true, ...p }));
    renderProducts();
    return;
  }

  const { A, F, auth, db } = fb;
  A.onAuthStateChanged(auth, (u) => { user = u; renderAuthState(); });

  F.onSnapshot(F.collection(db, "productImages"), (snap) => {
    photos = Object.fromEntries(snap.docs.map((d) => [d.id, d.data().data]));
    renderProducts();
  }, (err) => console.error(err));

  const q = F.query(F.collection(db, "products"), F.where("available", "==", true));
  F.onSnapshot(q, (snap) => {
    products = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    renderProducts();
    renderCart();
  }, (err) => {
    console.error(err);
    $("#products").innerHTML = `<p class="muted">Could not load products: ${esc(err.message)}</p>`;
  });
}

// ---------- Products ----------
function renderProducts() {
  const cats = ["All", ...new Set(products.map((p) => p.category).filter(Boolean))];
  if (!cats.includes(filter)) filter = "All";
  $("#filters").innerHTML = cats
    .map((c) => `<button class="chip ${c === filter ? "active" : ""}" data-cat="${esc(c)}">${esc(c)}</button>`)
    .join("");

  const list = products
    .filter((p) => filter === "All" || p.category === filter)
    .sort((a, b) => (a.category || "").localeCompare(b.category || "") || a.name.localeCompare(b.name));

  $("#products").innerHTML = list.length
    ? list.map((p) => `
      <article class="card">
        <div class="card-img">${photos[p.id] || p.image ? `<img src="${esc(photos[p.id] || p.image)}" alt="${esc(p.name)}" loading="lazy" />` : emojiFor(p.category)}</div>
        <div class="card-body">
          <span class="card-cat">${esc(p.category)}</span>
          <h3>${esc(p.name)}</h3>
          <p>${esc(p.description)}</p>
          <div class="card-foot">
            <span class="price">${money(p.price)}</span>
            <button class="btn btn-blue sm" data-add="${esc(p.id)}">Add +</button>
          </div>
        </div>
      </article>`).join("")
    : `<p class="muted">No products yet. Add them from the admin page.</p>`;
}

// ---------- Cart ----------
function addToCart(id) {
  const p = products.find((x) => x.id === id);
  if (!p) return;
  cart[id] = (cart[id] || 0) + 1;
  saveCart();
  renderCart();
  toast(`${p.name} added to cart ✓`);
}

function changeQty(id, delta) {
  cart[id] = (cart[id] || 0) + delta;
  if (cart[id] <= 0) delete cart[id];
  saveCart();
  renderCart();
}

// Cart items using current prices (old prices are never used)
function cartLines() {
  return Object.entries(cart)
    .map(([id, qty]) => {
      const p = products.find((x) => x.id === id);
      return p ? { id, name: p.name, price: Number(p.price), qty } : null;
    })
    .filter(Boolean);
}

function renderCart() {
  const lines = cartLines();
  const count = lines.reduce((s, l) => s + l.qty, 0);
  const total = lines.reduce((s, l) => s + l.qty * l.price, 0);
  $("#cart-count").textContent = count;
  $("#cart-total").textContent = money(total);
  $("#cart-items").innerHTML = lines.length
    ? lines.map((l) => `
      <div class="cart-row">
        <div><div class="name">${esc(l.name)}</div><div class="muted small">${money(l.price)}</div></div>
        <div class="qty">
          <button data-qty="${esc(l.id)}" data-d="-1">−</button>
          <span>${l.qty}</span>
          <button data-qty="${esc(l.id)}" data-d="1">+</button>
        </div>
      </div>`).join("")
    : `<p class="muted">Your cart is empty.</p>`;
}

async function placeOrder(form) {
  const lines = cartLines();
  if (!lines.length) return toast("Your cart is empty.", true);
  if (!fb) return toast("Demo mode: connect Firebase to save orders.", true);
  if (!user) { openModal("auth-modal"); return toast("Please sign in to place an order."); }

  const data = Object.fromEntries(new FormData(form));
  const phone = data.phone.replace(/\s|-/g, "");
  if (!/^0\d{9}$/.test(phone)) return toast("Enter the phone number as 0XXXXXXXXX.", true);
  if (data.type === "delivery" && !data.address.trim()) return toast("Please enter an address for delivery.", true);

  const btn = form.querySelector("button[type=submit]");
  btn.disabled = true;
  try {
    const { F, db } = fb;
    const ref = await F.addDoc(F.collection(db, "orders"), {
      userId: user.uid,
      email: user.email,
      customerName: data.name.trim(),
      phone,
      type: data.type,
      address: data.address.trim(),
      note: data.note.trim(),
      items: lines,
      total: lines.reduce((s, l) => s + l.qty * l.price, 0),
      status: "pending",
      createdAt: F.serverTimestamp(),
    });
    cart = {};
    saveCart();
    renderCart();
    form.reset();
    closeAll();
    toast(`Order placed! Order #${ref.id.slice(0, 6).toUpperCase()} 🎉`);
  } catch (e) {
    console.error(e);
    toast("Could not place order: " + e.message, true);
  } finally {
    btn.disabled = false;
  }
}

// ---------- Auth ----------
function setAuthMode(mode) {
  authMode = mode;
  const signup = mode === "signup";
  $("#confirm-field").hidden = !signup;
  $("#confirm-field").required = signup;
  $("#auth-submit").textContent = signup ? "Sign up →" : "Sign in →";
  $("#auth-switch").innerHTML = signup
    ? `Already have an account? <a href="#" id="auth-toggle">Sign in</a>`
    : `Don't have an account? <a href="#" id="auth-toggle">Sign up</a>`;
}

async function submitAuth(form) {
  if (!fb) return toast("Demo mode: connect Firebase first.", true);
  const { email, password, confirm } = Object.fromEntries(new FormData(form));
  if (authMode === "signup" && password !== confirm) return toast("Passwords do not match.", true);
  const btn = $("#auth-submit");
  btn.disabled = true;
  try {
    const { A, auth } = fb;
    if (authMode === "signup") await A.createUserWithEmailAndPassword(auth, email, password);
    else await A.signInWithEmailAndPassword(auth, email, password);
    form.reset();
    closeAll();
    toast("Welcome! 👋");
  } catch (e) {
    toast(authError(e), true);
  } finally {
    btn.disabled = false;
  }
}

function renderAuthState() {
  $("#auth-btn").textContent = user ? "Sign out" : "Sign in";
  $("#my-orders-link").hidden = !user;
}

async function showMyOrders() {
  openModal("orders-modal");
  const box = $("#my-orders");
  box.innerHTML = `<p class="muted">Loading…</p>`;
  try {
    const { F, db } = fb;
    const snap = await F.getDocs(F.query(F.collection(db, "orders"), F.where("userId", "==", user.uid)));
    const orders = snap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
    box.innerHTML = orders.length
      ? orders.map((o) => `
        <div class="order-card">
          <div class="row"><strong>#${o.id.slice(0, 6).toUpperCase()}</strong><span class="status ${esc(o.status)}">${esc(o.status)}</span></div>
          <div class="muted small">${formatDate(o.createdAt)} · ${o.type === "delivery" ? "Delivery" : "Pickup"}</div>
          <div class="small" style="margin-top:6px">${o.items.map((i) => `${esc(i.name)} × ${i.qty}`).join(", ")}</div>
          <div class="price" style="margin-top:6px">${money(o.total)}</div>
        </div>`).join("")
      : `<p class="muted">No orders yet.</p>`;
  } catch (e) {
    box.innerHTML = `<p class="muted">Could not load: ${esc(e.message)}</p>`;
  }
}

// ---------- UI helpers ----------
function openModal(id) {
  const el = document.getElementById(id);
  el.classList.add("open");
  el.setAttribute("aria-hidden", "false");
}
function closeAll() {
  document.querySelectorAll(".modal.open, .drawer.open").forEach((el) => {
    el.classList.remove("open");
    el.setAttribute("aria-hidden", "true");
  });
}

function bindEvents() {
  document.addEventListener("click", (e) => {
    const t = e.target;
    if (t.closest("[data-add]")) addToCart(t.closest("[data-add]").dataset.add);
    else if (t.closest("[data-qty]")) { const b = t.closest("[data-qty]"); changeQty(b.dataset.qty, Number(b.dataset.d)); }
    else if (t.closest("[data-cat]")) { filter = t.closest("[data-cat]").dataset.cat; renderProducts(); }
    else if (t.closest("[data-close]")) closeAll();
    else if (t.id === "auth-toggle") { e.preventDefault(); setAuthMode(authMode === "signup" ? "signin" : "signup"); }
    else if (t.classList.contains("modal")) closeAll();
    if (t.closest(".nav a")) $("#nav").classList.remove("open");
  });

  $("#menu-toggle").addEventListener("click", () => $("#nav").classList.toggle("open"));
  $("#cart-btn").addEventListener("click", () => openModal("cart-drawer"));
  $("#auth-btn").addEventListener("click", async () => {
    if (user && fb) { await fb.A.signOut(fb.auth); toast("Signed out"); }
    else { setAuthMode("signup"); openModal("auth-modal"); }
  });
  $("#my-orders-link").addEventListener("click", (e) => { e.preventDefault(); if (user) showMyOrders(); });
  $("#auth-form").addEventListener("submit", (e) => { e.preventDefault(); submitAuth(e.target); });
  $("#checkout-form").addEventListener("submit", (e) => { e.preventDefault(); placeOrder(e.target); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeAll(); });
}

start();
