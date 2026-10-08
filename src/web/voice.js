// Voice guidance during directions, same rules and clips as the Android app (VoiceGuide.kt).
// cueDetector: pure logic, picks what to say from PDR.tracker state() (voice.test.js checks it in Node).
// player: chime + clip in voice/<cue>_<vi|en>.mp3 and a short vibration. Clips are made by
// tools/gen_voice_prompts.py in the Android repo (ElevenLabs), copied here unchanged.
'use strict';
const Voice = (() => {
  const SOON_M = 5, AT_M = 1.5;
  const SLIGHT_DEG = 50;           // a turn under this is "bear left / right"
  const STRAIGHT_MIN_M = 10;       // say "go straight" only with at least this far to the next turn / end
  const STRAIGHT_EVERY_MS = 20000;
  const COOLDOWN_MS = 8000;
  const REPEATABLE = ['off_route', 'wrong_way', 'back_on_route', 'go_straight'];
  const BUZZ = ['turn_left', 'turn_right', 'slight_left', 'slight_right', 'wrong_way', 'off_route', 'arrived']; // act now

  // One call per position update. Turns: "turn left ahead" SOON_M before the corner, "turn left" at it, each once
  // per corner. Off route / wrong way / back on route: when that state starts (or ends). End of a segment:
  // endCue ("arriving", or the shaft before a floor change). While nothing else is said: "go straight" every
  // STRAIGHT_EVERY_MS on a long leg. The same repeatable cue never repeats within COOLDOWN_MS.
  function cueDetector() {
    let prev = null, segment = -1, soonSaid = -1, atSaid = -1, endSaid = false, arrivedSaid = false, lastCueMs = 0;
    const lastSaid = {};

    function pick(s, p, endCue, now) {
      if (s.offRoute) return p && p.offRoute ? null : 'off_route';
      if (s.backward) return p && p.backward ? null : 'wrong_way';
      if (p && p.backward) return 'back_on_route';
      if (s.arrived) { if (arrivedSaid) return null; arrivedSaid = true; return 'arrived'; }
      const deg = s.nextTurn, toTurn = s.metersToTurn;
      if (deg != null && toTurn != null) {
        const slight = Math.abs(deg) < SLIGHT_DEG, side = deg > 0 ? 'right' : 'left';
        if (toTurn <= AT_M && atSaid !== s.turnIndex) {
          atSaid = soonSaid = s.turnIndex;
          return (slight ? 'slight_' : 'turn_') + side;
        }
        if (toTurn <= SOON_M && soonSaid !== s.turnIndex) {
          soonSaid = s.turnIndex;
          if (slight) { atSaid = s.turnIndex; return 'slight_' + side; } // one cue is enough
          return `turn_${side}_soon`;
        }
      }
      const toEnd = s.metersToEnd;
      if (toEnd != null && toEnd <= SOON_M && (toTurn == null || toTurn > toEnd) && !endSaid && endCue) {
        endSaid = true;
        return endCue;
      }
      const ahead = toTurn ?? toEnd;
      if (ahead != null && ahead >= STRAIGHT_MIN_M && now - lastCueMs >= STRAIGHT_EVERY_MS) return 'go_straight';
      return null;
    }

    return {
      // a new route or a jump to another step: forget what was said, keep the cooldowns
      reset(now) { prev = null; segment = -1; soonSaid = atSaid = -1; endSaid = arrivedSaid = false; lastCueMs = now; },
      // a cue said from outside (start, new route): counts for the cooldowns and the "go straight" pause
      said(cue, now) { lastSaid[cue] = now; lastCueMs = now; },
      onState(s, endCue, now) {
        const p = prev;
        prev = s;
        if (s.segment !== segment) { segment = s.segment; soonSaid = atSaid = -1; endSaid = false; }
        const cue = pick(s, p, endCue, now);
        if (!cue) return null;
        if (REPEATABLE.includes(cue) && now - (lastSaid[cue] ?? -Infinity) < COOLDOWN_MS) return null;
        lastSaid[cue] = now; lastCueMs = now;
        return cue;
      }
    };
  }

  // One <audio> element for everything: iOS lets a page play sound only on an element first played inside a
  // tap, so the first cue (start, from the "Start directions" tap) unlocks it for the rest of the trip.
  function player(base = 'voice/') {
    let audio = null;
    return {
      play(cue, lang) {
        if (typeof Audio === 'undefined') return;
        audio = audio || new Audio();
        audio.onended = () => { audio.onended = null; audio.src = `${base}${cue}_${lang}.mp3`; audio.play().catch(() => {}); };
        audio.src = base + 'chime.wav'; // a newer cue cuts the one still playing
        audio.play().catch(() => {});   // blocked (no tap yet) or offline: directions go on silently
        if (BUZZ.includes(cue) && navigator.vibrate) navigator.vibrate([90, 80, 90]);
      },
      stop() { if (audio) { audio.onended = null; audio.pause(); } }
    };
  }

  return { cueDetector, player };
})();
if (typeof module === 'object') module.exports = Voice;
