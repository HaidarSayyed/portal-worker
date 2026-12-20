const find = id => document.getElementById(id)
const form = find('quick')
const fields = form.elements
const money = new Intl.NumberFormat('en-IN', {style:'currency',currency:'INR',minimumFractionDigits:0})
const kg = n => Number(n.toFixed(3)) + ' kg'
const text = (id,value) => { find(id).textContent = value }
const dimensions = ['length_cm','width_cm','height_cm']
const rates = {'Standard Surface':68, 'Express Air':136}
const read = (key,fallback) => {
  try { return JSON.parse(sessionStorage.getItem('eagle.' + key)) ?? fallback }
  catch { return fallback }
}

// Code 39, nine alternating bars/spaces per symbol. A set bit denotes a wide element.
function barcode(awb) {
  const alphabet = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ-*'
  const patterns = [
    0x034,0x121,0x061,0x160,0x031,0x130,0x070,0x025,0x124,0x064,
    0x109,0x049,0x148,0x019,0x118,0x058,0x00d,0x10c,0x04c,0x01c,
    0x103,0x043,0x142,0x013,0x112,0x052,0x007,0x106,0x046,0x016,
    0x181,0x0c1,0x1c0,0x091,0x190,0x0d0,0x085,0x094
  ]
  const svg = find('barcode')
  svg.replaceChildren()
  let x = 12
  for (const char of '*' + awb + '*') {
    const mask = patterns[alphabet.indexOf(char)]
    for (let i = 0; i < 9; i++) {
      const width = mask & (256 >> i) ? 3 : 1
      if (i % 2 === 0) {
        const bar = document.createElementNS('http://www.w3.org/2000/svg','rect')
        bar.setAttribute('x',x)
        bar.setAttribute('width',width)
        bar.setAttribute('height',40)
        svg.append(bar)
      }
      x += width
    }
    x++
  }
  svg.setAttribute('viewBox','0 0 ' + (x + 11) + ' 40')
  svg.setAttribute('preserveAspectRatio','none')
  svg.removeAttribute('hidden')
}

function weights(r) {
  const volume = dimensions.reduce((v,k) => v * Math.max(0,Number(r[k] || 0)),1) / 5000
  const units = Math.ceil(Math.max(volume,r.weight_kg) * 2 - 1e-9)
  return {volume,units}
}

const bookingDate = new Intl.DateTimeFormat('en-IN',{
  day:'2-digit',month:'short',year:'numeric',timeZone:'Asia/Kolkata'
})
function preview(r) {
  text('mode',r.service === 'Express Air' ? 'AIR' : 'SURFACE')
  text('method',r.payment === 'Monthly Credit' ? 'CREDIT' : r.payment.toUpperCase())
  text('pin',r.dest_pin || '------')
  text('route',(r.origin_pin || 'Origin') + ' → ' + (r.dest_pin || 'Dest.'))
  text('date',r.quick && !r.bookedAt ? 'Date unavailable' : bookingDate.format(new Date(r.bookedAt || Date.now())))
  text('mass',kg(weights(r).units / 2))
  text('size',dimensions.every(k=>r[k]) ? dimensions.map(k=>r[k]).join(' × ') + ' cm' : 'Dimensions —')
  find('billNumber').hidden = !r.bill
  text('billNumber',r.bill ? 'E-Way Bill # ' + r.bill : '')
  text('recipient',r.receiver || 'Receiver name')
  text('phone',r.receiver_phone)
  text('destination',[r.address,r.dest_pin].filter(Boolean).join(' · ') || 'Delivery address')
  text('sender',r.sender || 'Sender name')
  text('contact',r.sender_phone)
  text('origin',r.origin_pin)
  text('price',money.format(r.selling_price))
  text('estimate',money.format(r.selling_price))
}

function update() {
  const hasDimensions = dimensions.some(k => fields[k].value !== '')
  for (const name of dimensions) fields[name].required = hasDimensions
  const needsBill = Number(fields.declared.value) > 50000
  find('eway').hidden = fields.bill.disabled = !needsBill
  fields.bill.required = needsBill
  for (const name of ['sender_phone','receiver_phone']) {
    const number = fields[name].value.replace(/ /g,'')
    fields[name].setCustomValidity(!number || /^(?:\+?91)?\d{10}$/.test(number) ? '' : 'Enter a 10-digit phone number, optionally with +91.')
  }
  fields.address.setCustomValidity(fields.address.value.trim() ? '' : 'Enter the delivery address.')
  const r = Object.fromEntries(new FormData(form))
  r.weight_kg = Math.max(0,Number(r.weight_kg))
  const {volume,units} = weights(r)
  text('volume',kg(volume))
  text('billable',kg(units / 2))
  text('surface',money.format(units * rates['Standard Surface']))
  text('air',money.format(units * rates['Express Air']))
  r.selling_price = units * rates[r.service]
  for (const name of ['sender','receiver','address']) r[name] = r[name].trim().replace(/\s+/g,' ')
  preview(r)
  return r
}

function booked(record) {
  preview(record)
  text('house',record.house_awb)
  barcode(record.house_awb)
  find('track').href = '/client/track.html?awb=' + encodeURIComponent(record.house_awb) + (record.sample?'&sample=1':'')
  document.body.classList.add('booked')
  document.querySelector('h1').textContent = 'Shipment booked'
  if(record.sample) document.querySelector('h1').textContent = 'Sample shipping label'
  form.hidden = true
  find('actions').hidden = false
  find('print').focus()
  window.scrollTo(0,0)
}
find('print').onclick = () => window.print()
find('swap').onclick = () => {
  const pickup = fields.origin_pin.value
  fields.origin_pin.value = fields.dest_pin.value
  fields.dest_pin.value = pickup
  update()
}
find('preset').onchange = event => {
  const values = event.target.value.split(',')
  dimensions.forEach((name,i)=>{fields[name].value=values[i]||''})
  update()
}
form.oninput = event => {
  if (dimensions.includes(event?.target?.name)) find('preset').value=''
  update()
}
form.onsubmit = async event => {
  event.preventDefault()
  const submit = find('submit')
  if (submit.disabled) return
  const r = update()
  if (!form.reportValidity()) return
  submit.disabled = true
  form.inert = true
  text('notice','Booking shipment…')
  const {origin_pin,dest_pin,weight_kg,selling_price} = r
  let result
  try {
    const response = await fetch('/api/client/book',{
      method:'POST', headers:{'Content-Type':'application/json'},
      body:JSON.stringify({client_id:1,origin_pin,dest_pin,weight_kg,selling_price})
    })
    result = await response.json()
    if (!response.ok || !result.house_awb) throw new Error(result.error || 'Booking could not be confirmed.')
  } catch (error) {
    form.inert = false
    submit.disabled = false
    text('notice', error.message)
    return
  }
  const record = {...r,...result,quick:true,bookedAt:new Date().toISOString()}
  booked(record)
  try {
    sessionStorage.setItem('eagle.records',JSON.stringify([record,...read('records',[])]))
    history.replaceState(null,'','?label=' + encodeURIComponent(record.house_awb))
  } catch {
    find('actions').append('Tab storage unavailable. Print your label now.')
  }
  if (read('settings',{}).print) window.print()
}
const requested = new URLSearchParams(location.search).get('label')
const saved = read('records',[]).find(r => r.quick && r.house_awb === requested)
if (requested && new URLSearchParams(location.search).has('sample')) {
  import('./assets/sample.js').then(({samples})=>{
    const row = samples().find(x=>x.house_awb===requested)
    if (row) booked({...row,bookedAt:row.created_at})
    else update()
  })
} else if (saved) booked(saved)
else {
  fields.origin_pin.value = read('settings',{}).origin_pin || ''
  const params = new URLSearchParams(location.search)
  const modes = new Map([['credit','Monthly Credit'],['prepaid','Prepaid'],['cod','COD']])
  const payment = modes.get(params.get('mode')) ?? params.get('payment')
  if (['Monthly Credit','Prepaid','COD'].includes(payment)) fields.payment.value = payment
  for (const key of [...dimensions,'weight_kg']) {
    const value = Number(params.get(key))
    if (Number.isFinite(value) && value > 0) fields[key].value = value
  }
  update()
}
