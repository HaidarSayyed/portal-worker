import {samples,sampleProof} from './sample.js'

const $ = s => document.querySelector(s)
const main = $('main')
const sheet = $('#sheet')
const page = document.body.dataset.page
const escape = value => String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const currency = n => n.toLocaleString('en-IN',{style:'currency',currency:'INR',minimumFractionDigits:0,maximumFractionDigits:2})
const date = (time,opts) => new Date(time).toLocaleDateString('en-IN',{timeZone:'Asia/Kolkata',...opts})
const month = time => date(time,{month:'long',year:'numeric'})
const today = Date.now()
const stages = ['Booked','Picked Up','In Transit','Out for Delivery','Delivered']
const filters = ['All','Booked','In Transit','Out for Delivery','Delivered','Exception']
const icons = {
 arrow:'M5 19 19 5M6 5h13v13',
 copy:'M9 9h12v12H9zM15 6V3H3v12h3', search:'M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0m-2 6 6 6',
 truck:'M2 17V5h13v12H9m6-9h4l3 5v4h-1M8 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0m13 0a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
 check:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M7 12l4 4 6-8',
 pin:'M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0M15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
 alert:'M12 3 1 21h22ZM12 10v4m0 3v.2',box:'M3 7l9-5 9 5v10l-9 5-9-5ZM3 7l9 5 9-5m-9 5v10M7.5 4.5l9 5',
 file:'M5 2h9l5 5v15H5ZM14 2v6h5M9 12h6m-6 5h5'
}
const icon = key => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${icons[key]}"/></svg>`
let rows=[], demo=false, timer
function toast(message){
 clearTimeout(timer)
 ;(sheet.open?sheet:document.body).append($('#toast'))
 $('#toast').textContent=message
 $('#toast').hidden=false
 timer=setTimeout(()=>$('#toast').hidden=true,2600)
}
function state(r){
 const s=r.branded_status
 if(/ndr|undelivered|attempt|hold|refused|exception|rto/i.test(s)) return 'Exception'
 if(/delivered/i.test(s)) return 'Delivered'
 if(/out for delivery/i.test(s)) return 'Out for Delivery'
 return /booked/i.test(s)?'Booked':'In Transit'
}
async function fetchRows(key){
 const params=new URLSearchParams({client_id:1})
 const all=[]
 while(true){
  const res=await fetch('/api/client/shipments?'+params,{headers:{'X-Client-Key':key},cache:'no-store'})
  if(!res.ok) throw Error(res.status===401?'Check your client key.':'Shipment service unavailable.')
  const batch=await res.json()
  all.push(...batch)
  if(res.headers.get('X-Has-More')!=='1') return all
  params.set('before',batch.at(-1).created_at)
  params.set('awb',batch.at(-1).house_awb)
 }
}
function login(){
 main.innerHTML=`<form class="card access"><img width="145" src="/assets/eagle-logo.svg" alt="EAGLE"><h1>Client access</h1>
 <label>Client key<input type="password" required autocomplete="current-password"></label>
 <button class="primary wide">Sign in</button><p role="status"></p><a href="dashboard.html">Explore sample dashboard</a></form>`
 $('form').onsubmit=async e=>{
  e.preventDefault()
  const key=$('input').value.trim()
  try{
   const list=await fetchRows(key)
   sessionStorage.clientKey=key
   sessionStorage.company=list[0]?.client_name||'Client account'
   location.replace('dashboard.html')
  }catch(error){$('p').textContent=error.message}
 }
}
function metric(title,value,info='',symbol='',accent=false){
 return `<section class="card metric ${accent?'accent':''}"><div>${symbol?icon(symbol):''}${title}</div><strong>${escape(value)}</strong>${info?`<small>${info}</small>`:''}</section>`
}
const total = list=>list.reduce((sum,r)=>sum+Math.round(r.selling_price*100),0)/100
const tax = amount=> Math.round(amount*9)/100
function home(){
 const recent=[...rows].sort((a,b)=>b.created-a.created).slice(0,5)
 const exceptions=rows.filter(r=>r.state==='Exception')
 const company=rows[0].client_name||'Client 1'
 const hour=Number(new Date().toLocaleTimeString('en-GB',{hour:'2-digit',timeZone:'Asia/Kolkata'}))
 const source=$('.mode span').textContent
 const day=86400000
 const ist=19800000
 const start=Math.floor((today+ist)/day)*day-ist
 const periods='<option value="1">Today</option><option value="7">7 days</option><option value="30">30 days</option>'
 main.innerHTML=`<section class="welcome">
   <div class="avatar">${escape(company[0])}</div>
   <div><small>☼ Good ${hour<12?'morning':hour<17?'afternoon':'evening'}</small><strong>${escape(company)}${demo?'<em>Demo</em>':''}</strong></div>
   <a class="button" href="book.html">+ Book</a>
   <button class="bell" aria-label="Delivery alerts, ${exceptions.length}" id="alerts"><svg viewBox="0 0 24 24"><path d="M6 10a6 6 0 0 1 12 0c0 4 2 6 2 7H4c0-1 2-3 2-7M10 20q2 3 4 0"/></svg>${exceptions.length?`<sup>${exceptions.length}</sup>`:''}</button>
  </section>
  <div class="startGrid">
   <section class="overview">
    <h1>Today's Shipment<br><span>Status Update.</span></h1>
    <form class="quickTrack" action="track.html"><label>${icon('search')}<input name="awb" aria-label="Eagle Tracking No." placeholder="Track your shipment" maxlength="60" required></label>
     <button class="primary" aria-label="Track shipment"><svg viewBox="0 0 24 24"><path d="M3 9V4h5m8 0h5v5m0 6v5h-5m-8 0H3v-5M3 12h18"/></svg></button></form>
    <div class="homeLine"><h2>Shipment Overview</h2><a href="dashboard.html">See all</a></div>
    <div class="pair">${['Shipments','Shipping cost'].map((name,i)=>`
     <section class="card figure"><div class="homeLine"><span>${i?'₹':icon('box')}</span><select aria-label="${name} period">${periods}</select></div>
      <strong></strong><p>${name}</p><a href="${i?'billing':'orders'}.html"><small></small>${icon('arrow')}</a></section>`).join('')}</div>
   </section>
   <section class="card week"><div class="homeLine"><h2>Weekly shipment overview</h2>
    <select id="weekRange" aria-label="Chart week"><option value="0">This week</option><option value="7">Last week</option></select></div>
    <div class="readout" aria-live="polite"></div>
    <div class="plot"><div class="scale"></div><div class="bars"></div></div>
   </section>
  </div>
  <div class="homeLine"><h2>Recent shipments</h2><a href="orders.html">My orders →</a></div>
  <section class="card history">${recent.map(r=>`<div><span>${icon('truck')}</span>
   <button data-view="${r.id}"><strong>${escape(r.house_awb)}</strong><small>${escape(r.origin_pin)} → ${escape(r.dest_pin)} · ${escape(r.weight_kg)} kg</small></button>
   <a href="track.html?awb=${encodeURIComponent(r.house_awb)}${demo?'&sample=1':''}">${r.state} ${icon('arrow')}</a></div>`).join('')}</section>
  <div class="homeLine foot"><small>${escape(source)}</small><a href="dashboard.html#rates">Rate calculator →</a></div>`
 bindTrack()
 $('#alerts').onclick=()=>openSheet(`<h2>Delivery alerts</h2>${exceptions.map(r=>`<button class="shipmentLink" data-view="${r.id}">${escape(r.house_awb)} · Review delivery →</button>`).join('')||'<p>No delivery exceptions.</p>'}`)
 const range=(from,to)=>rows.filter(r=>r.created>=from && r.created<to)
 document.querySelectorAll('.figure').forEach((card,i)=>{
  const select=card.querySelector('select')
  select.onchange=()=>{
   const days=Number(select.value),end=start+day
   const value=list=>i?total(list):list.length
   const current=value(range(end-days*day,end))
   const prior=value(range(end-2*days*day,end-days*day))
   card.querySelector('strong').textContent=i?currency(current):current
   const delta=prior?Math.round((current-prior)*100/prior):0
   card.querySelector('small').textContent=prior?
    `${delta>0?'↑ ':delta<0?'↓ ':''}${Math.abs(delta)}% vs ${days===1?'yesterday':'prior period'}`:
    (prior===current?'No change':'New this period')
  }
  select.onchange()
 })
 const select=$('#weekRange')
 function chart(){
  const monday=start-((new Date(start+ist).getUTCDay()+6)%7+Number(select.value))*day
  const data=Array.from({length:7},(_,i)=>{
   const time=monday+i*day
   return {time,list:range(time,time+day)}
  })
  const step=Math.max(1,Math.ceil(Math.max(...data.map(d=>d.list.length))/4))
  $('.scale').innerHTML=[4,3,2,1,0].map(n=>`<span>${step*n}</span>`).join('')
  const bars=$('.bars')
  bars.innerHTML=data.map(({time,list})=>`<button aria-label="${date(time)} · ${list.length} shipments" style="--height:${list.length*25/step}%">
   <i></i><span>${date(time,{weekday:'short'})}</span></button>`).join('')
  function show(index){
   const {time,list}=data[index]
   Array.from(bars.children).forEach((el,i)=>el.setAttribute('aria-pressed',String(i===index)))
   $('.readout').innerHTML=`<small>${date(time,{day:'numeric',month:'short',year:'numeric'})}</small><b>${list.length} shipments</b><span>${currency(total(list))}</span>`
  }
  Array.from(bars.children).forEach((el,i)=>el.onfocus=el.onclick=el.onmouseenter=()=>show(i))
  show(Math.min(6,(start-monday)/day))
 }
 select.onchange=chart
 chart()
}
function bindTrack(){
 $('.quickTrack').onsubmit=e=>{
  const id=e.target.elements.awb.value.trim().toUpperCase()
  if(demo && rows.some(r=>r.house_awb===id)){
   e.preventDefault()
   location.href='track.html?awb='+encodeURIComponent(id)+'&sample=1'
  }
 }
}
function dashboard(){
 const count=s=>rows.filter(r=>r.state===s).length
 const exceptions=rows.filter(r=>r.state==='Exception')
 const delivered=rows.filter(r=>r.state==='Delivered').sort((a,b)=>b.time-a.time)
 const recent=delivered.filter(r=>today-r.time<30*86400000)
 const punctual=recent.filter(r=>r.onTime).length
 const transit=rows.filter(r=>r.state==='In Transit' && today-r.created<86400000).length
 const hour=Number(new Date().toLocaleTimeString('en-GB',{hour:'2-digit',timeZone:'Asia/Kolkata'}))
 main.insertAdjacentHTML('beforeend',`
 <header><div><h1>Good ${hour<12?'morning':hour<17?'afternoon':'evening'}, ${escape(rows[0].client_name)}</h1>
 <small>${date(today,{weekday:'long',day:'numeric',month:'long',year:'numeric'})}</small></div>
 <form action="track.html" class="quickTrack">${icon('search')}<input aria-label="Eagle Tracking No." required name="awb" placeholder="Enter Tracking No."><button>Track</button></form>
 </header>
 <div class="metrics">
 ${metric('In Transit',count('In Transit'),`<span class="tag">+${transit} booked in 24h</span>`,'truck')}
 ${metric('Out for Delivery',count('Out for Delivery'),'','pin')}
 ${metric('Delivered (30d)',recent.length,demo?Math.round(100*punctual/recent.length)+'% on time':'By booking date','check')}
 ${metric('Action Needed',exceptions.length,'NDR','alert',exceptions.length)}
 </div>
 <section id="issues" class="card">${exceptions.length?exceptions.map(r=>`
 <div class="issue">${icon('alert')}<div><strong>Delivery attempt failed</strong><small><code>${escape(r.house_awb)}</code> · ${escape(r.receiver||r.dest_pin)}</small></div>
 <button data-retry="${r.id}">${sessionStorage.getItem('attempt.'+r.house_awb)?'Update Instructions':'Request Re-attempt'}</button></div>`).join(''):'<div class="issue">No active exceptions — all shipments are moving on schedule.</div>'}</section>
 <div class="splitGrid"><section class="card feed"><div class="feedTop"><h2>Active shipments</h2>
 <div class="searchBox">${icon('search')}<input type="search" aria-label="Filter shipments" placeholder="Tracking No., name or PIN"></div></div>
 <div class="tabs">${filters.map(f=>`<button aria-pressed="${f==='All'}">${f}</button>`).join('')}</div>
 <table><thead><tr><th>Eagle Tracking No.</th><th>Route</th><th>Status</th><th>Actions</th></tr></thead><tbody></tbody></table>
 <div class="pager"><span></span><button id="prev">Previous</button><button id="next">Next</button></div></section>
 <div class="tools"><form class="card estimate" action="book.html"><h2>${icon('box')} Rate estimator</h2>
 <label>Dimensions (cm)</label><div class="dims">${['length_cm','width_cm','height_cm'].map((name,i)=>`<input type="number" required min="0.01" step="any" name="${name}" aria-label="${name}" placeholder="${'LWH'[i]}" value="${[30,20,15][i]}">`).join(' × ')}</div>
 <label>Actual weight (kg)<input name="weight_kg" type="number" min="0.01" step="any" required value="1.5"></label>
 <output></output><button class="wide primary">Book shipment →</button></form>
 <section class="card docs"><h2>${icon('file')} Recent invoices & PODs</h2>
 ${delivered.slice(0,3).map(r=>`<div><code>${escape(r.house_awb)}</code><button data-proof="${r.id}">POD</button><button data-invoice="${r.id}">GST PDF</button></div>`).join('')||'<p>No deliveries yet.</p>'}
 <a href="billing.html">Billing & GST →</a></section></div></div>`)
 bindTrack()
 const form=$('.estimate')
 if(location.hash==='#rates'){
  form.scrollIntoView({block:'center'})
  form.querySelector('input').focus({preventScroll:true})
 }
 form.oninput=()=>{
  const [l,w,h,kg]=Array.from(new FormData(form).values(),Number)
  const units=Math.ceil(Math.max(l*w*h/5000,kg)*2-1e-9)
  $('.estimate output').innerHTML=form.matches(':valid')?`Chargeable <strong>${units/2} kg</strong><small>Surface ${currency(units*68)} · Air ${currency(units*136)}</small>`:'Enter positive measurements'
 }
 form.oninput()
 let filter='All',offset=0
 function render(){
  const q=$('.searchBox input').value.trim().toLowerCase()
  const matches=rows.filter(r=>(filter==='All'||filter===r.state)&&[r.house_awb,r.receiver,r.origin_pin,r.dest_pin].some(v=>v?.toLowerCase().includes(q)))
  $('tbody').innerHTML=matches.slice(offset,offset+8).map(r=>`<tr data-view="${r.id}">
   <td>${awb(r)}<small>${escape(r.receiver||'')}</small></td>
   <td>${escape(r.origin_pin)} → ${escape(r.dest_pin)}<small>${r.service?(r.service==='Express Air'?'Air':'Surface')+' · ':''}${escape(r.weight_kg)} kg</small></td>
   <td><span class="tag ${r.state==='Exception'?'red':''}">${r.state}</span><small>${demo?'Updated':'Booked'} ${relative(r.time)}</small></td>
   <td><button data-view="${r.id}">View</button><button data-label-id="${r.id}" title="4×6 Label">4×6 Label</button><button data-proof="${r.id}">POD</button></td></tr>`).join('')||'<tr><td colspan="4">No matching shipments. Try another filter or search.</td></tr>'
  $('.pager span').textContent=matches.length?`${offset+1}–${Math.min(offset+8,matches.length)} of ${matches.length}`:'0 results'
  $('#prev').disabled=!offset
  $('#next').disabled=offset+8>=matches.length
 }
 $('.tabs').onclick=e=>{
  if(!e.target.matches('button'))return
  filter=e.target.textContent
  for(const b of document.querySelectorAll('.tabs button')) b.setAttribute('aria-pressed',b===e.target)
  offset=0;render()
 }
 $('.searchBox input').oninput=()=>{offset=0;render()}
 $('#prev').onclick=()=>{offset-=8;render()}
 $('#next').onclick=()=>{offset+=8;render()}
 render()
}
function relative(time){
 const minutes=Math.max(0,Math.floor((today-time)/60000))
 return minutes<60?minutes+'m ago':minutes<1440?Math.floor(minutes/60)+'h ago':date(time,{day:'numeric',month:'short'})
}
const awb=r=>`<code>${escape(r.house_awb)}</code><button class="copy" aria-label="Copy Eagle Tracking No." data-copy="${r.id}">${icon('copy')}</button>`
const ledgers=[]
function billing(){
 const groups=new Map()
 for(const r of [...rows].sort((a,b)=>b.created-a.created)){
  const period=month(r.created)
  if(!groups.has(period)) groups.set(period,[])
  groups.get(period).push(r)
 }
 for(const [period,list] of groups){
  const base=total(list), gst=tax(base)*2
  ledgers.push({period,list,base,gst,id:'EGL-'+date(list[0].created,{year:'numeric',month:'2-digit'}).split('/').reverse().join(''),status:demo?(period===month(today)?'Due':'Paid'):'Unconfirmed'})
 }
 const current=ledgers.find(l=>l.period===month(today))
 const headings=['Invoice #','Billing period','Shipments','Taxable value','GST (18%)','Total','Status','']
 main.insertAdjacentHTML('beforeend',`<header><h1>Billing & GST</h1><small>Courier & Cargo Services · <code>SAC 996812</code></small></header>
 <div class="metrics">
 ${metric('Current month spend',currency(current?.base||0),'Before GST')}
 ${metric('Total shipments billed',rows.length)}
 ${metric('Pending balance',demo?currency(current?current.base+current.gst:0):'Unavailable')}
 ${metric('GSTIN',rows[0].client_gstin||'Not provided')}</div>
 <section class="card ledger"><h2>Monthly statements</h2>
 <table><thead><tr>${headings.map(h=>'<th>'+h+'</th>').join('')}</tr></thead><tbody>
 ${ledgers.map((l,i)=>'<tr>'+[l.id,l.period,l.list.length,currency(l.base),currency(l.gst),currency(l.base+l.gst),`<span class="tag">${l.status}</span>`,`<button data-pdf="${i}">Download GST PDF</button><button data-csv="${i}">Export CSV</button>`].map((v,j)=>`<td data-label="${headings[j]}">${v}</td>`).join('')+'</tr>').join('')}
 </tbody></table></section><small>Draft statements based on booking dates. Use Save as PDF in the print dialog.</small>`)
}
function invoice(list,title){
 const base=total(list), charge=tax(base)
 $('#printout').innerHTML=`<h2>EAGLE — Speed Express Courier & Cargo</h2>
 <h1>${demo?'Sample':'Draft'} GST Invoice</h1><p>${escape(title)} · SAC 996812 · Courier & Cargo Services</p>
 <p>${escape(list[0].client_name)} · GSTIN ${escape(list[0].client_gstin||'—')}</p>
 <table><thead><tr><th>Eagle Tracking No.</th><th>Booked</th><th>Amount</th></tr></thead>
 <tbody>${list.map(r=>`<tr><td>${escape(r.house_awb)}</td><td>${date(r.created)}</td><td>${currency(r.selling_price)}</td></tr>`).join('')}</tbody></table>
 <section>Subtotal ${currency(base)}<br>CGST 9% ${currency(charge)}<br>SGST 9% ${currency(charge)}<h2>Total ${currency(base+2*charge)}</h2></section>`
 window.print()
}
function csv(l){
 const data=[['Statement','Period','Status','SAC','Shipments','Taxable INR','GST INR','Total INR'],[l.id,l.period,l.status,996812,l.list.length,l.base,l.gst.toFixed(2),(l.base+l.gst).toFixed(2)],[],['Eagle Tracking No.','Booking date','Taxable INR'],...l.list.map(r=>[r.house_awb,date(r.created),r.selling_price])]
 const content=data.map(line=>line.map(v=>'"'+String(v).replace(/^(?=[=+@-])/,"'").replaceAll('"','""')+'"').join(',')).join('\r\n')
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob([content],{type:'text/csv'}))
 a.download=(demo?'sample-':'draft-')+l.id+'.csv'
 a.click()
 setTimeout(()=>URL.revokeObjectURL(a.href),1000)
}
function openSheet(content){
 document.body.append($('#toast'))
 sheet.innerHTML='<button class="close" aria-label="Close">×</button>'+content
 $('.close').onclick=()=>sheet.close()
 if(!sheet.open)sheet.showModal()
 sheet.scrollTop=0
}
function detail(r,proof){
 const awbId=encodeURIComponent(r.house_awb)
 const index=r.state==='Exception'?3:stages.indexOf(r.state)
 openSheet(`<h2>${awb(r)}</h2><p>${escape(r.origin_pin)} → ${escape(r.dest_pin)} · ${escape(r.weight_kg)} kg</p>
 <small>${r.length_cm?escape([r.length_cm,r.width_cm,r.height_cm].join(' × '))+' cm':'Dimensions unavailable'}</small>
 <ol>${stages.map((s,i)=>`<li class="${i<=index?'done':''}">${s}</li>`).join('')}</ol>
 <p>${escape(r.branded_status)}</p><a href="track.html?awb=${awbId}${demo?'&sample=1':''}">Full tracking history →</a>
 <h2 id="pod">Branded POD</h2><div id="preview">POD pending</div>
 <button class="primary wide" data-label-id="${r.id}">Print 4×6 Thermal Label</button>
 <button class="wide" data-invoice="${r.id}">Download GST Invoice</button>`)
 if(r.approved_pod_key){
  const image=new Image()
  image.alt='Proof of delivery · '+r.house_awb
  image.onerror=()=>image.replaceWith('POD preview unavailable')
  image.src=demo?sampleProof(r):'/api/public/pod/'+awbId
  $('#preview').replaceChildren(image)
 }
 if(proof)requestAnimationFrame(()=>sheet.scrollTop=sheet.scrollHeight)
}
function retry(r){
 const key='attempt.'+r.house_awb
 openSheet(`<h2>Request Re-attempt</h2><p>${escape(r.house_awb)}</p>
 <form><label>Delivery instructions<textarea required maxlength="240"></textarea></label>
 <small>Prototype only. Saved in this tab. No dispatch request will be sent.</small>
 <button class="primary wide">Save simulated request</button></form>`)
 $('textarea').value=sessionStorage.getItem(key)||''
 $('#sheet form').onsubmit=e=>{
  e.preventDefault()
  sessionStorage.setItem(key,$('textarea').value)
  sheet.close()
  toast('Re-attempt requested · Simulation')
  $(`[data-retry="${r.id}"]`).textContent='Update Instructions'
 }
}
document.addEventListener('click',async e=>{
 const target=e.target.closest('button,tr[data-view]')
 if(!target)return
 const d=target.dataset
 if('copy' in d){
  const value=rows[d.copy].house_awb
  try{await navigator.clipboard.writeText(value);toast('Eagle Tracking No. copied to clipboard')}
  catch{window.prompt('Copy Eagle Tracking No.',value)}
 }else if('retry' in d)retry(rows[d.retry])
 else if('view' in d || 'proof' in d)detail(rows[d.view??d.proof],'proof' in d)
 else if('invoice' in d){
  sheet.close()
  invoice([rows[d.invoice]],rows[d.invoice].house_awb)
 }
 else if('pdf' in d){const l=ledgers[d.pdf];invoice(l.list,l.id+' · '+l.period)}
 else if('csv' in d)csv(ledgers[d.csv])
 else if('labelId' in d){
  const r=rows[d.labelId]
  if(!r.quick&&!demo)return openSheet('<h2>Label unavailable</h2><p>Reprints require the original booking tab with the receiver address.</p>')
  location.href='book.html?label='+encodeURIComponent(r.house_awb)+(demo?'&sample=1':'')
 }
})
async function init(){
 if(page==='login')return login()
 let reason='Sample data'
 if(sessionStorage.clientKey){
  try{rows=await fetchRows(sessionStorage.clientKey);reason='No shipments yet · Sample data'}
  catch{reason='Live data unavailable · Sample data'}
 }
 demo=!rows.length
 if(demo)rows=samples()
 let saved=new Map()
 try{
  const records=JSON.parse(sessionStorage.getItem('eagle.records')||'[]')
  saved=new Map(records.map(r=>[r.house_awb,r]))
 }catch{ /* The server history remains usable without local label details. */ }
 rows=rows.map((r,id)=>{
  const created=Date.parse(r.created_at.replace(' ','T').replace(/(T\d\d:\d\d:\d\d)$/,'$1Z'))
  return {...(demo?{}:saved.get(r.house_awb)),...r,created,id,time:r.updated||created,state:state(r)}
 })
 if(!demo)sessionStorage.company=rows[0].client_name
 window.dispatchEvent(new Event('billingchange'))
 main.innerHTML=`<div class="mode"><span>${demo?reason:'Live account'} · Client 1</span><a href="billing.html">Billing & GST</a><a id="accessLink" href="login.html">${sessionStorage.clientKey?'Sign out':'Sign in'}</a></div>`
 if(sessionStorage.clientKey) $('#accessLink').onclick=()=>window.dispatchEvent(new Event('signout'))
 if(page==='home')home()
 else if(page==='dashboard')dashboard()
 else billing()
}
init()
