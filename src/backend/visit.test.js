// Run: npm test. Visit planning (visit.js) with the real simulated queue settings (data/queue_sim.json).
const test = require('node:test');
const assert = require('node:assert');
const { createVisit, permutations } = require('./visit');

const { kinds } = require('./data/queue_sim.json');
const visit = createVisit({ kinds });
const kind = k => kinds.find(x => x.kind === k);

test('room kinds come from whole words of the name, accents ignored', () => {
  assert.strictEqual(visit.kindOf('PHÒNG LẤY MẪU XÉT NGHIỆM').kind, 'lab');
  assert.strictEqual(visit.kindOf('PHÒNG SIÊU ÂM 1').kind, 'ultrasound');
  assert.strictEqual(visit.kindOf('QUẦY THU NGÂN').kind, 'cashier');
  assert.strictEqual(visit.kindOf('Phòng chụp CT').kind, 'ct_mri');
  assert.strictEqual(visit.kindOf('PHÒNG KHÁM').kind, 'other');
  assert.strictEqual(visit.kindOf('PHÒNG KHÁM', 'Phòng lấy mẫu tầng 1').kind, 'lab'); // the slip's place text helps
});

test('simulated queues stay in range and do not change within 10 minutes', () => {
  const t = Date.UTC(2026, 9, 13, 3, 0, 0);
  const n = visit.waiting(kind('lab'), 'tang-1:89', t);
  assert.ok(n >= kind('lab').waiting[0] && n <= kind('lab').waiting[1]);
  assert.strictEqual(visit.waiting(kind('lab'), 'tang-1:89', t + 9 * 60000), n);
  const day = Array.from({ length: 30 }, (_, i) => visit.waiting(kind('lab'), 'tang-1:89', t + i * 600000));
  assert.ok(new Set(day).size > 1); // it does move over the day
});

test('the slow result goes first, even when the lab is busier', () => {
  const lab = { to: 'lab', kind: kind('lab'), waiting: 6 }, us = { to: 'us', kind: kind('ultrasound'), waiting: 0 };
  const walk = () => 1;
  for (const input of [[lab, us], [us, lab]]) {
    const plan = visit.order(input, walk, 'desk');
    assert.deepStrictEqual(plan.stops.map(s => s.to), ['lab', 'us']);
    assert.strictEqual(plan.tried, 2);
  }
  // lab: 1 walk + 18 wait + 5 visit = 24, ready at 84; ultrasound after: 24 + 1 + 0 + 15 = 40, ready at 55
  const plan = visit.order([us, lab], walk, 'desk');
  assert.deepStrictEqual(plan.stops.map(s => [s.doneMin, s.readyMin]), [[24, 84], [40, 55]]);
  assert.strictEqual(plan.readyMin, 84);
});

test('the cashier stays first; unknown location means no walk to the first stop', () => {
  const cashier = { to: 'cash', kind: kind('cashier'), waiting: 2, first: true };
  const plan = visit.order([{ to: 'us', kind: kind('ultrasound'), waiting: 0 }, cashier], () => 2, null);
  assert.deepStrictEqual(plan.stops.map(s => [s.to, s.walkMin]), [['cash', 0], ['us', 2]]);
});

test('permutations', () => {
  assert.strictEqual(permutations([1, 2, 3, 4]).length, 24);
  assert.deepStrictEqual(permutations([]), [[]]);
});
