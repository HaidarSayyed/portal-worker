// The source image never leaves this dialog. Only the review canvas is encoded.
const openPod = (() => {
  const dialog = $('#pod')
  const crop = $('#crop')
  const preview = $('#preview')
  const publish = $('#publish')
  const message = $('#pod [role=status]')
  const inputs = dialog.querySelectorAll('input')
  const view = crop.getContext('2d')
  const page = preview.getContext('2d')
  const source = document.createElement('canvas')
  const cut = document.createElement('canvas')
  let row, timestamp, drag, rect, revision = 0, busy = false

  function reset() {
    revision++
    drag = rect = null
    publish.disabled = true
    $('.canvases').hidden = true
    message.textContent = ''
    for (const canvas of [source, cut, crop]) canvas.width = canvas.height = 1
    page.clearRect(0, 0, preview.width, preview.height)
    for (const input of inputs) input.value = ''
  }

  for (const input of inputs) input.onchange = async () => {
    const file = input.files[0]
    if (!file || busy) return
    reset()
    const token = revision
    message.textContent = 'Opening image…'
    try {
      const bitmap = await createImageBitmap(file)
      try {
        if (token !== revision) return
        const scale = Math.min(1, 2400 / Math.max(bitmap.width, bitmap.height))
        crop.width = source.width = Math.max(1, Math.round(bitmap.width * scale))
        crop.height = source.height = Math.max(1, Math.round(bitmap.height * scale))
        source.getContext('2d').drawImage(bitmap, 0, 0, crop.width, crop.height)
      } finally { bitmap.close() }
      $('.canvases').hidden = false
      message.textContent = ''
      draw()
    } catch {
      if (token === revision) message.textContent = 'Cannot read this image. Try a JPEG or PNG.'
    }
  }

  function draw() {
    view.clearRect(0, 0, crop.width, crop.height)
    view.drawImage(source, 0, 0)
    page.fillStyle = 'white'
    page.fillRect(0, 0, preview.width, preview.height)
    page.fillStyle = '#111'
    page.font = 'bold 54px Arial'
    page.fillText('EAGLE', 60, 77)
    page.font = 'bold 24px Arial'
    page.fillText('SPEED EXPRESS COURIER & CARGO', 60, 115)
    page.font = 'bold 46px Arial'
    page.fillText('Proof of Delivery', 765, 90, 375)
    page.font = '36px Arial'
    page.fillText('House AWB   ' + row.house_awb, 60, 180, 1080)
    page.fillText('Route   ' + row.origin_pin + ' → ' + row.dest_pin, 60, 240, 1080)
    page.fillText('Timestamp   ' + timestamp, 60, 300)
    page.fillRect(60, 350, 1080, 2)
    if (!rect) return
    const {x,y,w,h} = rect
    view.fillStyle = '#0009'
    view.beginPath()
    view.rect(0, 0, crop.width, crop.height)
    view.rect(x, y, w, h)
    view.fill('evenodd')
    view.strokeStyle = 'white'
    view.lineWidth = 2 * crop.width / crop.getBoundingClientRect().width
    view.strokeRect(x, y, w, h)
    // Isolate the exact integer pixel region before scaling, excluding adjacent pixels.
    cut.width = w
    cut.height = h
    cut.getContext('2d').drawImage(source, -x, -y)
    const scale = Math.min(1080 / w, 540 / h)
    page.drawImage(cut, (1200 - w * scale) / 2, 675 - h * scale / 2, w * scale, h * scale)
  }

  function point(e) {
    const bounds = crop.getBoundingClientRect()
    const clamp = n => Math.min(1, Math.max(0, n))
    return {
      x: Math.round(clamp((e.clientX - bounds.left) / bounds.width) * crop.width),
      y: Math.round(clamp((e.clientY - bounds.top) / bounds.height) * crop.height)
    }
  }
  crop.onpointerdown = e => {
    if (busy || drag || e.button !== 0) return
    crop.setPointerCapture(e.pointerId)
    drag = {id:e.pointerId, ...point(e)}
    rect = null
    publish.disabled = true
    draw()
  }
  crop.onpointermove = e => {
    if (drag?.id !== e.pointerId) return
    const p = point(e)
    const w = Math.abs(p.x - drag.x)
    const h = Math.abs(p.y - drag.y)
    rect = w && h ? {x:Math.min(drag.x,p.x), y:Math.min(drag.y,p.y), w,h} : null
    draw()
  }
  crop.onpointerup = e => {
    if (drag?.id !== e.pointerId) return
    crop.onpointermove(e)
    drag = null
    publish.disabled = !rect
  }
  crop.onpointercancel = crop.onlostpointercapture = e => {
    if (drag?.id !== e.pointerId) return
    drag = rect = null
    draw()
  }

  $('#dismiss').onclick = () => dialog.close()
  dialog.oncancel = e => { if (busy) e.preventDefault() }
  dialog.onclose = reset
  publish.onclick = async () => {
    if (!rect || busy || drag) return
    busy = publish.disabled = $('#dismiss').disabled = true
    for (const input of inputs) input.disabled = true
    message.textContent = 'Publishing…'
    try {
      let blob
      for (const quality of [0.8, 0.7, 0.6, 0.5]) {
        blob = await new Promise(resolve => preview.toBlob(resolve, 'image/jpeg', quality))
        if (blob && blob.size <= 2 * 1024 * 1024) break
      }
      if (!blob || blob.type !== 'image/jpeg' || blob.size > 2 * 1024 * 1024) {
        throw new Error('Cannot export a JPEG within 2 MB. Try another crop.')
      }
      const response = await fetch('/api/ops/pod/' + row.id, {
        method:'POST', headers:{'X-Ops-Key':key, 'Content-Type':'image/jpeg'}, body:blob
      })
      if (response.status === 401) return lock()
      const result = await response.json()
      if (!result.ok) throw new Error(result.error || 'Upload failed')
      dialog.close()
      notice.textContent = row.house_awb + ' · POD published · Delivered'
      await refresh()
    } catch (error) {
      if (dialog.open) message.textContent = error.message
      else notice.textContent = 'POD published. Refresh the shipment list.'
    } finally {
      busy = $('#dismiss').disabled = false
      for (const input of inputs) input.disabled = false
      publish.disabled = !rect
    }
  }
  return shipment => {
    reset()
    row = shipment
    timestamp = new Date().toUTCString()
    $('#podId').textContent = row.house_awb
    dialog.showModal()
  }
})()
