;(() => {
  const current = location.pathname.split('/').pop().split('.')[0] || 'home'
  const pages = [
    ['home','Home','M3 10 12 3l9 7v11h-6v-7H9v7H3Z'],
    ['book','Create shipment','M2 17V5h13v12H9m6-9h4l3 5v4h-1M8 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0m13 0a2 2 0 1 1-4 0 2 2 0 1 1 4 0'],
    ['track','Track','M3 8V3h5m8 0h5v5m0 8v5h-5m-8 0H3v-5M3 12h18M8 7v2m4-2v2m4-2v2m-8 6v2m4-2v2m4-2v2'],
    ['orders','My orders','M3 7l9-5 9 5v10l-9 5-9-5ZM3 7l9 5 9-5m-9 5v10M7.5 4.5l9 5']
  ]
  const shell = document.createElement('header')
  shell.className = 'portalHead'
  shell.innerHTML = `<a class="brand" href="/"><img src="/assets/eagle-logo.svg" alt="EAGLE home"></a>
    <a class="back" href="/" aria-label="Back to home">‹</a>
    <span class="pageName">${current==='track'?'Shipment Tracking':pages.find(p=>p[0]===current)?.[1]||'EAGLE'}</span>
    <nav class="dock" aria-label="Client navigation">${pages.map(([slug,label,path])=>
      `<a href="${slug==='home'?'/':'/client/'+slug+'.html'}" aria-label="${label}" title="${label}" ${current===slug?'aria-current="page"':''}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg><span>${label}</span></a>`).join('')}</nav>
    <details class="userMenu"><summary aria-label="Account and more">•••</summary><div>
    <strong></strong><a href="/client/dashboard.html">Shipment dashboard</a>
    <a href="/client/billing.html">Billing & GST</a>
    <a href="/client/login.html" id="sessionAction"></a></div></details>`
  document.body.prepend(shell)
  const menu = shell.querySelector('details')
  const action = shell.querySelector('#sessionAction')
  function account(){
    shell.querySelector('strong').textContent=sessionStorage.company || (sessionStorage.clientKey?'Client account':'Sample account')
    action.textContent=sessionStorage.clientKey?'Sign out':'Sign in'
  }
  function signOut(){
    for(const key of Object.keys(sessionStorage)) if(key.startsWith('attempt.')) sessionStorage.removeItem(key)
    for(const key of ['clientKey','company','eagle.records','eagle.settings']) sessionStorage.removeItem(key)
  }
  action.onclick=()=>{if(sessionStorage.clientKey) signOut()}
  account()
  document.addEventListener('click',e=>{if(!menu.contains(e.target))menu.open=false})
  document.addEventListener('keydown',e=>{if(e.key==='Escape')menu.open=false})
  window.addEventListener('billingchange',account)
  window.addEventListener('signout',signOut)
  window.addEventListener('pageshow',e=>{if(e.persisted) location.reload()})
})()
