import { Hono, type Context } from 'hono'
import { bodyLimit } from 'hono/body-limit'

type Bindings = {
  DB: D1Database
  CLIENT_API_KEY?: string
  POD_BUCKET: R2Bucket
}

const app = new Hono<{ Bindings: Bindings }>()

async function fields(c: Context): Promise<Record<string, unknown>> {
  const body = await c.req.json().catch(() => null)
  return body && typeof body === 'object' && !Array.isArray(body) ? body : {}
}

function text(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

function amount(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
}

app.use('/api/*', bodyLimit({
  maxSize: 8192,
  onError: (c) => c.json({ error: 'Request too large' }, 413),
}))

app.get('/api/public/track/:house_awb', async (c) => {
  const db = c.env.DB
  const awb = c.req.param('house_awb')
  const offset = Number(c.req.query('offset') ?? 0)
  if (!Number.isSafeInteger(offset) || offset < 0) return c.json({ error: 'Invalid offset' }, 400)
  const [shipment, events] = await db.batch([
    db.prepare(`SELECT house_awb, origin_pin, dest_pin, weight_kg, branded_status,
                       approved_pod_key, created_at FROM shipments WHERE house_awb = ?`).bind(awb),
    db.prepare(`SELECT branded_event, city, event_time FROM client_tracking_events
                WHERE shipment_id = (SELECT id FROM shipments WHERE house_awb = ?)
                ORDER BY event_time DESC, id DESC LIMIT 101 OFFSET ?`).bind(awb, offset),
  ])
  if (!shipment.results.length) return c.json({ error: 'Shipment not found' }, 404)
  if (events.results.length > 100) {
    events.results.pop()
    c.header('X-Has-More', '1')
  }
  return c.json({ shipment: shipment.results[0], events: events.results })
})


app.get('/api/public/pod/:house_awb', async c => {
  const awb = c.req.param('house_awb')
  const missing = () => c.json({ error: 'Proof of delivery unavailable' }, 404)
  if (!/^[A-Za-z0-9_-]{1,60}$/.test(awb)) return missing()
  const approved = await c.env.DB.prepare('SELECT approved_pod_key FROM shipments WHERE house_awb = ?')
    .bind(awb).first<string>('approved_pod_key')
  const key = 'approved/' + awb + '.jpg'
  const headers = {
    'Content-Type': 'image/jpeg',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'public, max-age=86400',
  }
  // A legacy approval is the bare AWB. Never serve a staged object before D1 approval.
  if (approved === key) {
    const object = await c.env.POD_BUCKET.get(key)
    if (object) return new Response(object.body, { headers })
  } else if (approved !== awb) {
    return missing()
  }
  const old = await c.env.DB.prepare('SELECT image_data FROM pods WHERE house_awb = ?')
    .bind(awb).first<{ image_data: number[] }>()
  return old ? new Response(new Uint8Array(old.image_data), { headers }) : missing()
})

// v0 has one client account. Never use a caller-supplied ID as authorization.
app.get('/api/client/shipments', async c => {
  c.header('Cache-Control', 'private, no-store')
  const key = c.env.CLIENT_API_KEY
  if (!key || c.req.header('X-Client-Key') !== key) return c.json({ error: 'Unauthorized' }, 401)
  if (c.req.query('client_id') !== '1') return c.json({ error: 'Invalid client' }, 400)

  // Bound each JSON response. The cursor stays in a header, outside the public projection.
  const before = c.req.query('before') ?? ''
  const awb = c.req.query('awb') ?? ''
  if (!!before !== !!awb || before.length > 40 || awb.length > 60) {
    return c.json({ error: 'Invalid cursor' }, 400)
  }
  const cursor = before ? 'AND (s.created_at, s.house_awb) < (?, ?)' : ''
  const query = c.env.DB.prepare(`
    SELECT s.house_awb, s.origin_pin, s.dest_pin, s.weight_kg, s.selling_price,
           s.branded_status, s.approved_pod_key, s.created_at,
           c.name AS client_name, c.gstin AS client_gstin
    FROM shipments s JOIN clients c ON c.id = s.client_id
    WHERE s.client_id = ? ${cursor}
    ORDER BY s.created_at DESC, s.house_awb DESC LIMIT 101`)
  const { results } = await (before ? query.bind(1, before, awb) : query.bind(1)).all()
  if (results.length > 100) {
    results.pop()
    c.header('X-Has-More', '1')
  }
  return c.json(results)
})

app.post('/api/client/book', async (c) => {
  const { client_id, origin_pin, dest_pin, weight_kg, selling_price } = await fields(c)
  if (client_id !== 1 || !text(origin_pin) || !text(dest_pin) ||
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

app.onError((_error, c) => c.json({ error: 'Internal server error' }, 500))
app.all('/api/*', (c) => c.json({ error: 'Not found' }, 404))

export default app
