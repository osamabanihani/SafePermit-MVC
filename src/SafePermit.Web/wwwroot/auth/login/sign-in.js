/* SafePermit sign-in adapter. Who is signed in is decided by the server (Auth:Mode=server, the default): the credentials are checked
 * by ASP.NET Identity and the server answers with the workspace to open. The page only opens the gateway after { ok: true }. The gateway
 * is a visual handoff, never evidence of authentication, authorization or permit/safety approval.
 *
 * Contract:
 *   signIn(email, password, rememberMe) → Promise<{ ok: true, role, route } | { ok: false, reason: "mfa", mfa } | { ok: false, reason }>
 *   routeFor(me) → { ok: true, role, route } | { ok: false, reason }   (after the second sign-in step)
 */
(function (root) {
  "use strict";
  if (root.SafePermitSignIn) return;
  root.SafePermitSignIn = Object.freeze({
    signIn: function (email, password, rememberMe) {
      return root.SafePermitAccounts ? root.SafePermitAccounts.signIn(email, password, rememberMe === true) : Promise.resolve({ ok: false, reason: "error" });
    },
    routeFor: function (me) {
      return root.SafePermitAccounts && root.SafePermitAccounts.routeFor ? root.SafePermitAccounts.routeFor(me) : { ok: false, reason: "error" };
    }
  });
})(typeof window !== "undefined" ? window : globalThis);
