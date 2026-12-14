// Local, dependency-free browser harness for behavior tests. Requires Node 22+ and Chrome/Edge.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const {spawn} = require('node:child_process');
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
function executable() {
  return [process.env.CHROME_PATH, process.env.PUPPETEER_EXECUTABLE_PATH,
    path.join(process.env.PROGRAMFILES || 'C:/Program Files','Google/Chrome/Application/chrome.exe'),
    path.join(process.env['PROGRAMFILES(X86)'] || 'C:/Program Files (x86)','Microsoft/Edge/Application/msedge.exe'),
    path.join(process.env.LOCALAPPDATA || '', 'Google/Chrome/Application/chrome.exe'),
    '/usr/bin/google-chrome','/usr/bin/chromium','/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome']
    .find(file => file && fs.existsSync(file));
}
async function launch(root, options = {}) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'safepermit-a11y-'));
  const mime = {'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css',
    '.json':'application/json','.svg':'image/svg+xml','.woff2':'font/woff2','.webp':'image/webp'};
  // The site is served from src/SafePermit.Web/wwwroot, as the ASP.NET Core host does. Tests pass either the repository root or
  // that wwwroot folder. Documentation under /docs is test-only (never published) and is read from the repository root.
  const wwwroot = path.join(root,'src/SafePermit.Web/wwwroot');
  const site = fs.existsSync(wwwroot) ? wwwroot : root;
  const repo = fs.existsSync(wwwroot) ? root : (path.basename(root) === 'wwwroot' ? path.resolve(root,'../../..') : root);
  const server = http.createServer((req,res) => {
    try {
      const pathname = decodeURIComponent(new URL(req.url, 'http://local').pathname);
      const base = /^\/docs(\/|$)/.test(pathname) ? repo : site;
      let file = path.resolve(base, '.' + pathname);
      if (file !== base && !file.startsWith(base + path.sep)) { res.writeHead(403); res.end(); return; }
      if(fs.statSync(file).isDirectory()) file=path.join(file,'index.html');
      res.writeHead(200, {'content-type':mime[path.extname(file)] || 'application/octet-stream'});
      fs.createReadStream(file).pipe(res);
    } catch { res.writeHead(404); res.end('Not found'); }
  });
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  // Server-mode tests pass the origin of the real ASP.NET host; the static server is then unused.
  const origin = options.origin || `http://127.0.0.1:${server.address().port}`;
  const child = spawn(executable(), ['--headless=new','--remote-debugging-port=0',`--user-data-dir=${profile}`,
    '--no-first-run','--no-default-browser-check','--disable-background-networking','--disable-gpu',
    '--no-sandbox','about:blank'], {stdio:['ignore','ignore','pipe'],windowsHide:true});
  let ws, next = 0; const pending = new Map(), listeners = new Map(), errors=[];
  const loadTimes=[]; // opt-in evidence for slow-machine investigations: SP_TRACE_LOADS=<file> appends one line per browser with its slowest page load
  async function cleanup() {
    if (process.env.SP_TRACE_LOADS && loadTimes.length) { const worst=loadTimes.reduce((m,x)=>x.ms>m.ms?x:m); try { require('node:fs').appendFileSync(process.env.SP_TRACE_LOADS, JSON.stringify({file:require('node:path').basename(process.argv[1]||''),loads:loadTimes.length,slowestMs:worst.ms,slowestRoute:worst.route})+String.fromCharCode(10)); } catch {} }
    if (ws) { try { await send('Browser.close',{},undefined,1500); } catch {} ws.close(); }
    child.kill();
    // Windows can retain the profile lock until Chromium has actually exited.
    if (child.exitCode === null && child.signalCode === null) await new Promise(resolve => {
      const timer=setTimeout(resolve,2500);
      child.once('exit',()=>{clearTimeout(timer);resolve();});
    });
    await new Promise(resolve => server.close(resolve));
    await delay(150);
    // Only remove this harness's own verified temporary browser profile.
    if(path.dirname(profile) === path.resolve(os.tmpdir()) && path.basename(profile).startsWith('safepermit-a11y-'))
      await fs.promises.rm(profile,{recursive:true,force:true,maxRetries:20,retryDelay:100});
  }
  function send(method,params={},sessionId,timeout=15000) {
    const id=++next;
    return new Promise((resolve,reject) => {
      const timer=setTimeout(()=>{pending.delete(id);reject(Error('CDP timeout: '+method));},timeout);
      pending.set(id,{resolve,reject,timer});
      ws.send(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})}));
    });
  }
  try {
    const url=await new Promise((resolve,reject)=>{
      let output='';const timer=setTimeout(()=>reject(Error('Browser startup timed out')),15000);
      child.stderr.on('data',bytes=>{output+=bytes;const match=output.match(/DevTools listening on (ws:\/\/\S+)/);
        if(match){clearTimeout(timer);resolve(match[1]);}});
      child.once('error',e=>{clearTimeout(timer);reject(e);});
      child.once('exit',code=>{clearTimeout(timer);reject(Error('Browser exited: '+code));});
    });
    ws=new WebSocket(url);
    await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject;});
    ws.onmessage=event=>{
      const msg=JSON.parse(event.data);
      if(msg.id && pending.has(msg.id)) {
        const task=pending.get(msg.id);pending.delete(msg.id);clearTimeout(task.timer);
        if(msg.error)task.reject(Error(msg.error.message));else task.resolve(msg.result);
      } else {
        if(msg.method==='Runtime.exceptionThrown') errors.push(msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text);
        for(const fn of listeners.get(msg.method)||[]) fn(msg);
      }
    };
    const {targetId}=await send('Target.createTarget',{url:'about:blank'});
    const {sessionId}=await send('Target.attachToTarget',{targetId,flatten:true});
    const command=(method,params={})=>send(method,params,sessionId);
    await command('Page.enable');await command('Runtime.enable');
    async function evaluate(fn,arg) {
      const expression=typeof fn==='function'?`(${fn})(${arg===undefined?'':JSON.stringify(arg)})`:fn;
      const result=await command('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});
      if(result.exceptionDetails)throw Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
      return result.result.value;
    }
    let navigationCount=0;
    async function goto(route) {
      errors.length=0;
      const startedAt=Date.now();
      let handler,timer;
      const loaded=new Promise((resolve,reject)=>{
        handler=msg=>{if(msg.sessionId===sessionId){clearTimeout(timer);listeners.get('Page.loadEventFired').delete(handler);resolve();}};
        if(!listeners.has('Page.loadEventFired'))listeners.set('Page.loadEventFired',new Set());
        listeners.get('Page.loadEventFired').add(handler);
        timer=setTimeout(()=>{listeners.get('Page.loadEventFired').delete(handler);reject(Error('Page load timed out: '+route));},15000);
      });
      // Force a fresh document, including hash routes; an immediate reload can race a hash commit.
      const url=new URL(route,origin);
      url.searchParams.set('_phase1_test',String(++navigationCount));
      const navigationInterrupted=error=>/Inspected target navigated|Execution context was destroyed|Cannot find context|Cannot find default execution context/i.test(String(error?.message));
      // Workspace guards can replace the first document while CDP awaits readiness.
      // Retry only transport interruptions; application exceptions still fail the test.
      try { await command('Page.navigate',{url:url.href}); }
      catch(error) { if(!navigationInterrupted(error))throw error; }
      await loaded;
      loadTimes.push({route,ms:Date.now()-startedAt});
      const deadline=Date.now()+12000;
      while(Date.now()<deadline) {
        try {
          await evaluate(async()=>{if(window.SafePermitI18n)await window.SafePermitI18n.ready();await document.fonts.ready;if(window.SafePermitPageLoader)await window.SafePermitPageLoader.done;});
          await delay(120);
          if(await evaluate(()=>document.readyState==='complete'&&(!window.SafePermitPageLoader||window.SafePermitPageLoader.state().removed)))return;
        } catch(error) { if(!navigationInterrupted(error))throw error; }
        await delay(40);
      }
      throw Error('Page did not settle after navigation: '+route);
    }
    async function key(key,shift=false) {
      const code=key==='Tab'?9:27;
      for(const type of ['keyDown','keyUp'])await command('Input.dispatchKeyEvent',
        {type,key,code:key,windowsVirtualKeyCode:code,modifiers:shift?8:0});
    }
    function on(method, fn) {
      if (!listeners.has(method)) listeners.set(method,new Set());
      listeners.get(method).add(fn);
      return () => listeners.get(method).delete(fn);
    }
    return {origin,command,eval:evaluate,goto,key,errors,close:cleanup,delay,on};
  } catch(error) {await cleanup();throw error;}
}
module.exports={launch,executable};
