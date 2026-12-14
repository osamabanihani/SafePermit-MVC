/* Browser-test helper for the legacy local mode: creates one browser-local account for a role and signs it in, exactly as the sign-in page does
   (a salted verifier, then SafePermitAccounts.signIn). It replaces the removed quick-role entry; nothing here ships with the site. */
const LABELS = { worker: 'Worker', supervisor: 'Supervisor', safety: 'Safety Officer', admin: 'Admin' };

async function signInAs(browser, role, returnTo) {
  // Stay on the current page when it already has the account service (so a page under test is not left); otherwise open the sign-in page.
  if (!(await browser.eval(() => typeof SafePermitAccounts !== 'undefined'))) await browser.goto('/auth/login/');
  const result = await browser.eval(async ({ role, label }) => {
    const credential = await SafePermitAccounts.createCredential('LocalTest42');
    const email = role + '.local@example.test';
    const users = (() => { try { const value = JSON.parse(localStorage.getItem('safePermitAdminUsers') || '[]'); return Array.isArray(value) ? value : []; } catch (_) { return []; } })();
    if (!users.some(u => u.email === email)) {
      users.push({ id: 'LOCAL-' + role, name: 'Local ' + label, email, phone: '+962790001122', department: 'Operations', site: 'All Sites', role: label, status: 'Active',
        createdAt: '2026-10-28T00:00:00Z', createdByAdmin: true, mustChangePassword: false, passwordCredential: credential });
      localStorage.setItem('safePermitAdminUsers', JSON.stringify(users));
    }
    const signed = await SafePermitAccounts.signIn(email, 'LocalTest42');
    return signed && signed.ok === true;
  }, { role, label: LABELS[role] });
  if (!result) throw new Error('local sign-in failed for ' + role);
  if (returnTo) await browser.goto(returnTo);
}

async function signOut(browser) {
  await browser.eval(() => SafePermitAccounts.clearSession());
}

module.exports = { signInAs, signOut };
