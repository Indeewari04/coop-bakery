// =====================================================================
//  Paste the config you get from the Firebase Console here
//  (Project settings → Your apps → Web app → SDK setup and configuration)
// =====================================================================
export const firebaseConfig = {
  apiKey: "AIzaSyAwYxVPhyjAKLAqqNoVdB15_5sRvW3zgOk",
  authDomain: "coop-bakery.firebaseapp.com",
  projectId: "coop-bakery",
  storageBucket: "coop-bakery.firebasestorage.app",
  messagingSenderId: "292745470583",
  appId: "1:292745470583:web:5cae4b0ad25ccd85dc5c72",
};

// Do not change this
export const isConfigured = !firebaseConfig.apiKey.startsWith("YOUR_");
