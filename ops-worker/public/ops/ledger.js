import {entry, report, csv, dateOf, istDay} from './settlement.js'

const $ = s => document.querySelector(s)
const access = $('#access')
const input = $('#key')
const storageKey = 'opsKey'
const currency = new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'})
const amount = n => n == null ? '—' : currency.format(n/100)
const pct = n => n == null ? '—' : n.toFixed(2) + '%'
const dates = new Intl.DateTimeFormat('en-IN',{day:'numeric',month:'short',timeZone:'UTC'})
const labels = [...document.querySelectorAll('th')].map(th=>th.textContent)
let rows = [], visible = [], days = 0, alertsOnly = false, request

function add(parent,tag,text,style) {
  const element = document.createElement(tag)
  if (text != null) element.textContent = text
  if (style) element.className = style
  parent.append(element)
  return element
}

function chart(buckets) {
  const chart = $('#chart')
  chart.replaceChildren()
  $('#tip').hidden = true
  $('#ticks').replaceChildren()
  if (!buckets.length) { chart.textContent = 'No shipments in this selection.'; return }
  let peak = 1, loss = 0
  for (const b of buckets) {
    peak = Math.max(peak,b.cost + Math.max(0,b.profit))
    loss = Math.max(loss,-b.profit)
  }
  const tick = new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',notation:'compact',maximumFractionDigits:2})
  for (let i=0; i<=4; i++) add($('#ticks'),'span',tick.format((peak-i*(peak+loss)/4)/100))
  const scale = n => (100*n/(peak+loss)) + '%'
  chart.style.setProperty('--zero',scale(loss))
  const fragment = document.createDocumentFragment()
  for (const b of buckets) {
    const col = add(fragment,'div',null,'bucket')
    const date = b.day == null ? null : dateOf(b.day)
    const detail = [date || 'Undated', b.count + ' shipments', 'Cost ' + amount(b.cost), 'Margin ' + amount(b.profit)].join(' · ')
    const tip = $('#tip')
    col.onmouseenter = col.onfocus = () => {
      tip.textContent = detail
      tip.hidden = false
      const box = col.getBoundingClientRect()
      tip.style.left = Math.max(8,Math.min(window.innerWidth-tip.offsetWidth-8,box.left+(box.width-tip.offsetWidth)/2))+'px'
      tip.style.top = Math.max(8,box.top-tip.offsetHeight)+'px'
    }
    col.onmouseleave = col.onblur = () => { tip.hidden = true }
    col.tabIndex = 0
    col.setAttribute('aria-label',detail)
    add(col,'strong',String(b.count))
    const plot = add(col,'div',null,'plot')
    add(plot,'i',null,'hatch').style.height = scale(b.cost)
    const margin = add(plot,'i',null,'profit')
    margin.style.height = scale(Math.abs(b.profit))
    margin.style.bottom = scale(loss + (b.profit < 0 ? b.profit : b.cost))
    add(col,'small',date ? dates.format(new Date(date)) : 'Undated')
  }
  chart.append(fragment)
  chart.scrollLeft = chart.scrollWidth
}

function render() {
  const totals = report(rows,days,alertsOnly)
  visible = totals.items
  const unmapped = visible.length - totals.mapped
  $('#gross').textContent = amount(totals.gross)
  $('#cost').textContent = amount(totals.cost)
  $('#net').textContent = totals.mapped ? amount(totals.profit) : '—'
  $('#percent').textContent = pct(totals.percent) + ' · mapped billing'
  $('#volume').textContent = visible.length + ' shipments'
  $('#mapped').textContent = totals.mapped + ' mapped'
  $('#alerts').textContent = totals.alerts
  $('#exceptions').textContent = (totals.alerts-unmapped) + ' low margin · ' + unmapped + ' unmapped'
  $('#percent').className = totals.percent==null ? '' : totals.percent>=18?'healthy':'low'
  $('#exceptions').className = totals.alerts?'unmapped':''
  $('#queueCount').textContent = totals.alerts
  const queue = $('#attention')
  queue.replaceChildren()
  if (!totals.alerts) queue.textContent = 'No shipments need attention.'
  for (const r of totals.items) {
    if (r.status==='Healthy') continue
    const item = add(queue,'div')
    const label = add(item,'div')
    add(label,'code',r.awb)
    add(label,'small',r.status==='Unmapped'?'Unmapped':'Low margin · '+pct(r.percent))
    const link = add(item,'a','Map Vendor →')
    link.href = '/ops/dispatch.html?map='+encodeURIComponent(r.awb)
  }
  chart(totals.buckets)
  reconcile(totals.items)
}

function reconcile(items){
  const query = $('#find').value.trim().toLowerCase()
  const status = $('#status').value
  visible = items.filter(r=>(!status || r.status===status) &&
    (!query || [r.awb,r.client,r.vendor,r.reference].some(value=>value?.toLowerCase().includes(query))))
  $('#count').textContent = visible.length
  $('#export').disabled = !visible.length
  $('#empty').hidden = !!visible.length
  const fragment = document.createDocumentFragment()
  for (const r of visible) {
    const tr = add(fragment,'tr')
    const values = [r.awb,r.client,r.vendor,r.weight,amount(r.sale),amount(r.cost),amount(r.profit),null]
    values.forEach((value,i)=>{
      const td = add(tr,'td')
      td.dataset.label = labels[i]
      if (i === 7) {
        const low = r.status==='Margin Alert'
        add(td,'span',low?'Low Margin':r.status,'pill signal '+(low?'low':r.status.toLowerCase()))
      }
      else add(td,'span',value ?? '—')
      if (i === 2 && r.reference) add(td,'small',r.reference)
      if (i === 6 && r.percent != null) add(td,'small',pct(r.percent))
    })
  }
  $('tbody').replaceChildren(fragment)
}

$('#find').oninput = $('#status').onchange = () => reconcile(report(rows,days,alertsOnly).items)
window.addEventListener('scroll',()=>{ $('#tip').hidden = true },true)

function lock() {
  $('#find').value = $('#status').value = ''
  request?.abort()
  sessionStorage.removeItem(storageKey)
  rows = []
  $('#report').hidden = true
  render()
  input.value = ''
  $('#notice').textContent = ''
  if (!access.open) access.showModal()
}

async function load(key) {
  request?.abort()
  const {signal} = request = new AbortController()
  $('#notice').textContent = 'Loading shipments…'
  $('#access p').textContent = ''
  try {
    const data = await fetchShipments(key,lock,signal)
    if (signal.aborted) return
    rows = data.map(entry)
    sessionStorage.setItem(storageKey,key)
    input.value = ''
    access.close()
    $('#report').hidden = false
    $('#notice').textContent = ''
    render()
  } catch {
    if (access.open) $('#access p').textContent = 'Check your Ops API key.'
    else if (!signal.aborted) $('#notice').textContent = 'Unable to refresh shipments. Try again.'
  }
}
access.oncancel = e => e.preventDefault()
$('#access form').onsubmit = e => { e.preventDefault(); load(input.value.trim()) }
$('#refresh').onclick = () => load(sessionStorage.getItem(storageKey))
$('#lock').onclick = lock
for (const button of document.querySelectorAll('[data-days]')) {
  button.onclick = () => {
    days = Number(button.dataset.days)
    for (const other of document.querySelectorAll('[data-days]')) other.setAttribute('aria-pressed',String(other === button))
    render()
  }
}
$('#only').onclick = () => {
  alertsOnly = !alertsOnly
  $('#only').setAttribute('aria-pressed',String(alertsOnly))
  render()
}
$('#export').onclick = () => {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([csv(visible)],{type:'text/csv;charset=utf-8'}))
  link.download = 'EAGLE-Ledger-' + dateOf(istDay(Date.now())) + '.csv'
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),1000)
}
function start() {
  const key = sessionStorage.getItem(storageKey)
  if (key) load(key)
  else lock()
}
window.addEventListener('pageshow',e=>{ if (e.persisted) start() })
start()
