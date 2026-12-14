/* Owner commands go to /api/owner/* (server mode). There is no browser-local copy of commercial records. */
(function(root){
 'use strict';if(root.SafePermitOwnerRepository)return;

 // Server mode: every command goes to /api/owner/* with an Idempotency-Key; the server validates the transition and answers with the stored record.
 if(/(?:^|;\s*)safepermit_mode=server/.test(root.document.cookie||'')){
  const base=new URL('../api/',root.document.currentScript?root.document.currentScript.src:root.location.href).href;
  async function call(method,path,body,key){
   const csrf=(await(await root.fetch(base+'auth/csrf',{credentials:'same-origin'})).json()).token;
   const headers=Object.assign({Accept:'application/json'},body===undefined?{}:{'Content-Type':'application/json'},{'X-CSRF-TOKEN':csrf},key?{'Idempotency-Key':key}:{});
   const response=await root.fetch(base+path,{method,credentials:'same-origin',headers,body:body===undefined?undefined:JSON.stringify(body)});
   let data=null;try{data=await response.json();}catch(_){/* no body */}
   if(!response.ok){const code=response.status===401||response.status===403?'OWNER_REQUIRED':((data&&data.code)||'REQUEST_FAILED');throw Object.assign(Error(code),{code,status:response.status});}
   return data;
  }
  const post=(path)=>(input,key)=>call('POST','owner/'+path,input,key);
  root.SafePermitOwnerRepository=Object.freeze({mode:'server',
   snapshot:()=>call('GET','owner/commercial-snapshot'),
   updateLead:post('lead-events'),createCompany:post('companies'),linkBilling:post('company-billing-links'),createQuote:post('quotes'),updateQuote:post('quote-decisions'),
   createSubscription:post('agreements'),issueInvoice:post('invoices'),recordPayment:post('manual-transfers'),confirmSetup:post('setup-confirmations')
  });
  return;
 }
 // Outside server mode there is no owner data: every call says so (the owner pages need the server; tests inject their own repository before this script).
 const needServer=()=>Promise.reject(Object.assign(Error('SERVER_REQUIRED'),{code:'SERVER_REQUIRED'}));
 root.SafePermitOwnerRepository=Object.freeze({mode:'unavailable',snapshot:needServer,updateLead:needServer,createCompany:needServer,linkBilling:needServer,createQuote:needServer,updateQuote:needServer,createSubscription:needServer,issueInvoice:needServer,recordPayment:needServer,confirmSetup:needServer});
})(window);
