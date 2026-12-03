(() => {
  const root=document.documentElement; const toggle=document.getElementById('themeToggle');
  let preference='system'; try{preference=localStorage.getItem('wellcome-theme-mode')||localStorage.getItem('wellcome-theme')||'system';}catch(_){}
  const media=window.matchMedia('(prefers-color-scheme: dark)');
  function applyWellcomeTheme(mode){const resolved=mode==='system'?(media.matches?'dark':'light'):mode;root.setAttribute('data-theme',resolved);if(toggle){toggle.textContent=resolved==='dark'?'☀':'☾';toggle.setAttribute('aria-label',resolved==='dark'?'Switch to light theme':'Switch to dark theme');}try{localStorage.setItem('wellcome-theme-mode',mode);localStorage.setItem('wellcome-theme',resolved);}catch(_){} }
  window.applyWellcomeTheme=applyWellcomeTheme; applyWellcomeTheme(preference);
  toggle?.addEventListener('click',()=>applyWellcomeTheme(root.getAttribute('data-theme')==='dark'?'light':'dark'));
  media.addEventListener?.('change',()=>{try{if(localStorage.getItem('wellcome-theme-mode')==='system')applyWellcomeTheme('system');}catch(_){}});
})();
