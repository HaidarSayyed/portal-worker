// Page through the protected API so each Worker invocation has bounded serialization work.
async function fetchShipments(key, lock, signal) {
  const rows = []
  let before = null
  do {
    const path = '/api/ops/shipments' + (before ? '?before=' + encodeURIComponent(before) : '')
    const response = await fetch(path,{headers:{'X-Ops-Key':key},cache:'no-store',signal})
    if (response.status === 401) {
      lock()
      throw new Error('Check your Ops API key.')
    }
    if (!response.ok) throw new Error('Could not load shipments.')
    rows.push(...await response.json())
    before = response.headers.get('X-Next-Before')
  } while (before)
  return rows
}
