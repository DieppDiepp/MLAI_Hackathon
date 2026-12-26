const test = require('node:test');
const assert = require('node:assert/strict');
const {floors,hospital} = require('../backend/data/thap-b.json');
const {route} = require('../backend/twin-router').createRouter(floors);
const {geometry,displayPlan} = require('./scene');
const {scenario,model} = require('./traffic');
const lookup=id=>floors.find(f=>f.id===id);
const assumptions={pxPerM:{g1:[24,24],ham:[24,24]},walkSpeedMps:1.1,floorChangeSec:40};
const display=result=>displayPlan({...result,assumptions},lookup);

test('every indoor itinerary keeps all the original portals in order and bends inside a single zone',()=>{
  const stops=floors.filter(f=>f.id!=='san').flatMap(f=>f.data.rooms.map(r=>({floor:f.id,id:r.id})));
  let cross=0;
  const checked=new Set();
  for(const start of stops)for(const end of stops){
    const api=route(start,end);
    if(start.floor!==end.floor)cross++;
    for(const segment of api.segments){
      const {floor,pts}=segment;
      const key=floor+':'+pts[0]+'-'+pts.at(-1);
      if(checked.has(key))continue;
      checked.add(key);
      const shown=display({segments:[segment]}).segments[0];
      let next=0;
      for(const p of shown.pts)if(pts[next]===p)next++;
      assert.equal(next,pts.length);
      for(let i=1;i<shown.pts.length;i++){
        const a=shown.pts[i-1],b=shown.pts[i];
        assert.ok(lookup(floor).data.rooms.some(({polygon:r})=>[a,b].every(([x,y])=>
          r[0][0]<=x&&x<=r[2][0]&&r[0][1]<=y&&y<=r[2][1])));
      }
    }
  }
  assert.equal(cross,5148);
  assert.equal(stops.length**2,12321);
});

test('Tower B stair landing, portal warnings and basement route are preserved',()=>{
  const api=route(hospital.from,hospital.to);
  const path=display(api);
  assert.equal(path.transfer.link,'B-stairs');
  assert.equal(path.transfer.inferred,true);
  assert.deepEqual(path.gaps,api.gaps);
  assert.deepEqual(path.segments[0].pts.at(-1),path.segments[1].pts[0]);
  assert.ok(path.meters>0&&path.minutes>0);
  assert.equal(display(route(hospital.from,hospital.to,'elevator')).error,'no-shaft');
  assert.equal(display(route({floor:'ham',id:0},{floor:'ham',id:27})).segments.length,1);
  assert.equal(display(route({floor:'ham',x:1488,y:1392},{floor:'ham',id:27})).error,'no-route');
});

test('the model retains surveyed zones and opens walls at portals',()=>{
  for(const f of floors){
    const {caps,boxes}=geometry(f);
    assert.equal(caps.length,f.data.rooms.length);
    for(const b of boxes)assert.ok(b.h>0);
    for(const r of f.data.rooms)for(const {via:[x,y]} of r.edges){
      assert.ok(!boxes.some(({kind,ring:p})=>kind==='wall'&&p[0][0]<x&&x<p[2][0]&&p[0][1]<y&&y<p[2][1]));
    }
  }
});

test('queue comparison moves four arrivals and conserves the total',()=>{
  const base=scenario(0);
  assert.deepEqual(base.before,[34,16,20]);
  assert.deepEqual(base.after,[30,20,20]);
  assert.equal(base.moved,4);
  assert.equal(geometry(model()[0]).caps.length,5);
  for(const key of ['current','coming'])assert.deepEqual(base[key],base[key].map((_,i)=>
    [1,2,3].reduce((n,l)=>n+scenario(l)[key][i],0)));
});
