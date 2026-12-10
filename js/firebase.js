// Loads the Firebase SDK. You don't need to change this file.
import { firebaseConfig, isConfigured } from "./firebase-config.js";

const V = "10.14.1";

export async function initFirebase() {
  if (!isConfigured) return null;
  const [appMod, A, F] = await Promise.all([
    import(`https://www.gstatic.com/firebasejs/${V}/firebase-app.js`),
    import(`https://www.gstatic.com/firebasejs/${V}/firebase-auth.js`),
    import(`https://www.gstatic.com/firebasejs/${V}/firebase-firestore.js`),
  ]);
  const app = appMod.initializeApp(firebaseConfig);
  return { auth: A.getAuth(app), db: F.getFirestore(app), A, F };
}

// Shared helper functions
export const $ = (s, root = document) => root.querySelector(s);

export const money = (n) =>
  "Rs. " + Number(n || 0).toLocaleString("en-LK", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

let toastTimer;
export function toast(msg, isError = false) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.toggle("error", isError);
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), 3500);
}

export const CATEGORY_EMOJI = { Bread: "🍞", Cakes: "🎂", "Cakes & sweets": "🍰", Buns: "🥯", "Short eats": "🥐", Sweets: "🍩", Drinks: "☕" };
export const emojiFor = (cat) => CATEGORY_EMOJI[cat] || "🧁";

export const ORDER_STATUSES = ["pending", "preparing", "ready", "delivered", "cancelled"];

export function formatDate(ts) {
  if (!ts) return "";
  const d = ts.toDate ? ts.toDate() : new Date(ts);
  return d.toLocaleString("en-LK", { dateStyle: "medium", timeStyle: "short" });
}

export function authError(e) {
  const map = {
    "auth/email-already-in-use": "An account already exists with this email. Please sign in.",
    "auth/invalid-credential": "Wrong email or password.",
    "auth/invalid-email": "Invalid email address.",
    "auth/weak-password": "Password must be at least 6 characters.",
    "auth/too-many-requests": "Too many attempts. Please try again later.",
    "auth/unauthorized-domain": "This domain is not added to Firebase Authorized domains.",
  };
  return map[e?.code] || e?.message || "Something went wrong";
}

// Sample products shown when Firebase isn't connected (can also be added to the database from the admin page)
export const SAMPLE_PRODUCTS = [
  { name: "Sandwich Bread", category: "Bread", price: 180, description: "Soft loaf, baked fresh every day" },
  { name: "Roast Paan", category: "Bread", price: 70, description: "Classic roast bread, perfect with morning tea" },
  { name: "Fish Bun", category: "Buns", price: 90, description: "Spicy fish filling" },
  { name: "Seeni Sambol Bun", category: "Buns", price: 80, description: "Sweet and spicy seeni sambol filling" },
  { name: "Chicken Roll", category: "Short eats", price: 120, description: "Crispy roll with chicken filling" },
  { name: "Vegetable Patty", category: "Short eats", price: 70, description: "Patty with vegetable filling" },
  { name: "Butter Cake (500g)", category: "Cakes", price: 950, description: "Homestyle butter cake" },
  { name: "Chocolate Cake (1kg)", category: "Cakes", price: 3200, description: "For birthdays — order one day in advance" },
  { name: "Doughnut", category: "Sweets", price: 100, description: "Sugar-glazed doughnut" },
];

/**
 * Shrinks a photo in the browser so it can be stored in the database (no paid storage needed).
 * Longest side 700px, JPEG. Returns a data URL (usually 40–120 KB).
 */
export async function resizePhoto(file, maxSide = 700) {
  if (!file.type.startsWith("image/")) throw new Error("Please choose a photo (JPG or PNG).");
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error("This photo could not be opened."));
      i.src = url;
    });
    const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    let quality = 0.8, data = canvas.toDataURL("image/jpeg", quality);
    while (data.length > 400000 && quality > 0.4) { quality -= 0.1; data = canvas.toDataURL("image/jpeg", quality); }
    return data;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Web address of a product photo, sized for the page.
 * Cloudinary photos are cut to the right shape by Cloudinary:
 *  - with a saved crop → exactly that part of the photo
 *  - without → Cloudinary's smart crop finds the food and centres it
 * Older photos stored in the database (data) are returned as they are.
 */
export function photoUrl(rec, w = 800, h = 600) {
  if (!rec) return "";
  if (typeof rec === "string") return rec;
  if (rec.url) {
    const c = rec.crop;
    const t = c
      ? `c_crop,x_${Math.round(c.x)},y_${Math.round(c.y)},w_${Math.round(c.w)},h_${Math.round(c.h)}/c_fill,w_${w},h_${h},q_auto,f_auto`
      : `c_fill,g_auto,w_${w},h_${h},q_auto,f_auto`;
    return rec.url.replace("/upload/", `/upload/${t}/`);
  }
  return rec.data || "";
}
