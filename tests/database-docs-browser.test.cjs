const {test}=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const {launch}=require('./helpers/browser.cjs');
const data=(()=>{global.window={};require(path.resolve(__dirname,'../docs/database/database-data.js'));const d=global.window.DB_DATA;delete global.window;return d;})();
test('Database documentation renders all five views from the data file and its controls work',{timeout:120000},async()=>{
 const b=await launch(path.resolve(__dirname,'../src/SafePermit.Web/wwwroot')),out=path.resolve(__dirname,'../docs/qa/database');
 async function shot(name){fs.mkdirSync(out,{recursive:true});const r=await b.command('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(out,name+'.png'),Buffer.from(r.data,'base64'));}
 const tab=id=>b.eval(`(()=>{document.querySelector('#tab-${id}').click();return document.querySelector('#panel-${id}').hidden;})()`);
 try{
  await b.command('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
  await b.goto('/docs/database/database.html');await b.delay(600);
  const cols=data.tables.reduce((n,t)=>n+t.columns.length,0);
  assert.equal(await b.eval(()=>[...document.querySelectorAll('#project-stats li')].map(l=>l.textContent.trim()).join('|')),`${data.tables.length} tables|${cols} columns|${data.relationships.length} relationships|${data.groups.length} groups`);
  assert.equal(await b.eval(()=>document.querySelectorAll('#source-legend li').length),3);
  // ---- ER diagram
  assert.equal(await b.eval(()=>document.querySelectorAll('#panel-er .tbl').length),data.tables.length);
  assert.equal(await b.eval(()=>document.querySelectorAll('#panel-er .link').length),data.relationships.length);
  assert.equal(await b.eval(()=>document.querySelectorAll('#panel-er .tbl[role=button][tabindex="0"][aria-label]').length),data.tables.length);
  assert.equal(await b.eval(()=>document.querySelectorAll('#panel-er .tbl.src-proposed-prototype').length),data.tables.filter(t=>t.source==='proposed-prototype').length);
  const shown0=await b.eval(()=>document.querySelector('#panel-er [data-role=count]').textContent);
  await b.eval(()=>document.querySelector('#panel-er .tbl[data-table=permits]').dispatchEvent(new MouseEvent('click',{bubbles:true})));
  assert.equal(await b.eval(()=>document.querySelector('#panel-er .tbl[data-table=permits]').classList.contains('is-focus')),true);
  assert.ok(await b.eval(()=>document.querySelectorAll('#panel-er .link.is-on').length)>3);assert.ok(await b.eval(()=>document.querySelectorAll('#panel-er .tbl.is-dim').length)>20);
  await b.eval(()=>document.querySelector('#panel-er .tbl[data-table=permits]').dispatchEvent(new MouseEvent('click',{bubbles:true})));
  assert.equal(await b.eval(()=>document.querySelectorAll('#panel-er .tbl.is-focus,#panel-er .link.is-on').length),0);
  // keyboard selection and clearing by empty space
  await b.eval(()=>{const t=document.querySelector('#panel-er .tbl[data-table=tasks]');t.focus();t.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));});
  assert.equal(await b.eval(()=>document.querySelector('#panel-er .tbl[data-table=tasks]').getAttribute('aria-pressed')),'true');
  await b.eval(()=>document.querySelector('#panel-er [data-role=scroll]').click());
  assert.equal(await b.eval(()=>document.querySelectorAll('#panel-er .tbl.is-focus').length),0);
  // relationship filters: hidden lines are really not displayed
  await b.eval(()=>{const cb=document.querySelector('#panel-er [data-role=hubs] input');cb.checked=!cb.checked;cb.dispatchEvent(new Event('change',{bubbles:true}));});
  const info=await b.eval(()=>({text:document.querySelector('#panel-er [data-role=count]').textContent,hiddenDisplay:[...document.querySelectorAll('#panel-er .link[hidden]')].every(g=>getComputedStyle(g).display==='none'),hidden:document.querySelectorAll('#panel-er .link[hidden]').length}));
  assert.notEqual(info.text,shown0);assert.equal(info.hiddenDisplay,true);
  await b.eval(()=>{const cb=document.querySelector('#panel-er [data-role=labels]');cb.checked=false;cb.dispatchEvent(new Event('change',{bubbles:true}));});
  assert.equal(await b.eval(()=>getComputedStyle(document.querySelector('#panel-er .link .label')).display),'none');
  await b.eval(()=>{const cb=document.querySelector('#panel-er [data-role=labels]');cb.checked=true;cb.dispatchEvent(new Event('change',{bubbles:true}));});
  // zoom and fit
  const z0=await b.eval(()=>document.querySelector('#panel-er [data-role=zoom-level]').textContent);
  await b.eval(()=>document.querySelector('#panel-er [data-role=zoom-in]').click());const z1=await b.eval(()=>document.querySelector('#panel-er [data-role=zoom-level]').textContent);
  await b.eval(()=>document.querySelector('#panel-er [data-role=zoom-out]').click());await b.eval(()=>document.querySelector('#panel-er [data-role=zoom-out]').click());const z2=await b.eval(()=>document.querySelector('#panel-er [data-role=zoom-level]').textContent);
  assert.notEqual(z0,z1);assert.notEqual(z1,z2);await b.eval(()=>document.querySelector('#panel-er [data-role=fit]').click());
  assert.equal(await b.eval(()=>document.querySelector('#panel-er [data-role=zoom-level]').textContent),z0);
  await shot('er-light');
  // ---- tab keyboard (arrow keys)
  await b.eval(()=>{document.querySelector('#tab-er').focus();document.querySelector('.tabs').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));});
  assert.equal(await b.eval(()=>document.querySelector('#tab-schema').getAttribute('aria-selected')),'true');assert.equal(await b.eval(()=>document.activeElement.id),'tab-schema');
  // ---- schema diagram
  await b.delay(300);
  assert.equal(await b.eval(()=>document.querySelectorAll('#panel-schema .tbl').length),data.tables.length);
  assert.equal(await b.eval(()=>document.querySelectorAll('#panel-schema .link').length),data.relationships.length);
  const overlap=await b.eval(()=>{const r=[...document.querySelectorAll('#panel-schema .tbl .box')].map(n=>({n:n.parentNode.dataset.table,x:+n.getAttribute('x'),y:+n.getAttribute('y'),w:+n.getAttribute('width'),h:+n.getAttribute('height')}));const bad=[];for(let i=0;i<r.length;i++)for(let j=i+1;j<r.length;j++){const a=r[i],c=r[j];if(a.x<c.x+c.w&&c.x<a.x+a.w&&a.y<c.y+c.h&&c.y<a.y+a.h)bad.push(a.n+'/'+c.n);}return bad;});
  assert.deepEqual(overlap,[]);
  assert.equal(await b.eval(()=>document.querySelectorAll('#panel-schema .row-name.is-proposed').length),data.tables.reduce((n,t)=>n+t.columns.filter(c=>c.origin==='proposed').length,0));
  // ---- tables explorer and search
  await tab('tables');await b.delay(100);
  assert.equal(await b.eval(()=>document.querySelectorAll('#tables-root .card').length),data.tables.length);
  assert.equal(await b.eval(()=>document.querySelectorAll('#tables-root .card .constraints').length),data.tables.length);
  assert.ok(await b.eval(()=>document.querySelector('#table-payments .badge').textContent.includes('Proposed')));
  assert.ok(await b.eval(()=>[...document.querySelectorAll('#table-payments .card-foot a')].some(a=>a.getAttribute('href')==='#table-invoices')));
  await b.eval(()=>{const i=document.querySelector('#table-search');i.value='residual';i.dispatchEvent(new Event('input',{bubbles:true}));});
  const hits=await b.eval(()=>[...document.querySelectorAll('#tables-root .card:not([hidden])')].map(c=>c.id));
  assert.ok(hits.includes('table-task_hazards')&&hits.includes('table-risk_assessments')&&!hits.includes('table-payments'));
  await b.eval(()=>{const i=document.querySelector('#table-search');i.value='zzzz-none';i.dispatchEvent(new Event('input',{bubbles:true}));});
  assert.equal(await b.eval(()=>document.querySelectorAll('#tables-root .card:not([hidden])').length),0);
  await b.eval(()=>{const i=document.querySelector('#table-search');i.value='';i.dispatchEvent(new Event('input',{bubbles:true}));});
  assert.equal(await b.eval(()=>document.querySelectorAll('#tables-root .card:not([hidden])').length),data.tables.length);
  // ---- SQL
  await tab('sql');await b.delay(100);
  const sql=await b.eval(()=>document.querySelector('#sql-code').textContent);
  assert.equal((sql.match(/^CREATE TABLE /gm)||[]).length,data.tables.length);
  assert.ok(/has not been executed/.test(sql));assert.ok(!/IDENTITY\(1,1\)[^\n]*char\(36\)/.test(sql));
  assert.ok(!/\bSERIAL\b|AUTO_INCREMENT|\bRETURNING\b/i.test(sql),'SQL Server dialect only');
  const created=new Set();let order=true;
  for(const block of sql.split(/^CREATE TABLE /m).slice(1)){const name=/^\[([^\]]+)\]/.exec(block)[1];for(const m of block.matchAll(/FOREIGN KEY \([^)]*\) REFERENCES \[([^\]]+)\]/g))if(m[1]!==name&&!created.has(m[1]))order=false;created.add(name);}
  for(const block of sql.split(/^CREATE TABLE /m).slice(1)){const stmt=block.split(/^\);/m)[0];assert.equal((stmt.match(/\(/g)||[]).length,(stmt.match(/\)/g)||[]).length+1,'balanced parentheses: '+stmt.slice(0,40));}
  assert.equal(order,true,'every inline FK references an earlier table');
  assert.equal((sql.match(/FOREIGN KEY/g)||[]).length,data.relationships.length);
  assert.ok(sql.includes('CK_tasks_schedule')&&sql.includes('CK_payments_text')&&sql.includes('CK_permits_status'));
  assert.match(sql,/CREATE UNIQUE INDEX \[UQ_commercial_customers_billing_key\] ON \[commercial_customers\] \(\[billing_key\]\) WHERE \[billing_key\] IS NOT NULL;/);
  assert.doesNotMatch(sql,/CONSTRAINT \[UQ_commercial_customers_billing_key\] UNIQUE/);
  assert.match(await b.eval(()=>document.querySelector('#table-commercial_customers .constraints').textContent),/unique \(billing_key\) where billing_key is not null/);
  // copy and download
  await b.eval(()=>{window.__blob=null;const o=URL.createObjectURL;URL.createObjectURL=function(x){window.__blob=x;return o.call(URL,x);};});
  await b.eval(()=>document.querySelector('#sql-download').click());await b.delay(200);
  assert.equal(await b.eval(async()=>window.__blob?await window.__blob.text():''),sql);
  await b.eval(()=>document.querySelector('#sql-copy').click());await b.delay(300);
  assert.ok((await b.eval(()=>document.querySelector('#sql-status').textContent)).length>0);
  // ---- rules
  await tab('rules');await b.delay(100);
  const nRules=data.rules.length;assert.equal(await b.eval(()=>document.querySelectorAll('#rules-root .rule').length),nRules);
  assert.equal(await b.eval(()=>new Set([...document.querySelectorAll('#rules-root .rule')].map(r=>r.dataset.enforce)).size),4);
  await b.eval(()=>{const s=document.querySelector('#rule-filter');s.value='HUMAN / PHYSICAL VERIFICATION';s.dispatchEvent(new Event('change',{bubbles:true}));});
  const human=data.rules.filter(r=>r.enforce==='HUMAN / PHYSICAL VERIFICATION').length;
  assert.equal(await b.eval(()=>document.querySelectorAll('#rules-root .rule:not([hidden])').length),human);
  assert.equal(await b.eval(()=>document.querySelectorAll('#rules-root .map-block').length),data.statusMaps.length);
  assert.equal(await b.eval(()=>document.querySelectorAll('#rules-root .gap-item').length),data.gaps.length);
  assert.ok(await b.eval(()=>document.querySelector('#rules-root').textContent.includes('Pending Safety Review')));
  // ---- dark theme and mobile
  await b.command('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:'dark'}]});
  const bgLight=await b.eval(()=>getComputedStyle(document.body).backgroundColor);
  await shot('rules-dark');
  await b.command('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:'light'}]});
  assert.notEqual(await b.eval(()=>getComputedStyle(document.body).backgroundColor),bgLight);
  await b.command('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});await b.delay(300);
  for(const id of ['er','schema','tables','sql','rules']){await tab(id);await b.delay(120);assert.equal(await b.eval(()=>document.documentElement.scrollWidth>innerWidth+1),false,'no page scroll on mobile: '+id);}
  await shot('rules-mobile');
  assert.deepEqual(b.errors,[]);
 }finally{await b.close();}
});
