const $ = selector => document.querySelector(selector)
const input = $('#awb')
const message = $('[role=status]')
const form = $('form')
const dates = new Intl.DateTimeFormat('en-IN', {dateStyle:'medium', timeStyle:'short'})
let active

form.onsubmit = async event => {
  event.preventDefault()
  const id = input.value.trim().toUpperCase()
  if (!id) return input.focus()
  active?.abort()
  active = new AbortController()
  $('#result').hidden = $('#intro').hidden = true
  message.textContent = 'Looking up shipment…'
  const path = '/api/public/track/' + encodeURIComponent(id)
  try {
    const signal = active.signal
    const sample = new URLSearchParams(location.search).has('sample')
    const examples = sample ? await import('./assets/sample.js') : null
    const row = new URLSearchParams(location.search).get('awb')===id && examples?.samples().find(r=>r.house_awb===id)
    let response
    if (row) {
      const status = row.branded_status
      const journey = ['Booked']
      if (status !== 'Booked') journey.push('Picked up','In Transit')
      if (['Out for Delivery','Delivered','Undelivered'].includes(status)) journey.push('Out for Delivery')
      if (status !== journey.at(-1)) journey.push(status)
      const start = Date.parse(row.created_at)
      const sampleEvents = journey.map((branded_event,index)=>({
        branded_event, city:index<2?'Mumbai':index===2?'':row.city,
        event_time:new Date(start+(row.updated-start)*index/Math.max(1,journey.length-1)).toISOString()
      }))
      response = Response.json({shipment:row,events:sampleEvents.reverse()})
    } else {
      response = await fetch(path,{signal})
    }
    if (!response.ok) throw new Error(response.status === 404 ? 'Shipment not found. Check your Eagle Tracking No.' : '')
    const {shipment:s, events} = await response.json()
    while (response.headers.get('X-Has-More') === '1') {
      response = await fetch(path + '?offset=' + events.length, {signal})
      if (!response.ok) throw new Error()
      events.push(...(await response.json()).events)
    }
    if (signal.aborted) return
    $('#number').textContent = s.house_awb
    $('#milestone').textContent = s.branded_status
    $('#route').textContent = s.origin_pin + ' → ' + s.dest_pin
    $('#weight').textContent = s.weight_kg + ' kg'
    const list = $('ol')
    document.getElementById("steps").textContent = events.length + " milestones"
    list.replaceChildren()
    for (const {branded_event,city,event_time} of events.reverse()) {
      const item = document.createElement('li')
      const title = document.createElement('strong')
      const info = document.createElement('small')
      title.textContent = branded_event
      const date = new Date(event_time?.replace(' ', 'T').replace(/(T\d\d:\d\d:\d\d)$/, '$1Z'))
      info.textContent = [city, isNaN(date) ? '' : dates.format(date)].filter(Boolean).join(' · ')
      item.append(title,info)
      list.append(item)
    }
    if (!events.length) list.textContent = 'No updates yet'
    if (s.branded_status !== 'Delivered') {
      const next=document.createElement('li')
      next.className='pending'
      next.textContent='Delivery pending'
      list.append(next)
    }
    const proof = document.createElement(s.approved_pod_key ? 'a' : 'span')
    if (s.approved_pod_key) {
      proof.href = row ? examples.sampleProof(row) : '/api/public/pod/' + encodeURIComponent(s.house_awb)
      proof.download = 'EAGLE-POD-' + s.house_awb + (row?'.svg':'.jpg')
      proof.className = 'button primary gold'
      proof.textContent = 'Download Branded POD'
    } else {
      proof.className = 'pill'
      proof.textContent = 'POD pending'
    }
    $('#proof').replaceChildren(proof)
    if (s.approved_pod_key) {
      const image = new Image()
      image.alt = 'Proof of delivery for ' + s.house_awb
      image.src = proof.href
      image.onerror = () => { image.alt = 'Preview unavailable' }
      $('#proof').prepend(image)
    }
    message.textContent = row ? 'Sample shipment' : ''
    $('#result').hidden = false
    history.replaceState(null,'','?awb=' + encodeURIComponent(id)+(row?'&sample=1':''))
  } catch (error) {
    if (error.name !== 'AbortError') message.textContent = error.message.startsWith('Shipment not') ? error.message : 'Tracking unavailable. Try again.'
  }
}

const Speech = window.SpeechRecognition || window.webkitSpeechRecognition
let recognition
$('#mic').onclick = () => {
  if (!Speech) {
    message.textContent = 'Voice input is unavailable in this browser. Type your shipment ID.'
    return input.focus()
  }
  if (recognition) return recognition.stop()
  try {
    recognition = new Speech()
    recognition.lang = 'en-IN'
    recognition.onresult = e => {
      const spoken = e.results[0][0].transcript.toUpperCase().replace(/DASH|HYPHEN|[^A-Z0-9]/g,'')
      input.value = spoken.replace(/^EAG(?=.{6}$)/,'EAG-')
      message.textContent = ''
      if (input.value) form.requestSubmit()
    }
    recognition.onerror = () => { message.textContent = 'Could not hear the ID. Check microphone access or type it.' }
    recognition.onend = () => {
      recognition = null
      $('#mic').setAttribute('aria-pressed','false')
      if (message.textContent === 'Listening…') message.textContent = ''
    }
    recognition.start()
    $('#mic').setAttribute('aria-pressed','true')
    message.textContent = 'Listening…'
  } catch {
    recognition = null
    message.textContent = 'Voice input unavailable. Type your shipment ID.'
  }
}
$('#example').hidden = false
$('#example').onclick = () => { location.href='/client/track.html?awb=EAG-849201&sample=1' }
$('#another').onclick = () => {
  history.replaceState(null,'',location.pathname)
  $('#result').hidden=true
  $('#intro').hidden=false
  message.textContent=''
  input.value=''
  input.focus()
}
input.value = new URLSearchParams(location.search).get('awb') || ''
if (input.value) form.requestSubmit()
