'use strict';
const $ = id=>document.getElementById(id);
const esc = s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const patients=new Map(), examples=new Map();
const edit=$('edit'),form=edit.querySelector('form');
let floors=[],cur,sel,ws,editing,renderer,mode='help',filter='all',sample=false,compare=false;
const floorOf=id=>floors.find(f=>f.id===id);
const roomOf=t=>floorOf(t?.floor)?.data.rooms[t?.id];
const ref=(floor,zone)=>({floor,id:floorOf(floor).data.rooms.find(r=>r.zoneId===zone)?.id});
const active=()=>sample?examples:patients;
const position=p=>p.state?.pos || (roomOf(p.state?.at) && {floor:p.state.at.floor,x:roomOf(p.state.at).center[0],y:roomOf(p.state.at).center[1]});
const tag=p=>'#'+(p.state?.ticket||p.id.slice(0,4)).toUpperCase();
const age=p=>Math.max(0,Math.floor((Date.now()-p.updatedAt)/60000));
const rows=()=>[...active().values()].filter(p=>p.help || p.state).sort((a,b)=>Number(b.help==='open')-Number(a.help==='open') || a.updatedAt-b.updatedAt);

function seed() {
  for (const [id,f,z,mins] of [['A17','g1','g-r19',4],['B04','g1','g-thuoc',2],['D21','ham','cd',1],['C12','g1','g-troi',0],['E08','ham','bo',0]]) {
    const at=ref(f,z);
    if (at.id==null) continue;
    examples.set(id,{id,state:{at,to:ref('ham','cd')},online:true,updatedAt:Date.now()-mins*60000,help:mins?'open':'coming'});
  }
}

function renderList() {
  const all=rows(), calls=all.filter(p=>p.help), visible=all.filter(p=>filter==='all'||p.help===filter);
  $('sample').textContent=sample?'Trở lại dữ liệu trực tuyến':'Xem yêu cầu mô phỏng';
  const filters=[['all','Tất cả'],['open','Chờ nhận'],['coming','Đã nhận']];
  $('list').innerHTML=`<h2>Yêu cầu hỗ trợ <em>${calls.length}</em></h2>
    <div class="filters">${filters.map(([k,t])=>`<button data-filter="${k}" class="${filter===k?'active':''}">${t} (${k==='all'?all.length:calls.filter(p=>p.help===k).length})</button>`).join('')}</div>`+
    (visible.map(p=>{
      const here=roomOf(p.state?.at), dest=roomOf(p.state?.to);
      const waiting=p.help==='open';
      const status=waiting?(age(p)?'Chờ '+age(p)+' phút':'Vừa gửi'):p.help?'Đã nhận':'Đang xem';
      return `<article tabindex="0" data-pid="${esc(p.id)}" class="${sel===p.id?'selected':''} ${p.help||'watch'}">
        <div><b>${esc(tag(p))}</b> <small>${esc(floorOf(position(p)?.floor)?.name)}</small><strong>${status}</strong></div>
        <p>${esc(here?.name||'Chưa rõ vị trí')}${p.online?'':' (mất kết nối)'}</p>
        ${sel===p.id?`<div class="detail">${dest?'<span>Đến '+esc(dest.name)+'</span>':''}
          ${p.help?`<button class="btn btn-primary" data-act="${waiting?'ack':'done'}">${waiting?'Tôi đang tới':'Đã hỗ trợ'}</button>`:''}</div>`:''}
      </article>`;
    }).join('')||'<p class="empty">Chưa có yêu cầu trong nhóm này.</p>');
}

function openEdit(floor,id) {
  cur=floor;
  const r=floorOf(floor).data.rooms[id];
  if (!r) return;
  editing={floor,id};
  mode='edit';
  $('room-select').innerHTML=floorOf(cur).data.rooms.map(x=>`<option value="${x.id}">${esc(x.name)}</option>`).join('');
  $('room-select').value=id;
  form.elements.name.value=r.name;
  form.elements.name_en.value=r.name_en||'';
  $('edit-where').textContent=floorOf(floor).name+' · '+(r.name.match(/G\d[.\d]+/)?.[0]||r.zoneId);
  $('survey').textContent=r.alerts.map(a=>a.message).join(' ');
  $('edit-err').textContent='';
  render();
}

// Synthetic queue counts are isolated from the live channel and never sent to patients.
const halls=[['Sảnh A','g-cho-a',26,8],['Sảnh B','g-cho-b',12,4],['Sảnh C','g-nhi',16,4]];
const limit=30;
let forecast=[];
function traffic() {
  const incoming=halls.map(([, ,n,d])=>n+d);
  const moved=Math.max(0,Math.min(incoming[0]-limit,limit-incoming[1],halls[0][3]));
  const after=[incoming[0]-moved,incoming[1]+moved,incoming[2]];
  $('traffic').innerHTML=`<h2>Tải theo khu vực</h2><p>Ngưỡng ${limit} người mỗi sảnh</p>`+
    halls.map(([name,,n,d],i)=>`<div class="load" style="--tone:${i===0?'#ec3048':i===1?'#008368':'#c3790c'}">
      <b>${name}</b><strong>${n} / ${limit}</strong><div><i style="width:${100*n/limit}%"></i></div>${d} người đang đến</div>`).join('')+
    '<div class="note"><b>Điều kiện đổi lối</b><p>Chỉ chuyển lượt có cùng điểm đến và giữ nguyên thứ tự khám.</p>Ba khu chờ và số lượt là giả định của kịch bản.</div>';
  $('legend').innerHTML=`<h3>Đề xuất chuyển ${moved} lượt từ sảnh A sang sảnh B</h3><div class="comparison">
  ${halls.map(([name],i)=>`<b>${name}　${incoming[i]} → ${after[i]}</b>`).join('')}
  <button class="btn btn-primary" id="compare">${compare?'Xem trước điều phối':'Xem sau điều phối'}</button></div>
  <small>Chưa gửi hướng dẫn cho người bệnh.</small>`;
  forecast=compare?after:incoming;
}

function draw() {
  const f=floorOf(cur);
  if (!f) return;
  const w=$('map').clientWidth, h=$('map').clientHeight;
  if (!w || !h) return;
  const [x,y,u,v]=f.data.frame;
  const tilt=36,spin=-10,t=Math.cos(tilt*Math.PI/180),a=spin*Math.PI/180,c=Math.cos(a),b=Math.sin(a);
  const s=Math.min((w-66)/((u-x)*c-(v-y)*b),(h-48)/(((v-y)*c-(u-x)*b)*t));
  const dx=(f.data.width-x-u)/2,dy=(f.data.height-y-v)/2;
  const cam={tilt,spin,s,tx:s*(c*dx-b*dy),ty:s*t*(b*dx+c*dy)};
  const project=([px,py])=>{
    const i=px-(x+u)/2,j=py-(y+v)/2;
    return [w/2+s*(c*i-b*j),h/2+s*t*(b*i+c*j)];
  };
  const selected=mode==='edit'?editing?.id:-9;
  const onFloor=rows().filter(p=>position(p)?.floor===cur);
  const priority=new Map(), avoid=[];
  if (renderer) renderer.render(cam,floors.map(g=>({z:0,alpha:g.id===cur?1:0,hl:[selected,-9,-9]})),{w,h,raise:1,xray:false});
  $('zones').innerHTML=f.data.rooms.map(r=>`<polygon data-room="${r.id}" points="${r.polygon.map(project).join(' ')}" fill="${renderer?'transparent':esc(r.color)}"><title>${esc(r.name)}</title></polygon>`).join('');
  const labels=[];
  const paths=[];
  if (mode==='traffic') {
    // Compare real portal paths from the same registration area.
    const rooms=f.data.rooms, origin=ref(cur,'g-quay').id;
    for (const i of [0,1]) {
      const dest=ref(cur,halls[i][1]).id;
      if (dest==null || origin==null) continue;
      let at=origin;
      const line=[rooms[at].center];
      while(at!==dest && line.length<=rooms.length) {
        const edge=rooms[at].edges.find(e=>e.to===f.data.next[at][dest]);
        if (!edge) break;
        line.push(edge.via);
        at=edge.to;
      }
      if (at!==dest) continue;
      const coords=[...line,rooms[dest].center].map(project).join(' ');
      paths.push(`<polyline fill="none" stroke="white" stroke-width="9" points="${coords}"/>
        <polyline fill="none" stroke="${i?'#086de9':'#ed3048'}" stroke-width="5" stroke-linejoin="round" stroke-linecap="round" ${i?'':'stroke-dasharray="7 8"'} points="${coords}"/>`);
    }
    $('zones').innerHTML+=`<g pointer-events="none">${paths.join('')}</g>`;
  }
  function pin(pt,label,tone,attrs='',lift=0) {
    const [left,top]=project(pt);
    avoid.push([left,top-lift-26,140,60]);
    labels.push(`<button class="marker ${tone}" style="left:${left}px;top:${top-lift}px;--lift:${lift}px" ${attrs}>${esc(label)}</button>`);
  }
  if (mode==='help') {
    const duplicates=new Map();
    for (const p of onFloor) {
      const {x,y}=position(p),key=x+','+y,n=duplicates.get(key)||0;
      duplicates.set(key,n+1);
      pin([x+n*44/s,y+n*37/s],tag(p),(p.help||'watch')+(sel===p.id?' focus':''),`data-pid="${esc(p.id)}"`);
    }
  } else if (mode==='edit') {
    const room=f.data.rooms[selected];
    if(room) pin(room.center,room.name.match(/G\d[.\d]+/)?.[0]||room.name,'watch focus');
  } else {
    const totals=forecast;
    halls.forEach(([name,zone],i)=>{
      const r=roomOf(ref(cur,zone));
      if (r) pin(r.center,name+' · '+totals[i]+' người',totals[i]>limit?"open":"coming","",i===2?60:0);
    });
  }
  $('labels').innerHTML=landmarks(f,project,w,h,priority,avoid).slice(0,mode==='traffic'?4:9).map(p=>landmarkTag(p,esc)).join('')+labels.join('');
}

function render() {
  if (!floors.length) return;
  $('support').hidden=mode!=='help';
  edit.hidden=mode!=='edit';
  $('traffic').hidden=mode!=='traffic';
  document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('active',b.dataset.mode===mode));
  if (mode==='help') renderList();
  $('legend').innerHTML=mode==='help'?'<span class="red">Chờ tiếp nhận</span><span class="green">Đã có người nhận</span><small>Sơ đồ mô phỏng · Chưa kiểm chứng thực địa</small>':'<span>Chọn một phòng trên bản đồ để sửa tên</span>';
  const tabs=floors.map(f=>{
    const ps=rows().filter(p=>position(p)?.floor===f.id), count=ps.filter(p=>p.help==='open').length;
    return `<button data-floor="${f.id}" class="${cur===f.id?'on':''}">${esc(f.name)}${mode==='help'?`<small>${ps.length} người</small><b>${count} yêu cầu</b>`:''}</button>`;
  });
  $('tabs').innerHTML=mode==='traffic'?`<strong>Dự báo sau 10 phút · ${compare?'Sau điều phối':'Trước điều phối'}</strong>`:tabs.join('');
  if (mode==='traffic'||(sample&&mode==='help')) $('tabs').innerHTML+='<em>Dữ liệu mô phỏng</em>';
  if (mode==="traffic") traffic();
  draw();
}
function select(id) {
  sel=id;
  const q=position(active().get(id));
  if (floorOf(q?.floor)) cur=q.floor;
  render();
}
$('room-select').onchange=e=>openEdit(cur,Number(e.target.value));
$('sample').onclick=()=>{
  sample=!sample; filter='all'; sel=null;
  if (sample&&!examples.size) seed();
  const first=rows()[0];
  if(first) select(first.id); else render();
};
document.addEventListener('click',e=>{
  if (!floors.length) return;
  const button=e.target.closest('button'),d=button?.dataset||{};
  if (d.mode) {
    if (d.mode==='edit') return openEdit(cur,floorOf(cur).data.rooms.find(r=>r.zoneId==='g-r19')?.id??0);
    mode=d.mode;
    if (mode==='traffic') cur='g1';
  } else if (d.floor) {
    if (mode==='edit') return openEdit(d.floor,0);
    cur=d.floor;
  } else if (d.act) {
    const id=button.closest('article').dataset.pid;
    if (sample) {
      if (d.act==='ack') examples.get(id).help='coming';
      else examples.delete(id);
    } else if (ws?.readyState===WebSocket.OPEN) ws.send(JSON.stringify({type:d.act,id}));
  } else if(d.filter) filter=d.filter;
  else if(button?.id==='compare') compare=!compare;
  else if(e.target.closest('[data-pid]')) return select(e.target.closest('[data-pid]').dataset.pid);
  else if(e.target.hasAttribute('data-room')&&mode!=='traffic') return openEdit(cur,Number(e.target.dataset.room));
  else return;
  render();
});
$('list').onkeydown=e=>{if(e.target.matches('article')&&e.key==='Enter')select(e.target.dataset.pid);};
new ResizeObserver(draw).observe($('map'));
fetch(API_BASE+'/api/floors').then(r=>r.json()).then(data=>{
  floors=data.floors.sort((a,b)=>b.level-a.level);
  cur=data.hospital.from.floor;
  renderer=MapGL.create($('model'));
  renderer?.setFloors(floors.map(f=>({...f,frame:f.data.frame})),floors[0].data.width,floors[0].data.height);
  render();connect();
}).catch(()=>{$('list').textContent='Không tải được sơ đồ Tháp B. Vui lòng tải lại trang.';});
  function connect() {
    ws = new WebSocket(`${WS_BASE}/live?role=doctor`);
    const conn = document.getElementById('conn');
    ws.onopen = () => { conn.textContent = 'Đang trực tuyến'; conn.className = 'conn on'; };
    ws.onclose = () => { conn.textContent = 'Mất kết nối, đang thử lại…'; conn.className = 'conn'; setTimeout(connect, 2000); };
    ws.onmessage = e => {
      const m = JSON.parse(e.data);
      if (m.type === 'snapshot') { patients.clear(); m.patients.forEach(p => patients.set(p.id, p)); }
      else if (m.type === 'patient') {
        const before = patients.get(m.patient.id);
        patients.set(m.patient.id, m.patient);
        // A new "I am lost": jump the map to that patient.
        if (!sample && mode==='help' && m.patient.help === 'open' && (!before || before.help !== 'open')) return select(m.patient.id);
      } else if (m.type === 'gone') patients.delete(m.id);
      if (mode==='help' && !sample) render();
    };
  }
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const reset = e.submitter && e.submitter.value === 'reset';
    const { floor, id } = editing, err = document.getElementById('edit-err');
    try {
      const res = await fetch(`${API_BASE}/api/rooms/${encodeURIComponent(floor)}/${id}/name`, reset ? { method: 'DELETE' } : {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: form.elements.name.value, name_en: form.elements.name_en.value })
      });
      const out = await res.json();
      if (!res.ok) throw new Error(out.error === 'name-required' ? 'Tên tiếng Việt không được để trống.' : 'Không tìm thấy phòng.');
      floorOf(floor).data.rooms[id] = out.room;
      openEdit(floor,id); err.textContent='Đã cập nhật tên phòng.';
      render();
    } catch (x) { err.textContent = x instanceof TypeError ? 'Không gửi được, kiểm tra kết nối.' : x.message; }
  });
