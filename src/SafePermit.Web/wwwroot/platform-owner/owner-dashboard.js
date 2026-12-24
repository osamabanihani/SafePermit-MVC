/* Read-only commercial dashboard. No writes, seed data, exchange rates or inferred approvals.
   Part 1 (model) aggregates a validated owner snapshot; part 2 (mount) only renders it. */
(function (root) {
 'use strict';
 const DAY=86400000,iso=ms=>new Date(ms).toISOString().slice(0,10);
 /* Minor-unit digits come from the platform's own currency data (JOD 3, USD 2); nothing is hard-coded. */
 const digits=currency=>new Intl.NumberFormat('en',{style:'currency',currency}).resolvedOptions().maximumFractionDigits;
 /* Until the owner picks one, the dashboard shows the currency that money actually arrived in (then the one invoices use), not an empty default. */
 function defaultCurrency(data){const latest=(rows,key)=>rows.reduce((best,row)=>!best||String(row[key])>String(best[key])?row:best,null);return (latest(data.payments,'paidDate')||latest(data.invoices,'issuedAt'))?.currency||'JOD';}
 function model(data,{now=new Date(),days=30,currency='JOD',year=now.getUTCFullYear()}={}){
  const today=Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate()),end=today+DAY,start=end-days*DAY,previous=start-days*DAY;
  const stamp=value=>Date.parse(value),inWindow=(value,a,b)=>{const n=stamp(value);return n>=a&&n<b;};
  const bucketDays=days===365?30:days===90?7:3,count=Math.ceil(days/bucketDays);
  const buckets=Array.from({length:count},(_,i)=>({start:iso(start+i*bucketDays*DAY),end:iso(Math.min(end,start+(i+1)*bucketDays*DAY)-DAY),payments:0,requests:0,quotes:0}));
  const sum=items=>items.reduce((a,p)=>a+p.totalMinor,0);
  const payments=data.payments.filter(p=>p.currency===currency),current=payments.filter(p=>inWindow(p.paidDate,start,end)),earlier=payments.filter(p=>inWindow(p.paidDate,previous,start)),prior=sum(earlier);
  const add=(items,date,field,value)=>items.forEach(item=>{if(inWindow(item[date],start,end)){const index=Math.min(count-1,Math.floor((stamp(item[date])-start)/(bucketDays*DAY)));buckets[index][field]+=value(item);}});
  add(payments,'paidDate','payments',p=>p.totalMinor);add(data.requests,'createdAt','requests',()=>1);add(data.quotes,'createdAt','quotes',()=>1);
  const latest=new Map();data.leadEvents.forEach(e=>{if(!latest.has(e.requestId)||stamp(e.at)>=stamp(latest.get(e.requestId).at))latest.set(e.requestId,e);});
  const soon=iso(today+30*DAY),date=iso(today);
  const queue=[data.requests.filter(r=>!latest.has(r.id)).length,data.quotes.filter(q=>q.status==='draft').length,data.invoices.filter(i=>i.status==='issued').length,data.subscriptions.filter(s=>s.status==='paid-awaiting-setup').length,data.subscriptions.filter(s=>s.status==='active'&&s.endDate>=date&&s.endDate<=soon).length];
  const months=Array(12).fill(0);data.subscriptions.forEach(s=>{if(Number(s.endDate.slice(0,4))===year)months[Number(s.endDate.slice(5,7))-1]++;});
  const total=sum(current);
  /* A percentage is only offered against a non-zero baseline of the same length; never an invented one. */
  return {buckets,total,paymentCount:current.length,prior,priorCount:earlier.length,change:prior>0?(total-prior)/prior*100:null,queue,months,year,minorDigits:digits(currency),
   start:iso(start),end:date,previousStart:iso(previous),previousEnd:iso(start-DAY),soon,
   requestCount:buckets.reduce((n,b)=>n+b.requests,0),quoteCount:buckets.reduce((n,b)=>n+b.quotes,0)};
 }
 if(typeof module==='object'&&module.exports)module.exports={model,digits,defaultCurrency};
 if(!root.document)return;

 let state={days:30,currency:'JOD',year:new Date().getUTCFullYear()};
 const E=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
 const S=(tag,attrs={})=>{const n=document.createElementNS('http://www.w3.org/2000/svg',tag);Object.entries(attrs).forEach(([k,v])=>n.setAttribute(k,v));return n;};
 const reduced=()=>!!(root.matchMedia&&root.matchMedia('(prefers-reduced-motion: reduce)').matches);
 const openDetails=new Set(),jobs=new Set(),lastValue=new Map();let entered=false;
 /* Count-up: the node already holds the exact final text; frames only show intermediate integers.
    An interrupted count continues from what is on screen (no jump), is cancelled on every redraw and on page hide,
    and a changed currency or a language switch shows its value immediately. */
 const stopCounting=()=>{jobs.forEach(j=>cancelAnimationFrame(j.id));jobs.clear();};
 root.addEventListener('pagehide',stopCounting);
 function countUp(node,key,to,format){
  const from=lastValue.has(key)?lastValue.get(key):(entered?to:0);lastValue.set(key,to);node.textContent=format(to);
  if(reduced()||document.hidden||from===to)return;
  const job={id:0},t0=performance.now(),span=Math.min(650,Math.max(300,Math.abs(to-from)*40));jobs.add(job);
  const step=now=>{const p=Math.min(1,(now-t0)/span),eased=1-Math.pow(1-p,3),shown=p<1?Math.round(from+(to-from)*eased):to;lastValue.set(key,shown);node.textContent=format(shown);if(p<1)job.id=requestAnimationFrame(step);else jobs.delete(job);};
  node.textContent=format(from);job.id=requestAnimationFrame(step);
 }
 /* Keep the page height steady while the dashboard is rebuilt so the scroll position and focus do not jump. */
 function holdHeight(host){const h=host.offsetHeight;if(h){host.style.minHeight=h+'px';requestAnimationFrame(()=>requestAnimationFrame(()=>{host.style.minHeight='';}));}}
 function mount(host,data){
  const ar=document.documentElement.lang==='ar',say=(en,arabic)=>ar?arabic:en,locale=ar?'ar-JO-u-nu-latn':'en-GB';
  const number=n=>new Intl.NumberFormat(locale,{maximumFractionDigits:1}).format(n);
  const moneyIn=(n,c)=>ar?'\u2066'+new Intl.NumberFormat(locale,{minimumFractionDigits:digits(c),maximumFractionDigits:digits(c)}).format(n/10**digits(c))+' '+c+'\u2069':new Intl.NumberFormat(locale,{style:'currency',currency:c}).format(n/10**digits(c));
  const money=n=>moneyIn(n,state.currency);
  const date=d=>new Intl.DateTimeFormat(locale,{day:'numeric',month:'short',timeZone:'UTC'}).format(new Date(d+'T00:00:00Z'));
  const dateYear=d=>new Intl.DateTimeFormat(locale,{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(d+'T00:00:00Z'));
  const range=(a,b)=>a===b?date(a):date(a)+' – '+date(b);
  const monthName=(i,style)=>new Intl.DateTimeFormat(locale,{month:style,timeZone:'UTC'}).format(new Date(Date.UTC(state.year,i,1)));
  let redraw=null;

  function select(label,values,value,change,key){const wrap=E('label',undefined,'sp-owner-dash__select');wrap.append(E('span',label));const input=E('select');input.dataset.focus=key;values.forEach(([v,t])=>{const o=E('option',t);o.value=v;input.append(o);});input.value=String(value);input.addEventListener('change',()=>{change(input.value);redraw(key);});wrap.append(input);return wrap;}
  function card(title,subtitle,cls){const c=E('section',undefined,'sp-owner-dash__card '+cls);c.append(E('h2',title),E('p',subtitle,'sp-owner-dash__caption'));return c;}
  function details(parent,key,headers,rows,open=false){
   const d=E('details',undefined,'sp-owner-dash__details');d.open=openDetails.has(key)||(open&&!openDetails.has('closed:'+key));
   d.append(E('summary',say('View chart data','عرض بيانات الرسم')));
   d.addEventListener('toggle',()=>{if(d.open){openDetails.add(key);openDetails.delete('closed:'+key);}else{openDetails.delete(key);openDetails.add('closed:'+key);}});
   const wrap=E('div',undefined,'sp-owner-dash__table-wrap'),table=E('table'),head=E('thead'),tr=E('tr');
   headers.forEach(t=>{const th=E('th',t);th.scope='col';tr.append(th);});head.append(tr);table.append(head);
   const body=E('tbody');rows.forEach(row=>{const r=E('tr');row.forEach((t,i)=>r.append(i?E('td',t):Object.assign(E('th',t),{scope:'row'})));body.append(r);});
   table.append(body);wrap.append(table);d.append(wrap);parent.append(d);
  }

  /* Dated line/area chart. One tab stop; arrow keys, pointer or touch read one period in the live readout. */
  function chart(parent,label,buckets,series,format){
   const L=22,R=578,B=144,T=26,n=buckets.length,max=Math.max(1,...buckets.flatMap(b=>series.map(s=>b[s.field]))),x=i=>L+i*(R-L)/Math.max(1,n-1),y=v=>B-v/max*(B-T);
   const svg=S('svg',{viewBox:'0 0 600 170',role:'group',tabindex:'0','aria-label':label+'. '+say('Use the left and right arrow keys, or tap the chart, to read each period. Exact values are in the chart data table below.','استخدم مفتاحي السهم الأيسر والأيمن أو المس الرسم لقراءة كل فترة. القيم الدقيقة في جدول بيانات الرسم أدناه.')});
   svg.classList.add('sp-owner-dash__chart');
   [0,.5,1].forEach(v=>svg.append(S('line',{x1:L,x2:R,y1:y(v*max),y2:y(v*max),class:'sp-owner-dash__grid-line'})));
   series.forEach((s,j)=>{
    const path=buckets.map((b,i)=>(i?'L':'M')+x(i).toFixed(2)+','+y(b[s.field]).toFixed(2)).join(' ');
    if(series.length===1)svg.append(S('path',{d:path+' L'+R+','+B+' L'+L+','+B+' Z',class:'sp-owner-dash__area'}));
    svg.append(S('path',{d:path,class:'sp-owner-dash__line sp-owner-dash__line--'+j}));
    buckets.forEach((b,i)=>{if(b[s.field]>0)svg.append(S('circle',{cx:x(i),cy:y(b[s.field]),r:3,class:'sp-owner-dash__dot sp-owner-dash__dot--'+j}));});
   });
   const marker=S('g',{class:'sp-owner-dash__marker',visibility:'hidden'});marker.append(S('line',{y1:T-8,y2:B,class:'sp-owner-dash__marker-line'}));
   const markerDots=series.map((s,j)=>{const c=S('circle',{r:5,class:'sp-owner-dash__marker-dot sp-owner-dash__dot--'+j});marker.append(c);return c;});svg.append(marker);
   const readout=E('p',say('Focus or tap the chart to read one period.','ركّز على الرسم أو المسه لقراءة فترة واحدة.'),'sp-owner-dash__readout');readout.setAttribute('role','status');readout.setAttribute('aria-live','polite');
   let active=-1;
   function pick(i){active=Math.max(0,Math.min(n-1,i));const b=buckets[active];marker.setAttribute('visibility','visible');marker.querySelector('line').setAttribute('x1',x(active));marker.querySelector('line').setAttribute('x2',x(active));markerDots.forEach((c,j)=>{c.setAttribute('cx',x(active));c.setAttribute('cy',y(b[series[j].field]));});
    readout.textContent=range(b.start,b.end)+' · '+series.map(s=>s.name+' '+format(b[s.field])).join(' · ');}
   svg.addEventListener('keydown',e=>{const step={ArrowLeft:-1,ArrowRight:1}[e.key];if(step!==undefined){e.preventDefault();pick(active<0?(step>0?0:n-1):active+step);}else if(e.key==='Home'){e.preventDefault();pick(0);}else if(e.key==='End'){e.preventDefault();pick(n-1);}else if(e.key==='Escape'){active=-1;marker.setAttribute('visibility','hidden');}});
   const fromPointer=e=>{const box=svg.getBoundingClientRect();if(!box.width)return;pick(Math.round(((e.clientX-box.left)/box.width*600-L)/(R-L)*(n-1)));};
   svg.addEventListener('pointerdown',fromPointer);svg.addEventListener('pointermove',e=>{if(e.pointerType==='mouse')fromPointer(e);});
   svg.addEventListener('blur',()=>marker.setAttribute('visibility','hidden'));
   parent.append(E('p',say('Scale: 0 – ','المقياس: 0 – ')+format(max),'sp-owner-dash__scale'),svg);
   const ends=E('div',undefined,'sp-owner-dash__axis');ends.append(E('span',date(buckets[0].start)),E('span',date(buckets.at(-1).end)));parent.append(ends,readout);
  }

  /* The owner's cycle as it stands now (all periods): what each stage holds and what waits on whom. */
  function cycle(){
   const companyRequests=new Set(data.companies.map(c=>c.requestId)),lead=id=>data.leadEvents.filter(e=>e.requestId===id).at(-1)?.status||'new';
   const open=data.requests.filter(r=>!companyRequests.has(r.id)&&lead(r.id)!=='closed');
   const fresh=open.filter(r=>lead(r.id)==='new').length,followUp=open.length-fresh;
   const quotes=s=>data.quotes.filter(q=>q.status===s),subscribed=new Set(data.subscriptions.map(s=>s.quoteId));
   const toAgree=quotes('accepted').filter(q=>!subscribed.has(q.id)).length,toSetUp=data.subscriptions.filter(s=>s.status==='paid-awaiting-setup').length;
   const invoiced=new Set(data.invoices.map(i=>i.subscriptionId)),toInvoice=data.subscriptions.filter(s=>s.status==='pending-payment'&&!invoiced.has(s.id)).length;
   const unpaid=data.invoices.filter(i=>i.status==='issued').length;
   const task=(count,en,arabic,mine)=>({count,en,arabic,mine});
   const stages=[
    ['requests/','Requests','الطلبات',data.requests.length,[task(fresh,'new, contact them','جديد بانتظار تواصلك',true),task(followUp,'to follow up','بحاجة متابعة',true)]],
    ['quotes/','Quotations','عروض الأسعار',data.quotes.length,[task(quotes('draft').length,'prepared, not sent','مجهز ولم يُرسل',true),task(quotes('sent').length,'awaiting the customer','بانتظار رد العميل',false)]],
    ['subscriptions/','Agreements','الاتفاقات',data.subscriptions.length,[task(toAgree,'accepted quotation to record','عرض مقبول بلا اتفاق',true),task(toSetUp,'awaiting setup record','بانتظار توثيق التجهيز',true)]],
    ['invoices/','Invoices','الفواتير',data.invoices.length,[task(toInvoice,'to prepare','بحاجة إصدار',true),task(unpaid,'unpaid','غير مدفوعة',false)]],
    ['reports/','Collection','التحصيل',null,[]]
   ];
   const section=E('section',undefined,'sp-owner-cycle'),list=E('ol',undefined,'sp-owner-cycle__stages');
   section.setAttribute('aria-label',say('Your commercial cycle now','دورتك التجارية الآن'));
   section.append(E('h2',say('Your commercial cycle now','دورتك التجارية الآن')),E('p',say('From the first request to the money received. All records, not only the reporting period.','من أول طلب حتى استلام المبلغ. كل السجلات، وليس فترة التقرير فقط.'),'sp-owner-cycle__hint'),list);
   stages.forEach(([href,en,arabic,total,tasks])=>{
    const waiting=tasks.filter(t=>t.count),li=E('li'),link=E('a');link.href='../'+href;
    li.dataset.state=waiting.some(t=>t.mine)?'action':waiting.length?'waiting':'clear';
    link.append(E('span',say(en,arabic),'sp-owner-cycle__name'),E('strong',number(total===null?data.payments.length:total)));
    // Each currency on its own line: they are never added together.
     if(total===null){const lines=['JOD','USD'].map(c=>[c,data.payments.filter(p=>p.currency===c)]).filter(([,list])=>list.length);if(lines.length)lines.forEach(([c,list])=>link.append(E('span',moneyIn(list.reduce((a,p)=>a+p.totalMinor,0),c))));else link.append(E('span',say('No payments recorded','لا توجد دفعات مسجّلة')));}
    else if(waiting.length)waiting.forEach(t=>link.append(E('span',number(t.count)+' '+say(t.en,t.arabic))));
    else link.append(E('span',say('Nothing waiting','لا شيء معلّق')));
    li.append(link);list.append(li);
   });
   /* Money nearest to collection comes first. */
   const next=[...stages].reverse().flatMap(([href,en,arabic,,tasks])=>tasks.filter(t=>t.count&&t.mine).map(t=>({href,en,arabic,t})))[0];
   const note=E('p',undefined,'sp-owner-cycle__next');note.append(E('strong',say('Your next step: ','خطوتك التالية: ')));
   if(next){const go=E('a',say(next.en,next.arabic)+' · '+number(next.t.count)+' '+say(next.t.en,next.t.arabic));go.href='../'+next.href;note.append(go);}
   else note.append(E('span',data.requests.length?say('Nothing is waiting for you.','لا يوجد إجراء بانتظارك.'):say('No records yet. The cycle starts when a demo or quotation request arrives.','لا توجد سجلات بعد. تبدأ الدورة عند وصول طلب تجربة أو عرض سعر.')));
   section.append(note);return section;
  }
  function draw(focus){
   stopCounting();holdHeight(host);host.replaceChildren();if(!state.chosen)state.currency=defaultCurrency(data);const m=model(data,state),dashboard=E('div',undefined,'sp-owner-dash');
   if(!reduced())dashboard.classList.add(entered?'is-updating':'is-entering');
   dashboard.append(cycle());
   const toolbar=E('div',undefined,'sp-owner-dash__toolbar'),intro=E('div');
   intro.append(E('p',say('A clear view of your commercial cycle','صورة واضحة لدورتك التجارية')),E('p',say(`Reporting period ${dateYear(m.start)} – ${dateYear(m.end)}. UTC calendar days, both ends included.`,`فترة التقرير ${dateYear(m.start)} – ${dateYear(m.end)}. أيام تقويمية بتوقيت UTC، شاملة الطرفين.`),'sp-owner-dash__period'));toolbar.append(intro);
   const controls=E('div',undefined,'sp-owner-dash__controls');
   controls.append(select(say('Reporting period','فترة التقرير'),[[30,say('Last 30 days','آخر 30 يومًا')],[90,say('Last 90 days','آخر 90 يومًا')],[365,say('Last 365 days','آخر 365 يومًا')]],state.days,v=>state.days=Number(v),'period'),select(say('Collection currency','عملة التحصيل'),[['JOD','JOD'],['USD','USD']],state.currency,v=>{state.currency=v;state.chosen=true;},'currency'));
   toolbar.append(controls);dashboard.append(toolbar);
   const grid=E('div',undefined,'sp-owner-dash__grid');

   /* 1 · Recorded collections */
   const collections=card(say('Recorded collections','التحصيل المسجّل'),say('Recorded payments (online and manual) by payment date · selected currency only. Manual records are not bank-verified. Not profit or accounting revenue.','الدفعات المسجّلة (الإلكترونية واليدوية) حسب تاريخ الدفع · العملة المختارة فقط. السجلات اليدوية غير متحقق منها بنكيًا. ليست ربحًا ولا إيرادًا محاسبيًا.'),'sp-owner-dash__collections');
   const amount=E('p',money(m.total),'sp-owner-dash__metric');amount.dataset.collectionTotal=String(m.total);countUp(amount,'total:'+state.currency,m.total,money);
   collections.append(amount,E('p',say(`Payments recorded: ${number(m.paymentCount)}`,`الدفعات المسجّلة: ${number(m.paymentCount)}`),'sp-owner-dash__caption'));
   collections.append(E('p',m.change===null?say(`No comparison available: no ${state.currency} payments were recorded in the preceding ${state.days} days (${range(m.previousStart,m.previousEnd)}).`,`المقارنة غير متاحة: لا توجد دفعات بعملة ${state.currency} في الأيام ${number(state.days)} السابقة (${range(m.previousStart,m.previousEnd)}).`):say(`${m.change>=0?'+':''}${number(m.change)}% versus the preceding ${state.days} days (${range(m.previousStart,m.previousEnd)}, ${money(m.prior)})`,`${m.change>=0?'+':''}${number(m.change)}٪ مقارنة بالأيام ${number(state.days)} السابقة (${range(m.previousStart,m.previousEnd)}، ${money(m.prior)})`),'sp-owner-dash__comparison'));
   chart(collections,say('Recorded collections by date','التحصيل المسجّل حسب التاريخ'),m.buckets,[{field:'payments',name:say('Collections','التحصيل')}],money);
   details(collections,'collections',[say('Period','الفترة'),say('Collections','التحصيل')],m.buckets.map(b=>[range(b.start,b.end),money(b.payments)]));

   /* 2 · Requests and quotations */
   const activity=card(say('Requests & quotations','الطلبات وعروض الأسعار'),say('New records created during the reporting period. Not website traffic, devices, conversion or unique customers.','سجلات جديدة أُنشئت ضمن فترة التقرير. ليست زيارات موقع ولا أجهزة ولا معدل تحويل ولا عملاء فريدين.'),'sp-owner-dash__activity');
   const stats=E('div',undefined,'sp-owner-dash__stats');
   [[m.requestCount,say('Customer requests','طلبات العملاء'),'request'],[m.quoteCount,say('Quotations created','عروض أُنشئت'),'quote']].forEach(([count,name,k])=>{const item=E('div');const figure=E('strong',number(count));countUp(figure,'stat:'+k,count,number);item.append(figure,E('span',name,'sp-owner-dash__legend sp-owner-dash__legend--'+k));stats.append(item);});activity.append(stats);
   chart(activity,say('Customer requests and quotations created by date','طلبات العملاء والعروض المنشأة حسب التاريخ'),m.buckets,[{field:'requests',name:say('Requests','الطلبات')},{field:'quotes',name:say('Quotations','العروض')}],number);
   details(activity,'activity',[say('Period','الفترة'),say('Requests','الطلبات'),say('Quotations','العروض')],m.buckets.map(b=>[range(b.start,b.end),number(b.requests),number(b.quotes)]));

   /* 3 · Follow-up actions */
   const follow=card(say('Your next actions','إجراءاتك التالية'),say(`Current records as of ${dateYear(m.end)} (UTC), independent of the reporting period. One record can need more than one action, so the total is not a customer count.`,`السجلات الحالية حتى ${dateYear(m.end)} (UTC)، مستقلة عن فترة التقرير. قد يحتاج السجل الواحد أكثر من إجراء، فالمجموع ليس عدد عملاء.`),'sp-owner-dash__follow');
   const names=[[say('New requests','طلبات جديدة'),'requests/',say('No contact recorded yet','لم يُسجَّل تواصل بعد')],[say('Quotation drafts','مسودات العروض'),'quotes/',say('Prepared, not sent','مجهزة وغير مُرسلة')],[say('Invoices to collect','فواتير للتحصيل'),'invoices/',say('Issued, no payment recorded','صادرة دون دفعة مسجّلة')],[say('Paid, awaiting setup','محصّلة بانتظار التجهيز'),'subscriptions/',say('Payment recorded, setup pending','دفعة مسجّلة والتجهيز معلّق')],[say('Renewals within 30 days','تجديدات خلال 30 يومًا'),'subscriptions/',say(`Active, ending by ${dateYear(m.soon)}`,`نشطة وتنتهي حتى ${dateYear(m.soon)}`)]];
   const total=m.queue.reduce((a,v)=>a+v,0),tiles=E('div',undefined,'sp-owner-dash__tiles');tiles.setAttribute('aria-hidden','true');
   m.queue.forEach((v,i)=>{if(v){const tile=E('div',undefined,'sp-owner-dash__tile sp-owner-dash__tile--'+i);tile.style.flexGrow=String(v);tile.style.setProperty('--tile-index',String(i));const figure=E('strong',number(v));countUp(figure,'tile:'+i,v,number);tile.append(figure,E('span',names[i][0]));tiles.append(tile);}});
   if(total)follow.append(tiles);else follow.append(E('p',say('Nothing needs follow-up right now. New commercial activity will appear here.','لا توجد إجراءات متابعة حاليًا. سيظهر النشاط التجاري الجديد هنا.'),'sp-owner-dash__empty'));
   const actions=E('ul',undefined,'sp-owner-dash__actions');
   names.forEach(([title,route,hint],i)=>{const li=E('li'),a=E('a'),text=E('span'),swatch=E('i',undefined,'sp-owner-dash__swatch sp-owner-dash__swatch--'+i);swatch.setAttribute('aria-hidden','true');li.style.setProperty('--tile-index',String(i));a.href='../'+route;text.append(title,E('small',hint));const figure=E('strong',number(m.queue[i]));countUp(figure,'action:'+i,m.queue[i],number);a.append(swatch,text,figure);li.append(a);actions.append(li);});
   follow.append(actions);

   /* 4 · Agreement renewals */
   const renewal=card(say('Agreement renewals','تجديد الاتفاقات'),say('Recorded agreement end dates by month, counting every agreement status (awaiting payment, paid and awaiting setup, active). These are expiry dates, not guaranteed renewals or predicted revenue.','تواريخ انتهاء الاتفاقات المسجّلة حسب الشهر، بجميع الحالات (بانتظار الدفع، محصّلة بانتظار التجهيز، نشطة). هي مواعيد انتهاء وليست تجديدًا مضمونًا ولا إيرادًا متوقعًا.'),'sp-owner-dash__renewals');
   const currentYear=new Date().getUTCFullYear(),years=[...new Set([currentYear,currentYear+1,state.year,...data.subscriptions.map(s=>Number(s.endDate.slice(0,4)))])].sort((a,b)=>a-b);
   renewal.append(select(say('Calendar year','السنة'),years.map(y=>[y,new Intl.NumberFormat(locale,{useGrouping:false}).format(y)]),state.year,v=>state.year=Number(v),'year'));
   const max=Math.max(1,...m.months),sumMonths=m.months.reduce((a,v)=>a+v,0),point=(i,r)=>[180+Math.sin(i*Math.PI/6)*r,124-Math.cos(i*Math.PI/6)*r];
   const radar=S('svg',{viewBox:'0 0 360 260',role:'img','aria-label':say('Agreements ending in each month. Exact monthly counts are in the table below.','الاتفاقات المنتهية في كل شهر. الأعداد الشهرية الدقيقة في الجدول أدناه.')});
   [30,60,90].forEach(r=>radar.append(S('polygon',{points:m.months.map((_,i)=>point(i,r).join(',')).join(' '),class:'sp-owner-dash__radar-grid'})));
   m.months.forEach((_,i)=>{const p=point(i,90),t=point(i,112);radar.append(S('line',{x1:180,y1:124,x2:p[0],y2:p[1],class:'sp-owner-dash__grid-line'}));const label=S('text',{x:t[0],y:t[1]+4,'text-anchor':'middle',class:'sp-owner-dash__month'});label.textContent=monthName(i,'short');radar.append(label);});
   if(sumMonths){radar.append(S('polygon',{points:m.months.map((v,i)=>point(i,v/max*90).join(',')).join(' '),class:'sp-owner-dash__radar-value'}));m.months.forEach((v,i)=>{if(v){const p=point(i,v/max*90);radar.append(S('circle',{cx:p[0],cy:p[1],r:3.5,class:'sp-owner-dash__dot'}));}});}
   renewal.append(radar,E('p',sumMonths?say(`${number(sumMonths)} agreements end in ${state.year}. Outer ring = ${number(max)} in one month.`,`${number(sumMonths)} اتفاقات تنتهي في ${state.year}. الحلقة الخارجية = ${number(max)} في شهر واحد.`):say(`No agreement end dates are recorded for ${state.year}.`,`لا توجد تواريخ انتهاء اتفاقات مسجّلة لعام ${state.year}.`),'sp-owner-dash__caption'));
   details(renewal,'renewals',[say('Month','الشهر'),say('Agreements ending','اتفاقات تنتهي')],m.months.map((v,i)=>[monthName(i,'long'),number(v)]),sumMonths>0);
   const link=E('a',say('Open agreements →','عرض الاتفاقات ←'),'sp-owner-dash__link');link.href='../subscriptions/';renewal.append(link);

   grid.append(collections,activity,follow,renewal);dashboard.append(grid);host.append(dashboard);
   entered=true;if(focus)host.querySelector(`[data-focus="${focus}"]`)?.focus();
  }
  redraw=draw;draw();
 }
 root.SafePermitOwnerDashboard={model,mount};
})(typeof window==='object'?window:globalThis);
