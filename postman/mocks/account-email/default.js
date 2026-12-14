/* Synthetic contract simulation only. No user data, production tokens, or real email delivery.
 * Canonical contract: docs/API-CONTRACT-v10.json, /me and email-change operations. */
const http=require('node:http'),crypto=require('node:crypto');
const hash=value=>crypto.createHash('sha256').update(String(value)).digest('hex');
function read(req){if(req.body!==undefined)return Promise.resolve(req.body);return new Promise((resolve,reject)=>{let s='';req.on('data',c=>{s+=c;if(s.length>8192)reject(Error('Body too large'))});req.on('end',()=>{try{resolve(s?JSON.parse(s):{})}catch(e){reject(e)}});req.on('error',reject)})}
http.createServer(async(req,res)=>{
 const pendingBody=read(req),url=new URL(req.url,'http://localhost');
 const headers={'Content-Type':'application/json','Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'Authorization,Content-Type,Idempotency-Key','Access-Control-Allow-Methods':'GET,POST,OPTIONS','Access-Control-Expose-Headers':'Retry-After'};
 const send=(status,body,extra={})=>{res.writeHead(status,{...headers,...extra});res.end(JSON.stringify(body))};
 const error=(status,code)=>send(status,{error:{code,message:code}});
 try{
  if(req.method==='OPTIONS')return send(200,{});
  if(url.pathname==='/__qa/reset'&&req.method==='POST'){await pm.state.set('account-email:state',null);return send(200,{reset:true})}
  if(req.headers.authorization!=='Bearer synthetic-test-token')return error(401,'ACCOUNT_SESSION');
  let state=await pm.state.get('account-email:state');
  if(!state)state={account:{id:'QA-HTTP',name:'QA Worker',email:'worker@example.test',workspaceRole:'worker',emailVerified:true},requests:{},keys:{},sequence:0};
  if(req.method==='GET'&&url.pathname==='/api/v1/me')return send(200,state.account);
  if(req.method==='POST'&&url.pathname==='/api/v1/me/email-change-requests'){
   const body=await pendingBody,email=String(body.newEmail||'').trim().toLowerCase(),key=req.headers['idempotency-key'];
   if(!key||!/^[A-Za-z0-9-]{16,128}$/.test(key))return error(409,'IDEMPOTENCY_CONFLICT');
   if(Object.keys(body).some(k=>!['newEmail','currentPassword'].includes(k))||!email||!/^\S+@\S+\.\S+$/.test(email)||email.length>254)return error(400,'EMAIL_INVALID');
   const fingerprint=hash(JSON.stringify({email,passwordHash:hash(body.currentPassword)}));
   if(state.keys[key])return state.keys[key].fingerprint===fingerprint?send(202,state.requests[state.keys[key].id].response):error(409,'IDEMPOTENCY_CONFLICT');
   if(body.currentPassword!=='SyntheticPassword42')return error(403,'CURRENT_PASSWORD');
   if(email===state.account.email)return error(400,'EMAIL_UNCHANGED');
   if(email==='taken@example.test')return error(409,'EMAIL_IN_USE');
   if(email==='unavailable@example.test')return error(503,'MAIL_UNAVAILABLE');
   if(email==='rate@example.test')return send(429,{error:{code:'RATE_LIMITED',message:'Wait before retrying.'}},{'Retry-After':'1'});
   if(email==='malformed@example.test')return send(202,{status:'changed',account:state.account});
   if(email==='slow@example.test')await new Promise(r=>setTimeout(r,250));
   const id='qa-request-'+(++state.sequence),expiresAt=email==='expired@example.test'?'2000-01-01T00:00:00Z':new Date(Date.now()+900000).toISOString();
   const response={status:'pending-verification',requestId:id,currentEmail:state.account.email,newEmail:email,expiresAt,confirmationPolicy:'current-and-new-email',verification:{currentEmailConfirmed:false,newEmailConfirmed:false}};
   for(const value of Object.values(state.requests))value.superseded=true;
   state.requests[id]={response,tokenHashes:{current:hash('qa-current-email-token'),next:hash('qa-new-email-token')},used:false};state.keys[key]={fingerprint,id};
   await pm.state.set('account-email:state',state);return send(202,response);
  }
  const match=url.pathname.match(/^\/api\/v1\/me\/email-change-requests\/([^/]+)\/confirm$/);
  if(req.method==='POST'&&match){
   const body=await pendingBody,record=state.requests[decodeURIComponent(match[1])];
   if(!record||record.used||record.superseded||Date.parse(record.response.expiresAt)<Date.now())return error(410,'TOKEN_EXPIRED');
   if(Object.keys(body).some(k=>k!=='token'))return error(410,'INVALID_TOKEN');
   const purpose=hash(body.token)===record.tokenHashes.current?'currentEmailConfirmed':hash(body.token)===record.tokenHashes.next?'newEmailConfirmed':null;
   if(!purpose)return error(410,'INVALID_TOKEN');
   if(record.response.verification[purpose])return error(410,'TOKEN_EXPIRED');
   record.response.verification[purpose]=true;
   if(!record.response.verification.currentEmailConfirmed||!record.response.verification.newEmailConfirmed){await pm.state.set('account-email:state',state);return send(202,record.response)}
   record.used=true;state.account.email=record.response.newEmail;await pm.state.set('account-email:state',state);
   return send(200,{status:'changed',account:state.account});
  }
  return send(501,{error:{code:'NOT_IMPLEMENTED',message:'Outside this account-email simulation.'}});
 }catch(_){return error(400,'EMAIL_INVALID')}
}).listen(process.env.PORT||4500);
