# Co-op Bakery Website

## Files
- `index.html` — the customer website (menu, cart, login, orders)
- `admin.html` — for staff (view orders, manage products)
- `css/style.css` — colours and design
- `js/firebase-config.js` — **paste your Firebase config here**
- `js/app.js`, `js/admin.js`, `js/firebase.js` — the logic
- `firestore.rules` — database security rules (paste into the Firebase Console)
- `images/` — your photos (add hero.jpg to show it on the home page)

## Database (Firestore) collections
- `products` — name, category, price, description, image, available
- `orders` — userId, customerName, phone, type, address, items, total, status, createdAt
- `admins` — Document ID = the admin's UID (add from the Firebase Console only)

## Run locally
Double-clicking the file will not work. Install the **Live Server** extension in VS Code, then
right-click `index.html` → **Open with Live Server**.
