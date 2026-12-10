// Simple photo cropper: drag to move, slider to zoom. Output is always 4:3 (same shape as the menu cards).
import { $ } from "./firebase.js";

const OUT_W = 800, OUT_H = 600;
let img = null, W = 0, H = 0, base = 1, zoom = 1, x = 0, y = 0, resolver = null, drag = null, bound = false;

function layout() {
  const el = $("#crop-img");
  const dw = img.naturalWidth * base * zoom, dh = img.naturalHeight * base * zoom;
  x = Math.min(0, Math.max(W - dw, x));
  y = Math.min(0, Math.max(H - dh, y));
  el.style.width = dw + "px"; el.style.height = dh + "px";
  el.style.transform = `translate(${x}px, ${y}px)`;
}

function close(result) {
  $("#crop-modal").classList.remove("open");
  const r = resolver; resolver = null;
  if (r) r(result);
}

// Adds the cropper window to the page if it is not there yet (so it works with any version of admin.html)
function ensureMarkup() {
  const old = document.getElementById("crop-modal");
  if (old && old.querySelector("#crop-auto")) return;
  if (old) old.remove();
  const style = document.createElement("style");
  style.textContent = `
    #crop-modal .crop-card { width: min(560px, 100%); }
    #crop-modal .crop-frame { position: relative; width: 100%; aspect-ratio: 4 / 3; overflow: hidden; border-radius: 20px; background: #eee; cursor: grab; touch-action: none; user-select: none; }
    #crop-modal .crop-frame:active { cursor: grabbing; }
    #crop-modal .crop-frame img { position: absolute; left: 0; top: 0; max-width: none; pointer-events: none; }
    #crop-modal .crop-zoom { display: flex; align-items: center; gap: 10px; margin-top: 14px; }
    #crop-modal .crop-zoom input { flex: 1; }
    #crop-modal .crop-actions { display: flex; gap: 10px; justify-content: flex-end; margin-top: 20px; }`;
  document.head.appendChild(style);
  const wrap = document.createElement("div");
  wrap.innerHTML = `
  <div class="modal" id="crop-modal" aria-hidden="true">
    <div class="auth-card crop-card">
      <h3 style="margin-bottom:6px">Adjust photo</h3>
      <p class="muted small" id="crop-title" style="text-align:center"></p>
      <p class="muted small" style="text-align:center;margin-bottom:14px">Drag the photo to move it. Use the slider to zoom. The menu shows exactly what is inside the box.</p>
      <div class="crop-frame" id="crop-frame"><img id="crop-img" alt="" draggable="false" /></div>
      <label class="crop-zoom">🔍 <input type="range" id="crop-zoom" min="1" max="4" step="0.01" value="1" /></label>
      <div class="crop-actions">
        <button class="btn btn-ghost" id="crop-cancel" type="button">Cancel</button>
        <button class="btn btn-ghost" id="crop-auto" type="button" title="Let Cloudinary find the food and centre it">✨ Auto-centre</button>
        <button class="btn btn-blue" id="crop-save" type="button">Save this position →</button>
      </div>
    </div>
  </div>`;
  document.body.appendChild(wrap.firstElementChild);
}

function bind() {
  const frame = $("#crop-frame");
  frame.addEventListener("pointerdown", (e) => { drag = { sx: e.clientX, sy: e.clientY, x, y }; frame.setPointerCapture(e.pointerId); });
  frame.addEventListener("pointermove", (e) => { if (!drag) return; x = drag.x + e.clientX - drag.sx; y = drag.y + e.clientY - drag.sy; layout(); });
  frame.addEventListener("pointerup", () => (drag = null));
  frame.addEventListener("pointercancel", () => (drag = null));
  frame.addEventListener("wheel", (e) => { e.preventDefault(); setZoom(zoom * (e.deltaY < 0 ? 1.08 : 0.93)); }, { passive: false });
  $("#crop-zoom").addEventListener("input", (e) => setZoom(Number(e.target.value)));
  $("#crop-cancel").addEventListener("click", () => close(null));
  $("#crop-auto").addEventListener("click", () => close({ auto: true }));
  $("#crop-save").addEventListener("click", () => {
    const s = base * zoom;
    close({
      auto: false,
      // the part of the original photo inside the box, in photo pixels
      crop: { x: Math.max(0, -x / s), y: Math.max(0, -y / s), w: W / s, h: H / s },
      width: img.naturalWidth, height: img.naturalHeight,
      data: () => render(),
    });
  });
}

function setZoom(z) {
  z = Math.max(1, Math.min(4, z));
  // keep the centre of the frame in the same place
  const cx = (W / 2 - x) / zoom, cy = (H / 2 - y) / zoom;
  zoom = z;
  x = W / 2 - cx * zoom; y = H / 2 - cy * zoom;
  $("#crop-zoom").value = String(z);
  layout();
}

function render() {
  const canvas = document.createElement("canvas");
  canvas.width = OUT_W; canvas.height = OUT_H;
  const ctx = canvas.getContext("2d");
  const f = OUT_W / W;
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, OUT_W, OUT_H);
  ctx.drawImage(img, x * f, y * f, img.naturalWidth * base * zoom * f, img.naturalHeight * base * zoom * f);
  let q = 0.82, data = canvas.toDataURL("image/jpeg", q);
  while (data.length > 400000 && q > 0.4) { q -= 0.1; data = canvas.toDataURL("image/jpeg", q); }
  return data;
}

/**
 * Opens the cropper for a File or an image URL.
 * Resolves with null (cancelled), { auto: true }, or { crop: {x,y,w,h}, width, height, data() }.
 */
export async function cropPhoto(source, title = "") {
  if (!document.querySelector("#crop-modal #crop-auto")) bound = false;
  ensureMarkup();
  if (!bound) { bind(); bound = true; }
  const src = typeof source === "string" ? source : await new Promise((res, rej) => {
    if (!source.type.startsWith("image/")) return rej(new Error("Please choose a photo (JPG or PNG)."));
    const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(new Error("This photo could not be opened.")); r.readAsDataURL(source);
  });
  img = await new Promise((res, rej) => { const i = new Image(); i.crossOrigin = "anonymous"; i.onload = () => res(i); i.onerror = () => rej(new Error("This photo could not be opened.")); i.src = src; });
  $("#crop-title").textContent = title;
  $("#crop-img").src = src;
  $("#crop-modal").classList.add("open");
  const rect = $("#crop-frame").getBoundingClientRect();
  W = rect.width; H = rect.height;
  base = Math.max(W / img.naturalWidth, H / img.naturalHeight);
  zoom = 1; $("#crop-zoom").value = "1";
  x = (W - img.naturalWidth * base) / 2; y = (H - img.naturalHeight * base) / 2;
  layout();
  return new Promise((res) => (resolver = res));
}
