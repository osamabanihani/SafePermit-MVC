/* Worker stops unsafe work; this action never resumes or authorizes work. */
(async function(){
  const actor=window.SafePermitAccounts?.sessionAccount();if(actor?.role!=='Worker')return;
  const id=new URLSearchParams(location.search).get('id');if(!id)return;
  const permit=window.SafePermitData?.getPermit(id);if(!permit||permit.status!=='Active')return;
  const base=window.SafePermitPaths.projectRoot;
  async function load(file){if(document.querySelector('script[data-stop-load="'+file+'"]'))return;await new Promise((resolve,reject)=>{const s=document.createElement('script');s.src=new URL('shared/js/'+file,base);s.dataset.stopLoad=file;s.onload=resolve;s.onerror=()=>reject(Error('Stop-work tools could not load. Refresh and retry.'));document.head.append(s);});}
  const host=document.createElement('section');host.className='sp-task-editor sp-worker-stop';const heading=document.createElement('h2');heading.textContent='Unsafe conditions? Stop work';
  const note=document.createElement('p');note.textContent='Stop the work immediately if unsafe. Record the reason here to notify the review team. Reporting does not authorize resumption.';
  const form=document.createElement('form'),label=document.createElement('label'),labelText=document.createElement('span');label.append(labelText);
  const reason=document.createElement('textarea');reason.required=true;reason.maxLength=1000;reason.rows=3;reason.style.width='100%';label.append(reason);
  const button=document.createElement('button');button.className='sp-btn sp-btn--primary';button.type='submit';button.textContent='Stop work and report';
  const status=document.createElement('p');status.setAttribute('role','status');form.append(label,button,status);host.append(heading,note,form);
  let stopped=false;
  const pick=(en,ar)=>document.documentElement.lang==='ar'?ar:en;
  function language(){heading.textContent=pick('Unsafe conditions? Stop work','ظروف غير آمنة؟ أوقف العمل');note.textContent=pick('Stop the work immediately if unsafe. Record the reason here to notify the review team. Reporting does not authorize resumption.','أوقف العمل فورًا عند وجود خطر، وسجّل السبب ليطلع عليه فريق المراجعة. البلاغ لا يسمح باستئناف العمل.');labelText.textContent=pick('Reason for stopping work','سبب إيقاف العمل');button.textContent=stopped?pick('Work stopped','تم إيقاف العمل'):pick('Stop work and report','إيقاف العمل وتسجيل بلاغ');if(stopped)status.textContent=pick('Work stopped. Supervisor and Safety Officer can see the report. Authorized review is required before resumption.','تم إيقاف العمل. يمكن للمشرف ومسؤول السلامة الاطلاع على البلاغ. يلزم استكمال المراجعة قبل الاستئناف.');}
  language();document.addEventListener('safepermit:languagechange',language);
  // Its own full-width block under the permit header, not a column squeezed inside it.
  const hero=document.querySelector('.details-hero');
  if(hero)hero.after(host);else document.querySelector('main h1')?.parentElement.after(host);
  form.addEventListener('submit',async event=>{event.preventDefault();if(button.disabled)return;button.disabled=true;
    try{if(reason.value.trim().length<3)throw Error(pick('Enter the reason for stopping work.','أدخل سبب إيقاف العمل.'));await load('safety-suite-store.js');await load('safety-workflow.js');await SafePermitWorkflow.recordStopWork({permitId:id,title:'Worker reported unsafe conditions',area:[permit.basicInfo?.site,permit.basicInfo?.area].filter(Boolean).join(' / '),controls:reason.value.trim(),reason:reason.value.trim()});status.textContent='Work stopped. Supervisor and Safety Officer can see the report. Authorized review is required before resumption.';reason.disabled=true;stopped=true;language();}
    catch(error){status.setAttribute('role','alert');status.textContent=error.message;button.disabled=false;}
  });
})();
