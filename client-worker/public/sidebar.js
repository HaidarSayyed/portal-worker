// Keep a single set of navigation links and account controls at all widths.
;(() => {
  const rail = document.querySelector('aside[data-sidebar]')
  const utility = document.querySelector('.utility')
  const mobile = matchMedia('(max-width: 899.98px)')
  const drawer = document.createElement('dialog')
  drawer.className = 'navDrawer'
  drawer.setAttribute('aria-label', 'Navigation')
  const button = (label, path) => {
    const el = document.createElement('button')
    el.type = 'button'
    el.className = 'navToggle'
    el.title = label
    el.setAttribute('aria-label', label)
    el.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`
    return el
  }
  rail.id = 'sidebar'
  for (const link of rail.querySelectorAll('nav a')) {
    link.title = link.querySelector('span').textContent
    link.setAttribute('aria-label',link.title)
  }
  const toggle = button('Toggle sidebar','M3 4h18v16H3zM9 4v16')
  const menu = button('Open navigation','M3 5h18M3 12h18M3 19h18')
  const close = button('Close navigation','M6 6l12 12M6 18 18 6')
  for (const el of [toggle,menu]) el.setAttribute('aria-controls',rail.id)
  utility.prepend(toggle)
  drawer.append(close)
  document.body.append(drawer)

  const top = document.createElement('div')
  top.className = 'mobileHead'
  top.append(menu,rail.querySelector('a').cloneNode(true))
  utility.before(top)
  const tabs = document.createElement('nav')
  tabs.className = 'mobileTabs'
  tabs.setAttribute('aria-label','Shortcuts')
  for (const item of rail.querySelectorAll('nav > :not([data-menu-only])')) {
    const tab = item.cloneNode(true)
    tab.removeAttribute('id')
    tab.removeAttribute('class')
    tab.querySelectorAll('span:not(.short),kbd').forEach(node=>node.remove())
    if (tab.tagName === 'BUTTON') tab.onclick = () => item.click()
    tabs.append(tab)
  }
  document.body.append(tabs)

  let collapsed = sessionStorage.getItem('sidebarCollapsed') !== '0'
  function layout() {
    if (drawer.open) drawer.close()
    if (mobile.matches) drawer.append(rail)
    else top.before(rail)
    document.body.classList.toggle('sidebarHidden',!mobile.matches && collapsed)
    toggle.setAttribute('aria-expanded',String(!collapsed))
    toggle.title = collapsed ? 'Expand sidebar' : 'Compact sidebar'
    toggle.setAttribute('aria-label',toggle.title)
  }
  toggle.onclick = () => {
    collapsed = !collapsed
    layout()
    sessionStorage.setItem('sidebarCollapsed',collapsed?'1':'0')
  }
  menu.onclick = () => drawer.showModal()
  close.onclick = () => drawer.close()
  drawer.addEventListener('click',event=>{
    if (event.target === drawer || event.target.closest('a,button')) drawer.close()
  },true)
  mobile.addEventListener('change',layout)
  layout()
})()
