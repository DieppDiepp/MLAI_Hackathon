// Lối Khám web: the hospital assistant chat, shown in the side panel (the bottom sheet on phones).
// Sends the conversation to POST /api/chat (backend chat.js, OpenAI) and runs the action it returns on the map:
// a route to a room (shown in the 3D stack when it changes floor), the "I am lost" help request, or a visit plan
// from photos of service slips (camera button: up to 4 photos, shrunk in the browser, sent with the next message).
// Streamed (stream: true): the working steps (understanding the question, reading the notice boards, web searches
// with site icons) show above the answer while it is prepared, then fold into one line; sources show under it.
// Voice: speech-to-text in (Web Speech API, best on Chrome / Android). Replies read aloud by OpenAI text-to-speech
// (backend POST /api/tts, female voice); the browser voice (speechSynthesis) only when the server cannot answer.
// Loaded before app.js; uses its globals (S, el, T, esc, actions, updateRoute, go...) only when called.
'use strict';
const Chat = { log: [], busy: false, rec: null, listening: false, heard: '', photos: [] }; // photos: slip photos waiting to be sent
const MAX_PHOTOS = 4, PHOTO_PX = 1600; // photos are shrunk to this long side before sending (~300 kB each)
const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
const WORD_MS = 35; // reply text appears word by word, like typing

function renderChat() {
  let root = el.body.querySelector('.chat');
  if (!root || root.dataset.lang !== S.lang) {
    el.body.innerHTML = `<div class="chat" data-lang="${S.lang}">
      <div class="chat-head">
        <button class="icon-btn" data-action="close-chat" aria-label="${esc(T('Quay lại', 'Back'))}"><span class="ms" style="color:var(--ink)">arrow_back</span></button>
        <div class="chat-avatar"><span class="ms">assistant_navigation</span></div>
        <div class="chat-title"><b>${esc(T('Trợ lý Lối Khám', 'Lối Khám assistant'))}</b><span>${esc(T('Hỏi đường bằng lời hoặc gõ', 'Ask the way by voice or text'))}</span></div>
        ${compactLanguageButton()}
      </div>
      <div class="chat-log" id="chat-log" aria-live="polite"></div>
      <div class="chat-listen">
        <small>${esc(T('Đang nghe', 'Listening'))}</small>
        <p id="chat-heard"></p>
        <div class="bars" aria-hidden="true">${'<i></i>'.repeat(11)}</div>
        <button class="mic-big" data-action="chat-mic" aria-label="${esc(T('Dừng và gửi', 'Stop and send'))}"><span class="ms fill">mic</span></button>
        <span class="hint">${esc(T('Chạm để gửi', 'Tap to send'))}</span>
      </div>
      <div class="chat-tray" id="chat-tray"></div>
      <form class="chat-form" id="chat-form">
        <label class="chat-cam" aria-label="${esc(T('Chụp phiếu chỉ định', 'Photo of a service slip'))}"><span class="ms">photo_camera</span>
          <input type="file" id="chat-photo" accept="image/*" multiple hidden></label>
        <input id="chat-input" autocomplete="off" placeholder="${esc(T('Hỏi đường, giờ khám…', 'Ask the way, hours…'))}" aria-label="${esc(T('Câu hỏi', 'Question'))}">
        ${SpeechRec ? `<button type="button" class="chat-mic" data-action="chat-mic" aria-label="${esc(T('Nói', 'Speak'))}"><span class="ms">mic</span></button>` : ''}
        <button type="submit" class="chat-send" aria-label="${esc(T('Gửi', 'Send'))}"><span class="ms">arrow_upward</span></button>
      </form>
    </div>`;
    root = el.body.querySelector('.chat');
  }
  root.classList.toggle('listening', Chat.listening);
  $('chat-heard').textContent = Chat.heard || '…';
  const tray = $('chat-tray'), trayHtml = Chat.photos.length ? `<div class="tray-photos">${Chat.photos.map((p, i) =>
    `<span class="tray-photo"><img src="${p.url}" alt=""><button type="button" data-action="chat-unphoto" data-arg="${i}" aria-label="${esc(T('Bỏ ảnh', 'Remove photo'))}"><span class="ms sm">close</span></button></span>`).join('')}</div>
    <small>${esc(T('Ảnh chỉ dùng để đọc dịch vụ trên phiếu, không lưu lại. Nên che họ tên trước khi chụp.', 'Photos are only read for the services on the slip and are not kept. Cover your name if you like.'))}</small>` : '';
  if (tray.dataset.html !== trayHtml) { tray.dataset.html = trayHtml; tray.innerHTML = trayHtml; }
  const log = $('chat-log'), html = chatLogHtml();
  if (log.dataset.html !== html) { log.dataset.html = html; log.innerHTML = html; log.scrollTop = log.scrollHeight; }
}

function chatLogHtml() {
  const avatar = '<div class="chat-avatar sm"><span class="ms">assistant_navigation</span></div>';
  // `still`: already shown once, so re-rendering the log (every step event) does not replay the fade-in
  const items = Chat.log.map((m, i) => m.role === 'user'
    ? `<div class="msg user${m.shown ? ' still' : ''}">${m.photos ? `<div class="msg-photos">${m.photos.map(u => `<img src="${u}" alt="">`).join('')}</div>` : ''}${esc(m.text)}</div>`
    : `<div class="msg bot${m.shown ? ' still' : ''}">${avatar}<div class="msg-body">${thinkHtml(m, i)}${
      m.pending ? (m.steps.length ? '' : `<div class="typing" aria-label="${esc(T('Đang trả lời', 'Answering'))}"><i></i><i></i><i></i></div>`)
        : `<p>${typed(m)}</p>${sourcesHtml(m)}${m.action ? chatCardHtml(m, i) : ''}`}</div></div>`);
  if (!Chat.log.length) items.push(`<div class="msg bot">${avatar}<div class="msg-body">
      <p><b>${esc(T('Chào bạn, mình là trợ lý Lối Khám.', 'Hi, I am the Lối Khám assistant.'))}</b> ${esc(T('Hỏi đường, hỏi giờ khám, nội quy, hoặc chụp phiếu chỉ định để mình xếp lộ trình. Nói hoặc gõ đều được.', 'Ask the way, opening hours, rules, or take a photo of your service slip and I will plan your visit. Speak or type.'))}</p>
      <div class="chips wrap"><button class="chip" data-action="chat-photo"><span class="ms sm">photo_camera</span>${esc(T('Chụp phiếu chỉ định', 'Photo of a service slip'))}</button>
        <button class="chip" data-action="chat-example">${esc(T('Xem phiếu mẫu','Sample slip'))}</button>${[
        [T("Siêu âm 5–6", "Ultrasound"), "radiology", T("Siêu âm 5–6 ở đâu vậy?", "Where is ultrasound?")],
        [T('Chụp X-quang', 'X-ray'), 'radiology', T('Chỗ chụp X-quang ở đâu?', 'Where is the X-ray room?')],
        [T('Nhà vệ sinh gần nhất', 'Nearest toilet'), 'wc', T('Nhà vệ sinh gần nhất ở đâu?', 'Where is the nearest toilet?')],
        [T('Giờ thăm bệnh', 'Visiting hours'), 'schedule', T('Giờ thăm bệnh là mấy giờ?', 'What are the visiting hours?')],
        [T('Khám bảo hiểm y tế', 'Health insurance'), 'health_and_safety', T('Bệnh viện có khám bảo hiểm y tế không?', 'Does the hospital accept health insurance?')]
      ].map(([label, icon, q]) => `<button class="chip" data-action="chat-ask" data-arg="${esc(q)}"><span class="ms sm">${icon}</span>${esc(label)}</button>`).join('')}
        <button class="chip danger" data-action="chat-ask" data-arg="${esc(T('Tôi bị lạc', 'I am lost'))}"><span class="ms sm">sos</span>${esc(T('Tôi bị lạc', 'I am lost'))}</button></div>
    </div></div>`);
  Chat.log.forEach(m => { m.shown = true; if (m.steps) m.steps.forEach(s => { s.shown = true; }); });
  return items.join('');
}

// Favicon of a site, from Google's public favicon service (only the domain is sent).
const favicon = domain => `<img class="favicon" src="https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=32" alt="" loading="lazy">`;
const safeUrl = u => (/^https?:\/\//.test(u || '') ? u : '#');

// The assistant's working steps (backend chat.js `step` events): open while it works, folded into one line
// when the answer arrives; tapping the line opens it again. Like the "thinking" line of chat apps.
function thinkHtml(m, i) {
  if (!m.steps || !m.steps.length) return '';
  const open = m.open !== undefined ? m.open : m.pending;
  const searches = m.steps.filter(s => s.id.startsWith('web-')).length;
  const run = m.steps.filter(s => s.state === 'run').pop();
  const head = m.pending ? (run || m.steps[m.steps.length - 1]).title
    : searches ? T(`Đã tìm trên web ${searches} lượt`, `Searched the web ${searches} time${searches > 1 ? 's' : ''}`)
    : m.steps.some(s => s.id === 'slip') ? T('Đã đọc phiếu và xếp lộ trình', 'Read the slip and planned the visit')
    : m.steps.some(s => s.id === 'boards') ? T('Đã đọc bảng thông tin của bệnh viện', 'Read the hospital notice boards')
    : (m.steps.find(s => s.id === 'rooms') || m.steps[m.steps.length - 1]).title;
  const icon = s => s.state === 'run' ? '<div class="spinner sm"></div>' : '<span class="ms sm fill">check_circle</span>';
  return `<div class="think${open ? ' open' : ''}${m.pending ? ' live' : ''}">
      <button class="think-head" data-action="chat-think" data-arg="${i}" aria-expanded="${open}">
        ${m.pending ? '<div class="spinner sm"></div>' : '<span class="ms sm">travel_explore</span>'}<span class="think-title">${esc(head)}</span><span class="ms sm think-chev">expand_more</span></button>
      ${open ? `<ol class="think-steps">${m.steps.map(s => `<li class="${s.state}${s.shown ? ' still' : ''}">${icon(s)}<div>
        <span>${esc(s.title)}</span>${s.detail ? `<small>${esc(s.detail)}</small>` : ''}
        ${s.sites && s.sites.length ? `<div class="sites">${s.sites.map(x => `<a class="site" href="${esc(safeUrl(x.url))}" target="_blank" rel="noopener">${favicon(x.domain)}${esc(x.domain)}</a>`).join('')}</div>` : ''}
      </div></li>`).join('')}</ol>` : ''}
    </div>`;
}

// Where the answer comes from: a notice board on the hospital wall, or web pages.
function sourcesHtml(m) {
  if (!m.sources || !m.sources.length) return '';
  return `<div class="sources"><small>${esc(T('Nguồn', 'Sources'))}</small>${m.sources.map(s => s.type === 'board'
    ? `<span class="site board"><span class="ms sm">assignment</span>${esc(s.title)}</span>`
    : `<a class="site" href="${esc(safeUrl(s.url))}" target="_blank" rel="noopener" title="${esc(s.title)}">${favicon(s.domain)}${esc(s.domain)}</a>`).join('')}</div>`;
}

// Words fade in one after another. A negative delay keeps the animation in step when the log is re-rendered.
function typed(m) {
  const words = m.text.split(/\s+/), age = Date.now() - m.at;
  if (age > words.length * WORD_MS + 400) return esc(m.text);
  return words.map((w, i) => `<span class="w" style="animation-delay:${i * WORD_MS - age}ms">${esc(w)}</span>`).join(' ');
}

function chatCardHtml(m, i) {
  const a = m.action;
  if (a.type === 'help') {
    const h = S.help || 'done', row = (state, icon, text) =>
      `<div class="cc-step ${state}"><span class="ms sm${state ? ' fill' : ''}">${state === 'done' ? 'check_circle' : icon}</span>${esc(text)}</div>`;
    return `<div class="chat-card sos">
        <div class="cc-row"><div><small>${esc(T('Yêu cầu hỗ trợ', 'Help request'))}</small><b>${esc(S.from ? placeName(S.from) + ' · ' + floorName(S.from.floor) : T('Chưa rõ vị trí', 'Location unknown'))}</b></div>
          ${S.ticket ? `<span class="cc-ticket">STT ${esc(S.ticket)}</span>` : ''}</div>
        ${row(h === 'sending' ? 'now' : 'done', 'send', h === 'sending' ? T('Đang gửi tới nhân viên', 'Sending to staff') : T('Đã gửi tới nhân viên', 'Sent to staff'))}
        ${row(h === 'open' || h === 'coming' ? 'now' : h === 'done' ? 'done' : '', 'directions_walk', h === 'open' ? T('Đang chờ nhân viên nhận', 'Waiting for staff') : T('Nhân viên đang tới', 'Staff on the way'))}
        ${row(h === 'done' ? 'done' : '', 'handshake', T('Đã gặp nhân viên', 'Staff with you'))}
      </div>`;
  }
  if (a.type === 'plan') return planCardHtml(a, i);
  const r = roomOf(a.to), current = sameTarget(S.to, a.to), p = current && S.plan && !S.plan.error ? S.plan : null;
  const levels = p?.transfer ? Math.sign(floorOf(a.to.floor).level - floorOf(p.segments[0].floor).level) : 0;
  const stat = (b, s, cls = '') => `<div class="cc-stat"><b class="${cls}">${esc(b)}</b><span>${esc(s)}</span></div>`;
  return `<div class="chat-card">
      <div class="cc-row"><div class="swatch" style="background:${esc((r && r.color) || '#90a4ae')}"><span class="ms">${roomIcon(r)}</span></div>
        <div><b>${esc(T(a.alias,a.alias_en)||roomName(r))}</b><span>${esc(floorName(a.to.floor))}</span></div></div>
      ${p ? `<div class="cc-stats">${stat(`${p.minutes} ${T('phút', 'min')}`, T('đi bộ', 'walk'), 'green')}${stat(`${p.meters} m`, T('quãng đường', 'distance'))}${
        stat(levels ? `${levels > 0 ? '+' : ''}${levels} ${T('tầng', levels * levels > 1 ? 'floors' : 'floor')}` : T('Cùng tầng', 'Same floor'), p.transfer ? (roomOf(p.transfer.a).kind === 'elevator' ? T('thang máy', 'elevator') : T('thang bộ', 'stairs')) : T('không đổi tầng', 'no floor change'))}</div>`
        : current && S.loading ? `<div class="loading-row"><div class="spinner"></div>${esc(T('Đang vẽ đường…', 'Drawing the route…'))}</div>` : ''}
      ${p?.gaps?.length ? routeWarnings(p) : ""}
      <div class="btn-row">${p
        ? `<button class="btn btn-primary" data-action="chat-nav"><span class="ms fill md">navigation</span>${esc(T('Dẫn tôi đi', 'Take me there'))}</button>`
        : current ? '' : `<button class="btn btn-outline" data-action="chat-route" data-arg="${i}"><span class="ms md">directions</span>${esc(T('Chỉ đường lại', 'Show route again'))}</button>`}
        <button class="btn btn-outline cc-say" data-action="chat-say" data-arg="${i}" aria-label="${esc(T('Đọc lại', 'Read aloud'))}"><span class="ms md">volume_up</span></button></div>
    </div>`;
}

// Visit plan from service slip photos (backend slip.js): the stops in the suggested order, each with its
// simulated queue, and when all results are ready. The map shows the route to the current stop (a.cur);
// "Next stop" moves on. Queue numbers are simulated, and the card says so.
function planCardHtml(a, i) {
  if(a.pendingReview)return `<div class="slip-check"><b>✓　${esc(a.sample?T('Phiếu chỉ định mẫu','Sample slip'):T('Đã đọc phiếu chỉ định','Slip read'))}</b>
    <p>${esc(T('Bạn kiểm tra lại các điểm đến trước khi bắt đầu nhé.','Check your stops before you start.'))}</p>
    <div class="chat-card"><ol>${a.stops.map((s,k)=>`<li><i>${k+1}</i><div><b>${esc(T(s.alias,s.alias_en)||roomName(roomOf(s.to)))}</b><small>${esc(floorName(s.to.floor))} · ${esc(T(s.place,s.place_en)||roomName(roomOf(s.to)))}</small></div></li>`).join('')}</ol>
    <button class="btn btn-primary" data-action="chat-confirm" data-arg="${i}">${esc(T('Xác nhận lộ trình','Confirm route'))}</button></div></div>`;
  const cur = a.cur || 0, stop = a.stops[cur], last = cur === a.stops.length - 1;
  if(a.sample)return `<div class="chat-card"><b>${esc(T(stop.alias,stop.alias_en))} · ${esc(floorName(stop.to.floor))}</b>
    <small>${esc(T(stop.place,stop.place_en))}</small>
    ${sameTarget(S.to,stop.to)&&S.plan&&!S.plan.error?routeWarnings(S.plan)+'<button class="btn btn-primary" data-action="chat-nav">'+esc(T('Dẫn tôi đi','Take me there'))+'</button>':'<button class="btn btn-outline" data-action="chat-route" data-arg="'+i+'">'+esc(T('Chỉ đường','Directions'))+'</button>'}
    ${last?'':`<button class="btn btn-outline" data-action="chat-next" data-arg="${i}">${esc(T('Sang điểm tiếp theo','Next stop'))}</button>`}</div>`;
  const clock = ms => new Date(ms).toLocaleTimeString(S.lang === 'en' ? 'en-GB' : 'vi-VN', { hour: '2-digit', minute: '2-digit' });
  const routed = sameTarget(S.to, stop.to) && S.plan && !S.plan.error;
  const queue = s => (s.waitMin < 1 ? T('Không phải chờ', 'No wait')
    : T(`${s.waiting} người chờ · ~${s.waitMin} phút`, `${s.waiting} waiting · ~${s.waitMin} min`));
  const svc = s => (s.services.length > 1 ? T(`${s.services.length} dịch vụ: `, `${s.services.length} services: `) : '') + s.services.join(' · ');
  return `<div class="chat-card plan">
      <div class="plan-head"><div><small>${esc(T('Lộ trình gợi ý', 'Suggested visit'))}</small>
        <b>${esc(T(`${a.stops.length} nơi · đủ kết quả ${clock(a.readyAt)}`, `${a.stops.length} stop${a.stops.length > 1 ? 's' : ''} · results by ${clock(a.readyAt)}`))}</b></div>
        ${a.simulated ? `<span class="tag">${esc(T('Hàng chờ giả lập', 'Simulated queues'))}</span>` : ''}</div>
      <ol class="plan-stops">${a.stops.map((s, k) => `<li class="${k < cur ? 'done' : k === cur ? 'now' : ''}">
          <span class="plan-num">${k < cur ? '<span class="ms sm">check</span>' : k + 1}</span>
          <div class="plan-body">
            <div class="plan-title"><b>${esc(roomName(roomOf(s.to)))}</b><time>${esc(T('xong', 'done'))} ${clock(s.doneAt)}</time></div>
            <div class="plan-meta">${esc(floorName(s.to.floor))}<span class="pill${s.waitMin < 1 ? ' free' : ''}">${esc(queue(s))}</span></div>
            ${s.services.length ? `<small class="plan-svc">${esc(svc(s))}</small>` : ''}
          </div></li>`).join('')}</ol>
      ${a.back ? `<div class="plan-ready"><span class="ms sm">assignment_return</span>${esc(T(`Có đủ kết quả thì quay lại ${a.back}`, `With all results, go back to ${a.back}`))}</div>` : ''}
      <div class="plan-actions">${routed
        ? `<button class="btn btn-primary" data-action="chat-nav"><span class="ms fill md">navigation</span>${esc(T(`Dẫn tôi tới điểm ${cur + 1}`, `Take me to stop ${cur + 1}`))}</button>`
        : `<button class="btn btn-outline" data-action="chat-route" data-arg="${i}"><span class="ms md">directions</span>${esc(T(`Chỉ đường tới điểm ${cur + 1}`, `Route to stop ${cur + 1}`))}</button>`}
        <div class="btn-row">${last ? '' : `<button class="btn btn-outline" data-action="chat-next" data-arg="${i}"><span class="ms md">skip_next</span>${esc(T('Sang điểm tiếp theo', 'Next stop'))}</button>`}
          <button class="btn btn-outline cc-say" data-action="chat-say" data-arg="${i}" aria-label="${esc(T('Đọc lại', 'Read aloud'))}"><span class="ms md">volume_up</span></button></div>
      </div>
    </div>`;
}

// A picked photo, shrunk so the long side is PHOTO_PX: { url } shows it in the chat, { data } is sent.
async function shrinkPhoto(file) {
  const img = await createImageBitmap(file);
  const k = Math.min(1, PHOTO_PX / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  const blob = await new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.82));
  return { url: URL.createObjectURL(blob), data: c.toDataURL('image/jpeg', 0.82) };
}

async function chatAddPhotos(files) {
  for (const f of [...files].slice(0, MAX_PHOTOS - Chat.photos.length)) {
    try { Chat.photos.push(await shrinkPhoto(f)); } catch { /* not an image the browser can read: skip it */ }
  }
  renderChat();
}

async function chatSend(text) {
  text = String(text || '').trim();
  if ((!text && !Chat.photos.length) || Chat.busy) return;
  // Slip photos go with this message only; the history keeps the text.
  const photos = Chat.photos;
  Chat.photos = [];
  if (!text) text = T('Mình nên đi đâu trước?', 'Where should I go first?');
  chatUnlock();
  chatHush();
  Chat.log.push({ role: 'user', text, photos: photos.length ? photos.map(p => p.url) : null });
  Chat.busy = true;
  const input = $('chat-input');
  if (input) input.value = '';
  const history = Chat.log.filter(m => !m.failed).slice(-10).map(m => ({ role: m.role, text: m.text }));
  // The answer bubble exists from the start: it shows the working steps until the answer arrives.
  const m = { role: 'model', text: '', steps: [], pending: true };
  Chat.log.push(m);
  // A unique map label can be looked up without sending anything to a model.
  if (!photos.length) {
    const key = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/đ/g,'d').replace(/[^a-z0-9]+/g,' ').trim();
    const term = key(text).replace(/^(chi duong den |dan toi den |cho toi hoi |where is |take me to )/,'').replace(/ (o dau|nam o dau|o tang nao)$/,'');
    const ultrasound=/^(khu )?sieu am 5 6( o dau( vay)?)?$/.test(term) || /^ultrasound( 5 6)?$/.test(term);
    const hits = S.floors.flatMap(f=>f.data.rooms.filter(r=>ultrasound?f.id==='ham'&&r.zoneId==='cd':[r.name,r.name_en].some(n=>n && (key(n)===term || key(n.split(',')[0])===term))).map(r=>({floor:f.id,id:r.id})));
    if (hits.length===1 && term.length>=3) {
      const to=hits[0], place=roomName(roomOf(to));
      const answer = ultrasound
        ? T('Khu Siêu âm 5–6 ở tầng hầm Tháp B. Bản đồ dẫn đến dãy siêu âm, chưa xác định cửa phòng.',
            'Ultrasound is in the basement of Tower B. The map leads to the ultrasound wing. The exact door is unconfirmed.')
        : T(place+' ở '+floorName(to.floor).toLowerCase()+', Tháp B. Bạn xem vị trí trên bản đồ nhé.',
            place+' · '+floorName(to.floor)+', Tower B. See the map for directions.');
      Object.assign(m,{pending:false,at:Date.now(),text:answer, action:{type:'route',to,
        ...(ultrasound && {alias:'Siêu âm 5–6',alias_en:'Ultrasound 5–6'})}});
      Chat.busy=false;
      chatRun(m.action);
      renderChat();
      return;
    }
  }
  renderChat();
  const redraw = () => { if (S.chat) renderChat(); };
  let res;
  try {
    const here = S.from && (isPoint(S.from) ? nearestRoom(S.from) : S.from);
    const r = await fetch(API_BASE + '/api/chat', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: history, from: here, lang: S.lang, stream: true, images: photos.length ? photos.map(p => p.data) : undefined })
    });
    // Errors before the stream starts (400, 429, 503) come back as plain JSON.
    if (!/event-stream/.test(r.headers.get('Content-Type') || '')) {
      res = await r.json();
      if (!r.ok) throw new Error(res.error);
    } else {
      for await (const { event, data } of chatEvents(r.body)) {
        if (event === 'step') {
          const i = m.steps.findIndex(s => s.id === data.id);
          if (i >= 0) m.steps[i] = { ...data, shown: true }; else m.steps.push(data);
          redraw();
        } else if (event === 'answer') res = data;
        else if (event === 'error') throw new Error(data.error);
      }
      if (!res) throw new Error('no-answer');
    }
  } catch (e) {
    res = { failed: true, action: null, reply: e.message === 'rate-limited'
      ? T('Bạn hỏi hơi nhanh, đợi mình một chút rồi hỏi lại nhé.', 'Too many questions at once, please wait a moment.')
      : T('Mình chưa kết nối được, bạn thử lại nhé.', 'I could not connect, please try again.') };
  }
  Chat.busy = false;
  Object.assign(m, { pending: false, text: res.reply, action: res.action, sources: res.sources || [], at: Date.now(), failed: res.failed });
  if (S.voice) chatSay(m);
  if(m.action?.type==='plan')m.action.pendingReview=true;
  else chatRun(m.action);
  renderPanel();
}

// Server-sent events from a fetch body: yields { event, data } for each block.
async function* chatEvents(body) {
  const reader = body.getReader(), dec = new TextDecoder();
  let buf = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf('\n\n')) >= 0) {
      const block = buf.slice(0, i);
      buf = buf.slice(i + 2);
      const event = (/^event: (.*)$/m.exec(block) || [])[1], data = (/^data: (.*)$/m.exec(block) || [])[1];
      if (event && data) yield { event, data: JSON.parse(data) };
    }
  }
}

function chatRun(a) {
  if (!a) return;
  if (a.type === 'help') { if (!S.help || S.help === 'done') actions.help(); return; }
  if (a.type === 'plan') return chatRun({ type: 'route', to: a.stops[a.cur || 0].to }); // the current stop
  S.live = true; S.sel = null; S.to = a.to;
  if (!S.from || sameTarget(S.from, a.to)) S.from = sameTarget(DEFAULT_FROM, a.to) ? null : DEFAULT_FROM;
  // the map flies to the answer: the 3D stack when the route changes floor, else the destination floor
  updateRoute(false).then(() => {
    if (sameTarget(S.to, a.to) && S.plan && !S.plan.error) go(a.to.floor);
  });
}

// Replies are free text, so they are read by text-to-speech, not the recorded clips of voice.js.
// One <audio> element for all replies: iPhones only play sound started by a tap, so a tap (send, mic, read again)
// plays a silent clip on it first (chatUnlock) and later replies can play on the same element.
const SILENT_WAV = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';
Chat.audio = new Audio();
Chat.sayId = 0; // bumped by every new reply or stop: an older reply that finishes loading late stays silent

function chatUnlock() {
  if (Chat.unlocked) return;
  Chat.unlocked = true;
  Chat.audio.src = SILENT_WAV;
  Chat.audio.play().catch(() => {});
}

function chatHush() {
  Chat.sayId++;
  Chat.audio.pause();
  if (window.speechSynthesis) speechSynthesis.cancel();
}

// Reads message m aloud. The audio is kept on the message, so "read again" plays at once without a new request.
async function chatSay(m) {
  if (!m || !m.text) return;
  chatHush();
  const id = Chat.sayId;
  try {
    if (!m.audio || m.audioLang !== S.lang) {
      const r = await fetch(API_BASE + '/api/tts', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: m.text, lang: S.lang })
      });
      if (!r.ok) throw new Error('tts ' + r.status);
      m.audio = URL.createObjectURL(await r.blob());
      m.audioLang = S.lang;
    }
    if (id !== Chat.sayId) return;
    Chat.audio.src = m.audio;
    await Chat.audio.play();
  } catch (e) {
    if (id === Chat.sayId) browserSay(m.text);
  }
}

// Fallback: the browser voice. No voice for the language: stay silent.
function browserSay(text) {
  if (!window.speechSynthesis || !text) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = S.lang === 'vi' ? 'vi-VN' : 'en-US';
  const v = speechSynthesis.getVoices().find(x => x.lang.replace('_', '-').toLowerCase().startsWith(S.lang));
  if (!v && S.lang === 'vi') return;
  if (v) u.voice = v;
  speechSynthesis.speak(u);
}

function chatMic() {
  if (Chat.listening) { if (Chat.rec) Chat.rec.stop(); return; }
  if (!SpeechRec) return;
  chatUnlock();
  chatHush();
  const rec = Chat.rec = new SpeechRec();
  rec.lang = S.lang === 'vi' ? 'vi-VN' : 'en-US';
  rec.interimResults = true;
  Chat.listening = true; Chat.heard = '';
  rec.onresult = e => {
    Chat.heard = [...e.results].map(x => x[0].transcript).join('');
    const n = $('chat-heard');
    if (n) n.textContent = Chat.heard;
  };
  rec.onerror = () => {}; // no permission / no speech: onend still runs and closes the listening view
  rec.onend = () => {
    Chat.listening = false; Chat.rec = null;
    if (!S.chat) return; // chat closed while listening
    renderChat();
    if (Chat.heard.trim()) chatSend(Chat.heard);
  };
  rec.start();
  renderChat();
}

const chatActions = {
  chat: () => { S.chat = true; S.search = null; S.sel = null; el.panel.classList.remove('collapsed'); el.body.innerHTML = ''; renderPanel(); },
  'close-chat': () => {
    S.chat = false;
    if (Chat.rec) { Chat.heard = ''; Chat.rec.abort(); }
    chatHush();
    el.body.innerHTML = ''; renderPanel(); refitSoon();
  },
  'chat-example': () => {
    if(Chat.busy||Chat.photos.length)return;
    const stops=[['ham','cd','Siêu âm 5–6','Dãy siêu âm, vị trí ước tính','Ultrasound 5–6','Ultrasound wing, approximate location'],
      ['g1','g-r19','Nội tổng quát 2','G2.2.19','General Medicine 2','G2.2.19']]
      .map(([floor,zone,alias,place,alias_en,place_en])=>({to:{floor,id:floorOf(floor)?.data.rooms.find(r=>r.zoneId===zone)?.id},alias,place,alias_en,place_en}));
    if(stops.some(s=>s.to.id==null))return;
    Chat.log.push({role:'user',text:T('Tôi nên đi thế nào?','Where should I go?')},
      {role:'model',text:'',at:0,action:{type:'plan',sample:true,pendingReview:true,stops}});
    renderChat();go('g1');
  },
  'chat-confirm': i => {
    const action=Chat.log[Number(i)].action;
    action.pendingReview=false;
    chatRun(action);renderChat();
  },
  'chat-ask': q => chatSend(q),
  'chat-mic': () => chatMic(),
  'chat-say': i => { chatUnlock(); chatSay(Chat.log[Number(i)]); },
  'chat-route': i => chatRun(Chat.log[Number(i)].action),
  // next stop: the user is at the current one now, so the route starts there
  'chat-next': i => { const a = Chat.log[Number(i)].action; S.from = a.stops[a.cur || 0].to; a.cur = Math.min((a.cur || 0) + 1, a.stops.length - 1); chatRun(a); renderPanel(); },
  'chat-photo': () => $('chat-photo').click(),
  'chat-unphoto': i => { Chat.photos.splice(Number(i), 1); renderChat(); },
  'chat-think': i => { const m = Chat.log[Number(i)]; m.open = !(m.open !== undefined ? m.open : m.pending); renderChat(); },
  'chat-nav': () => { chatHush(); S.chat = false; el.body.innerHTML = ''; actions['start-nav'](); }
};

document.addEventListener('change', e => {
  if (e.target.id !== 'chat-photo') return;
  chatAddPhotos(e.target.files);
  e.target.value = ''; // picking the same photo again still fires change
});

document.addEventListener('submit', e => {
  if (e.target.id !== 'chat-form') return;
  e.preventDefault();
  chatSend($('chat-input').value);
});
