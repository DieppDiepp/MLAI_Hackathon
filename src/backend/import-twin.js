// Compile a verified Field Twin walk-building export into one web + Android demo bundle.
const labels = require('./twin-labels.json');
const {relief,paintZone} = require("./relief");
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const assert = require('node:assert/strict');
const PX = 24;
const levels = {
  ham: [-1, 'B1', 'Tầng hầm', 'Basement'],
  san: [0, 'Sân', 'Sân ngoài trời', 'Courtyard'],
  g1: [1, '1', 'Tầng 1', 'Floor 1']
};

function portal(a, b) {
  const low = [0, 1].map(i => Math.max(a.polygon[0][i], b.polygon[0][i]));
  const high = [0, 1].map(i => Math.min(a.polygon[2][i], b.polygon[2][i]));
  const spans = low.map((v,i) => high[i] - v);
  if (Math.abs(Math.min(...spans)) > 0.001 || Math.max(...spans) < PX * 0.5) return null;
  return low.map((v,i) => (high[i] + v) / 2);
}

// Precompute the same next hop for both clients. Prefer reviewed paths over speculative shortcuts.
function routes(rooms) {
  const next = rooms.map(a => rooms.map(b => a === b ? b.id : -1));
  const cost = rooms.map(a => rooms.map(b => a === b ? 0 : Infinity));
  for (const a of rooms) for (const e of a.edges) {
    const dist = p => Math.hypot(p[0]-e.via[0], p[1]-e.via[1]);
    cost[a.id][e.to] = dist(a.center) + dist(rooms[e.to].center) + (e.inferred ? 12 * PX : 0);
    next[a.id][e.to] = e.to;
  }
  for (let k=0; k<rooms.length; k++) for (let i=0; i<rooms.length; i++) for (let j=0; j<rooms.length; j++) {
    const via = cost[i][k] + cost[k][j];
    if (via < cost[i][j]) {
      cost[i][j] = via;
      next[i][j] = next[i][k];
    }
  }
  return next;
}

function floor(l, shaft, bounds) {
  const [level,short,name,name_en] = levels[l.id];
  assert.equal(l.ids.length, l.zones.length);
  assert.equal(new Set(l.ids).size, l.ids.length);
  const rooms = l.zones.map(([label,x,y,w,h,frame],id) => {
    assert([x,y,w,h].every(Number.isFinite) && w>0 && h>0);
    const zoneId = l.ids[id];
    const left = (x+l.offset[0]-bounds.x)*PX, top = (y+l.offset[1]-bounds.y)*PX;
    const right = left+w*PX, bottom = top+h*PX;
    const stair = (l.id===shaft.low && zoneId===shaft.from) || (l.id===shaft.high && zoneId===shaft.to);
    const name = stair ? 'Thang bộ B' : label;
    const color = paintZone(zoneId,label);
    return {id, zoneId, name, name_en:labels.rooms[name], color, text_color:'#16344c', frame,
      polygon:[[left,top],[right,top],[right,bottom],[left,bottom]], center:[(left+right)/2,(top+bottom)/2],
      ...(stair && {kind:'stair',link:shaft.tag,transferInferred:true,transferEvidence:shaft.evidence}),
      alerts:l.alerts.filter(a=>a[0]===zoneId).map(([,frame,message])=>({frame,message,message_en:labels.alerts[message]})), edges:[]};
  });
  const byId = new Map(rooms.map(r=>[r.zoneId,r]));
  function join(a,b,status,evidence=[],origin='studio') {
    assert(a && b && a!==b && !a.edges.some(e=>e.to===b.id));
    const via = portal(a,b);
    assert(via, 'No shared edge for ' + a.zoneId + '/' + b.zoneId);
    const edge = {via,inferred:status!=='reviewed',evidence,origin};
    a.edges.push({...edge,to:b.id});
    b.edges.push({...edge,to:a.id});
  }
  for (const p of l.passages) join(byId.get(p.a),byId.get(p.b),p.status,p.evidence);
  if (l.id==='g1') {
    // Only fill isolated doors facing an adjacent corridor or documented service area.
    const service = {'g-a':'g-cho-a','g-cuon':'g-quay','g-ban':'g-phcn'};
    for (const a of rooms.filter(r=>!r.edges.length)) {
      const adjacent = rooms.filter(b => portal(a,b) && (/^g-r\d+$/.test(a.zoneId)
        ? /^g-day\d+$/.test(b.zoneId) : b.zoneId===service[a.zoneId]));
      if (adjacent.length===1) join(a,adjacent[0],'inferred',[],'shared-boundary');
    }
  }
  const xs = rooms.flatMap(r=>r.polygon.map(p=>p[0])), ys = rooms.flatMap(r=>r.polygon.map(p=>p[1]));
  const frame = [Math.min(...xs)-PX,Math.min(...ys)-PX,Math.max(...xs)+PX,Math.max(...ys)+PX];
  return {id:l.id,level,short,name,...(l.id==='san'?{kind:'outdoor'}:{}),name_en,data:{width:bounds.width,height:bounds.height,
    frame,scale:{px_per_m:[PX,PX]},rooms,relief:relief(l,bounds,PX,rooms),next:routes(rooms)}};
}

function compile(dir) {
  const bytes = fs.readFileSync(path.join(dir,'building.json'));
  const revision = createHash('sha256').update(bytes).digest('hex');
  assert.equal(revision,JSON.parse(fs.readFileSync(path.join(dir,'hashes.json')))['building.json']);
  const b = JSON.parse(bytes);
  assert.equal(b.schema,'walk-building/1');
  assert.deepEqual(b.levels.map(l=>l.id).sort(),Object.keys(levels).sort());
  const shaft = b.shafts.find(s=>s.tag==='B-stairs' && s.kind==='stairs' && s.decision==='accepted');
  assert(shaft);
  const rects = b.levels.flatMap(l=>l.zones.map(([,x,y,w,h])=>[x+l.offset[0],y+l.offset[1],w,h]));
  const x = Math.min(...rects.map(r=>r[0]))-2, y = Math.min(...rects.map(r=>r[1]))-2;
  const width = Math.ceil((Math.max(...rects.map(r=>r[0]+r[2]))-x+2)*PX);
  const height = Math.ceil((Math.max(...rects.map(r=>r[1]+r[3]))-y+2)*PX);
  const floors = b.levels.map(l=>floor(l,shaft,{x,y,width,height})).sort((a,b)=>a.level-b.level);
  function target(floor,zoneId) {
    const r = floors.find(f=>f.id===floor).data.rooms.find(r=>r.zoneId===zoneId);
    return {floor,id:r.id};
  }
  assert.equal(floors.flatMap(f=>f.data.rooms.filter(r=>r.link)).length,2);
  return {hospital:{id:'thap-b',name:'Tháp B · BVĐK khu vực Thủ Đức',name_en:'Tower B · Thu Duc Regional General Hospital',
    demo:true,revision,source:b.schema,units:b.units,shaftStatus:shaft.status,
    from:target('g1','g-r19'),to:target('ham','cd')},floors};
}
if (require.main===module) {
  const data = JSON.stringify(compile(process.argv[2]))+'\n';
  for (const file of [path.join(__dirname,'data/thap-b.json'),...process.argv.slice(3)]) fs.writeFileSync(file,data);
}
module.exports = {compile,portal};
