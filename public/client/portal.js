const $ = selector => document.querySelector(selector)
const booking = $('#booking')
const settings = $('#settings')
const pickup = $('#request')
const read = (name, fallback) => JSON.parse(sessionStorage.getItem('eagle.' + name)) ?? fallback
const save = (name, value) => sessionStorage.setItem('eagle.' + name, JSON.stringify(value))
const records = read('records', [])
const drafts = read('drafts', [])
const money = new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'})
const values = form => Object.fromEntries(new FormData(form))
const fields = form => form.elements
function item(parent, title, detail) {
  const box = document.createElement('div')
  box.className = 'entry'
  const heading = document.createElement('strong')
  heading.textContent = title
  const sub = document.createElement('small')
  sub.textContent = detail
  box.append(heading,sub)
  parent.append(box)
  return box
}
function action(box, title, fn) {
  const button = document.createElement('button')
  button.type = 'button'
  button.textContent = title
  button.onclick = fn
  box.append(button)
}
function track(box, record) {
  const link = document.createElement('a')
  link.textContent = record.house_awb
  link.href = '/client/track?awb=' + encodeURIComponent(record.house_awb)
  box.prepend(link)
}
function printLabel(r) {
  if (r.quick) {
    location.href = "/client/book.html?label=" + encodeURIComponent(r.house_awb)
    return
  }
  $('#label h1').textContent = r.house_awb
  $('#label p').textContent = [r.sender, r.origin_pin, '→', r.receiver, r.dest_pin, '·', r.weight_kg, 'kg'].join(' ')
  window.print()
}
function renderRecords() {
  $('#totals').replaceChildren()
  item($('#totals'), records.length, 'Shipments')
  item($('#totals'), records.reduce((sum,r) => sum + r.weight_kg,0).toFixed(3) + ' kg','Total weight')
  item($('#totals'), money.format(records.reduce((sum,r) => sum + r.selling_price,0)), 'Booked value')
  $('#history').textContent = records.length ? '' : 'No bookings in this tab.'
  for (const r of records) {
    const box = item($('#history'), r.origin_pin + ' → ' + r.dest_pin, r.weight_kg + ' kg · ' + money.format(r.selling_price))
    track(box,r)
    action(box,r.quick ? 'View label' : 'Print label',()=>printLabel(r))
  }
}
function renderDrafts() {
  $('#drafts').textContent = drafts.length ? '' : 'No pickup drafts.'
  drafts.forEach((draft,i) => {
    const box = item($('#drafts'),draft.location, [draft.date,draft.slot,draft.awbs].join(' · '))
    action(box,'Download request',()=>{
      const url = URL.createObjectURL(new Blob([box.querySelector('strong').textContent + '\n' + box.querySelector('small').textContent],{type:'text/plain'}))
      const link = document.createElement('a')
      link.href = url
      link.download = 'EagleOps-Pickup-' + draft.date + '.txt'
      link.click()
      setTimeout(()=>URL.revokeObjectURL(url),1000)
    })
    action(box,'Remove',()=>{ drafts.splice(i,1); save('drafts',drafts); renderDrafts() })
  })
}
function navigate() {
  const pages = [...document.querySelectorAll('main > section')]
  const current = pages.find(p => '#' + p.id === location.hash) || pages[0]
  for (const p of pages) p.hidden = p !== current
  for (const a of document.querySelectorAll('nav a')) {
    if (a.hash === '#' + current.id) a.setAttribute('aria-current','page')
    else a.removeAttribute('aria-current')
  }
  document.title = current.querySelector('h1').textContent + ' · Eagle Ops'
  if (current.id === 'shipments') renderRecords()
  if (current.id === 'pickup') renderDrafts()
  window.scrollTo(0,0)
}
function summary() {
  const r = values(booking)
  $('#summary').replaceChildren()
  item($('#summary'), (r.origin_pin || 'Origin') + ' → ' + (r.dest_pin || 'Destination'), (r.weight_kg || 0) + ' kg')
  item($('#summary'),money.format(Number(r.selling_price)), 'Booking total')
}
booking.oninput = summary
booking.onsubmit = async e => {
  e.preventDefault()
  const button = booking.querySelector('button')
  const msg = $('#booking [role=status]')
  const {origin_pin,dest_pin,weight_kg,selling_price,client_id,sender,receiver} = values(booking)
  const data = {origin_pin,dest_pin,weight_kg:+weight_kg,selling_price:+selling_price,client_id:+client_id}
  button.disabled = true
  msg.textContent = 'Booking…'
  try {
    const response = await fetch('/api/client/book',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})
    const result = await response.json()
    if (!response.ok) throw new Error(result.error || 'Booking failed')
    const record = {...data,sender,receiver,house_awb:result.house_awb}
    msg.replaceChildren()
    track(msg,record)
    msg.prepend("Booked · ")
    records.unshift(record)
    try { save('records',records) } catch { msg.append(' Save this AWB. Tab storage is full.') }
    booking.reset()
    applyDefaults()
    if (fields(settings).print.checked) printLabel(record)
  } catch (error) { msg.textContent = error.message }
  finally { button.disabled = false }
}
pickup.onsubmit = e => {
  e.preventDefault()
  drafts.unshift(values(pickup))
  save('drafts',drafts)
  pickup.reset()
  applyDefaults()
  renderDrafts()
}
function applyDefaults() {
  const prefs = read('settings',{})
  fields(pickup).location.value = fields(settings).location.value = prefs.location || ''
  fields(booking).origin_pin.value = fields(settings).origin_pin.value = prefs.origin_pin || ''
  fields(settings).print.checked = Boolean(prefs.print)
  summary()
}
settings.onsubmit = e => {
  e.preventDefault()
  save('settings',values(settings))
  applyDefaults()
  $('#settings [role=status]').textContent = 'Preferences saved'
}
$('#clear').onclick = () => {
  if (!confirm('Clear bookings, pickup drafts and preferences in this tab?')) return
  for (const name of ['settings','records','drafts']) sessionStorage.removeItem('eagle.' + name)
  location.reload()
}
fields(pickup).date.min = new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Kolkata'})
window.onhashchange = navigate
applyDefaults()
navigate()
