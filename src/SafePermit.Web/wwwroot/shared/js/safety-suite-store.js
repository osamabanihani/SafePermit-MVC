/* SafePermit safety suite: mock data only, not safety authorization. */
(function(root){"use strict";
const PREFIX="safepermit:safety-suite:v1:";
const TYPES=Object.freeze(["risks","zones","gates","conflicts","indicators","isolations","passports","incidents","actions","stopworks"]);
const clone=x=>JSON.parse(JSON.stringify(x));
const normStatus=x=>String(x||"").trim().toLowerCase();
function typeOK(type){if(!TYPES.includes(type))throw new Error("Unknown collection: "+type);}
function read(type){
 typeOK(type);
 const invalid=()=>{const error=Error("Unverifiable safety records: "+type);error.code="SAFETY_STORAGE_INVALID";error.collection=type;return error;};
 // Missing storage is an empty collection; unreadable data is never one.
 // All mutation paths use this reader before touching the original bytes.
 let raw;try{raw=root.localStorage.getItem(PREFIX+type);}catch(_){throw invalid();}
 if(raw===null)return [];
 let result;try{result=JSON.parse(raw);}catch(_){throw invalid();}
 if(!Array.isArray(result)||result.some(item=>!item||typeof item!=="object"||Array.isArray(item)))throw invalid();
 return clone(result);
}
function write(type,items){typeOK(type);root.localStorage.setItem(PREFIX+type,JSON.stringify(items));root.dispatchEvent(new CustomEvent("safepermit:safety-updated",{detail:{type}}));}
function validateRisk(record){
 for(const field of ["severity","likelihood","residualLikelihood"]){
  if(record[field]===undefined||record[field]===null||record[field]==="")continue;
  const value=Number(record[field]);
  if(!Number.isInteger(value)||value<1||value>5)throw new Error(field+" must be an integer from 1 to 5");
 }
 const severity=Number(record.severity), initialLikelihood=Number(record.likelihood), residualLikelihood=Number(record.residualLikelihood);
 if(severity>=1&&initialLikelihood>=1&&residualLikelihood>=1){
  const initial=severity*initialLikelihood, residual=severity*residualLikelihood;
  if(residual>initial&&["Controlled","Verified","Resolved","Closed"].includes(record.status))throw new Error("Residual risk exceeds initial risk. Select In Review/Open and reassess the controls before marking this risk controlled.");
  if(residual>=10&&["Controlled","Verified","Resolved","Closed"].includes(record.status))throw new Error("High or critical residual risk requires review before a controlled/closed status can be assigned in this demo.");
 }
}
function assertComplianceTransition(type, old, item){
 if(type!=="actions")return;
 const protectedStates=["verified","closed","resolved"];
 if(protectedStates.includes(normStatus(item.status))&&!protectedStates.includes(normStatus(old?.status)))
  throw new Error("Compliance verification requires separate HSE review with documented evidence.");
 if(old?.incidentId&&normStatus(old.status)==="verified"&&normStatus(item.status)!=="verified")
  throw new Error("Linked incident corrective action cannot be reopened through Compliance Edit.");
 if(old?.incidentId&&["verified","closed","resolved"].includes(normStatus(item.status))&&JSON.stringify(item)!==JSON.stringify(old)){
  // Changes to incident-linked evidence/status must follow the incident workflow.
  const keys=["status","verifiedBy","verificationEvidence","incidentId"];
  if(keys.some(k=>item[k]!==old[k]))throw new Error("Incident-linked verification is managed in Incident Investigation.");
 }
}
const adapter=Object.freeze({
 list(type){return Promise.resolve().then(()=>read(type));},
 get(type,id){return Promise.resolve().then(()=>read(type).find(x=>x.id===id)||null);},
 upsert(type,payload){return Promise.resolve().then(()=>{if(!payload||typeof payload!=="object")throw new TypeError("Invalid record");const items=read(type);const id=String(payload.id||((root.crypto&&root.crypto.randomUUID)?root.crypto.randomUUID():"SP-"+Date.now()+"-"+Math.random().toString(36).slice(2)));const now=new Date().toISOString();const old=items.find(x=>x.id===id);const item={...old,...clone(payload),id,updatedAt:now,createdAt:old?.createdAt||now};if(!item.title||!String(item.title).trim())throw new Error("Title is required");if(type==="risks")validateRisk(item);assertComplianceTransition(type,old,item);
if(type==="passports"&&item.permitId){if(item.due&&!/^\d{4}-\d{2}-\d{2}$/.test(item.due))throw new Error("Competency expiry must be a date YYYY-MM-DD");}
if(type==="incidents"&&item.status==="Closed"&&old?.status!=="Closed"){const linked=read("actions").filter(a=>a.incidentId===id);if(!linked.length||linked.some(a=>a.mandatory!==false&&normStatus(a.status)!=="verified")||!String(item.closureReviewer||"").trim()||!String(item.closureEvidence||"").trim())throw new Error("Verified corrective actions and HSE closure evidence are required");}if(type==="isolations"&&item.permitId&&normStatus(item.status)==="verified"&&!String(item.controls||"").trim())throw new Error("Isolation verification evidence is required");const index=items.findIndex(x=>x.id===id);if(index>=0)items[index]=item;else items.unshift(item);write(type,items);return clone(item);});},
 verifyIncidentAction(id,details){return Promise.resolve().then(()=>{
 const reviewer=String(details?.reviewer||"").trim(),evidence=String(details?.evidence||"").trim();
 if(!reviewer||!evidence)throw Error("Verification evidence and reviewer are required");
 const items=read("actions"),index=items.findIndex(x=>x.id===id);
 if(index<0||!items[index].incidentId)throw Error("Linked corrective action not found");
 const old=items[index],incident=read("incidents").find(x=>x.id===old.incidentId);
 if(!incident||incident.status==="Closed")throw Error("Cannot modify a closed or missing incident");
 if(normStatus(old.status)==="verified")throw Error("Action already verified");
 const now=new Date().toISOString();
 const item={...old,status:"Verified",verificationEvidence:evidence,verifiedBy:reviewer,verifiedAt:now,updatedAt:now};
 items[index]=item;write("actions",items);return clone(item);
 });},
 verifyCompliance(id,details){return Promise.resolve().then(()=>{
 const reviewer=String(details?.reviewer||"").trim();const evidence=String(details?.evidence||"").trim();
 if(!reviewer||evidence.length<20)throw new Error("HSE reviewer and specific verification evidence (20+ characters) are required.");
 const items=read("actions"),index=items.findIndex(x=>x.id===id);
 if(index<0)throw new Error("Compliance finding not found");
 const old=items[index];
 if(old.incidentId)throw new Error("Incident-linked actions must be verified from Incident Investigation.");
 if(["verified","closed","resolved"].includes(normStatus(old.status)))throw new Error("Finding already verified; duplicate verification not allowed.");
 if(!String(old.controls||"").trim()||!String(old.owner||"").trim())throw new Error("Finding needs owner and corrective action details before review.");
 const timestamp=new Date().toISOString();
 const item={...old,status:"Verified",verifiedBy:reviewer,verificationEvidence:evidence,verifiedAt:timestamp,updatedAt:timestamp,
  verificationHistory:[...(Array.isArray(old.verificationHistory)?old.verificationHistory:[]),{reviewer,evidence,decision:"Verified",at:timestamp}]};
 items[index]=item;write("actions",items);return clone(item);
 });},
 remove(type,id,options){return Promise.resolve().then(()=>{const items=read(type);
 // Safety audit records are never erased: deleting them would bypass closure/resume evidence rules.
 const target=items.find(x=>x.id===id);
 // options.rollback is only for undoing a record created moments earlier in the same failed transaction.
 if(target&&type==="stopworks"&&!(options&&options.rollback===true))throw new Error("Stop-work records are retained for audit and cannot be deleted.");
 if(target&&type==="actions"&&target.incidentId)throw new Error("Incident-linked corrective actions are retained for audit and cannot be deleted.");const updated=items.filter(x=>x.id!==id);if(items.length===updated.length)return false;write(type,updated);return true;});},
 permits(){return root.SafePermitData?.repository?.listKnownPermits?.()||Promise.resolve([]);},
 async summary(){const entries=await Promise.all(TYPES.map(t=>adapter.list(t)));return Object.fromEntries(TYPES.map((t,i)=>[t,entries[i].length]));}
});
// ---- Server mode: every collection is stored by the server (/api/safety and /api/safety/records), which also decides who may record, verify or close what.
const serverMode=/(?:^|;\s*)safepermit_mode=server/.test((root.document&&root.document.cookie)||"");
const KINDS=Object.freeze({gates:"gates",isolations:"isolations",stopworks:"stop-work"});
const RECORDS=Object.freeze(["risks","zones","indicators","conflicts","passports","incidents","actions"]);
const LABEL=Object.freeze({PENDING:"Pending",VERIFIED:"Verified",CLOSED:"Closed",OPEN:"Stopped"});
const utc=iso=>iso?(/[zZ]|[+-]\d\d:?\d\d$/.test(iso)?iso:iso+"Z"):undefined;
// A stop-work case has a reporter and, once closed, the person who closed it; a gate or isolation has the person who decided it.
const fromServer=r=>({id:r.id,title:r.title,permitId:r.permitNumber,owner:r.reportedByName||r.decidedByName||"",closedBy:r.reportedByName?r.decidedByName||"":"",area:r.location||"",controls:r.details||"",status:LABEL[r.status]||r.status,
 verificationEvidence:r.evidence||"",evidence:"",createdAt:utc(r.createdAt),updatedAt:utc(r.updatedAt),version:r.version});
const fromRecord=r=>({id:r.id,title:r.title,permitId:r.permitId||"",otherPermitId:r.otherPermitId||"",site:r.site||"",area:r.area||"",owner:r.owner||"",controls:r.controls||"",status:r.status,
 severity:r.severity==null?undefined:r.severity,likelihood:r.likelihood==null?undefined:r.likelihood,residualLikelihood:r.residualLikelihood==null?undefined:r.residualLikelihood,due:r.due||undefined,
 incidentId:r.incidentId||undefined,priority:r.priority||undefined,mandatory:r.mandatory==null?undefined:r.mandatory,verificationEvidence:r.evidence||"",closureEvidence:r.evidence||"",
 verifiedBy:r.verifiedBy||"",verifiedAt:utc(r.verifiedAt),closureReviewer:r.verifiedBy||"",createdAt:utc(r.createdAt),updatedAt:utc(r.updatedAt),version:r.version});
const call=(...args)=>root.SafePermitServerApi.call(...args);
function announce(type){root.dispatchEvent(new CustomEvent("safepermit:safety-updated",{detail:{type}}));root.dispatchEvent(new CustomEvent("safepermit:permits-updated"));}
const RECORD_FIELDS=["title","permitId","otherPermitId","site","area","owner","controls","status","severity","likelihood","residualLikelihood","due","incidentId","priority","mandatory"];
const server=Object.freeze({...adapter,serverMode:true,
 async list(type){
  if(KINDS[type])return (await call("GET","safety/"+KINDS[type])).map(fromServer);
  if(RECORDS.includes(type))return (await call("GET","safety/records/"+type)).map(fromRecord);
  return adapter.list(type);
 },
 async get(type,id){if(!KINDS[type]&&!RECORDS.includes(type))return adapter.get(type,id);return (await server.list(type)).find(x=>x.id===id)||null;},
 async upsert(type,payload){
  if(RECORDS.includes(type)){
   const body=Object.fromEntries(RECORD_FIELDS.filter(k=>payload[k]!==undefined&&payload[k]!==""&&payload[k]!==null).map(k=>[k,payload[k]]));
   const result=payload.id?await call("PUT","safety/records/"+type+"/"+payload.id,body):await call("POST","safety/records/"+type,body);
   announce(type);return fromRecord(result);
  }
  if(!KINDS[type])return adapter.upsert(type,payload);
  const evidence=String(payload.evidence||"").trim(),wanted=payload.status;
  let result;
  if(!payload.id){
   const body=type==="gates"?{permit:payload.permitId,title:payload.title,requiredEvidence:payload.controls}
    :type==="isolations"?{permit:payload.permitId,title:payload.title,location:payload.area||null,energyAndControlDetails:payload.controls}
    :{permit:payload.permitId,title:payload.title,unsafeCondition:payload.controls,location:payload.area||null};
   result=await call("POST","safety/"+KINDS[type],body);
   if(type!=="stopworks"&&wanted==="Verified")result=await call("POST","safety/"+KINDS[type]+"/"+result.id+"/verify",type==="isolations"?{evidence,expectedVersion:result.version}:{evidence});
  }else{
   const existing=await server.get(type,payload.id);
   if(!existing)throw Error("Record not found");
   if(type==="isolations"){
    // The decision belongs to the record version the user was shown when the form opened. A newer version is never decided with the older notes.
    if(!Number.isInteger(payload.version)||payload.version<1){const missing=Error("Reload the record before deciding: the version you were looking at is not known.");missing.code="STALE_RECORD";throw missing;}
    if(existing.version!==payload.version){const stale=Error("This record changed while this form was open (now "+existing.status+"). Your notes were not applied. Review the current record, then decide whether anything still needs to be recorded.");stale.code="STALE_RECORD";throw stale;}
   }
   if(wanted===existing.status)return Object.defineProperty({...existing},"alreadyInState",{value:true});
   if(type==="stopworks"&&wanted==="Closed")result=await call("POST","safety/stop-work/"+existing.id+"/close",{evidence,resumptionConditions:payload.controls||null});
   else if(type!=="stopworks"&&wanted==="Verified"&&existing.status==="Pending")result=await call("POST","safety/"+KINDS[type]+"/"+existing.id+"/verify",type==="isolations"?{evidence,expectedVersion:payload.version}:{evidence});
   else if(type==="isolations"&&wanted==="Closed"&&existing.status==="Verified")result=await call("POST","safety/isolations/"+existing.id+"/release",{evidence,expectedVersion:payload.version});
   else throw Error("This change is not allowed. A record moves Pending → Verified"+(type==="isolations"?" → Closed (released)":"")+"; a stop-work case is closed here and resumed from Controlled Resume.");
  }
  announce(type);return fromServer(result);
 },
 async verifyIncidentAction(id,details){const r=await call("POST","safety/records/actions/"+id+"/verify",{evidence:details&&details.evidence});announce("actions");return fromRecord(r);},
 async verifyCompliance(id,details){const r=await call("POST","safety/records/actions/"+id+"/verify",{evidence:details&&details.evidence});announce("actions");return fromRecord(r);},
 async closeIncident(id,review){const r=await call("POST","safety/records/incidents/"+id+"/close",{evidence:review&&review.evidence});announce("incidents");return fromRecord(r);},
 async remove(type,id,options){if(!KINDS[type]&&!RECORDS.includes(type))return adapter.remove(type,id,options);throw Error("Safety records are retained for audit and cannot be deleted.");},
 async summary(){const entries=await Promise.all(TYPES.map(t=>server.list(t)));return Object.fromEntries(TYPES.map((t,i)=>[t,entries[i].length]));}
});
root.SafePermitSafety=serverMode?server:adapter;
})(typeof window!=="undefined"?window:globalThis);
