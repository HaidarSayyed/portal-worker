const $ = selector => document.querySelector(selector)
const access = $('#access')
const edit = $('#edit')
const notice = $('main [role=status]')
const search = $('input[type=search]')
const currency = new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'})
const local = ['localhost','127.0.0.1'].includes(location.hostname)
if (local) $('#key').placeholder = 'Local dev · dev-ops-key'
let key = sessionStorage.getItem('opsKey')
let rows = []
let selected
let mapping

function lock() {
  $('#pod').close()
  key = null
  sessionStorage.removeItem('opsKey')
  rows = []
  $('tbody').replaceChildren()
  $('#names').replaceChildren()
  $('#count').textContent = notice.textContent = search.value = ''
  edit.close()
  $('#edit form').reset()
  $('#key').value = ''
  if (!access.open) access.showModal()
}
access.oncancel = e => e.preventDefault()
$('#lock').onclick = lock

async function api(path, data) {
  const headers = {}
  if (path.startsWith('ops/')) headers['X-Ops-Key'] = key
  if (data) headers['Content-Type'] = 'application/json'
  const response = await fetch('/api/' + path, {
    method:data ? 'POST' : 'GET', headers, body:JSON.stringify(data), cache:'no-store'
  })
  if (response.status === 401) {
    lock()
    throw new Error('Check your Ops API key.')
  }
  const result = await response.json()
  if (!response.ok) throw new Error(result.error || 'Request failed')
  return result
}

function openEditor(row, map) {
  selected = row
  mapping = map
  $('#action').textContent = map ? 'Map Vendor' : 'Update Status'
  $('#shipment').textContent = row.house_awb
  $('#edit [role=status]').textContent = ''
  $('#mapping').hidden = !map
  $('#update').hidden = map
  for (const input of edit.querySelectorAll('input')) {
    input.disabled = input.closest('section').hidden
    input.value = map ? row[input.name] ?? '' : ''
  }
  edit.showModal()
}

function render() {
  const query = search.value.trim().toLowerCase()
  const body = $('tbody')
  body.replaceChildren()
  const labels = Array.from(document.querySelectorAll('th'), th => th.textContent)
  for (const s of rows) {
    if (![s.house_awb,s.client_name,s.vendor_awb].some(v => v?.toLowerCase().includes(query))) continue
    const tr = body.insertRow()
    function cell(value, detail) {
      const td = tr.insertCell()
      td.dataset.label = labels[td.cellIndex]
      td.textContent = value ?? '—'
      if (detail) {
        const line = document.createElement('small')
        line.textContent = detail
        td.append(line)
      }
      return td
    }
    const link = document.createElement('a')
    link.href = '/client/track?awb=' + encodeURIComponent(s.house_awb)
    link.target = '_blank'
    link.rel = 'noopener'
    link.textContent = s.house_awb
    cell('').append(link)
    cell(s.client_name)
    cell(s.origin_pin + ' → ' + s.dest_pin)
    cell(s.weight_kg + ' kg')
    cell(currency.format(s.selling_price))
    cell(s.vendor_name || 'Unmapped',s.vendor_awb)
    cell(s.buying_cost == null ? null : currency.format(s.buying_cost))
    const margin = document.createElement('span')
    margin.className = s.margin_alert ? 'pill alert' : 'pill'
    margin.textContent = s.margin_pct == null ? '—' : s.margin_pct.toFixed(2) + '%'
    if (s.margin_alert) margin.title = 'Below 18% margin'
    cell('').append(margin)
    const actions = cell('')
    for (const map of [true,false]) {
      const button = document.createElement('button')
      button.textContent = map ? 'Map Vendor' : 'Update Status'
      button.onclick = () => openEditor(s,map)
      actions.append(button,' ')
    }
    const podButton = document.createElement('button')
    podButton.textContent = 'Upload & Redact POD'
    podButton.onclick = () => openPod(s)
    actions.append(podButton)
  }
  $('#count').textContent = body.rows.length + ' shipments · ' + rows.filter(s => s.margin_alert).length + ' below 18% overall'
}
search.oninput = render

async function refresh() {
  const current = key
  const shipments = await api('ops/shipments')
  if (!current || current !== key) return
  rows = shipments
  sessionStorage.setItem('opsKey',key)
  $('#key').value = ''
  access.close()
  $('#names').replaceChildren(...Array.from(new Set(rows.map(s => s.vendor_name).filter(Boolean)), n => new Option(n,n)))
  render()
}

async function run(button, task) {
  button.disabled = true
  notice.textContent = ''
  try { await task() }
  catch (error) {
    const target = access.open ? access : edit.open ? edit : $('main')
    target.querySelector('[role=status]').textContent = error.message
  } finally { button.disabled = false }
}
$('#access form').onsubmit = e => {
  e.preventDefault()
  key = $('#key').value.trim()
  run(e.submitter, refresh)
}
$('#refresh').onclick = e => run(e.currentTarget,refresh)
$('#cancel').onclick = () => edit.close()
$('#edit form').onsubmit = e => {
  e.preventDefault()
  const fields = Object.fromEntries(new FormData(e.target))
  const shipment = selected
  const map = mapping
  if (map) fields.buying_cost = Number(fields.buying_cost)
  run(e.submitter,async () => {
    const result = await api(map ? 'ops/map-vendor' : 'ops/status', {shipment_id:shipment.id,...fields})
    edit.close()
    notice.textContent = shipment.house_awb + ' · ' + (map ? 'Vendor mapped' : result.branded_event)
    await refresh()
  })
}
$('#book').onclick = e => run(e.currentTarget,async () => {
  const result = await api('client/book',{
    client_id:1, origin_pin:'400001', dest_pin:'110001', weight_kg:2.5, selling_price:500
  })
  search.value = ''
  notice.textContent = 'Booked ' + result.house_awb
  await refresh()
})
if (key) run($('#refresh'), refresh)
else lock()
