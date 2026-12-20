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
    const responseData = row ? {shipment:row,events:[
      ...(row.branded_status==='Booked'?[]:[{branded_event:row.branded_status,city:row.city,event_time:new Date(row.updated).toISOString()}]),
      {branded_event:'Booked',city:'Mumbai',event_time:row.created_at}
    ]} : null
    let response = row ? Response.json(responseData) : await fetch(path, {signal})
    if (!response.ok) throw new Error(response.status === 404 ? 'Shipment not found. Check the House AWB.' : '')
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
    for (const {branded_event,city,event_time} of events) {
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
    const proof = document.createElement(s.approved_pod_key ? 'a' : 'span')
    if (s.approved_pod_key) {
      proof.href = row ? examples.sampleProof(row) : '/api/public/pod/' + encodeURIComponent(s.house_awb)
      proof.download = 'EAGLE-POD-' + s.house_awb + (row?'.svg':'.jpg')
      proof.className = 'button primary'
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
$('#example').hidden = !['localhost','127.0.0.1'].includes(location.hostname)
$('#example').onclick = () => { input.value = 'DEMO001'; form.requestSubmit() }
input.value = new URLSearchParams(location.search).get('awb') || ''
if (input.value) form.requestSubmit()
