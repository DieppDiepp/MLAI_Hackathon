// Room renames made from the CRM. The floor files (data/tang-*.json) stay untouched: the pipeline
// rewrites them (sync_backend.py) and every deploy runs `git reset --hard`. Renames live in a separate,
// gitignored file, data/overrides.json: { "tang-2": { "40": { "name": "...", "name_en": "...", "was": "..." } } },
// applied on top of the floor data at startup and after each edit. `was` is the name in the floor file
// at rename time: room ids are array indexes, so after the pipeline regenerates a floor, id 40 may be
// another room. A rename whose `was` no longer matches is skipped (logged), never applied to the wrong room.
// ponytail: no auth (demo, decision D39); anyone who can reach the API can rename a room.
const fs = require('fs');

const MAX_LEN = 120;
const clean = v => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, MAX_LEN) : '');

function createRooms(floors, file) {
  // Original names from the floor files, so a rename can be undone.
  const base = new Map();
  for (const f of floors) f.data.rooms.forEach((r, i) => base.set(`${f.id}:${i}`, { name: r.name, name_en: r.name_en }));

  let overrides = {};
  try { overrides = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* no renames yet */ }

  const roomAt = (floorId, id) => {
    const f = floors.find(x => x.id === floorId);
    return f && Number.isInteger(id) ? f.data.rooms[id] : undefined;
  };
  const apply = (floorId, id) => {
    const r = roomAt(floorId, id), { name, name_en } = (overrides[floorId] || {})[id] || {};
    Object.assign(r, base.get(`${floorId}:${id}`), name && { name, name_en });
    if (!r.name_en) delete r.name_en; // '' in overrides = English name removed
  };
  const save = () => {
    fs.writeFileSync(file + '.tmp', JSON.stringify(overrides, null, 1));
    fs.renameSync(file + '.tmp', file); // atomic: a crash never leaves a half-written file
  };

  for (const [floorId, rooms] of Object.entries(overrides))
    for (const [id, o] of Object.entries(rooms)) {
      const b = base.get(`${floorId}:${id}`);
      if (b && b.name === o.was) apply(floorId, +id);
      else console.warn(`overrides: skip ${floorId}:${id} "${o.name}", room in floor file is no longer "${o.was}"`);
    }

  return {
    // Returns { room } or { error }. An empty name_en means "no English name".
    rename(floorId, id, body) {
      const r = roomAt(floorId, id);
      if (!r) return { error: 'not-found' };
      const name = clean(body && body.name), name_en = clean(body && body.name_en);
      if (!name) return { error: 'name-required' };
      (overrides[floorId] ||= {})[id] = { name, name_en, was: base.get(`${floorId}:${id}`).name };
      save();
      apply(floorId, id);
      return { room: r };
    },
    reset(floorId, id) {
      const r = roomAt(floorId, id);
      if (!r) return { error: 'not-found' };
      if (overrides[floorId]) delete overrides[floorId][id];
      save();
      apply(floorId, id);
      return { room: r };
    }
  };
}

module.exports = { createRooms };
