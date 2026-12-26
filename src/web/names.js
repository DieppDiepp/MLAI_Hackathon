// Room naming shared by the patient map (app.js) and the doctor CRM (crm.html), so both show the same text.
'use strict';

const VOWELS = /[AEIOUYĂÂÊÔƠƯÁÀẢÃẠÉÈẺẼẸÍÌỈĨỊÓÒỎÕỌÚÙỦŨỤÝỲỶỸỴẮẰẲẴẶẤẦẨẪẬẾỀỂỄỆỐỒỔỖỘỚỜỞỠỢỨỪỬỮỰ]/i;
// "PHÒNG KHÁM NỘI" -> "Phòng khám nội". Short codes without vowels (e.g. "CT") keep their case.
const sentence = s => (s || '').trim().split(/\s+/).map((w, i) => {
  if (w.length <= 3 && !VOWELS.test(w)) return w;
  const l = w.toLocaleLowerCase('vi');
  return i === 0 ? l.charAt(0).toLocaleUpperCase('vi') + l.slice(1) : l;
}).join(' ');

const isShaft = r => r && (r.kind === 'elevator' || r.kind === 'stair');

// Display name of a room in 'vi' or 'en'. Elevators get their short code ("Thang máy EF"). '' when unnamed.
function roomTitle(r, lang) {
  if (!r) return '';
  const raw = lang === 'en' && r.name_en ? r.name_en : r.name;
  // Preserve bilingual catalog spelling, e.g. EEG, BHYT and G2.2.19.
  if (r.name_en && r.zoneId) return raw.trim();
  if (!isShaft(r)) return sentence(raw);
  const suf = r.kind === 'elevator' && r.link ? r.link.replace(/^elevator-/, '') : '';
  return sentence(raw) + (suf && suf.length <= 3 ? ' ' + suf : '');
}
