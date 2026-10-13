// Visit plan for service slips ("phiếu chỉ định"): in which order to visit the rooms, and when all results are ready.
// Queues are SIMULATED (data/queue_sim.json): the hospital queue system is not connected yet.
// Model: queues stay as they are while the patient walks; each stop costs walk + wait (people ahead x minutes per
// person) + own visit; its result is ready resultMin later. The best order is the one where every result is ready
// soonest (ties: the shorter walk). A slip has 1 to 4 places, so every order is tried (at most 4! = 24).
const norm = s => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase();
const WINDOW_MS = 10 * 60 * 1000; // simulated queue lengths change every 10 minutes, so a demo stays stable

function createVisit({ kinds }) {
  const fallback = kinds[kinds.length - 1];
  const words = text => ` ${norm(text).replace(/[^a-z0-9-]+/g, ' ')} `;

  // The kind of a room from its name and the slip's place text: first keyword found, as whole words.
  function kindOf(...texts) {
    const w = words(texts.join(' '));
    return kinds.find(k => k.match.some(m => w.includes(` ${m} `))) || fallback;
  }

  // Simulated number of people waiting at a room: a stable pseudo-random number in the kind's range,
  // the same for the same room within a 10-minute window.
  function waiting(kind, key, t = Date.now()) {
    let h = 2166136261; // FNV-1a hash of room key + time window
    for (const c of `${key}|${Math.floor(t / WINDOW_MS)}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
    const [lo, hi] = kind.waiting;
    return lo + (h % (hi - lo + 1));
  }

  const waitMin = s => s.waiting * s.kind.perPatientMin;

  // stops: [{ to, kind, waiting, first? }]; first = must come first (the cashier when a slip is not paid yet).
  // walkMin(a, b): walking minutes between two rooms, a may be null (user location unknown: 0).
  // Returns { stops: [...stops in order with walkMin, waitMin, doneMin, readyMin], readyMin, tried }.
  function order(stops, walkMin, from) {
    const fixed = stops.filter(s => s.first), rest = stops.filter(s => !s.first);
    let best = null, tried = 0;
    for (const perm of permutations(rest)) {
      tried++;
      let t = 0, at = from, walk = 0, ready = 0;
      const timed = [...fixed, ...perm].map(s => {
        const w = at ? walkMin(at, s.to) : 0;
        t += w + waitMin(s) + s.kind.serviceMin;
        walk += w; at = s.to;
        ready = Math.max(ready, t + s.kind.resultMin);
        return { ...s, walkMin: Math.round(w), waitMin: waitMin(s), doneMin: Math.round(t), readyMin: Math.round(t + s.kind.resultMin) };
      });
      if (!best || ready < best.ready - 1e-9 || (Math.abs(ready - best.ready) < 1e-9 && walk < best.walk)) best = { timed, ready, walk };
    }
    return { stops: best.timed, readyMin: Math.round(best.ready), tried };
  }

  return { kindOf, waiting, order, waitMin };
}

function permutations(a) {
  if (a.length <= 1) return [a];
  return a.flatMap((x, i) => permutations([...a.slice(0, i), ...a.slice(i + 1)]).map(p => [x, ...p]));
}

module.exports = { createVisit, permutations };
