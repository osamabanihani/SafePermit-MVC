/* Public information pages keep a valid local session's route back to work.
 * A remembered role alone is never treated as a signed-in account. */
(function (root) {
  "use strict";
  if (root.SafePermitWorkspaceNavigation) return;
  const base = root.SafePermitPaths.projectRoot;
  const originals = new WeakMap();
  function destination() {
    try {
      const user = root.SafePermitAccounts?.sessionAccount();
      if (user) return root.SafePermitAccounts.guardWorkspace(user.workspaceRole) || new URL(user.workspaceRole + '/dashboard/', base).href;
      if (root.sessionStorage.getItem('safePermitAccountSession:v1')) return '';
      return '';
    } catch (_) { return ''; }
  }
  function loginLink(link) {
    try {
      const url = new URL(link.href, base);
      return url.origin === base.origin && url.pathname.replace(/index\.html$/, '') === new URL('auth/login/', base).pathname;
    } catch (_) { return false; }
  }
  function refresh() {
    const target = destination();
    const ar = root.document.documentElement.lang === 'ar';
    root.document.querySelectorAll('a[href],a[data-sp-login-link]').forEach(link => {
      if (!loginLink(link) && !originals.has(link)) return;
      if (!originals.has(link)) {
        const label = Array.from(link.querySelectorAll('span')).find(node => !node.hasAttribute('aria-hidden') && !node.children.length) || link;
        originals.set(link, { href:link.getAttribute('href'), label, text:label.textContent,
          attrs:['data-i18n-text','data-sc-text','data-sx','data-i18n-ignore'].map(name => [name,label.getAttribute(name)]), aria:link.getAttribute('aria-label') });
      }
      const initial = originals.get(link), label = initial.label;
      if (target) {
        link.href = target; link.setAttribute('data-sp-workspace-entry','');
        initial.attrs.forEach(([name]) => label.removeAttribute(name));
        label.setAttribute('data-i18n-ignore','');
        const text = ar ? 'العودة إلى مساحة العمل' : 'Back to workspace';
        if (label.textContent !== text) label.textContent = text;
        link.setAttribute('aria-label', text);
      } else if (link.hasAttribute('data-sp-workspace-entry')) {
        if (initial.href === null) link.removeAttribute('href'); else link.setAttribute('href',initial.href);
        link.removeAttribute('data-sp-workspace-entry'); label.textContent = initial.text;
        initial.attrs.forEach(([name,value]) => { if (value === null) label.removeAttribute(name); else label.setAttribute(name,value); });
        if (initial.aria === null) link.removeAttribute('aria-label'); else link.setAttribute('aria-label',initial.aria);
        root.SafePermitI18n?.apply(link);
      }
    });
  }
  let queued = false;
  function schedule() {
    if (queued) return;
    queued = true; root.requestAnimationFrame(() => {queued=false;refresh();});
  }
  const observer = new MutationObserver(schedule);
  observer.observe(root.document.body,{childList:true,subtree:true});
  root.addEventListener('pageshow',refresh);
  root.addEventListener('storage',schedule);
  root.addEventListener('safepermit:navbarready',refresh);
  root.document.addEventListener('safepermit:languagechange',schedule);
  root.document.addEventListener('safepermit:i18nready',schedule);
  root.document.addEventListener('safepermit:signout',schedule);
  // Recheck before following a stale link after another tab disables the account.
  root.document.addEventListener('click',event => {
    const link = event.target.closest?.('a[data-sp-workspace-entry]');
    if (link && !destination()) { refresh(); }
  },true);
  root.SafePermitWorkspaceNavigation=Object.freeze({refresh,destination});
  refresh();
})(window);
