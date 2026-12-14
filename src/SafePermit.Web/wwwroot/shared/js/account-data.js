/* Browser-local account separation. This is UX isolation, not server authorization.
 * Canonical permits remain shared so the review chain can process a worker's submission.
 * Unattributed legacy records are never silently assigned to a newly created account. */
(function (root) {
  "use strict";
  if (root.SafePermitAccountData) return;
  const native = root.localStorage;
  const personalKey = /^(safePermitDraft|safePermitCorrectionContext$|safePermitCompleteDraft$|safePermitSubmittedDraftReceipt$|safePermitWorkerAi|safePermitAiPendingSuggestion$|safePermit(?:Worker|Safety)NotificationsRead(?::v2)?$|safePermitSupervisorNotificationReadIndexes$|safePermitAdminNotifications$|safePermitCockpitViews:|safePermitRecent|safePermitFavorites)/;
  function account() {
    // A failed/invalid stored session must not fall back to a sample account.
    const value = root.SafePermitAccounts?.sessionAccount();
    if (!value && root.sessionStorage.getItem("safePermitAccountSession:v1")) throw Error("Account session is unavailable. Sign in again.");
    return value || null;
  }
  function worker() { return /\/worker\//.test(root.location.pathname); }
  function stamp(value) { return String(value.createdAt || "legacy"); }
  function key(name) {
    const user = account();
    return user && personalKey.test(name) ? name + ":account:v1:" + encodeURIComponent(user.id) + ":" + encodeURIComponent(stamp(user)) : name;
  }
  function canReadPermit(permit) {
    if (!permit) return false;
    const user = account();
    if (user?.role === 'Supervisor' && root.SafePermitAssignments) return root.SafePermitAssignments.canReview(permit,user);
    if (!worker()) return true;
    if (!user) return !permit.ownerAccountId;
    return String(permit.ownerAccountId || "") === String(user.id) && permit.ownerAccountCreatedAt === stamp(user);
  }
  function filterPermits(items) { return items.filter(canReadPermit); }
  function preparePermit(input) {
    const user = account();
    const result = {...input};
    // Supplied owner fields never select another account at the create boundary.
    delete result.ownerAccountId; delete result.ownerAccountCreatedAt;
    if (user) {
      if (user.role !== "Worker") throw Error("Only a worker account can create a permit.");
      result.ownerAccountId = String(user.id);
      result.ownerAccountCreatedAt = stamp(user);
      result.workerName = user.name;
      result.basicInfo = {...result.basicInfo, workerName:user.name};
    }
    return result;
  }
  function assertMutation(existing, proposed) {
    const actor=account();
    if(existing&&actor?.role==='Supervisor'&&root.SafePermitAssignments&&!root.SafePermitAssignments.canReview(existing,actor)) throw Error('This permit is assigned to another supervisor.');
    if (worker() && (existing ? !canReadPermit(existing) : !!account())) throw Error("Permit is not available to this account.");
    if (existing && ["ownerAccountId", "ownerAccountCreatedAt"].some(field => Object.prototype.hasOwnProperty.call(proposed, field) && existing[field] !== proposed[field]))
      throw Error("Permit ownership cannot be changed.");
  }
  const storage = Object.freeze({
    getItem(name) {
      const raw = native.getItem(key(name));
      if (!worker() || !["safePermitSubmittedPermits", "safePermitSubmittedPermit", "safePermitPermits"].includes(name) || raw === null) return raw;
      const value = JSON.parse(raw);
      if (name === "safePermitSubmittedPermit") return value && canReadPermit(value) ? JSON.stringify(value) : null;
      if (!Array.isArray(value)) throw Error("Stored permit list is unavailable.");
      return JSON.stringify(filterPermits(value));
    },
    setItem(name, value) {
      if (["safePermitSubmittedPermits", "safePermitSubmittedPermit", "safePermitPermits"].includes(name)) throw Error("Use the canonical permit repository to write permits.");
      native.setItem(key(name), value);
    },
    removeItem(name) { native.removeItem(key(name)); }
  });
  function samplesAllowed() { return !account(); }
  function readDraft() {
    const raw = storage.getItem('safePermitDraftBasicInfo');
    const basic = JSON.parse(raw || 'null');
    if (!basic) return null;
    if (typeof basic !== 'object' || Array.isArray(basic)) throw Error('Stored draft is unavailable.');
    const receipt = JSON.parse(storage.getItem('safePermitSubmittedDraftReceipt') || 'null');
    if (receipt && receipt.basicRaw === raw) return null;
    // A correction is a working copy of an existing permit, not another permit.
    const correction = JSON.parse(storage.getItem('safePermitCorrectionContext') || 'null');
    if (correction?.id && root.SafePermitData?.getPermit(correction.id)) return null;
    return basic;
  }
  root.SafePermitAccountData = Object.freeze({account, key, storage, canReadPermit, filterPermits, preparePermit, assertMutation, samplesAllowed, readDraft});
})(window);
