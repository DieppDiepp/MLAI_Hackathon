const test = require('node:test');
const assert = require('node:assert/strict');
const {floors,hospital} = require('./data/thap-b.json');
const {portal} = require('./import-twin');
const {createRouter} = require('./twin-router');
const {pxPerM,polylineMeters} = require('./scale');
const {route} = createRouter(floors);
const rooms = floor => floors.find(f=>f.id===floor).data.rooms;
const endpoints = ['ham','g1'].flatMap(floor=>rooms(floor).map(({id})=>({floor,id})));

test('Tower B retains source notes and shared, reciprocal door boundaries',()=>{
  assert.deepEqual(floors.map(f=>[f.id,f.data.rooms.length]),[['ham',33],['san',8],['g1',78]]);
  const all = floors.flatMap(f=>f.data.rooms);
  assert.equal(all.flatMap(r=>r.alerts).length,68);
  assert.equal(all.flatMap(r=>r.edges.filter(e=>e.origin==='shared-boundary' && e.inferred)).length,36);
  for (const f of floors) {
    assert.deepEqual(pxPerM(f.data),[24,24]);
    for (const [i,r] of f.data.rooms.entries()) {
      assert.equal(i,r.id);
      for (const e of r.edges) {
        const other = f.data.rooms[e.to];
        assert.deepEqual(portal(r,other),e.via);
        assert.deepEqual(other.edges.find(b=>b.to===i),{...e,to:i});
      }
    }
  }
});

test('every interior pair routes using only portals, in both directions',()=>{
  let cross = 0;
  for (const a of endpoints) for (const b of endpoints) {
    const result = route(a,b);
    const different = a.floor!==b.floor;
    assert.equal(result.segments.length,different ? 2 : 1);
    assert.deepEqual(result.segments[0].pts[0],rooms(a.floor)[a.id].center);
    assert.deepEqual(result.segments.at(-1).pts.at(-1),rooms(b.floor)[b.id].center);
    if (different) {
      cross++;
      assert.equal(result.transfer.link,'B-stairs');
      assert.equal(result.transfer.inferred,true);
      assert.deepEqual(result.segments[0].pts.at(-1),result.segments[1].pts[0]);
      assert.equal(route(a,b,'elevator').error,'no-shaft');
    }
    for (const {floor,pts} of result.segments) {
      for (let i=1;i<pts.length;i++) {
        // Both endpoints must lie in a single convex zone, so no wall can be jumped.
        assert.ok(rooms(floor).some(({polygon:p})=>[pts[i-1],pts[i]].every(([x,y])=>
          p[0][0]<=x && x<=p[2][0] && p[0][1]<=y && y<=p[2][1])));
      }
    }
  }
  assert.equal(cross,5148);
});

test('Android parity, tap targets, missing outdoor links and uncertainty',()=>{
  const {from,to} = hospital;
  assert.equal(rooms(from.floor)[from.id].zoneId,'g-r19');
  assert.equal(rooms(to.floor)[to.id].zoneId,'cd');
  const r = route(from,to);
  assert.deepEqual(r.gaps.map(g=>g.origin),['studio','unverified-shaft']);
  assert.equal(r.segments.reduce((m,s)=>m+Math.round(polylineMeters(s.pts,[24,24])),0),61);
  assert.equal(route({floor:'san',id:0},to).error,'no-shaft');
  assert.equal(route({floor:'g1',x:0,y:0},to).error,'no-route');
  assert.equal(route({floor:'g1',x:891,y:213},to).segments.length,2);
  assert.ok(route({floor:'g1',id:5},to).gaps.some(g=>g.origin==='shared-boundary'));
});

test('architectural detail is decorative and wall gaps remain open',()=>{
  const {relief}=require('./relief');
  const boxes=relief({offset:[0,0],walls:[[1,1,1,5,9],[0,1,5,1,2]],
    doors:[[1,3,1,2,10],[2,1,3,1,11]],items:[]},{x:0,y:0},24,[]);
  assert.deepEqual(boxes.map(b=>b.slice(0,4)),[[21,24,27,48],[21,72,27,120],[0,21,48,27],[72,21,120,27]]);
  for (const f of floors) {
    const props=f.data.relief;
    assert.ok(props.some(p=>p[6]==='wall'));
    assert.ok(props.some(p=>p[6]==='bench'));
    for (const [x,y,u,v,h,tint,kind,frame] of props) {
      assert.ok(x<u && y<v && h>0 && Number.isFinite(frame),kind);
      assert.match(tint,/^#[a-f0-9]{6}$/i);
    }
  }
});

test('both B landings share a bilingual name and all survey notes have translations', () => {
  const all = floors.flatMap(f => f.data.rooms);
  const landings = all.filter(r => r.link === 'B-stairs');
  assert.deepEqual(landings.map(r => [r.name,r.name_en]), Array(2).fill(['Thang bộ B','Stairs B']));
  for (const r of all) {
    assert.ok(r.name_en?.trim(), r.zoneId);
    assert.equal(r.name.startsWith('≈'), r.name_en.startsWith('≈'));
    for (const a of r.alerts) assert.ok(a.message_en?.trim(), a.message);
  }
  assert.deepEqual(floors.filter(f => f.kind === 'outdoor').map(f => f.id), ['san']);
});
