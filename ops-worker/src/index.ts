import { Hono, type Context, type MiddlewareHandler } from 'hono'
import { bodyLimit } from 'hono/body-limit'

type Bindings = {
  DB: D1Database
  OPS_API_KEY?: string
  POD_BUCKET: R2Bucket
}

const app = new Hono<{ Bindings: Bindings }>()

export function sanitizeVendorStatus(raw: string): string {
  const status = raw.toLowerCase().replace(/[_-]/g, ' ')
  // Exceptions take precedence because "undelivered" contains "delivered".
  if (/ndr|undelivered|hold|rto|refused/.test(status)) return 'Delivery Attempted — Action Required'
  if (/inscan|pickup|received|booked/.test(status)) return 'Dispatched from Origin Facility'
  if (/manifest|bag|linehaul|transit|departed/.test(status)) return 'In-Transit to Destination Hub'
  if (/dest|arrived|sorting|hub/.test(status)) return 'Arrived at Destination Sorting Center'
  if (/out for delivery|ofd|agent/.test(status)) return 'Out for Delivery'
  if (/delivered|pod/.test(status)) return 'Delivered'
  return 'In-Transit'
}

async function fields(c: Context): Promise<Record<string, unknown>> {
  const body = await c.req.json().catch(() => null)
  return body && typeof body === 'object' && !Array.isArray(body) ? body : {}
}

function validId(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0
}

function text(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

function amount(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
}

const requireOps: MiddlewareHandler<{ Bindings: Bindings }> = async (c, next) => {
  c.header('Cache-Control', 'no-store')
  const key = c.env.OPS_API_KEY
  if (!key || c.req.header('X-Ops-Key') !== key) return c.json({ error: 'Unauthorized' }, 401)
  await next()
}
app.use('/api/ops/*', requireOps)

// Register after Ops authentication and before the smaller JSON body limit.
const podLimit = 2 * 1024 * 1024
app.post('/api/ops/pod/:shipment_id', bodyLimit({ maxSize: podLimit,
  onError: c => c.json({ error: 'POD exceeds 2 MB' }, 413),
}), async c => {
  const id = Number(c.req.param('shipment_id'))
  if (!validId(id)) return c.json({ error: 'Invalid shipment' }, 400)
  const type = c.req.header('Content-Type')?.split(';')[0].trim().toLowerCase()
  if (type !== 'image/jpeg') return c.json({ error: 'Expected JPEG' }, 415)
  const bytes = new Uint8Array(await c.req.arrayBuffer())
  if (bytes.length > podLimit) return c.json({ error: 'POD exceeds 2 MB' }, 413)
  const signature = [255, 216, 255]
  if (!signature.every((byte, i) => bytes[i] === byte)) return c.json({ error: 'Invalid image signature' }, 415)

  const awb = await c.env.DB.prepare('SELECT house_awb FROM shipments WHERE id = ?')
    .bind(id).first<string>('house_awb')
  if (!awb) return c.json({ error: 'Shipment not found' }, 404)
  if (!/^[a-zA-Z0-9_-]+$/.test(awb)) return c.json({ error: 'Invalid House AWB' }, 400)
  const key = 'approved/' + awb + '.jpg'
  await c.env.POD_BUCKET.put(key, bytes.buffer, { httpMetadata: { contentType: 'image/jpeg' } })
  await c.env.DB.prepare("UPDATE shipments SET approved_pod_key = ?, branded_status = 'Delivered' WHERE id = ? AND house_awb = ?")
    .bind(key, id, awb).run()
  return c.json({ ok: true, approved_pod_key: key })
})

app.use('/api/*', bodyLimit({
  maxSize: 8192,
  onError: (c) => c.json({ error: 'Request too large' }, 413),
}))

app.post('/api/ops/book-test', async (c) => {
  const { client_id, origin_pin, dest_pin, weight_kg, selling_price } = { client_id: 1, origin_pin: "400001", dest_pin: "110001", weight_kg: 2.5, selling_price: 500, ...await fields(c) }
  if (!validId(client_id) || !text(origin_pin) || !text(dest_pin) ||
      !amount(weight_kg) || !weight_kg || !amount(selling_price)) {
    return c.json({ error: 'Invalid booking fields' }, 400)
  }

  const db = c.env.DB
  for (let attempt = 0; attempt < 3; attempt++) {
    const random = crypto.getRandomValues(new Uint32Array(1))[0]
    const awb = 'EAG-' + (random % (36 ** 6)).toString(36).toUpperCase().padStart(6, '0')
    try {
      const [booking] = await db.batch([
        db.prepare(`INSERT INTO shipments (house_awb, client_id, origin_pin, dest_pin, weight_kg, selling_price)
                    SELECT ?, id, ?, ?, ?, ? FROM clients WHERE id = ?
                    RETURNING id, house_awb, branded_status`)
          .bind(awb, origin_pin.trim(), dest_pin.trim(), weight_kg, selling_price, client_id),
        db.prepare(`INSERT INTO tracking_events (shipment_id, branded_event)
                    SELECT id, branded_status FROM shipments WHERE house_awb = ?
                    AND EXISTS (SELECT 1 FROM clients WHERE id = ?)`).bind(awb, client_id),
      ])
      if (!booking.results.length) return c.json({ error: 'Invalid client' }, 400)
      return c.json(booking.results[0], 201)
    } catch (error) {
      if (!String(error).includes('UNIQUE constraint failed: shipments.house_awb')) throw error
    }
  }
  return c.json({ error: 'Retry booking' }, 503)
})

type Pricing = { selling_price: number; buying_cost: number | null }

function margins({ selling_price, buying_cost }: Pricing) {
  const margin_amount = buying_cost === null ? null : selling_price - buying_cost
  const margin_pct = margin_amount === null || !selling_price ? null : margin_amount * 100 / selling_price
  return { margin_amount, margin_pct, margin_alert: margin_pct !== null && margin_pct < 18 }
}

app.get('/api/ops/shipments', async (c) => {
  const before = Number(c.req.query('before') ?? Number.MAX_SAFE_INTEGER)
  if (!validId(before)) return c.json({ error: 'Invalid cursor' }, 400)
  const { results } = await c.env.DB.prepare(`
    SELECT s.*, c.name AS client_name, c.phone, c.gstin, c.account_type,
           v.id AS vendor_leg_id, v.vendor_name, v.vendor_awb, v.buying_cost,
           v.raw_status, v.raw_pod_key, v.updated_at
    FROM shipments s LEFT JOIN clients c ON c.id = s.client_id
    LEFT JOIN vendor_legs v ON v.shipment_id = s.id WHERE s.id < ? ORDER BY s.id DESC LIMIT 51
  `).bind(before).all<Pricing & { id: number }>()
  if (results.length > 50) {
    results.pop()
    c.header('X-Next-Before', String(results[49].id))
  }
  return c.json(results.map(row => Object.assign(row, margins(row))))
})

app.post('/api/ops/map-vendor', async (c) => {
  const { shipment_id, vendor_name, vendor_awb, buying_cost } = await fields(c)
  if (!validId(shipment_id) || !text(vendor_name) || !text(vendor_awb) || !amount(buying_cost)) {
    return c.json({ error: 'Invalid mapping fields' }, 400)
  }
  const db = c.env.DB
  const [, pricing] = await db.batch<Pricing>([
    db.prepare(`INSERT INTO vendor_legs (shipment_id, vendor_name, vendor_awb, buying_cost)
                SELECT id, ?, ?, ? FROM shipments WHERE id = ?
                ON CONFLICT(shipment_id) DO UPDATE SET vendor_name = excluded.vendor_name,
                vendor_awb = excluded.vendor_awb, buying_cost = excluded.buying_cost,
                updated_at = CURRENT_TIMESTAMP`).bind(vendor_name.trim(), vendor_awb.trim(), buying_cost, shipment_id),
    db.prepare(`SELECT selling_price, buying_cost FROM shipments s
                JOIN vendor_legs v ON v.shipment_id = s.id WHERE s.id = ?`).bind(shipment_id),
  ])
  if (!pricing.results.length) return c.json({ error: 'Shipment not found' }, 404)
  return c.json({ shipment_id, ...margins(pricing.results[0]) })
})

app.post('/api/ops/event', async (c) => {
  const { shipment_id, raw_event, city } = await fields(c)
  if (!validId(shipment_id) || !text(raw_event) || (city != null && !text(city))) {
    return c.json({ error: 'Invalid status fields' }, 400)
  }
  const branded_event = sanitizeVendorStatus(raw_event)
  const db = c.env.DB
  const [event] = await db.batch([
    db.prepare(`INSERT INTO tracking_events (shipment_id, raw_event, branded_event, city)
                SELECT id, ?, ?, ? FROM shipments WHERE id = ? RETURNING id`)
      .bind(raw_event, branded_event, city ?? null, shipment_id),
    db.prepare('UPDATE shipments SET branded_status = ? WHERE id = ?').bind(branded_event, shipment_id),
    db.prepare('UPDATE vendor_legs SET raw_status = ?, updated_at = CURRENT_TIMESTAMP WHERE shipment_id = ?')
      .bind(raw_event, shipment_id),
  ])
  if (!event.results.length) return c.json({ error: 'Shipment not found' }, 404)
  return c.json({ branded_event, raw_event })
})

app.onError((_error, c) => c.json({ error: 'Internal server error' }, 500))
app.all('/api/*', (c) => c.json({ error: 'Not found' }, 404))

export default app
