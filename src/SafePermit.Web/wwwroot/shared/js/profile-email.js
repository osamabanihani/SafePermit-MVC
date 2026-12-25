/* Sign-in email changes are separate from ordinary contact preferences. */
(function () {
  'use strict';
  if (window.SafePermitProfileEmail) return;
  window.SafePermitProfileEmail = true;
  const host=document.querySelector('.profile-main,.admin-profile-main');
  if (!host || !window.SafePermitAccountSettings) return;
  const panel=document.createElement('section');
  panel.id='email-settings';panel.className='sp-profile-password sp-profile-email';panel.setAttribute('aria-labelledby','emailSettingsTitle');
  panel.innerHTML='<h2 id="emailSettingsTitle">Change sign-in email</h2><p id="emailAccountContext" dir="ltr" data-i18n-ignore></p>'+ 
    '<p id="emailSettingsHint">This email is used for sign-in. Confirm your current password to request a change.</p>'+
    '<form id="changeEmailForm" novalidate aria-describedby="emailSettingsHint">'+
    '<div class="sp-password-field"><label for="newAccountEmail">New email address</label><input id="newAccountEmail" type="email" autocomplete="email" dir="ltr" maxlength="254" required/></div>'+
    '<div class="sp-password-field"><label for="emailCurrentPassword">Current password</label><input id="emailCurrentPassword" type="password" autocomplete="current-password" maxlength="128" required/></div>'+
    '<button type="submit" class="sp-btn sp-btn--primary" disabled>Save email change</button><p id="accountEmailMessage" role="status" aria-live="polite" tabindex="-1"></p></form>'+
    '<button type="button" class="sp-btn sp-btn--secondary" id="retryEmailSettings" hidden style="display:none">Retry</button>'+
    '<p id="emailModeNote" class="sp-password-local-note"></p>';
  host.insertBefore(panel,host.querySelector('#password-settings'));
  const form=panel.querySelector('form'),next=panel.querySelector('#newAccountEmail'),password=panel.querySelector('#emailCurrentPassword');
  const submit=form.querySelector('button'),message=panel.querySelector('#accountEmailMessage'),context=panel.querySelector('#emailAccountContext');
  const retry=panel.querySelector('#retryEmailSettings');
  const role=location.pathname.match(/\/(worker|supervisor|safety|admin)\/profile\//)?.[1];
  const serverMode=/(?:^|;\s*)safepermit_mode=server/.test(document.cookie || "");
  let pending=false,identity=null,retryKey=null,lastPayload=null,cooldownUntil=0,loadVersion=0,lastIdentity=null;
  const translate=()=>window.SafePermitI18n?.apply(panel);
  function say(text,error=false) {message.textContent=text;message.dataset.state=error?'error':'success';message.setAttribute('role',error?'alert':'status');translate();}
  function invalid(input,text) {input.setAttribute('aria-invalid','true');input.setAttribute('aria-describedby',message.id);say(text,true);input.focus();}
  async function load() {
    const version=++loadVersion;
    identity=null;submit.disabled=true;next.disabled=true;password.disabled=true;retry.disabled=true;
    try {
      const account=await SafePermitAccountSettings.getAccount();
      if(version!==loadVersion)return;
      if (account.workspaceRole!==role) throw Error('Wrong workspace.');
      // The server has no sign-in email change: the fields stay closed and the note below says why, without asking a signed-in person to sign in.
      const offered=!serverMode || SafePermitAccountSettings.mode!=='local';
      if (offered && SafePermitAccountSettings.mode==='local' && (!SafePermitAccounts.sessionAccount()?.passwordCredential || SafePermitAccounts.sessionAccount().mustChangePassword)) throw Error('Complete sign-in first.');
      if(lastIdentity && lastIdentity!==account.id){next.value='';password.value='';lastPayload=null;retryKey=null;}
      lastIdentity=account.id;retry.hidden=true;retry.style.display='none';
      identity=offered?account.id:null;context.textContent=account.email;submit.disabled=!offered;next.disabled=!offered;password.disabled=!offered;message.textContent='';
    } catch (_) {
      if(version!==loadVersion)return;
      const remote=SafePermitAccountSettings.mode==='http';
      retry.hidden=!remote;retry.style.display=remote?'':'none';
      say(remote?'Unable to load account settings. Retry or sign in again.':'Sign in to a created account to change its email.',true);
    } finally {if(version===loadVersion)retry.disabled=false;}
    if(version!==loadVersion)return;
    panel.querySelector('#emailModeNote').textContent=serverMode ?
      'Changing the sign-in email is not available in this version.' :
      SafePermitAccountSettings.mode==='local' ?
      'Local demo: this browser updates the sign-in email immediately. No verification email is sent.' :
      'Your current sign-in email stays active until both email addresses are confirmed by the server.';
    translate();
  }
  [next,password].forEach(input=>input.addEventListener('input',()=>{input.removeAttribute('aria-invalid');input.removeAttribute('aria-describedby');if(!pending)message.textContent='';}));
  form.addEventListener('submit',async event=>{
    event.preventDefault();if(pending || !identity || Date.now()<cooldownUntil)return;
    const email=next.value.trim().toLowerCase();
    if (!email || !next.validity.valid || !SafePermitAccounts.validateEmail(email)) return invalid(next,'Enter a valid email address.');
    if (email===context.textContent.trim().toLowerCase()) return invalid(next,'Enter a different email address.');
    if (!password.value) return invalid(password,'Enter your current password.');
    const payload={newEmail:email,currentPassword:password.value};
    if (!lastPayload || lastPayload.newEmail!==email || lastPayload.currentPassword!==password.value) {
      retryKey=typeof crypto.randomUUID==='function' ? crypto.randomUUID() : Array.from(crypto.getRandomValues(new Uint8Array(16)),value=>value.toString(16).padStart(2,'0')).join('');lastPayload=payload;
    }
    pending=true;submit.disabled=true;next.readOnly=true;password.readOnly=true;panel.setAttribute('aria-busy','true');message.textContent='Saving email change…';message.dataset.state='pending';message.setAttribute('role','status');translate();
    try {
      const live=await SafePermitAccountSettings.getAccount();
      if (live.id!==identity || live.workspaceRole!==role || live.email!==context.textContent) throw Object.assign(Error('Account changed.'),{code:'ACCOUNT_CHANGED'});
      const result=await SafePermitAccountSettings.requestEmailChange(payload,{idempotencyKey:retryKey});
      if(result.status==='changed-local') {
        if(result.account.id!==identity || result.account.email!==email) throw Error('Invalid email response.');
        context.textContent=result.account.email;
        document.dispatchEvent(new CustomEvent('safepermit:accountemailchange'));
        document.dispatchEvent(new CustomEvent('safepermit:profilechange'));
        say('Email changed in this browser. Use the new email the next time you sign in.');
      } else if(result.status==='pending-verification') {
        if (String(result.currentEmail).toLowerCase() !== live.email.toLowerCase()) throw Error('Account changed during the request.');
        say('Email change requested. Confirm the change from both email addresses. Your current sign-in email is unchanged.');
      } else throw Error('Email change was not confirmed.');
      next.value='';password.value='';lastPayload=null;retryKey=null;message.focus();
    } catch(error) {
      if(error.status===429 && error.retryAfterMs>0) cooldownUntil=Date.now()+error.retryAfterMs;
      const errors={CURRENT_PASSWORD:'Current password is incorrect.',EMAIL_INVALID:'Enter a valid email address.',EMAIL_IN_USE:'This email address is already in use.',EMAIL_UNCHANGED:'Enter a different email address.',ACCOUNT_CHANGED:'Account changed. Sign in again before retrying.',RATE_LIMITED:'Too many attempts. Wait before retrying.',REQUEST_TIMEOUT:'Request timed out. Your entries remain. Retry to check the same request.'};
      const text=errors[error.code] || 'Unable to save email. Your entries are still here. Please retry or sign in again.';
      if(error.code==='CURRENT_PASSWORD')invalid(password,text);else if(['EMAIL_IN_USE','EMAIL_INVALID','EMAIL_UNCHANGED'].includes(error.code))invalid(next,text);else say(text,true);
    } finally {
      pending=false;submit.disabled=Date.now()<cooldownUntil;next.readOnly=false;password.readOnly=false;panel.removeAttribute('aria-busy');
      if(submit.disabled)setTimeout(()=>{if(!pending)submit.disabled=false;},Math.min(2147483647,Math.max(0,cooldownUntil-Date.now())));
    }
  });
  window.addEventListener('beforeunload',event=>{if(pending){event.preventDefault();event.returnValue='';}});
  document.addEventListener('safepermit:accountemailchange',()=>{try{context.textContent=SafePermitAccounts.sessionAccount().email;}catch(_){}});
  document.addEventListener('safepermit:accountsettingschanged',()=>{if(!pending)load();});
  retry.addEventListener('click',load);
  load();
})();
