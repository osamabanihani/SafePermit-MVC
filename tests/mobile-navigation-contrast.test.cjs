const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {launch}=require('./helpers/browser.cjs');
const root=path.resolve(__dirname,'../src/SafePermit.Web/wwwroot');
function representatives(){const types=new Map();function walk(d){for(const e of fs.readdirSync(d,{withFileTypes:true})){const file=path.join(d,e.name);if(e.isDirectory())walk(file);else if(e.name==='index.html'){const m=fs.readFileSync(file,'utf8').match(/<button[^>]*class="([^"]+)"[^>]*id="sidebarOpen"[^>]*>/);if(m&&!types.has(m[1]))types.set(m[1],'/'+path.relative(root,file).replaceAll('\\','/').replace(/index.html$/,''));}}}for(const role of ['worker','supervisor','safety','admin'])walk(path.join(root,role));return [...types];}
test('Every mobile navigation style keeps 3:1 icon contrast in both themes; real touch opens each role drawer',{timeout:120000},async()=>{
 const b=await launch(root),results=[],out=path.join(root,'../../../docs/qa/site-audit-2026-11-01');fs.mkdirSync(out,{recursive:true});
 try{
  await b.command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});await b.command('Emulation.setDeviceMetricsOverride',{width:320,height:900,deviceScaleFactor:1,mobile:true});await b.command('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});await b.goto('/auth/login/');
  for(const theme of ['light','dark']){await b.eval(theme=>{localStorage.setItem('safePermitTheme',theme);localStorage.setItem('safePermitLanguage','en');},theme);
   for(const [style,route]of representatives()){
    await b.goto(route);const result=await b.eval(()=>{
     const button=document.getElementById('sidebarOpen'),bar=button.querySelector('span:empty');
     function rgb(s){const n=s.match(/[\d.]+/g).map(Number);return n.slice(0,3);}
     function luminance(c){return c.map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;}).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0);}
     let e=button,bg='rgb(255,255,255)';while(e){const c=getComputedStyle(e).backgroundColor;if(c!=='rgba(0, 0, 0, 0)'&&c!=='transparent'){bg=c;break;}e=e.parentElement;}
     const foreground=bar?getComputedStyle(bar).backgroundColor:getComputedStyle(button).color;
     const values=[luminance(rgb(bg)),luminance(rgb(foreground))].sort((a,b)=>a-b),r=button.getBoundingClientRect();
     return {foreground,background:bg,ratio:(values[1]+.05)/(values[0]+.05),width:r.width,height:r.height};
    });results.push({style,route,theme,...result});assert.deepEqual(b.errors,[],route);
   }
  }
  fs.writeFileSync(path.join(out,'mobile-menu-contrast.json'),JSON.stringify(results,null,2));
  assert.deepEqual(results.filter(x=>x.ratio<3).map(x=>({route:x.route,theme:x.theme,ratio:x.ratio})),[],'mobile navigation icon must contrast with its actual surface');
  for(const role of ['worker','supervisor','safety','admin']){
   await b.goto('/'+role+'/dashboard/');const point=await b.eval(()=>{const r=document.getElementById('sidebarOpen').getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+r.height/2};});
   await b.command('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...point,radiusX:1,radiusY:1,force:1,id:1}]});await b.command('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await b.delay(80);
   assert.equal(await b.eval(()=>document.querySelector('.sp-session-sidebar').inert),false,role+' touch opens navigation');await b.key('Escape');await b.delay(80);assert.equal(await b.eval(()=>document.querySelector('.sp-session-sidebar').inert),true,role+' Escape closes navigation');
  }
 }finally{await b.close();}
});
