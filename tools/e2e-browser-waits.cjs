/* E2E navigation reuses P9's document/bootstrap readiness, never a fixed sleep. */
function browserWaits(browser, origin) {
  const base = new URL(origin);
  if (!['localhost', '127.0.0.1', '[::1]'].includes(base.hostname)) throw Error('E2E browser origin must be local');
  return {
    go(route) {
      const target = new URL(route, base);
      if (target.origin !== base.origin || target.username || target.password) throw Error('E2E navigation must remain on the local test host');
      return browser.goto(target.href);
    },
    async until(predicate, label, argument) {
      for (let attempt = 0; attempt < 60; attempt++) {
        try { if (await browser.eval(predicate, argument)) return true; }
        catch (error) {
          if (!/Inspected target navigated|Execution context was destroyed|Cannot find context|Cannot find default execution context/i.test(String(error?.message))) throw error;
        }
        await new Promise(resolve => setTimeout(resolve, 250));
      }
      throw Error('timeout: ' + label);
    }
  };
}
module.exports = { browserWaits };
