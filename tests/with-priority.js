// For tests about the Priority or Goals box: they're off by default, so turn them on in every Execute view of the test's data
// (a view that says showPriority: false stays off). Use: const { chromium } = require('./with-priority');
const pw = require('playwright');
const script = () => {
  const KEYS = ['treeflow_state_v1', 'treeflow_team_state_v1'], get = Storage.prototype.getItem;
  // A first start (the app looked and found nothing saved): turn it on once the app is up. Only the app's own read may
  // tell: looking earlier, as the page opens, now and then shows storage from before a reload.
  let fresh = false;
  document.addEventListener('DOMContentLoaded', () => {
    const app = fresh && window.TreeFlowApp; if (!app) return;
    const s = app.getState(); s.views.forEach(x => { x.showPriority = true; x.showGoals = true; }); s.showPriority = true; s.showGoals = true; app.render();
  });
  Storage.prototype.getItem = function (k) {
    const v = get.call(this, k);
    if (KEYS.includes(k) && !v && document.readyState === 'loading') fresh = true;
    if (!KEYS.includes(k) || !v) return v;
    try {
      const s = JSON.parse(v);
      (s.views || []).forEach(x => { if (x.showPriority === undefined) x.showPriority = true; if (x.showGoals === undefined) x.showGoals = true; });
      if (s.showPriority === undefined || !s.__prioSeen) { s.showPriority = true; s.showGoals = true; s.__prioSeen = true; }
      return JSON.stringify(s);
    } catch (e) { return v; }
  };
};
const chromium = { launch: async (o) => {
  const b = await pw.chromium.launch(o), make = b.newContext.bind(b);
  b.newContext = async (c) => { const ctx = await make(c); await ctx.addInitScript(script); return ctx; };
  b.newPage = async (c) => (await b.newContext(c)).newPage();
  return b;
} };
module.exports = { ...pw, chromium, devices: pw.devices };
