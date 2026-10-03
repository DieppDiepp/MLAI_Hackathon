// Run: npm test. One end-to-end pass over the patient <-> doctor flow in live.js.
const test = require('node:test');
const assert = require('node:assert');
const http = require('http');
const WebSocket = require('ws');
const { attachLive } = require('./live');

// Collects every message a socket receives; next(type) waits for the next one of that type.
function client(url) {
  const ws = new WebSocket(url), inbox = [], waiters = [];
  ws.on('message', raw => { inbox.push(JSON.parse(raw)); flush(); });
  function flush() {
    for (const w of [...waiters]) {
      const i = inbox.findIndex(m => m.type === w.type);
      if (i >= 0) { waiters.splice(waiters.indexOf(w), 1); w.resolve(inbox.splice(i, 1)[0]); }
    }
  }
  ws.next = type => new Promise(resolve => { waiters.push({ type, resolve }); flush(); });
  ws.ready = new Promise(r => ws.on('open', r));
  return ws;
}

test('patient state and help request reach the doctor, doctor reply reaches the patient', async () => {
  const server = http.createServer();
  attachLive(server);
  await new Promise(r => server.listen(0, r));
  const base = `ws://localhost:${server.address().port}/live`;

  const doc = client(`${base}?role=doctor`);
  assert.deepStrictEqual((await doc.next('snapshot')).patients, []);

  const pat = client(`${base}?role=patient&id=abc`);
  await pat.ready;
  assert.strictEqual((await pat.next('help')).status, null);
  await doc.next('patient');

  pat.send(JSON.stringify({ type: 'state', from: { floor: 'tang-2', id: 48 }, at: { floor: 'tang-2', id: 48 }, nav: true, step: 0, steps: 3, title: 'x', pos: { floor: 'tang-2', x: 'bad' }, heading: -90, evil: 1 }));
  const s = (await doc.next('patient')).patient;
  assert.deepStrictEqual(s.state.at, { floor: 'tang-2', id: 48 });
  assert.strictEqual(s.state.pos, null);
  assert.strictEqual(s.state.heading, 270);
  assert.strictEqual(s.state.evil, undefined);

  pat.send('{"type":"help"}');
  assert.strictEqual((await doc.next('patient')).patient.help, 'open');
  assert.strictEqual((await pat.next('help')).status, 'open');

  doc.send('{"type":"ack","id":"abc"}');
  assert.strictEqual((await pat.next('help')).status, 'coming');
  assert.strictEqual((await doc.next('patient')).patient.help, 'coming');

  // An open request survives the patient disconnecting.
  pat.close();
  assert.strictEqual((await doc.next('patient')).patient.online, false);

  doc.send('{"type":"done","id":"abc"}');
  assert.strictEqual((await doc.next('gone')).id, 'abc');

  doc.close();
  server.close();
});
