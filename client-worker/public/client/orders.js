const $ = selector => document.querySelector(selector)
const money = new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'})
const dateFormat = new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeZone:'Asia/Kolkata'})
const monthFormat = new Intl.DateTimeFormat('en-IN',{month:'long',year:'numeric',timeZone:'Asia/Kolkata'})
const rupees = paise => money.format(paise / 100)
const sum = rows => rows.reduce((total,row) => total + row.paise,0)
const statement = $('#statement')
const search = $('input[type=search]')
const headings = [...document.querySelectorAll('th')].map(th => th.textContent)
let records = []
let filter = 'All'

function add(parent,tag,value,style) {
  const node = document.createElement(tag)
  node.textContent = value
  if (style) node.className = style
  parent.append(node)
  return node
}

function order(row) {
  const time = Date.parse(row.created_at?.replace(' ','T').replace(/(T[0-9:.]+)$/, '$1Z'))
  return {...row,
    date:Number.isFinite(time) ? dateFormat.format(time) : '—',
    month:Number.isFinite(time) ? monthFormat.format(time) : null,
    paise:Math.round(row.selling_price * 100),
    state:row.branded_status?.trim().toLowerCase() === 'delivered' ? 'Delivered' : 'Active'
  }
}

function render() {
  const query = search.value.trim().toUpperCase()
  const fragment = document.createDocumentFragment()
  for (const r of records) {
    if (filter !== 'All' && filter !== r.state) continue
    if (![r.house_awb,r.origin_pin,r.dest_pin].some(v => v.toUpperCase().includes(query))) continue
    const tr = add(fragment,'tr','')
    const cells = headings.map(label => {
      const cell = tr.insertCell()
      cell.dataset.label = label
      return cell
    })
    cells[0].textContent = r.house_awb
    cells[1].textContent = r.origin_pin + ' → ' + r.dest_pin
    cells[2].textContent = r.weight_kg + ' kg'
    add(cells[3],'span',r.branded_status || r.state,'pill')
    cells[4].textContent = rupees(r.paise)
    cells[5].textContent = r.date
    const awb = encodeURIComponent(r.house_awb)
    const actions = add(cells[6],'span','')
    add(actions,'a','Track','button primary').href = '/client/track.html?awb=' + awb + (r.sample?'&sample=1':'')
    if (r.approved_pod_key) {
      const link = add(actions,'a','POD','button')
      link.href = r.preview || '/api/public/pod/' + awb
      link.download = 'EAGLE-POD-' + r.house_awb + (r.sample?'.svg':'.jpg')
    }
  }
  $('#count').textContent = fragment.childElementCount
  $('#empty').hidden = !!fragment.childElementCount
  $('tbody').replaceChildren(fragment)
}

function populate(rows) {
  records = rows.map(order)
  const delivered = records.filter(r => r.state === 'Delivered').length
  $('#total').textContent = records.length
  $('#active').textContent = records.length - delivered
  $('#delivered').textContent = delivered
  $('#billing').textContent = rupees(sum(records))
  const months = [...new Set(records.map(r => r.month).filter(Boolean))]
  $('#month').replaceChildren(...months.map(month => new Option(month,month)))
  $('#invoice').disabled = !months.length
  render()
}

function invoice() {
  const month = $('#month').value
  const rows = records.filter(r => r.month === month)
  if (!rows.length) return
  $('#period').textContent = month + ' · ' + rows.length + ' shipments'
  $('#name').textContent = rows[0].client_name
  $('#gstin').textContent = 'GSTIN · ' + (rows[0].client_gstin || 'Not provided')
  const lines = document.createDocumentFragment()
  function line(...values) {
    const div = add(lines,'div','','invoice-row')
    for (const value of values) add(div,'span',value)
  }
  line('Eagle Tracking No.','Booking date','Amount')
  for (const r of rows) line(r.house_awb,r.date,rupees(r.paise))
  $('#lines').replaceChildren(lines)
  const subtotal = sum(rows)
  const tax = Math.round(subtotal * 9 / 100)
  $('#subtotal').textContent = rupees(subtotal)
  $('#cgst').textContent = $('#sgst').textContent = rupees(tax)
  $('#grand').textContent = rupees(subtotal + 2 * tax)
}

$('#invoice').onclick = () => { invoice(); statement.showModal() }
$('#month').onchange = invoice
$('#close').onclick = () => statement.close()
$('#print').onclick = () => window.print()
window.addEventListener('beforeprint',()=>{
  if (statement.open) $('#paper').replaceChildren($('#sheet').cloneNode(true))
})
window.addEventListener('afterprint',()=>$('#paper').replaceChildren())
search.oninput = render
for (const button of document.querySelectorAll('#filters button')) {
  button.onclick = () => {
    filter = button.textContent
    for (const other of document.querySelectorAll('#filters button')) other.setAttribute('aria-pressed',String(other === button))
    render()
  }
}

const unlock = $('#unlock')
const keyInput = $('#key')
const storageKey = 'clientKey'
let controller

function lock() {
  controller?.abort()
  sessionStorage.removeItem(storageKey)
  sessionStorage.removeItem('company')
  $('#refresh').hidden = false
  $('#title').textContent = 'GST Tax Invoice'
  window.dispatchEvent(new Event('billingchange'))
  keyInput.value = search.value = ''
  statement.close()
  $('#paper').replaceChildren()
  $('#lines').replaceChildren()
  for (const id of ['name','gstin','period','subtotal','cgst','sgst','grand']) $('#'+id).textContent = ''
  $('#dashboard').hidden = $('#lock').hidden = true
  $('#message').textContent = ''
  $('#unlock p').textContent = ''
  populate([])
  if (!unlock.open) unlock.showModal()
}

async function load(key) {
  controller?.abort()
  controller = new AbortController()
  const {signal} = controller
  $('#message').textContent = 'Loading shipments…'
  $('#unlock p').textContent = ''
  $('#invoice').disabled = true
  try {
    const params = new URLSearchParams({client_id:'1'})
    const rows = []
    while (true) {
      const response = await fetch('/api/client/shipments?' + params,{
        headers:{'X-Client-Key':key},cache:'no-store',signal
      })
      if (response.status === 401) {
        lock()
        $('#unlock p').textContent = 'Check your client access key.'
        return
      }
      if (!response.ok) throw new Error()
      const page = await response.json()
      rows.push(...page)
      if (response.headers.get('X-Has-More') !== '1') break
      const last = page.at(-1)
      params.set('before',last.created_at)
      params.set('awb',last.house_awb)
    }
    if (signal.aborted) return
    sessionStorage.setItem(storageKey,key)
    sessionStorage.company=rows[0]?.client_name || 'Client account'
    window.dispatchEvent(new Event('billingchange'))
    keyInput.value = ''
    unlock.close()
    populate(rows)
    $('#dashboard').hidden = $('#lock').hidden = false
    $('#message').textContent = rows.length ? '' : 'No shipments booked yet.'
  } catch {
    if (signal.aborted) return
    const message = $(unlock.open ? '#unlock p' : '#message')
    message.textContent = 'Could not load shipments.'
    if (!unlock.open) {
      $('#lock').hidden = false
      add(message,'button','Retry').onclick = () => load(key)
    }
  }
}

$('#sample').onclick = async () => {
  const {samples,sampleProof} = await import('./assets/sample.js')
  unlock.close()
  populate(samples().map(r=>({...r,preview:sampleProof(r)})))
  $('#dashboard').hidden = $('#lock').hidden = false
  $('#refresh').hidden = true
  $('#message').textContent = 'Sample orders · Client 1'
  $('#title').textContent = 'Sample GST Invoice'
}
$('#unlock form').onsubmit = e => { e.preventDefault(); load(keyInput.value.trim()) }
unlock.oncancel = e => e.preventDefault()
$('#lock').onclick = lock
$('#refresh').onclick = () => load(sessionStorage.getItem(storageKey))
function start() {
  const key = sessionStorage.getItem(storageKey)
  if (key) load(key)
  else lock()
}
window.addEventListener('pagehide',()=>{
  controller?.abort()
  statement.close()
  $('#dashboard').hidden = true
  $('#invoice').disabled = true
})
window.addEventListener('pageshow',e=>{ if (e.persisted) start() })
start()
