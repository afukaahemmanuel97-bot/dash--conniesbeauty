/* ------------------------------------------------------------------
   Connie's Beauty_Gh – settings
   ------------------------------------------------------------------ */
window.CB_CONFIG = {
  // PIN to open the dashboard.
  // NOTE: with online storage the PIN that counts is the DASHBOARD_PIN setting in Vercel.
  // (If you connect Google Sheets below, the PIN is checked by the Google
  //  script instead – set the same PIN there.)
  DASHBOARD_PIN: "1234",

  // Online storage address. "/api/submissions" uses the Vercel database (see SETUP.md);
  // or paste a Google Apps Script Web App URL instead. Makes every
  // submission, from any phone or computer, appear on the dashboard and
  // email the CEO automatically. Leave empty to keep data on this device only.
  // See SETUP.md for the 5-minute steps.
  CLOUD_URL: "/api/submissions"
};
