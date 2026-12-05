function parseQs(raw) {
  const t = raw.replace(/\r/g, '').replace(/[ \t]*(Javob|Qabul|Mavzu)\s*[:：]/gi, '\n$1:');
  const out = []; let topic = '', cur = null, field = 'text', m;
  for (let line of t.split('\n')) {
    line = line.trim(); if (!line || /^\d+\s*[).]?$/.test(line)) continue;
    if ((m = line.match(/^(?:\d+\s*[).]\s*)?Mavzu\s*:\s*(.*)$/i))) { topic = m[1]; cur = null; continue; }
    if ((m = line.match(/^(10|20|30|40|50)\s*(?:[.):]|-\s*savol\s*[:.]?)\s*(.*)$/i))) { cur = { topic, value: +m[1], text: m[2], answer: '', accept: '' }; out.push(cur); field = 'text'; continue; }
    if ((m = line.match(/^Javob\s*:\s*(.*)$/i)) && cur) { cur.answer = m[1]; field = 'answer'; continue; }
    if ((m = line.match(/^Qabul\s*:\s*(.*)$/i)) && cur) { cur.accept = m[1]; field = 'accept'; continue; }
    if (cur) cur[field] += (cur[field] ? ' ' : '') + line;
  }
  return out.filter(q => q.text);
}
if (typeof module !== 'undefined') module.exports = { parseQs };
