// The only file to change for each client. Everyone can read it: never put passwords, admin tokens or service accounts here.
window.PM_CONFIG = {
  // Where the app is hosted. Use ".../sdk/demo" to design with sample data.
  sdk: "https://YOUR-APP-SITE/sdk/v1",

  // The venue's ID, as in https://YOUR-APP-SITE/{tenant}/book
  tenant: "your-venue-id",

  // Same values as VITE_FIREBASE_* in app/.env
  firebase: { apiKey: "", projectId: "", appId: "" },

  // "template" = our page. Or the path of this client's own page, like "custom/booking.html".
  pages: { booking: "template", display: "template" },
};
