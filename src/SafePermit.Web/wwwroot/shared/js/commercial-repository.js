/* Replace SafePermitCommercialRepository with a server repository BEFORE this script.
 * Default is an explicitly local preview. No network calls, secrets or permit mutations. */
(function(root){
 'use strict';
 if(root.SafePermitCommercialRepository)return;

 // Server mode: the demo request, the billing page and the hosted checkout all go to the server (CSRF header, Idempotency-Key on every create).
 if(/(?:^|;\s*)safepermit_mode=server/.test(root.document.cookie||'')){
  const base=new URL('../../api/',root.document.currentScript?root.document.currentScript.src:root.location.href).href;
  async function call(method,path,body,key){
   const csrf=(await(await root.fetch(base+'auth/csrf',{credentials:'same-origin'})).json()).token;
   const headers=Object.assign({Accept:'application/json'},body===undefined?{}:{'Content-Type':'application/json'},{'X-CSRF-TOKEN':csrf},key?{'Idempotency-Key':key}:{});
   const response=await root.fetch(base+path,{method,credentials:'same-origin',headers,body:body===undefined?undefined:JSON.stringify(body)});
   let data=null;try{data=await response.json();}catch(_){/* no body */}
   if(!response.ok){const code=response.status===401||response.status===403?'ADMIN_REQUIRED':((data&&data.code)||'REQUEST_FAILED');throw Object.assign(Error(code),{code,status:response.status});}
   return data;
  }
  const cleanToken=v=>{if(typeof v!=='string'||!/^[a-zA-Z0-9-]{16,100}$/.test(v))throw Object.assign(Error('INVALID_INPUT'),{code:'INVALID_INPUT'});return v;};
  root.SafePermitCommercialRepository=Object.freeze({mode:'server',
   submitDemo(input,key){return call('POST','commercial/demo-requests',{company:String(input.company||'').trim(),name:String(input.name||'').trim(),email:String(input.email||'').trim(),phone:String(input.phone||'').trim(),needs:String(input.needs||'').trim(),sites:Number(input.sites),people:Number(input.people),consent:input.consent===true,plan:input.plan||null},cleanToken(key));},
   getBilling(){return call('GET','billing');},
   getAccount(){return call('GET','auth/me');},
   saveBillingProfile(input){return call('PUT','billing/profile',{legalName:String(input.legalName||'').trim(),billingEmail:String(input.billingEmail||'').trim(),address:String(input.address||'').trim()});},
   requestInvoice(input,key){return call('POST','billing/requests',{kind:input.kind,plan:input.plan||null},cleanToken(key));},
   startCheckout(invoiceId){return call('POST','billing/invoices/'+encodeURIComponent(invoiceId)+'/checkout');},
   refreshInvoice(invoiceId){return call('POST','billing/invoices/'+encodeURIComponent(invoiceId)+'/refresh');},
   startCliq(invoiceId){return call('POST','billing/invoices/'+encodeURIComponent(invoiceId)+'/cliq');},
   cliqStatus(invoiceId,messageId){return call('GET','billing/invoices/'+encodeURIComponent(invoiceId)+'/cliq/'+encodeURIComponent(messageId));}
  });
  return;
 }
 // Outside server mode nothing is stored in the browser: every call says a server is needed.
 const needServer=()=>Promise.reject(Object.assign(new Error('SERVER_REQUIRED'),{code:'SERVER_REQUIRED'}));
 root.SafePermitCommercialRepository=Object.freeze({mode:'unavailable',submitDemo:needServer,getBilling:needServer,saveBillingProfile:needServer,requestInvoice:needServer,startCheckout:needServer,refreshInvoice:needServer});
})(window);
