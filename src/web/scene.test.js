const test = require('node:test');
const assert = require('node:assert/strict');
const {floors,hospital} = require('../backend/data/thap-b.json');
const {route} = require('../backend/twin-router').createRouter(floors);
const {geometry,displayedRoute,indoor} = require('./scene');
const {scenario,model} = require('./traffic');
const {polylineMeters}=require('../backend/scale');

test('indoor stack excludes the courtyard in both current and older exports',()=>{
  assert.deepEqual(floors.filter(indoor).map(f=>f.id),['ham','g1']);
  assert.equal(indoor({id:'san'}),false);
  assert.equal(indoor({id:'garden',kind:'outdoor'}),false);
  assert.equal(indoor({id:'ground',level:0}),true);
  assert.equal(floors.find(f=>f.id==='san').short,'Sân');
});

test('use the same VPS waypoints, metrics, transfer and gaps without reshaping',()=>{
  const result=route(hospital.from,hospital.to);
  const segments=result.segments.map(s=>({...s,meters:Math.round(polylineMeters(s.pts,[24,24]))}));
  const plan={...result,segments,revision:hospital.revision,meters:61,minutes:2};
  const original=structuredClone(plan);
  const shown=displayedRoute(plan,hospital.revision);
  assert.deepEqual(shown,original);
  assert.deepEqual(shown.segments.map(s=>s.meters),[38,23]);
  assert.equal(shown.meters,61);
  assert.equal(shown.minutes,2);
  assert.equal(shown.transfer.link,'B-stairs');
  assert.equal(shown.gaps.length,2);
  assert.equal(displayedRoute(plan,'other').error,'revision');
  assert.equal(displayedRoute(route(hospital.from,hospital.to,'elevator'),hospital.revision).error,'no-shaft');
  assert.equal(route({floor:'ham',id:0},{floor:'ham',id:27}).segments.length,1);
  assert.equal(route({floor:'ham',x:1488,y:1392},{floor:'ham',id:27}).error,'no-route');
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

test('patient labels switch both ways without mutating the Tower B snapshot', () => {
  const source = require('node:fs').readFileSync(require.resolve('./names'), 'utf8');
  const title = require('node:vm').runInNewContext(source + '\nroomTitle');
  const rooms = floors.flatMap(f => f.data.rooms);
  for (const room of rooms) {
    const {name,name_en} = room;
    assert.equal(title(room, 'vi'), name);
    assert.equal(title(room, 'en'), name_en);
    assert.equal(title(room, 'vi'), name);
  }
  assert.equal(title({name:'PHÒNG KHÁM'}, 'en'), 'Phòng khám');
});
