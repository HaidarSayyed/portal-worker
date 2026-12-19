import test from 'node:test'
import assert from 'node:assert/strict'
import {entry,report,csv,istDay} from '../public/ops/settlement.js'

const base = {house_awb:'EAG-ABC123', selling_price:100, vendor_name:'Example',vendor_awb:'ABC',created_at:'2026-01-14 18:30:00'}
const today = istDay(Date.parse('2026-01-15T00:00:00Z'))
const rows = [entry({...base,buying_cost:82}), entry({...base,buying_cost:82.01}),
  entry({...base,buying_cost:null}), entry({...base,buying_cost:110,created_at:'2026-01-08 18:29:59'})]

test('unmapped costs are unknown and exact 18 percent is healthy',()=>{
  assert.deepEqual(rows.map(r=>r.status),['Healthy','Margin Alert','Unmapped','Margin Alert'])
  const all = report(rows,0,false,today)
  assert.equal(all.gross,40000)
  assert.equal(all.cost,27401)
  assert.equal(all.profit,2599)
  assert.equal(all.alerts,3)
  assert.equal(all.percent,2599/300)
  assert.equal(all.buckets[0].profit,-1000)
  assert.equal(entry({...base,buying_cost:0}).percent,100)
})
test('IST day windows and alerts combine',()=>{
  assert.equal(rows[0].day,today)
  assert.equal(report(rows,7,true,today).items.length,2)
  assert.equal(report(rows,14,true,today).items.length,3)
  assert.equal(report([],7,false,today).buckets.length,7)
  assert.equal(report([rows[2]],0,true,today).percent,null)
})
test('CSV escapes quotes and formula prefixes without including private fields',()=>{
  const line = csv([entry({...base,buying_cost:101,client_name:'=SUM(1,2)',vendor_name:'New "Co"',raw_status:'secret'})])
  assert.ok(line.includes('"\'=SUM(1,2)"'))
  assert.ok(line.includes('"New ""Co"""'))
  assert.ok(line.includes(',-1,-1,'))
  assert.ok(!line.includes('secret'))
})
