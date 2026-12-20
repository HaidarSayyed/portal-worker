// Fictional examples stay in this tab. No sample records are submitted.
export function samples() {
  const day = 86400000
  const now = Number(sessionStorage.sampleStart ||= Date.now())
  const routes = [
    ['Bengaluru','560001','Mira Shah'],['Delhi','110001','Arjun Rao'],
    ['Pune','411001','Diya Seth'],['Chennai','600001','Neil Kumar'],
    ['Jaipur','302001','Asha Jain'],['Kochi','682001','Isha Roy']
  ]
  const states = ['In Transit','Out for Delivery','Booked','Delivered','Undelivered','In Transit','Delivered','Out for Delivery','Delivered','In Transit','Booked','In Transit']
  return Array.from({length:62},(_,i)=>{
    const [city,dest_pin,receiver] = routes[i%6]
    const branded_status = states[i] || 'Delivered'
    const updated = now - (i<12 ? (8+i*i*6)*60000 : (i-11)*day*1.4)
    const created = updated - (branded_status==='Booked'?0:branded_status==='Delivered'?2:1)*day
    return {
      sample:true,house_awb:'EAG-'+(849201-i*13),client_name:'Aster Studio',client_gstin:'27ABCDE1234F1Z5',
      origin_pin:'400001',dest_pin,receiver,city,weight_kg:[4.2,1.5,2,3.8,1,6][i%6],
      service:i%2?'Standard Surface':'Express Air',selling_price:[1224,204,544,544,272,816][i%6],
      length_cm:20,width_cm:15,height_cm:10,created_at:new Date(created).toISOString(),
      updated,branded_status,onTime:i%17!==0,approved_pod_key:branded_status==='Delivered' && i!==8?'sample':null,
      sender:'Aster Studio · SAMPLE',sender_phone:'',receiver_phone:'',address:'12 Park Road, '+city,payment:'Prepaid'
    }
  })
}

export function sampleProof(r) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 210" width="420" height="210">
    <rect width="420" height="210" fill="white"/>
    <g font-family="sans-serif" fill="black"><text x="20" y="35" font-weight="bold">EAGLE · Proof of delivery</text>
    <text x="320" y="35">SAMPLE</text><text x="20" y="78">${r.house_awb} · ${r.city}</text>
    <text x="20" y="112">Received by ${r.receiver}</text>
    <text x="20" y="178" font-size="34" font-family="cursive" font-style="italic">${r.receiver}</text></g></svg>`
  return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg)
}
