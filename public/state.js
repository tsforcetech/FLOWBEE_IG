// Shared app state (single object, imported by every module).
export const ctx = {
  store: null, user: null,
  accounts: [], automations: [], logs: [], prefs: {},
  openCreate: () => {}, // set by app.js
};
