// Camera arrow mode ("AR" type 1): during directions the rear camera fills the screen and one big arrow
// points the way to walk. No WebXR / ARCore and no new data: the arrow angle is the direction of the route
// piece under the blue dot (PDR tracker) minus where the phone points (S.facing, the same value as the map
// cone). So it is only as good as the compass indoors, roughly 15 to 30 degrees: it shows the way, not a door.
// Loaded before app.js; uses its globals (S, T, esc, PDR, askSensors, offRoute) at call time.
'use strict';

const Ar = { on: false, stream: null, angle: 0, noCamera: false };

async function arOpen() {
  askSensors(); // iOS: must run inside the click
  Ar.on = true; Ar.noCamera = false; Ar.angle = 0;
  $('ar').hidden = false;
  arRender();
  try {
    Ar.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
    if (!Ar.on) return arStop(); // closed while the permission prompt was open
    $('ar-video').srcObject = Ar.stream;
  } catch {
    Ar.noCamera = true; // denied or no camera: the arrow still works on a dark background
  }
  arRender();
}

function arStop() {
  if (Ar.stream) Ar.stream.getTracks().forEach(t => t.stop());
  Ar.stream = null;
}

function arClose() {
  Ar.on = false;
  arStop();
  $('ar-video').srcObject = null;
  $('ar').hidden = true;
}

// Called 4 times a second from the positioning loop in app.js.
function arRender() {
  if (!Ar.on) return;
  if (!S.nav) return arClose(); // directions ended
  const st = S.pdr ? S.pdr.state() : null, step = S.steps[S.step] || {};
  const line = S.pdr ? S.pdr.lineHeading() : null; // null at a shaft (elevator / stairs step)
  let title = step.title, sub = step.sub, icon = step.icon || 'navigation', rel = null;
  if (st && st.arrived) {
    title = T('Bạn đã đến nơi', 'You have arrived'); sub = ''; icon = 'check_circle';
  } else if (offRoute()) {
    title = T('Bạn đang đi khác tuyến', 'You left the route'); sub = T('Đang tìm đường mới…', 'Finding a new route…'); icon = 'alt_route';
  } else if (line != null && S.facing != null) {
    rel = PDR.wrap(line - S.facing);
    if (st.metersToTurn != null) {
      const m = Math.round(st.metersToTurn), right = st.nextTurn > 0;
      sub = m <= 2 ? T(right ? 'Rẽ phải' : 'Rẽ trái', right ? 'Turn right' : 'Turn left')
        : T(`${m} m nữa rẽ ${right ? 'phải' : 'trái'}`, `Turn ${right ? 'right' : 'left'} in ${m} m`);
    } else if (st.metersToEnd != null) sub = T(`Còn ${Math.round(st.metersToEnd)} m`, `${Math.round(st.metersToEnd)} m to go`);
  }
  $('ar-card').innerHTML = `<div class="bubble"><span class="ms lg">${esc(icon)}</span></div>
    <div><b>${esc(title)}</b><span>${esc(sub)}</span></div>`;
  const arrow = $('ar-arrow');
  arrow.hidden = rel == null;
  // keep the angle continuous so the CSS transition turns the short way round, never through 360
  if (rel != null) { Ar.angle += PDR.wrap(rel - Ar.angle); arrow.style.setProperty('--rel', `${Ar.angle}deg`); }
  $('ar-hint').textContent = Ar.noCamera
    ? T('Không mở được camera. Mũi tên vẫn chỉ đường.', 'Camera unavailable. The arrow still shows the way.')
    : T('Giơ máy thẳng trước mặt. Chú ý xung quanh khi đi.', 'Hold the phone upright. Watch where you walk.');
}

const arActions = { ar: () => arOpen(), 'ar-close': () => arClose() };
