// Use integer paise throughout, including at the 18% boundary.
const dayMs = 86400000
export const istDay = ms => Math.floor((ms + 19800000) / dayMs)
export const dateOf = day => new Date(day * dayMs).toISOString().slice(0,10)

export function entry(s) {
  const time = Date.parse(s.created_at?.replace(' ','T').replace(/(T[0-9:.]+)$/, '$1Z'))
  const day = Number.isFinite(time) ? istDay(time) : null
  const sale = Math.round(s.selling_price * 100)
  const mapped = Boolean(s.vendor_awb && s.vendor_name && s.buying_cost != null)
  const cost = mapped ? Math.round(s.buying_cost * 100) : null
  const profit = mapped ? sale - cost : null
  const percent = mapped && sale ? profit * 100 / sale : null
  const status = !mapped ? 'Unmapped' : !sale || profit * 100 < sale * 18 ? 'Margin Alert' : 'Healthy'
  return {awb:s.house_awb, client:s.client_name, vendor:s.vendor_name, reference:s.vendor_awb,
    weight:s.weight_kg, day, sale, cost, profit, percent, status}
}

export function report(rows, days, alertsOnly, today = istDay(Date.now())) {
  const buckets = new Map()
  const bucket = day => {
    if (!buckets.has(day)) buckets.set(day,{day,count:0,cost:0,profit:0})
    return buckets.get(day)
  }
  for (let i = days - 1; i >= 0; i--) bucket(today-i)
  const items = []
  let gross = 0, cost = 0, profit = 0, mapped = 0, alerts = 0
  for (const r of rows) {
    if (days && (r.day == null || r.day <= today-days || r.day > today)) continue
    if (alertsOnly && r.status === 'Healthy') continue
    items.push(r)
    gross += r.sale
    if (r.status !== 'Healthy') alerts++
    const b = bucket(r.day)
    b.count++
    if (r.cost == null) continue
    mapped++
    cost += r.cost
    profit += r.profit
    b.cost += r.cost
    b.profit += r.profit
  }
  return {items,gross,cost,profit,mapped,alerts,percent:cost+profit ? profit*100/(cost+profit) : null,
    buckets:[...buckets.values()].sort((a,b)=>a.day-b.day)}
}

function csvCell(value) {
  if (value == null) return ''
  if (typeof value === 'number') return String(value)
  // Keep spreadsheet software from interpreting names and references as formulas.
  const safe = /^[\s]*[=+@-]/.test(value) ? "'" + value : value
  return '"' + safe.replaceAll('"','""') + '"'
}

export function csv(items) {
  const lines = ['Booking Date (IST),House AWB,Client,Vendor,Vendor AWB,Weight (kg),Selling Price (INR),Buying Cost (INR),Net Profit (INR),Margin (%),Status']
  for (const r of items) {
    lines.push([r.day == null ? '' : dateOf(r.day),r.awb,r.client,r.vendor,r.reference,r.weight,r.sale/100,
      r.cost == null ? null : r.cost/100,r.profit == null ? null : r.profit/100,
      r.percent == null ? null : Number(r.percent.toFixed(2)),r.status].map(csvCell).join(','))
  }
  return '\uFEFF' + lines.join('\r\n')
}
