/* The worker or the assigned supervisor stops unsafe work from the permit's details page; this action never resumes or authorizes work.
   The server decides who may stop a permit; this only decides where the form is offered and how it speaks to each role. */
(async function(){
  const views={
    Worker:{statuses:['Active'],hero:'.details-hero',title:'Worker reported unsafe conditions',
      note:['Stop the work immediately if unsafe. Record the reason here to notify the review team. Reporting does not authorize resumption.','أوقف العمل فورًا عند وجود خطر، وسجّل السبب ليطلع عليه فريق المراجعة. البلاغ لا يسمح باستئناف العمل.'],
      tell:['Keep the work stopped on site and tell the supervisor directly. ','أبقِ العمل متوقفًا في الموقع وأبلغ المشرف مباشرة. '],
      done:['Work stopped. Supervisor and Safety Officer can see the report. Authorized review is required before resumption.','تم إيقاف العمل. يمكن للمشرف ومسؤول السلامة الاطلاع على البلاغ. يلزم استكمال المراجعة قبل الاستئناف.']},
    Supervisor:{statuses:['Approved','Active'],hero:'.permit-hero',title:'Supervisor stopped the work',
      note:['Stop the work on site first, then record the reason here. This freezes the permit and opens a case for the Safety Officer. Reporting does not authorize resumption.','أوقف العمل في الموقع أولًا، ثم سجّل السبب هنا. يتجمّد التصريح وتُفتح حالة لدى مسؤول السلامة. البلاغ لا يسمح باستئناف العمل.'],
      tell:['Keep the work stopped on site and tell the Safety Officer directly. ','أبقِ العمل متوقفًا في الموقع وأبلغ مسؤول السلامة مباشرة. '],
      done:['Work stopped. The worker and the Safety Officer see the permit as stopped. Authorized review is required before resumption.','تم إيقاف العمل. يظهر التصريح موقوفًا للعامل ولمسؤول السلامة. يلزم استكمال المراجعة قبل الاستئناف.']}
  };
  const actor=window.SafePermitAccounts?.sessionAccount(),view=views[actor?.role];if(!view)return;
  const id=new URLSearchParams(location.search).get('id');if(!id)return;
  const permit=window.SafePermitData?.getPermit(id);if(!permit||!view.statuses.includes(permit.status))return;
  if(actor.role==='Supervisor'&&window.SafePermitAssignments&&!window.SafePermitAssignments.canReview(permit,actor))return;
  const base=window.SafePermitPaths.projectRoot;
  async function load(file){if(document.querySelector('script[data-stop-load="'+file+'"]'))return;await new Promise((resolve,reject)=>{const s=document.createElement('script');s.src=new URL('shared/js/'+file,base);s.dataset.stopLoad=file;s.onload=resolve;s.onerror=()=>reject(Error('Stop-work tools could not load. Refresh and retry.'));document.head.append(s);});}
  const host=document.createElement('section');host.className='sp-task-editor sp-worker-stop';const heading=document.createElement('h2');heading.textContent='Unsafe conditions? Stop work';
  const note=document.createElement('p');note.textContent=view.note[0];
  const form=document.createElement('form'),label=document.createElement('label'),labelText=document.createElement('span');label.append(labelText);
  const reason=document.createElement('textarea');reason.required=true;reason.maxLength=1000;reason.rows=3;reason.style.width='100%';label.append(reason);
  const button=document.createElement('button');button.className='sp-btn sp-btn--primary';button.type='submit';button.textContent='Stop work and report';
  const status=document.createElement('p');status.setAttribute('role','status');form.append(label,button,status);host.append(heading,note,form);
  let stopped=false,failure=null;
  const pick=(en,ar)=>document.documentElement.lang==='ar'?ar:en;
  function language(){heading.textContent=pick('Unsafe conditions? Stop work','ظروف غير آمنة؟ أوقف العمل');note.textContent=pick(...view.note);labelText.textContent=pick('Reason for stopping work','سبب إيقاف العمل');button.textContent=stopped?pick('Work stopped','تم إيقاف العمل'):pick('Stop work and report','إيقاف العمل وتسجيل بلاغ');if(stopped)status.textContent=pick(...view.done);}
  // A stop that was not stored must never look recorded: say so first, say what to do on site, and keep the typed reason.
  function showFailure(){
    if(!failure)return;
    if(failure.input){status.textContent=pick('Enter the reason for stopping work.','أدخل سبب إيقاف العمل.');return;}
    const signedOut=failure.status===401||failure.code==='SIGN_IN_REQUIRED';
    // Without a clear refusal (no connection, a server fault) the record may exist: do not claim either way.
    const refused=failure.status>=400&&failure.status<500;
    const lead=document.createElement('strong');lead.textContent=refused?pick('Stop-Work was NOT recorded.','لم يُسجَّل إيقاف العمل.'):pick('Stop-Work is NOT confirmed.','لم يتأكد تسجيل إيقاف العمل.');
    const next=document.createElement('span');next.textContent=' '+pick(...view.tell)+
      (signedOut?pick('Your session has ended: sign in, return to this page and press the button again. Your reason is still here.','انتهت جلستك: سجّل الدخول ثم ارجع إلى هذه الصفحة واضغط الزر مرة أخرى. السبب الذي كتبته باقٍ هنا.')
        :pick('Your reason is still here; try again, or refresh the page to see the current permit status.','السبب الذي كتبته باقٍ هنا؛ حاول مرة أخرى، أو حدّث الصفحة لترى حالة التصريح الحالية.'));
    status.replaceChildren(lead,next);
    // A new tab, so the reason stays on this page.
    if(signedOut){const link=document.createElement('a');link.href=new URL('auth/login/',base).href;link.target='_blank';link.rel='noopener';link.textContent=pick('Sign in (new tab)','تسجيل الدخول (تبويب جديد)');status.append(' ',link);}
  }
  language();document.addEventListener('safepermit:languagechange',()=>{language();showFailure();});
  // Its own full-width block under the permit header, not a column squeezed inside it.
  const hero=document.querySelector(view.hero);
  if(hero)hero.after(host);else document.querySelector('main h1')?.parentElement.after(host);
  form.addEventListener('submit',async event=>{event.preventDefault();if(button.disabled)return;button.disabled=true;
    try{if(reason.value.trim().length<3)throw Object.assign(Error('reason'),{input:true});await load('safety-suite-store.js');await load('safety-workflow.js');await SafePermitWorkflow.recordStopWork({permitId:id,title:view.title,area:[permit.basicInfo?.site,permit.basicInfo?.area].filter(Boolean).join(' / '),controls:reason.value.trim(),reason:reason.value.trim()});reason.disabled=true;reason.removeAttribute('aria-invalid');stopped=true;failure=null;status.setAttribute('role','status');language();}
    catch(error){failure=error;status.setAttribute('role','alert');showFailure();button.disabled=false;if(error.input){reason.setAttribute('aria-invalid','true');reason.focus();}else reason.removeAttribute('aria-invalid');}
  });
})();
