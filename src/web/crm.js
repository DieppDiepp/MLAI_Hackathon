'use strict';
const $ = id=>document.getElementById(id);
const esc = s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const patients=new Map(), examples=new Map();
const edit=$('edit'),form=edit.querySelector('form');
let level=0,flowRenderer,liveFloors;
let floors=[],cur,sel,ws,editing,renderer,mode='help',filter='all',sample=false,compare=false;
const floorOf=id=>floors.find(f=>f.id===id);
const roomOf=t=>floorOf(t?.floor)?.data.rooms[t?.id];
const ref=(floor,zone)=>({floor,id:floorOf(floor).data.rooms.find(r=>r.zoneId===zone)?.id});
const active=()=>sample?examples:patients;
const position=p=>p.state?.pos || (roomOf(p.state?.at) && {floor:p.state.at.floor,x:roomOf(p.state.at).center[0],y:roomOf(p.state.at).center[1]});
const tag=p=>'#'+(p.state?.ticket||p.id.slice(0,4)).toUpperCase();
const age=p=>Math.max(0,Math.floor((Date.now()-p.updatedAt)/60000));
const rows=()=>[...active().values()].filter(p=>p.help || p.state).sort((a,b)=>Number(b.help==='open')-Number(a.help==='open') || a.updatedAt-b.updatedAt);

// Published synthetic requests from Field Twin's UI/CRM-mau.json.
const demoCounts={g1:12,ham:8};
function seed() {
  for (const [id,f,z,near,mins,owner] of [
    ['A17','g1','g-r18','Dãy khám G2.2.18–25',4],
    ['B04','g1','g-thuoc','Nhà thuốc',2],
    ['D21','ham','cho','Khu siêu âm',1],
    ['C12','g1','g-troi','Gần giếng trời',0,'Lan'],
    ['E08','ham','bo','Cửa thang bộ B',0,'Minh']
  ]) {
    const at=ref(f,z);
    if(at.id==null)continue;
    examples.set(id,{id,state:{at,to:id==='A17'?ref('ham','cd'):null},near,mins,owner,online:true,
      updatedAt:Date.now()-mins*60000,help:mins?'open':'coming'});
  }
}

function renderList() {
  const calls=rows().filter(p=>p.help), visible=calls.filter(p=>filter==='all'||p.help===filter);
  $('sample').textContent=sample?'Trở lại dữ liệu trực tuyến':'Xem yêu cầu mô phỏng';
  const filters=[['all','Tất cả'],['open','Chờ nhận'],['coming','Đã nhận']];
  $('list').innerHTML=`<h2>Yêu cầu hỗ trợ <em>${calls.length}</em></h2>
    <div class="filters">${filters.map(([k,t])=>`<button data-filter="${k}" class="${filter===k?'active':''}">${t} (${k==='all'?calls.length:calls.filter(p=>p.help===k).length})</button>`).join('')}</div>`+
    (visible.map(p=>{
      const here=roomOf(p.state?.at), dest=roomOf(p.state?.to);
      const waiting=p.help==='open';
      const minutes=sample?p.mins:age(p);
      const status=waiting?(minutes?'Chờ '+minutes+' phút':'Vừa gửi'):p.owner?p.owner+' đã nhận':'Đã nhận';
      return `<article tabindex="0" data-pid="${esc(p.id)}" class="${sel===p.id?'selected':''} ${p.help||'watch'}">
        <div><b>${esc(tag(p))}</b> <small>${esc(floorOf(position(p)?.floor)?.name)}</small><strong>${esc(status)}</strong></div>
        <p>${esc(p.near||here?.name||'Chưa rõ vị trí')}${p.online?'':' (mất kết nối)'}</p>
        ${sel===p.id?`<div class="detail">${dest?'<span>Đến '+esc(sample?'Siêu âm 5–6':dest.name)+'</span>':''}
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
  editing.prefix=r.name.match(/^G\d[.\d]+\s+/)?.[0]||'';
  form.elements.name.value=r.name.slice(editing.prefix.length);
  form.elements.name.maxLength=120-editing.prefix.length;
  form.elements.name_en.placeholder=r.zoneId==='g-r19'?'General Medicine 2':'';
  form.elements.name_en.value=r.name_en||'';
  $('edit-where').textContent=floorOf(floor).name+' · '+(r.name.match(/G\d[.\d]+/)?.[0]||r.zoneId);
  $('survey').textContent=r.alerts.map(a=>a.message).join(' ');
  $('edit-err').textContent='';
  render();
}

function draw() {
  const f=floorOf(cur);
  if (!f) return;
  const w=$('map').clientWidth, h=$('map').clientHeight;
  if (!w || !h) return;
  if(mode==='traffic')return Traffic.draw(flowRenderer,w,h,level,compare);
  const [x,y,u,v]=f.data.frame;
  const tilt=43,spin=-10,t=Math.cos(tilt*Math.PI/180),a=spin*Math.PI/180,c=Math.cos(a),b=Math.sin(a);
  const s=Math.min((w-36)/((u-x)*c-(v-y)*b),(h-86)/(((v-y)*c-(u-x)*b)*t));
  const dx=(f.data.width-x-u)/2,dy=(y+v-f.data.height)/2;
  const cam={tilt,spin,s,tx:s*(c*dx-b*dy),ty:s*t*(b*dx+c*dy)};
  const project=([px,py])=>{
    const i=px-(x+u)/2,j=(y+v)/2-py;
    return [w/2+s*(c*i-b*j),h/2+s*t*(b*i+c*j)];
  };
  const selected=mode==='edit'?editing?.id:-9;
  const onFloor=rows().filter(p=>p.help && position(p)?.floor===cur && (filter==='all'||p.help===filter));
  const priority=new Map(), avoid=[];
  if (renderer) renderer.render(cam,floors.map(g=>({z:0,alpha:g.id===cur?1:0,hl:[selected,-9,-9]})),{w,h,raise:1,xray:false});
  $('zones').innerHTML=f.data.rooms.map(r=>`<polygon data-room="${r.id}" points="${r.polygon.map(project).join(' ')}" fill="${renderer?'transparent':esc(r.color)}"><title>${esc(r.name)}</title></polygon>`).join('');
  const labels=[];
  function pin(pt,label,tone,attrs='',lift=0) {
    const [left,top]=project(pt);
    const direction=top<h-54 && !tone.includes('coming')?'under':tone.includes('coming')&&left>95?'beside':'';
    avoid.push([left,top,120,64]);
    labels.push(`<button class="marker ${tone} ${direction}" style="left:${left}px;top:${top-lift}px;--lift:${lift}px" ${attrs}>${esc(label)}</button>`);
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
  }
  const anchors={
    'g-bo':['Thang bộ B',-62],'g-troi':['Giếng trời',-59],
    'g-bc':['Phát thuốc',-64],'g-thuoc':['Nhà thuốc',56]
  };
  const pins=cur==='g1'?f.data.rooms.flatMap(r=>{
    const item=anchors[r.zoneId];
    if(!item || (mode==='help'&&r.zoneId==='g-thuoc') || r.id===selected)return [];
    const [label,offset]=item, dy=offset*(w<540?.62:1);
    const [x,y]=project(r.zoneId==='g-troi'?[1260,1080]:r.center);
    return [{id:r.id,label:r.name.toLocaleLowerCase('vi').startsWith(label.toLocaleLowerCase('vi'))?label:r.name,x:Math.min(w-54,x),y:y+dy,dy,tone:r.kind==='stair'?'stairs':''}];
  }):landmarks(f,project,w,h,priority,avoid).slice(0,5);
  $('labels').innerHTML=pins.map(p=>landmarkTag(p,esc)).join('')+labels.join('');
}

function render() {
  if (!floors.length) return;
  $('support').hidden=mode!=='help';
  edit.hidden=mode!=='edit';
  $('traffic').hidden=mode!=='traffic';
  document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('active',b.dataset.mode===mode));
  document.body.dataset.mode=mode;
  $('simulation').hidden=!(sample||mode==='traffic');
  $('site').textContent=mode==='traffic'?'08:30':'Tháp B';
  $('conn').hidden=mode==='traffic'||sample;
  $('flow-key').hidden=mode!=='traffic';
  $('legend').hidden=mode==='edit';
  if (mode==='help') renderList();
  $('legend').innerHTML=mode==='help'?'<span class="red">Chờ tiếp nhận</span><span class="green">Đã có người nhận</span><small>'+(sample?'Cập nhật lúc 10:54':'Tháp B · Chưa kiểm chứng thực địa')+'</small>':'<span>Chọn một phòng trên bản đồ để sửa tên</span>';
  const tabs=floors.filter(f=>f.id!=='san'||rows().some(p=>position(p)?.floor===f.id)).map(f=>{
    const ps=rows().filter(p=>position(p)?.floor===f.id), count=ps.filter(p=>p.help).length;
    return `<button data-floor="${f.id}" class="${cur===f.id?'on':''}">${esc(f.name)}${mode==='help'?`<small>${sample?demoCounts[f.id]??0:ps.length} người</small><b>${count} yêu cầu</b>`:''}</button>`;
  });
  if(mode==='traffic')Traffic.render(level,compare);
  else if(mode==='edit'){
    const options=list=>list.map(f=>`<option value="${esc(f.id)}" ${cur===f.id?'selected':''}>${esc(f.name)}</option>`).join('');
    $('tabs').innerHTML=`<select aria-label="Chọn khu vực"><optgroup label="Tháp B · Trong nhà">${options(floors.filter(TowerScene.indoor))}</optgroup><optgroup label="Ngoài trời">${options(floors.filter(f=>!TowerScene.indoor(f)))}</optgroup></select>`;
    $('tabs').firstChild.onchange=e=>openEdit(e.target.value,0);
  }else $('tabs').innerHTML=tabs.join('');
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
  sample=!sample;
  floors=sample?structuredClone(liveFloors):liveFloors;
  cur='g1';
  filter='all'; sel=null;
  if (sample){examples.clear();seed();}
  const first=rows().find(p=>p.help);
  if(first) select(first.id); else render();
};
document.addEventListener('click',e=>{
  if (!floors.length) return;
  const button=e.target.closest('button'),d=button?.dataset||{};
  if(d.level!=null){
    level=Number(d.level);compare=false;
  } else if (d.mode) {
    if (d.mode==='edit') return openEdit(cur,floorOf(cur).data.rooms.find(r=>r.zoneId==='g-r19')?.id??0);
    mode=d.mode;
    if(mode==='traffic'){level=0;compare=false;}
    if(mode==='help' && cur==='san' && !rows().some(p=>position(p)?.floor==='san'))cur='g1';
  } else if (d.floor) {
    if (mode==='edit') return openEdit(d.floor,0);
    cur=d.floor;
  } else if (d.act) {
    const id=button.closest('article').dataset.pid;
    if (sample) {
      if (d.act==='ack') Object.assign(examples.get(id),{help:'coming',owner:'Bạn'});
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
  for(const f of floors)if(!TowerScene.indoor(f))f.name='Sân ngoài trời';
  cur=data.hospital.from.floor;
  renderer=TowerScene.create($('model'));
  renderer?.setFloors(floors.map(f=>({...f,frame:f.data.frame})),floors[0].data.width,floors[0].data.height);
  liveFloors=floors;
  flowRenderer=TowerScene.create($('model'));
  flowRenderer.setFloors(Traffic.model(),990,240);
  const query=new URLSearchParams(location.search);
  if(query.get('demo')==='1')$('sample').click();else render();
  if(['edit','traffic'].includes(query.get('view')))document.querySelector('nav [data-mode="'+query.get('view')+'"]').click();
  connect();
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
    const name=form.elements.name.value.trim();
    if(!reset&&!name){err.textContent='Tên tiếng Việt không được để trống.';return;}
    const fields={name:editing.prefix+name,name_en:form.elements.name_en.value.trim()};
    if(sample){
      const original=liveFloors.find(f=>f.id===floor).data.rooms[id];
      floorOf(floor).data.rooms[id]={...original,...(reset?{}:{...fields,edited:true})};
      openEdit(floor,id);err.textContent='Chỉ thay đổi bản mô phỏng.';return;
    }
    try {
      const res = await fetch(`${API_BASE}/api/rooms/${encodeURIComponent(floor)}/${id}/name`, reset ? { method: 'DELETE' } : {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(fields)
      });
      const out = await res.json();
      if (!res.ok) throw new Error(out.error === 'name-required' ? 'Tên tiếng Việt không được để trống.' : 'Không tìm thấy phòng.');
      floorOf(floor).data.rooms[id] = out.room;
      openEdit(floor,id); err.textContent='Đã cập nhật tên phòng.';
      render();
    } catch (x) { err.textContent = x instanceof TypeError ? 'Không gửi được, kiểm tra kết nối.' : x.message; }
  });
