// Disabled until the initial billing read, rendering and event binding complete.
// Do not substitute DOM existence, a sleep, or a synthetic requestSubmit for readiness.
module.exports = b => b.until(() => {
  const form = document.getElementById('billingProfileForm');
  return form && !form.querySelector('[type=submit]').disabled;
}, 'billing profile ready to save');
