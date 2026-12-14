/* Platform owner sign-in. In server mode it is a real account with the platform-owner role (never company authentication). */
(function(root){
 'use strict';if(root.SafePermitOwnerAccess)return;

 // Server mode: the owner signs in with a real account holding the platform-owner role; the server decides, the page only asks.
 if(/(?:^|;\s*)safepermit_mode=server/.test(root.document.cookie||'')){
  const base=new URL('../api/',root.document.currentScript?root.document.currentScript.src:root.location.href).href;
  const failWith=(code,status)=>Object.assign(Error(code),{code,status});
  async function call(method,path,body){
   const csrf=(await(await root.fetch(base+'auth/csrf',{credentials:'same-origin'})).json()).token;
   const response=await root.fetch(base+path,{method,credentials:'same-origin',headers:Object.assign({Accept:'application/json'},body===undefined?{}:{'Content-Type':'application/json'},{'X-CSRF-TOKEN':csrf}),body:body===undefined?undefined:JSON.stringify(body)});
   let data=null;try{data=await response.json();}catch(_){/* no body */}
   if(!response.ok)throw Object.assign(failWith((data&&data.code)||'REQUEST_FAILED',response.status),{message:(data&&data.message)||'The request failed.'});
   return data;
  }
  async function ownerSessionOrSignOut(){
   const session=await getSession();
   if(!session){try{await call('POST','auth/logout');}catch(_){/* already signed out */}throw failWith('NOT_OWNER',403);}
   return session;
  }
  async function getSession(background){
   // background: the periodic re-check, which must never extend the session (when server-side sessions are on).
   const response=await root.fetch(base+'owner/session',{credentials:'same-origin',headers:background?{Accept:'application/json','X-SafePermit-Background':'1'}:{Accept:'application/json'}});
   if(response.status===401||response.status===403)return null;
   if(!response.ok)throw failWith('SESSION_UNAVAILABLE',response.status);
   const s=await response.json();return s&&s.scope==='platform-owner'?{...s,mode:'server'}:null;
  }
  root.SafePermitOwnerAccess=Object.freeze({mode:'server',getSession,
   async signIn(email,password){
    let answer;
    try{answer=await call('POST','auth/login',{email,password,rememberMe:false});}catch(e){throw e.status===401?failWith('INVALID_CREDENTIALS',401):e;}
    // Password accepted, second factor still owed: no session yet. The page runs the second step (shared/js/mfa-step.js), then completeSignIn().
    if(answer&&(answer.mfa==='CODE_REQUIRED'||answer.mfa==='SETUP_REQUIRED'))throw Object.assign(failWith('MFA_REQUIRED',200),{mfa:answer.mfa});
    return ownerSessionOrSignOut();
   },
   completeSignIn:()=>ownerSessionOrSignOut(),
   async signOut(){try{await call('DELETE','owner/session');}catch(_){/* the cookie is gone either way */}},
   async updateProfile(payload){await call('PATCH','owner/profile',{displayName:payload.displayName});},
   async changePassword(payload){await call('POST','owner/password',{currentPassword:payload.currentPassword,newPassword:payload.newPassword});}
  });
  return;
 }
 // Outside server mode there is no owner session.
 root.SafePermitOwnerAccess=Object.freeze({mode:'unavailable',async getSession(){return null;},async signOut(){}});
})(window);
