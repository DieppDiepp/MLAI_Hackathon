// E3 patch for common/replay.js: same interface and limits as PDR.stepLearner, linear EMA update of k.
'use strict';
const { alpha = 0.3 } = JSON.parse(process.env.PATCH_PARAMS || '{}');
const MIN_LEG_M = 4, MIN_K = 0.3, MAX_K = 0.7;

function stepLearner(k) {
  let legs = 0;
  return {
    get k() { return k; },
    get legs() { return legs; },
    onLeg(realM, countedM) {
      if (!(realM >= MIN_LEG_M) || !(countedM > 0)) return false;
      const target = Math.min(MAX_K, Math.max(MIN_K, k * realM / countedM));
      k += alpha * (target - k);
      legs++;
      return true;
    }
  };
}
module.exports = { stepLearner };
