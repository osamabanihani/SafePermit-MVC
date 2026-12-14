/* Shared browser-local inbox for the prototype. Not a server authorization boundary. */
(function(root){
 'use strict';if(root.SafePermitMessages)return;
 const key='safePermitContactMessages',topics=['General question','Permit workflow','Safety and risk','Technical support'];
 // Server mode: Contact Us posts to /api/contact (public, rate limited); the Admin inbox reads /api/admin/messages.
 if(/(?:^|;\s*)safepermit_mode=server/.test(root.document.cookie||'')){
  const script=root.document.currentScript,base=new URL('../../api/',script?script.src:root.location.href).href;
  const failWith=(code,status)=>Object.assign(Error(code),{code,status});
  async function call(method,path,body){
   const csrf=(await(await root.fetch(base+'auth/csrf',{credentials:'same-origin'})).json()).token;
   const response=await root.fetch(base+path,{method,credentials:'same-origin',headers:Object.assign({Accept:'application/json'},body===undefined?{}:{'Content-Type':'application/json'},{'X-CSRF-TOKEN':csrf}),body:body===undefined?undefined:JSON.stringify(body)});
   let data=null;try{data=await response.json();}catch(_){/* no body */}
   if(!response.ok)throw failWith((data&&data.code)||'REQUEST_FAILED',response.status);
   return data;
  }
  const utc=iso=>iso?(/[zZ]|[+-]\d\d:?\d\d$/.test(iso)?iso:iso+'Z'):iso;
  const clean=r=>({id:r.id,name:r.name,email:r.email,topic:r.topic,message:r.message,createdAt:utc(r.createdAt),readAt:r.readAt?utc(r.readAt):null});
  async function submit(payload){return call('POST','contact',{name:String(payload.name||'').trim(),email:String(payload.email||'').trim(),topic:payload.topic,message:String(payload.message||'').trim()});}
  function list(){
   const request=new XMLHttpRequest();request.open('GET',base+'admin/messages',false);request.setRequestHeader('Accept','application/json');request.withCredentials=true;
   try{request.send();}catch(_){throw failWith('LOAD_FAILED',0);}
   if(request.status===401||request.status===403)throw failWith('ADMIN_REQUIRED',request.status);
   if(request.status!==200)throw failWith('LOAD_FAILED',request.status);
   return JSON.parse(request.responseText).map(clean);
  }
  async function markRead(id){const result=await call('POST','admin/messages/'+encodeURIComponent(id)+'/read');root.document.dispatchEvent(new CustomEvent('safepermit:messageschanged'));return clean(result);}
  root.SafePermitMessages=Object.freeze({key,mode:'server',submit,list,markRead});
  return;
 }
 function fail(code){return Object.assign(Error(code),{code});}
 function requireAdmin(){const account=root.SafePermitAccounts?.sessionAccount();if(!account||account.workspaceRole!=='admin')throw fail('ADMIN_REQUIRED');}
 function read(){const raw=root.localStorage.getItem(key);const records=raw===null?[]:JSON.parse(raw);if(!Array.isArray(records)||records.some(r=>!r||Array.isArray(r)||['name','email','topic','message','createdAt'].some(f=>typeof r[f]!=='string')||(r.id!==undefined&&(typeof r.id!=='string'||!r.id))||(r.readAt!==undefined&&r.readAt!==null&&(typeof r.readAt!=='string'||!Number.isFinite(Date.parse(r.readAt))))))throw fail('INVALID_MESSAGES');const duplicates=new Map();const normalized=records.map(r=>{let hash=2166136261;for(const c of [r.createdAt,r.email,r.message,r.name,r.topic].join('\u0000'))hash=Math.imul(hash^c.charCodeAt(0),16777619);const signature=(hash>>>0).toString(16),n=duplicates.get(signature)||0;duplicates.set(signature,n+1);return {...r,id:typeof r.id==='string'&&r.id?r.id:'legacy-'+signature+'-'+n,readAt:r.readAt||null};});if(new Set(normalized.map(r=>r.id)).size!==normalized.length)throw fail('INVALID_MESSAGES');return normalized;}
 function write(records){const value=JSON.stringify(records);root.localStorage.setItem(key,value);if(root.localStorage.getItem(key)!==value)throw fail('WRITE_FAILED');root.document.dispatchEvent(new CustomEvent('safepermit:messageschanged'));}
 function locked(work){return root.navigator?.locks?.request?root.navigator.locks.request('safepermit:contact-inbox',work):Promise.resolve().then(work);}
 async function submit(payload){const record={name:String(payload.name||'').trim(),email:String(payload.email||'').trim(),topic:payload.topic,message:String(payload.message||'').trim()};if(!record.name||record.name.length>80||record.email.length>100||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(record.email)||!topics.includes(record.topic)||record.message.length<10||record.message.length>800)throw fail('INVALID_MESSAGE');return locked(()=>{const records=read();let id;for(let attempt=0;attempt<8;attempt++){const candidate=root.crypto.randomUUID();if(!records.some(r=>r.id===candidate)){id=candidate;break;}}if(!id)throw fail('MESSAGE_ID_UNAVAILABLE');const item={...record,id,createdAt:new Date().toISOString(),readAt:null};write([item,...records]);return {...item};});}
 async function markRead(id){requireAdmin();return locked(()=>{requireAdmin();const records=read(),record=records.find(r=>r.id===id);if(!record)throw fail('MESSAGE_NOT_FOUND');if(!record.readAt){record.readAt=new Date().toISOString();write(records);}return {...record};});}
 root.SafePermitMessages=Object.freeze({key,mode:'local',submit,list(){requireAdmin();return read().map(r=>({...r}));},markRead});
})(window);
