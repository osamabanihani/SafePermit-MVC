// Synthetic named-task evidence for existing account regression tests. Run through browser.eval.
function assignedFixture({basic,supervisorId}) {
 const worker=SafePermitAccounts.sessionAccount(),supervisor=SafePermitAccounts.listUsers().find(u=>u.id===supervisorId);
 if(!worker||!supervisor)throw Error('Synthetic actors are missing');
 const stamp=u=>String(u.createdAt||'legacy'),taskId='TASK-QA-'+crypto.randomUUID();
 const site={id:'qa-factory',name:'Factory A',status:'Active',areas:[{id:'qa-electrical',name:'Electrical Room',status:'Active'}]};
 localStorage.setItem('safePermitAdminSitesAreas',JSON.stringify([site]));
 const task={id:taskId,title:basic.workTitle,description:basic.description,permitType:basic.permitType,
  siteId:site.id,areaId:site.areas[0].id,site:site.name,area:site.areas[0].name,
  startDate:basic.startDate,startTime:basic.startTime,endDate:basic.endDate,endTime:basic.endTime,
  supervisorId,supervisorName:supervisor.name,supervisorCreatedAt:stamp(supervisor),createdAt:new Date().toISOString(),workers:[{id:worker.id,name:worker.name,createdAt:stamp(worker)}]};
 localStorage.setItem('safePermitWorkAssignments:v1',JSON.stringify([task,...SafePermitAssignments.read()]));
 const basicInfo={...basic,site:site.name,area:'electrical-room',supervisor:supervisorId,workerCount:'1',assignmentId:taskId,supervisorAccountId:supervisorId,supervisorAccountCreatedAt:stamp(supervisor)};
 const context={assignmentId:taskId,basicFingerprint:SafePermitAssignments.fingerprint(basicInfo)};
 const required=['ppe','isolation','loto','barricade','tools','access','emergency','toolbox'];
 return {basicInfo,riskAssessment:{...context,hazards:[{hazard:'Stored energy',controls:'Verified isolation and independent test for dead',initialScore:12,residualScore:4}]},
  safetyChecklist:{...context,confirmed:true,answers:[...required,'lighting','housekeeping'].map(item=>({item,required:required.includes(item),answer:'yes',comment:''}))}};
}
module.exports={assignedFixture};
