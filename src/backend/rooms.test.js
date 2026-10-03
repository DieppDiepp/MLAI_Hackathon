// Run: npm test. Rename, reset, survive a restart, never land on the wrong room after the floor file changes.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createRooms } = require('./rooms');

const floors = (names = ['PHÒNG KHÁM NỘI', 'VỆ SINH']) =>
  [{ id: 'tang-2', data: { rooms: names.map(name => ({ name, name_en: 'EN ' + name, polygon: [] })) } }];

test('rename, restart, reset', () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'rooms-')), 'overrides.json');
  const fl = floors();
  const rooms = createRooms(fl, file);

  assert.deepStrictEqual(rooms.rename('tang-2', 0, { name: '  Phòng   siêu âm ', name_en: '' }).room.name, 'Phòng siêu âm');
  assert.strictEqual('name_en' in fl[0].data.rooms[0], false);
  assert.deepStrictEqual(rooms.rename('tang-2', 0, { name: ' ' }), { error: 'name-required' });
  assert.deepStrictEqual(rooms.rename('tang-9', 0, { name: 'x' }), { error: 'not-found' });
  assert.deepStrictEqual(rooms.rename('tang-2', 1.5, { name: 'x' }), { error: 'not-found' });

  // restart: the rename comes back from the file
  const fl2 = floors();
  createRooms(fl2, file);
  assert.strictEqual(fl2[0].data.rooms[0].name, 'Phòng siêu âm');

  // floor file regenerated, id 0 is now another room: rename is not applied
  const fl3 = floors(['VỆ SINH', 'PHÒNG KHÁM NỘI']);
  createRooms(fl3, file);
  assert.strictEqual(fl3[0].data.rooms[0].name, 'VỆ SINH');

  const back = createRooms(floors(), file).reset('tang-2', 0).room;
  assert.deepStrictEqual([back.name, back.name_en], ['PHÒNG KHÁM NỘI', 'EN PHÒNG KHÁM NỘI']);
});
