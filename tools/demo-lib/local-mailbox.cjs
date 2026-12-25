/* The demo's local mailbox: takes the mail the site sends and shows it on a page of this computer, so password recovery can be shown without a mail account or the internet.
   It never passes a message on. Messages live in memory only and are gone when it stops. A reset link opens an account, so both servers listen on 127.0.0.1, the page answers
   only to this computer's own names (a tunnel or a page elsewhere brings another Host), and it is a separate process: the site itself has no route that shows mail.
   Started by tools/start-demo.cjs. */
'use strict';
const http = require('node:http'), net = require('node:net'), crypto = require('node:crypto');

const ADDRESS = '127.0.0.1';

// ---------------------------------------------------------------------------------------------------------------- reading a message
const quotedPrintable = text => text.replace(/=\n/g, '').replace(/=([0-9A-F]{2})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
const utf8 = binary => Buffer.from(binary, 'latin1').toString('utf8');

/** A header value with its encoded words (=?utf-8?B?…?=) turned back into text. */
function headerText(value) {
  return value.replace(/(\?=)\s+(=\?)/g, '$1$2').replace(/(?:=\?utf-8\?[BQ]\?[^?]*\?=)+/gi, run =>
    utf8([...run.matchAll(/=\?utf-8\?([BQ])\?([^?]*)\?=/gi)].map(([, kind, data]) => kind.toUpperCase() === 'B' ? Buffer.from(data, 'base64').toString('latin1') : quotedPrintable(data.replace(/_/g, ' '))).join('')));
}

function parseMessage(raw) {
  const split = raw.indexOf('\n\n'), head = split < 0 ? raw : raw.slice(0, split), body = split < 0 ? '' : raw.slice(split + 2);
  const headers = {};
  for (const line of head.replace(/\n[ \t]+/g, ' ').split('\n')) { const at = line.indexOf(':'); if (at > 0) headers[line.slice(0, at).trim().toLowerCase()] = line.slice(at + 1).trim(); }
  const encoding = (headers['content-transfer-encoding'] || '').toLowerCase();
  const binary = encoding === 'base64' ? Buffer.from(body, 'base64').toString('latin1') : encoding === 'quoted-printable' ? quotedPrintable(body) : body;
  return { subject: headerText(headers.subject || ''), text: utf8(binary).replace(/\r\n/g, '\n').trim() };
}

// ---------------------------------------------------------------------------------------------------------------- receiving
function smtpServer(store, maxBytes) {
  return net.createServer(socket => {
    let buffer = '', data = null, size = 0, to = '';
    const say = line => socket.write(line + '\r\n');
    socket.setTimeout(60000, () => socket.destroy());
    socket.on('error', () => {});
    say('220 SafePermit local mailbox');
    socket.on('data', chunk => {
      buffer += chunk.toString('latin1');
      let at;
      while ((at = buffer.indexOf('\r\n')) >= 0) {
        const line = buffer.slice(0, at); buffer = buffer.slice(at + 2);
        if (data) {
          if (line === '.') {
            if (size > maxBytes) say('552 message too large'); else { store({ to, ...parseMessage(data.join('\n')) }); say('250 kept'); }
            data = null; to = '';
          } else { size += line.length + 2; if (size <= maxBytes) data.push(line.startsWith('.') ? line.slice(1) : line); }
        }
        else if (/^RCPT TO:/i.test(line)) { to = (/<([^<>]*)>/.exec(line) || [])[1] || ''; say('250 ok'); }
        else if (/^DATA$/i.test(line)) { data = []; size = 0; say('354 go on'); }
        else if (/^QUIT$/i.test(line)) { say('221 bye'); socket.end(); }
        else if (/^(EHLO|HELO|MAIL FROM:|RSET|NOOP)/i.test(line)) say('250 ok');
        else say('502 not supported');
      }
      if (buffer.length > maxBytes) socket.destroy();   // one endless line
    });
  });
}

// ---------------------------------------------------------------------------------------------------------------- showing
const page = (nonce, siteOrigin) => `<!DOCTYPE html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SafePermit</title>
<style nonce="${nonce}">
*{box-sizing:border-box}body{margin:0;background:#f1f1ec;color:#101c26;font:16px/1.6 "Segoe UI",Tahoma,sans-serif}
header{background:#101c26;color:#fff;border-bottom:4px solid #ff9a4d}header>div,main{max-width:820px;margin:auto;padding:20px}
header>div{display:flex;gap:16px;align-items:center;justify-content:space-between}h1{margin:0;font-size:1.35rem}header p{margin:4px 0 0;color:#c3ced6;font-size:.92rem}
button{min-width:44px;min-height:44px;border:1px solid #5b6b78;border-radius:4px;background:none;color:#fff;font:inherit;font-weight:700;cursor:pointer}
article{margin:0 0 16px;padding:18px 20px;border:1px solid #d5d5cc;border-radius:4px;background:#fff}h2{margin:0 0 4px;font-size:1.08rem}
.meta{margin:0 0 12px;color:#51606c;font-size:.9rem;overflow-wrap:anywhere}.text{white-space:pre-wrap;overflow-wrap:anywhere}
a.open-link{display:inline-block;margin:6px 0;padding:10px 18px;border-radius:4px;background:#ff9a4d;color:#101c26;font-weight:700;text-decoration:none}
:focus-visible{outline:3px solid #b45309;outline-offset:2px}#empty{padding:40px 0;text-align:center;color:#51606c}
</style></head><body>
<header><div><div><h1 id="title"></h1><p id="about"></p></div><button type="button" id="language"></button></div></header>
<main><p id="empty" role="status"></p><div id="list" aria-live="polite"></div></main>
<script nonce="${nonce}">
const site=${JSON.stringify(siteOrigin).replace(/</g, '\\u003c')};
const words={ar:{title:'صندوق البريد المحلي',about:'رسائل نسخة العرض تصل إلى هنا فقط، ولا تُرسل إلى أي بريد حقيقي. تُحذف عند إيقاف نسخة العرض.',empty:'لا توجد رسائل بعد. تظهر الرسالة هنا بعد ثوانٍ من طلبها.',lost:'صندوق البريد متوقف. شغّل نسخة العرض من جديد.',to:'إلى',open:'فتح الرابط',other:'EN',otherName:'English'},
en:{title:'Local mailbox',about:'Mail from the demo arrives here only and is never sent to a real address. It is gone when the demo stops.',empty:'No messages yet. A message shows here seconds after it is asked for.',lost:'The mailbox has stopped. Start the demo again.',to:'To',open:'Open the link',other:'ع',otherName:'العربية'}};
let language='ar',lost=false,messages=[];try{if(localStorage.getItem('mailboxLanguage')==='en')language='en';}catch(_){}
const by=id=>document.getElementById(id),make=(tag,text,cls)=>{const e=document.createElement(tag);if(text)e.textContent=text;if(cls)e.className=cls;return e;};
function article(m){const w=words[language],a=make('article'),h=make('h2',m.subject);h.dir='auto';const meta=make('p','','meta'),who=make('bdi',m.to);
 meta.append(w.to+': ',who,' · ',new Date(m.at).toLocaleTimeString(language==='ar'?'ar-JO':'en-GB'));
 const text=make('div','','text');text.dir='auto';
 // Only links to the demo site itself can be opened; any other address stays plain text.
 m.text.split(/(https?:\\/\\/\\S+)/).forEach((part,i)=>{if(i%2&&part.startsWith(site+'/')){const link=make('a',w.open,'open-link');link.href=part;link.target='_blank';link.rel='noopener noreferrer';text.append(link);}else text.append(part);});
 a.append(h,meta,text);return a;}
function draw(){const w=words[language];document.documentElement.lang=language;document.documentElement.dir=language==='ar'?'rtl':'ltr';document.title=w.title+' | SafePermit';by('title').textContent=w.title;by('about').textContent=w.about;
 by('language').textContent=w.other;by('language').setAttribute('aria-label',w.otherName);by('empty').textContent=lost?w.lost:w.empty;by('empty').hidden=!lost&&messages.length>0;by('list').replaceChildren(...messages.map(article));}
by('language').addEventListener('click',()=>{language=language==='ar'?'en':'ar';try{localStorage.setItem('mailboxLanguage',language);}catch(_){}draw();});
async function look(){let next=messages,gone=false;try{next=await(await fetch('/messages')).json();}catch(_){gone=true;}
 // Drawn again only when something changed, so a focused link keeps its focus.
 if(gone!==lost||next.map(m=>m.id).join()!==messages.map(m=>m.id).join()){lost=gone;messages=next;draw();}setTimeout(look,1500);}
draw();look();
</script></body></html>`;

function webServer(messages, siteOrigin) {
  const server = http.createServer((request, response) => {
    const send = (status, type, text, extra = {}) => { response.writeHead(status, { 'Content-Type': type + '; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', ...extra }); response.end(text); };
    const { port } = server.address();
    if (![`${ADDRESS}:${port}`, `localhost:${port}`].includes(request.headers.host)) return send(403, 'text/plain', 'This mailbox opens on this computer only.');
    if (request.method !== 'GET') return send(405, 'text/plain', 'Not allowed.');
    if (request.url === '/messages') return send(200, 'application/json', JSON.stringify(messages));
    if (request.url !== '/') return send(404, 'text/plain', 'Not found.');
    const nonce = crypto.randomBytes(16).toString('base64');
    send(200, 'text/html', page(nonce, siteOrigin), { 'Content-Security-Policy': `default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'` });
  });
  return server;
}

const listen = (server, port) => new Promise((resolve, reject) => {
  server.once('error', error => reject(error.code === 'EADDRINUSE' ? Error(`port ${port} is already in use`) : error));
  server.listen({ port, host: ADDRESS, exclusive: true }, () => resolve(server.address().port));
});
const stop = server => new Promise(resolve => server.close(() => resolve()));

/** Starts both servers (port 0 takes a free one) and resolves when both listen, or rejects with nothing left running. */
async function createMailbox({ smtpPort, webPort, siteOrigin, maxBytes = 1 << 20, maxMessages = 200 }) {
  const messages = [], open = new Set();
  const smtp = smtpServer(message => {
    messages.unshift({ id: crypto.randomUUID(), at: new Date().toISOString(), ...message });
    messages.length = Math.min(messages.length, maxMessages);
  }, maxBytes);
  smtp.on('connection', socket => { open.add(socket); socket.on('close', () => open.delete(socket)); });
  const web = webServer(messages, siteOrigin);
  const smtpAt = await listen(smtp, smtpPort);
  let webAt;
  try { webAt = await listen(web, webPort); } catch (error) { await stop(smtp); throw error; }
  return {
    address: web.address().address, smtpPort: smtpAt, webPort: webAt,
    close: async () => { for (const socket of open) socket.destroy(); const both = Promise.all([stop(smtp), stop(web)]); web.closeAllConnections(); await both; },
  };
}

module.exports = { createMailbox };
