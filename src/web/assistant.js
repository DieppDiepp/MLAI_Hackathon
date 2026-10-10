// Lối Khám web: the hospital assistant chat, shown in the side panel (the bottom sheet on phones).
// Sends the conversation to POST /api/chat (backend chat.js, Gemini) and runs the action it returns on the map:
// a route to a room (shown in the 3D stack when it changes floor) or the "I am lost" help request.
// Voice: speech-to-text in (Web Speech API), replies read aloud (speechSynthesis). Both optional: best on Chrome / Android.
// Loaded before app.js; uses its globals (S, el, T, esc, actions, updateRoute, go...) only when called.
'use strict';
const Chat = { log: [], busy: false, rec: null, listening: false, heard: '' };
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
      </div>
      <div class="chat-log" id="chat-log" aria-live="polite"></div>
      <div class="chat-listen">
        <small>${esc(T('Đang nghe', 'Listening'))}</small>
        <p id="chat-heard"></p>
        <div class="bars" aria-hidden="true">${'<i></i>'.repeat(11)}</div>
        <button class="mic-big" data-action="chat-mic" aria-label="${esc(T('Dừng và gửi', 'Stop and send'))}"><span class="ms fill">mic</span></button>
        <span class="hint">${esc(T('Chạm để gửi', 'Tap to send'))}</span>
      </div>
      <form class="chat-form" id="chat-form">
        <input id="chat-input" autocomplete="off" placeholder="${esc(T('Hỏi đường, ví dụ: phòng X-quang', 'Ask the way, e.g. X-ray room'))}" aria-label="${esc(T('Câu hỏi', 'Question'))}">
        ${SpeechRec ? `<button type="button" class="chat-mic" data-action="chat-mic" aria-label="${esc(T('Nói', 'Speak'))}"><span class="ms">mic</span></button>` : ''}
        <button type="submit" class="chat-send" aria-label="${esc(T('Gửi', 'Send'))}"><span class="ms">arrow_upward</span></button>
      </form>
    </div>`;
    root = el.body.querySelector('.chat');
  }
  root.classList.toggle('listening', Chat.listening);
  $('chat-heard').textContent = Chat.heard || '…';
  const log = $('chat-log'), html = chatLogHtml();
  if (log.dataset.html !== html) { log.dataset.html = html; log.innerHTML = html; log.scrollTop = log.scrollHeight; }
}

function chatLogHtml() {
  const avatar = '<div class="chat-avatar sm"><span class="ms">assistant_navigation</span></div>';
  const items = Chat.log.map((m, i) => m.role === 'user'
    ? `<div class="msg user">${esc(m.text)}</div>`
    : `<div class="msg bot">${avatar}<div class="msg-body"><p>${typed(m)}</p>${m.action ? chatCardHtml(m, i) : ''}</div></div>`);
  if (!Chat.log.length) items.push(`<div class="msg bot">${avatar}<div class="msg-body">
      <p><b>${esc(T('Chào bạn, mình là trợ lý Lối Khám.', 'Hi, I am the Lối Khám assistant.'))}</b> ${esc(T('Bạn cần đi đâu? Nói hoặc gõ đều được.', 'Where do you need to go? Speak or type.'))}</p>
      <div class="chips wrap">${[
        [T('Chụp X-quang', 'X-ray'), 'radiology', T('Chỗ chụp X-quang ở đâu?', 'Where is the X-ray room?')],
        [T('Nhà vệ sinh gần nhất', 'Nearest toilet'), 'wc', T('Nhà vệ sinh gần nhất ở đâu?', 'Where is the nearest toilet?')],
        [T('Quầy thu ngân', 'Cashier'), 'payments', T('Quầy thu ngân ở đâu?', 'Where is the cashier?')]
      ].map(([label, icon, q]) => `<button class="chip" data-action="chat-ask" data-arg="${esc(q)}"><span class="ms sm">${icon}</span>${esc(label)}</button>`).join('')}
        <button class="chip danger" data-action="chat-ask" data-arg="${esc(T('Tôi bị lạc', 'I am lost'))}"><span class="ms sm">sos</span>${esc(T('Tôi bị lạc', 'I am lost'))}</button></div>
    </div></div>`);
  if (Chat.busy) items.push(`<div class="msg bot">${avatar}<div class="typing" aria-label="${esc(T('Đang trả lời', 'Answering'))}"><i></i><i></i><i></i></div></div>`);
  return items.join('');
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
  const r = roomOf(a.to), current = sameTarget(S.to, a.to), p = current && S.plan && !S.plan.error ? S.plan : null;
  const levels = p ? floorOf(a.to.floor).level - floorOf(p.segments[0].floor).level : 0;
  const stat = (b, s, cls = '') => `<div class="cc-stat"><b class="${cls}">${esc(b)}</b><span>${esc(s)}</span></div>`;
  return `<div class="chat-card">
      <div class="cc-row"><div class="swatch" style="background:${esc((r && r.color) || '#90a4ae')}"><span class="ms">${roomIcon(r)}</span></div>
        <div><b>${esc(roomName(r))}</b><span>${esc(floorName(a.to.floor))}${roomAlt(r) ? ' · ' + esc(roomAlt(r)) : ''}</span></div></div>
      ${p ? `<div class="cc-stats">${stat(`${p.minutes} ${T('phút', 'min')}`, T('đi bộ', 'walk'), 'green')}${stat(`${p.meters} m`, T('quãng đường', 'distance'))}${
        stat(levels ? `${levels > 0 ? '+' : ''}${levels} ${T('tầng', levels * levels > 1 ? 'floors' : 'floor')}` : T('Cùng tầng', 'Same floor'), p.transfer ? (roomOf(p.transfer.a).kind === 'elevator' ? T('thang máy', 'elevator') : T('thang bộ', 'stairs')) : T('không đổi tầng', 'no floor change'))}</div>`
        : current && S.loading ? `<div class="loading-row"><div class="spinner"></div>${esc(T('Đang vẽ đường…', 'Drawing the route…'))}</div>` : ''}
      <div class="btn-row">${p
        ? `<button class="btn btn-primary" data-action="chat-nav"><span class="ms fill md">navigation</span>${esc(T('Dẫn tôi đi', 'Take me there'))}</button>`
        : current ? '' : `<button class="btn btn-outline" data-action="chat-route" data-arg="${i}"><span class="ms md">directions</span>${esc(T('Chỉ đường lại', 'Show route again'))}</button>`}
        <button class="btn btn-outline cc-say" data-action="chat-say" data-arg="${i}" aria-label="${esc(T('Đọc lại', 'Read aloud'))}"><span class="ms md">volume_up</span></button></div>
    </div>`;
}

async function chatSend(text) {
  text = String(text || '').trim();
  if (!text || Chat.busy) return;
  if (window.speechSynthesis) speechSynthesis.cancel();
  Chat.log.push({ role: 'user', text });
  Chat.busy = true;
  const input = $('chat-input');
  if (input) input.value = '';
  renderChat();
  let res;
  try {
    const here = S.from && (isPoint(S.from) ? nearestRoom(S.from) : S.from);
    const r = await fetch(API_BASE + '/api/chat', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: Chat.log.filter(m => !m.failed).slice(-10).map(m => ({ role: m.role, text: m.text })), from: here, lang: S.lang })
    });
    res = await r.json();
    if (!r.ok) throw new Error(res.error);
  } catch (e) {
    res = { failed: true, action: null, reply: e.message === 'rate-limited'
      ? T('Bạn hỏi hơi nhanh, đợi mình một chút rồi hỏi lại nhé.', 'Too many questions at once, please wait a moment.')
      : T('Mình chưa kết nối được, bạn thử lại nhé.', 'I could not connect, please try again.') };
  }
  Chat.busy = false;
  const m = { role: 'model', text: res.reply, action: res.action, at: Date.now(), failed: res.failed };
  Chat.log.push(m);
  if (S.voice) chatSay(m.text);
  chatRun(m.action);
  renderPanel();
}

function chatRun(a) {
  if (!a) return;
  if (a.type === 'help') { if (!S.help || S.help === 'done') actions.help(); return; }
  S.live = true; S.sel = null; S.to = a.to;
  if (!S.from || sameTarget(S.from, a.to)) S.from = sameTarget(DEFAULT_FROM, a.to) ? null : DEFAULT_FROM;
  // the map flies to the answer: the 3D stack when the route changes floor, else the destination floor
  updateRoute(false).then(() => {
    if (sameTarget(S.to, a.to) && S.plan && !S.plan.error) go(S.plan.transfer ? 'all' : a.to.floor);
  });
}

// Free text, so the browser voice (not the recorded clips of voice.js). No voice for the language: stay silent.
function chatSay(text) {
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
  if (window.speechSynthesis) speechSynthesis.cancel();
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
    if (window.speechSynthesis) speechSynthesis.cancel();
    el.body.innerHTML = ''; renderPanel(); refitSoon();
  },
  'chat-ask': q => chatSend(q),
  'chat-mic': () => chatMic(),
  'chat-say': i => chatSay(Chat.log[Number(i)].text),
  'chat-route': i => chatRun(Chat.log[Number(i)].action),
  'chat-nav': () => { S.chat = false; el.body.innerHTML = ''; actions['start-nav'](); }
};

document.addEventListener('submit', e => {
  if (e.target.id !== 'chat-form') return;
  e.preventDefault();
  chatSend($('chat-input').value);
});
