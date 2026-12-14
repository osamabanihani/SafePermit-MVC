/* Session activity signal (M1 session management, idle timeout). Server mode only.
 *
 * The server ends a session after 30 minutes without user activity. Reading data with GET is not activity, so a page the person is reading or
 * filling in tells the server about real input: a trusted pointer, key, touch or wheel event in a visible page sends
 * POST /api/auth/session/activity, at most once every 20 seconds. Nothing is sent from timers, from hidden tabs, or for synthetic events.
 * The server stores activity at most once a minute, so a session can end up to about 80 seconds before 30 minutes after the last input, never later.
 * Where server-side sessions are switched off the endpoint answers 404 and the page stops sending. Each answer carries the server's own end
 * times (event "safepermit:session-times"), for the expiry warning.
 */
(function (root) {
  'use strict';
  if (root.SafePermitSessionActivity) return;
  const doc = root.document;
  if (!/(?:^|;\s*)safepermit_mode=server/.test(doc.cookie || '')) { root.SafePermitSessionActivity = Object.freeze({ active: false }); return; }
  const script = doc.currentScript;
  const apiBase = new URL('../../api/', script ? script.src : root.location.href).href;
  const EVERY_MS = 20000;
  let lastSent = -Infinity, inFlight = false, stopped = false, token = null;

  async function send() {
    if (stopped || inFlight) return;
    inFlight = true; lastSent = Date.now();
    try {
      if (!token) token = (await (await root.fetch(apiBase + 'auth/csrf', { credentials: 'same-origin' })).json()).token;
      const response = await root.fetch(apiBase + 'auth/session/activity', { method: 'POST', credentials: 'same-origin', headers: { Accept: 'application/json', 'X-CSRF-TOKEN': token } });
      if (response.status === 404) stopped = true;          // switched off on this server
      else if (response.status === 400) token = null;       // the token is no longer valid: take a new one next time
      else if (response.ok) doc.dispatchEvent(new CustomEvent('safepermit:session-times', { detail: await response.json() }));
    } catch (_) { /* offline: the next input tries again */ }
    finally { inFlight = false; }
  }

  function onInput(event) {
    if (!event.isTrusted || doc.hidden) return;             // only real input from the person at a visible page
    if (Date.now() - lastSent < EVERY_MS) return;
    send();
  }
  ['pointerdown', 'keydown', 'touchstart', 'wheel'].forEach(type => doc.addEventListener(type, onInput, { capture: true, passive: true }));
  root.SafePermitSessionActivity = Object.freeze({ active: true, stopped: () => stopped });
})(window);
