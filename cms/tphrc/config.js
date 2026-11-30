// The only file to change for each client. Everyone can read it: never put passwords, admin tokens or service accounts here.
window.PM_CONFIG = {
  // Where the app is hosted. Use ".../sdk/demo" to design with sample data.
  // Local for now: the built app served by `vite preview` (npm run build -w app first). Change to the live app site before going live.
  sdk: "http://localhost:4173/sdk/v1",

  // The venue's ID, as in https://YOUR-APP-SITE/{tenant}/book
  tenant: "tphrc",

  // Same values as VITE_FIREBASE_* in app/.env
  firebase: { apiKey: "AIzaSyAOTYK7He49_rhYnIfGVqW7S-j_loRMPO8", projectId: "picklepos-1da7b", appId: "1:587735042183:web:656a0132e25ac0e1275022" },

  // "template" = our page. Or the path of this client's own page, like "custom/booking.html".
  pages: { booking: "custom/booking.html", display: "custom/display.html" },
};
