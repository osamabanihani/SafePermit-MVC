/* Explicit account-settings boundary. Local is the shipped demo; HTTP is opt-in
 * after backend authentication exists. HTTP failures NEVER fall back to local writes. */
(function (root) {
  'use strict';
  if (root.SafePermitAccountSettings) return;
  function failure(code, message, status) { return Object.assign(Error(message || code), {code, status}); }
  function publicAccount(user) {
    if (!user || typeof user.id !== 'string' || !user.id || typeof user.email !== 'string' || !['worker','supervisor','safety','admin'].includes(user.workspaceRole))
      throw failure('INVALID_RESPONSE', 'The account response is unavailable.');
    return {id:user.id,name:user.name || '',email:user.email,workspaceRole:user.workspaceRole};
  }
  let adapter = Object.freeze({
    mode:'local',
    getAccount:async () => publicAccount(root.SafePermitAccounts.sessionAccount()),
    requestEmailChange:async ({newEmail,currentPassword}) => ({status:'changed-local',account:publicAccount(await root.SafePermitAccounts.changeEmail(newEmail,currentPassword))})
  });
  function configure(next) {
    if (!next || next.mode !== 'http' || typeof next.getAccount !== 'function' || typeof next.requestEmailChange !== 'function') throw Error('Configure a complete HTTP account adapter.');
    adapter = next;
    root.document?.dispatchEvent(new CustomEvent('safepermit:accountsettingschanged'));
  }
  function createHttpAdapter({baseUrl='/api/v1',getAccessToken,fetchImpl=root.fetch,timeoutMs=15000}={}) {
    if (typeof getAccessToken !== 'function' || typeof fetchImpl !== 'function') throw Error('Backend authentication and fetch are required.');
    const base = new URL(String(baseUrl).replace(/\/$/, '')+'/', root.location?.href || 'http://localhost/');
    if (base.protocol !== 'https:' && !(base.protocol === 'http:' && ['localhost','127.0.0.1','[::1]'].includes(base.hostname))) throw Error('Account settings require HTTPS outside localhost.');
    if (base.username || base.password || base.search || base.hash) throw Error('Invalid account API base URL.');
    if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) throw Error('A positive request timeout is required.');
    async function request(path, {method='GET',body,key,expectedStatus}={}) {
      const token = await getAccessToken();
      if (!token || typeof token !== 'string') throw failure('ACCOUNT_SESSION','Sign in again.',401);
      const controller = new AbortController();
      const timer = root.setTimeout(() => controller.abort(),timeoutMs);
      try {
        const response = await fetchImpl(new URL(path,base).href,{method,credentials:'omit',signal:controller.signal,
          headers:{Accept:'application/json',Authorization:'Bearer '+token,...(body ? {'Content-Type':'application/json'} : {}),...(key ? {'Idempotency-Key':key} : {})},
          ...(body ? {body:JSON.stringify(body)} : {})});
        let data;
        try { data = await response.json(); } catch (_) { throw failure('INVALID_RESPONSE','The account response is unavailable.',response.status); }
        if (!response.ok) {
          const error=failure(data?.error?.code || 'HTTP_ERROR', data?.error?.message || 'Account request failed.', response.status);
          const retry=response.headers?.get('Retry-After');
          if (retry) { const seconds=Number(retry); error.retryAfterMs=Number.isFinite(seconds) ? Math.max(0,seconds*1000) : Math.max(0,Date.parse(retry)-Date.now()) || 0; }
          throw error;
        }
        if (!(Array.isArray(expectedStatus) ? expectedStatus.includes(response.status) : response.status === expectedStatus)) throw failure('INVALID_RESPONSE','Unexpected account response.',response.status);
        return data;
      } catch (error) {
        if (controller.signal.aborted) throw failure('REQUEST_TIMEOUT','Request timed out. Retry with the same request key.');
        throw error;
      } finally { root.clearTimeout(timer); }
    }
    function pendingResult(data,expectedEmail) {
      if(data?.status!=='pending-verification' || !/^[A-Za-z0-9_-]{1,128}$/.test(data.requestId || '') ||
          typeof data.newEmail!=='string' || (expectedEmail && data.newEmail.toLowerCase()!==String(expectedEmail).trim().toLowerCase()) ||
          typeof data.currentEmail!=='string' || !data.currentEmail || !Number.isFinite(Date.parse(data.expiresAt)) ||
          data.confirmationPolicy!=='current-and-new-email' || typeof data.verification?.currentEmailConfirmed!=='boolean' || typeof data.verification?.newEmailConfirmed!=='boolean')
        throw failure('INVALID_RESPONSE','Email change was not confirmed.');
      return {status:data.status,requestId:data.requestId,currentEmail:data.currentEmail,newEmail:data.newEmail,expiresAt:data.expiresAt,confirmationPolicy:data.confirmationPolicy,verification:{...data.verification}};
    }
    return Object.freeze({
      mode:'http',
      getAccount:async () => publicAccount(await request('me',{expectedStatus:200})),
      requestEmailChange:async ({newEmail,currentPassword},{idempotencyKey}={}) => {
        if (!idempotencyKey || !/^[A-Za-z0-9-]{16,128}$/.test(idempotencyKey)) throw failure('IDEMPOTENCY_REQUIRED','A stable request key is required.');
        const data = await request('me/email-change-requests',{method:'POST',body:{newEmail,currentPassword},key:idempotencyKey,expectedStatus:202});
        return pendingResult(data,newEmail);
      },
      confirmEmailChange:async ({requestId,token}) => {
        if (typeof requestId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(requestId) || typeof token !== 'string' || !token) throw failure('INVALID_TOKEN','Verification is unavailable.');
        const data = await request('me/email-change-requests/'+encodeURIComponent(requestId)+'/confirm',{method:'POST',body:{token},expectedStatus:[200,202]});
        if (data?.status === 'pending-verification') return pendingResult(data);
        if (data?.status !== 'changed' || data.account?.emailVerified !== true) throw failure('INVALID_RESPONSE','Email verification was not confirmed.');
        return {status:'changed',account:publicAccount(data.account)};
      }
    });
  }
  root.SafePermitAccountSettings = Object.freeze({configure,createHttpAdapter,get mode(){return adapter.mode;},
    getAccount:() => adapter.getAccount(),requestEmailChange:(payload,options) => adapter.requestEmailChange(payload,options)});
})(typeof window !== 'undefined' ? window : globalThis);
