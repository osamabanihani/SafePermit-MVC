/* Original shared sidebar presentation; owner-only destinations and preferences. */
(function(){
 'use strict';const side=document.getElementById('ownerSidebar');if(!side)return;
 const ar=()=>document.documentElement.lang==='ar',say=(en,arabic)=>ar()?arabic:en;
 const shell=document.querySelector('.sp-owner__shell'),pin=document.getElementById('ownerPin'),finder=document.getElementById('ownerFinder'),input=document.getElementById('ownerFinderInput'),results=document.getElementById('ownerFinderResults'),account=document.getElementById('ownerAccount');
 const languageChoices = account.querySelectorAll('[data-sp-language-choice]');
 const themeChoices = account.querySelectorAll('[data-sp-theme-choice]');
 function closePreferences() {
  account.open = false;
  account.querySelector('summary').focus({preventScroll: true});
 }
 function syncPreferences() {
  for (const button of languageChoices) {
   const selected = button.dataset.spLanguageChoice === (ar() ? 'ar' : 'en');
   button.classList.toggle('is-active', selected);
   button.setAttribute('aria-pressed', String(selected));
  }
  for (const button of themeChoices) {
   const selected = button.dataset.spThemeChoice === window.SafePermitTheme.getTheme();
   button.classList.toggle('is-active', selected);
   button.setAttribute('aria-pressed', String(selected));
  }
 }
 for (const button of languageChoices) {
  button.addEventListener('click', () => {
   window.SafePermitI18n.setLanguage(button.dataset.spLanguageChoice);
   closePreferences();
  });
 }
 for (const button of themeChoices) {
  button.addEventListener('click', () => {
   // Start the transition while the selected button still has a visible position.
   window.SafePermitTheme.setThemeAnimated(button.dataset.spThemeChoice, button);
   closePreferences();
  });
 }
 document.addEventListener('safepermit:languagechange', syncPreferences);
 document.addEventListener('safepermit:themechange', syncPreferences);
 syncPreferences();
 let pinned=true;try{pinned=localStorage.getItem('safePermitOwnerSidebarPinned:v1')!=='false';}catch(_){}
 function sync(){side.classList.toggle('is-expanded',pinned);shell.classList.toggle('is-collapsed',!pinned);pin.setAttribute('aria-pressed',String(pinned));document.getElementById('ownerPinLabel').textContent=pinned?say('Unpin sidebar','إلغاء تثبيت القائمة'):say('Pin sidebar','تثبيت القائمة');}
 function find(){results.replaceChildren();const term=input.value.trim().toLowerCase();let count=0;side.querySelectorAll('.sp-owner__nav>a').forEach(a=>{const source=a.querySelector('[data-owner-en]'),name=ar()?source.dataset.ownerAr:source.dataset.ownerEn;if(!name.toLowerCase().includes(term))return;const n=document.createElement('a');n.href=a.href;n.className='sp-session-search-result';n.textContent=name;results.append(n);count++;});if(!count){const p=document.createElement('p');p.textContent=say('No owner pages match.','لا توجد صفحات للمالك تطابق البحث.');results.append(p);}}
 pin.addEventListener('click',()=>{pinned=!pinned;try{localStorage.setItem('safePermitOwnerSidebarPinned:v1',String(pinned));}catch(_){}sync();});
 finder.addEventListener('toggle',()=>{if(finder.open){account.open=false;find();input.focus();}});input.addEventListener('input',find);
 account.addEventListener('toggle',()=>{if(account.open)finder.open=false;});
 document.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'&&!document.querySelector('form[aria-busy=true]')){e.preventDefault();if(innerWidth<=820&&side.hidden)document.getElementById('ownerMenuOpen').click();finder.open=true;find();input.focus();}if(e.key==='Escape'&&(finder.open||account.open)&&side.contains(document.activeElement)){e.preventDefault();e.stopImmediatePropagation();const d=finder.open?finder:account;d.open=false;d.querySelector('summary').focus();}});
 document.addEventListener('click',e=>{if(!side.contains(e.target))account.open=false;});
 document.addEventListener('safepermit:languagechange',()=>{sync();find();});sync();find();
})();
