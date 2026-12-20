;(() => {
  const pages = [
    ['home','Home','Home','M3 10 12 3l9 7v11h-6v-7H9v7H3Z'],
    ['dashboard','Dashboard','Pulse','M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z'],
    ['book','Quick Book','Book','M12 3v18M3 12h18'],
    ['orders','My Orders','Orders','M3 7l9-5 9 5v10l-9 5-9-5ZM3 7l9 5 9-5m-9 5v10M7.5 4.5l9 5'],
    ['track','Track AWB','Track','M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0M15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0'],
    ['billing','Billing & GST','Billing','M5 2h14v20l-4-2-3 2-3-2-4 2ZM9 8h6m-6 5h6']
  ]
  const current = location.pathname.split('/').pop().split('.')[0] || 'home'
  const rail = document.createElement('aside')
  rail.className = 'rail'
  rail.dataset.sidebar = ''
  rail.setAttribute('aria-label','Client portal')
  rail.innerHTML = `<a class="brand" aria-label="EAGLE home" href="/"><img src="/assets/eagle-logo.svg" alt="EAGLE"></a>
    <span class="badge">CLIENT PORTAL</span>
    <nav aria-label="Client navigation">${pages.map(([slug,title,short,path]) =>
      `<a ${['dashboard','billing'].includes(slug)?'data-menu-only':''} href="${slug==='home'?'/':'/client/'+slug+'.html'}" ${current===slug?'aria-current="page"':''}><svg aria-hidden="true" viewBox="0 0 24 24"><path d="${path}"/></svg><span>${title}</span><b>${short}</b></a>`).join('')}</nav>
    <footer><div id="keyState"></div><strong id="company"></strong><div><small>Client ID 1</small><a href="/client/login.html"><svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 7 0 0 1 16 0"/></svg><span>Sign Out</span></a></div></footer>`
  document.body.prepend(rail)
  const title = pages.find(([id])=>id===current)?.[1] || 'Client access'
  rail.insertAdjacentHTML('afterend',`<div class="utility"><strong>${title}</strong><small>Client portal</small>
    <a class="button primary" href="/client/book.html">+ New Shipment</a></div>`)
  const account = () => {
    const state = rail.querySelector('#keyState')
    const link = rail.querySelector('footer a')
    const action = sessionStorage.clientKey ? 'Sign Out' : 'Sign In'
    link.querySelector('span').textContent = action
    link.title = action
    link.setAttribute('aria-label',action)
    link.querySelector('svg').innerHTML = sessionStorage.clientKey
      ? '<path d="M10 4H4v16h6m0-8h11m-5-5 5 5-5 5"/>'
      : '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 7 0 0 1 16 0"/>'
    state.textContent = sessionStorage.clientKey ? 'Billing Key · Active' : 'Billing Key · Locked'
    state.classList.toggle('active', Boolean(sessionStorage.clientKey))
    rail.querySelector('strong').textContent = sessionStorage.getItem('company') || (sessionStorage.clientKey ? 'Client account' : 'Aster Studio · Demo')
  }
  account()
  window.addEventListener('billingchange',account)
  function signOut(){
    for(const key of Object.keys(sessionStorage)) if(key.startsWith('attempt.')) sessionStorage.removeItem(key)
    for(const key of ['clientKey','company','eagle.records','eagle.settings']) sessionStorage.removeItem(key)
  }
  rail.querySelector('footer a').onclick = () => { if (sessionStorage.clientKey) signOut() }
  window.addEventListener('signout',signOut)
  window.addEventListener('pageshow',e=>{if(e.persisted) location.reload()})
  fetch('/assets/eagle-logo.svg').then(r=>r.text()).then(text=>{
    const logo = new DOMParser().parseFromString(text,'image/svg+xml').documentElement
    if(logo.localName==='svg') rail.querySelector('.brand').replaceChildren(logo)
  }).catch(()=>{})
})()
