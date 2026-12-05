const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
  del(k) { try { localStorage.removeItem(k); } catch (e) {} },
};
let actx, bus;
function audio() {
  try {
    if (!actx) {
      actx = new (window.AudioContext || window.webkitAudioContext)();
      bus = actx.createDynamicsCompressor(); bus.connect(actx.destination);
    }
    if (actx.state === 'suspended') actx.resume();
  } catch (e) {}
  return actx;
}
document.addEventListener('pointerdown', audio);
function tone(freq, dur, when = 0, type = 'square') {
  const c = audio(); if (!c) return;
  const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + when;
  o.type = type; o.frequency.value = freq; o.connect(g); g.connect(bus);
  g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.8, t + .01);
  g.gain.setValueAtTime(.8, t + dur * .7); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
  o.start(t); o.stop(t + dur + .02);
}
const SFX = {
  start() { tone(660, .15); tone(990, .35, .16); },
  buzz() { tone(880, .18); tone(1320, .4, .18); },
  falstart() { tone(180, .25, 0, 'sawtooth'); tone(140, .55, .28, 'sawtooth'); },
  tick(n) { tone(n <= 5 ? 1500 : 900, n <= 5 ? .14 : .05); },
  time() { tone(300, 1.1, 0, 'sawtooth'); },
  correct() { [523, 659, 784, 1047].forEach((f, i) => tone(f, .18, i * .1, 'triangle')); },
  wrong() { tone(220, .5, 0, 'sawtooth'); },
};
const vibrate = p => { try { navigator.vibrate && navigator.vibrate(p); } catch (e) {} };
function flashScreen() { const b = document.body; b.classList.remove('flash'); void b.offsetWidth; b.classList.add('flash'); }

// Holat o'zgarganda ovoz chiqaradi
function soundFor(prev, s) {
  if (!prev || prev.code !== s.code) return null;
  const f = JSON.stringify(s.flash), changed = f !== JSON.stringify(prev.flash);
  let ev = null;
  if (s.state === 'buzzed' && prev.state !== 'buzzed') ev = 'buzz';
  else if (changed && s.flash) ev = ({ correct: 'correct', wrong: 'wrong', falstart: 'falstart', time: 'time', none: 'wrong' })[s.flash.type];
  else if (s.state === 'running' && prev.state !== 'running') ev = 'start';
  if (ev) SFX[ev]();
  return ev;
}
let offset = 0, lastTick = null;
// Teskari sanoq: raqamli, aylana yoki chiziq
function drawTimer(el, s, kind, sound) {
  if (!s) return;
  const running = s.state === 'running';
  const left = running ? Math.max(0, s.deadline - (Date.now() + offset)) : 0;
  const sec = Math.ceil(left / 1000);
  const text = running ? sec : s.state === 'reading' ? s.settings.thinkSec : '—';
  const p = running ? Math.min(100, left / s.duration * 100) : s.state === 'reading' ? 100 : 0;
  const html = kind === 'ring' ? `<div class="ring"><i>${text}</i></div>`
    : kind === 'bar' ? `<div class="digits">${text}</div><div class="bar2"><i></i></div>` : `<div class="digits">${text}</div>`;
  if (el.dataset.h !== html) { el.dataset.h = html; el.innerHTML = html; }
  el.style.setProperty('--p', p + '%');
  el.classList.toggle('low', running && sec <= 5);
  if (!running) lastTick = null;
  else if (sec !== lastTick && sec > 0) { lastTick = sec; if (sound) { SFX.tick(sec); if (sec <= 5) vibrate(80); } }
}
const teamOf = (s, id) => s.teams.find(t => t.id === id);
function statusText(s) {
  const f = s.flash, n = id => teamOf(s, id)?.name || '';
  if (s.state === 'waiting') return 'O‘yin boshlanishini kutamiz';
  if (s.state === 'ended') return s.champion ? '🏆 G‘olib: ' + n(s.champion) : '🤝 Durang';
  if (s.state === 'buzzed') return '⚡ ' + n(s.winner.team) + ' javob bermoqda (' + (s.winner.ms / 1000).toFixed(2) + ' s)';
  if (f?.type === 'correct') return '✔ ' + n(f.team) + ' +' + f.points;
  if (f?.type === 'time') return '⏱ Vaqt tugadi';
  if (f?.type === 'none') return '✘ Hech kim topmadi';
  if (f?.type === 'wrong') return '✘ ' + n(f.team) + ' xato. Boshqa jamoa o‘ylasin';
  if (f?.type === 'falstart') return '🚫 Falstart: ' + n(f.team);
  return s.state === 'running' ? '🟢 VAQT KETDI' : '📖 Savol o‘qilmoqda';
}
function scoreCards(s) {
  return s.teams.map(t => {
    const hot = s.winner?.team === t.id || s.champion === t.id, lock = s.locked[t.id];
    return `<div class="score ${t.id} ${hot ? 'hot' : ''} ${lock ? 'out' : ''}"><span>${esc(t.name)}</span><b>${t.score}</b><small>${lock === 'falstart' ? 'FALSTART' : lock ? 'XATO' : ''}</small></div>`;
  }).join('');
}
// Savollar bo'yicha to'liq natijalar jadvali
function historyTable(s) {
  if (!s.history.length) return '<div class="mut">Hali natija yo‘q</div>';
  const rows = {};
  for (const h of s.history) (rows[h.q] ||= []).push(h);
  return `<table class="hist"><tr><th>Savol</th>${s.teams.map(t => `<th>${esc(t.name)}</th>`).join('')}</tr>` +
    Object.keys(rows).sort((a, b) => b - a).map(q => {
      const common = rows[q].filter(h => !h.team).map(h => h.result).join(', ');
      return `<tr><td>${q}${common ? `<div class="mut">${esc(common)}</div>` : ''}</td>` + s.teams.map(t =>
        `<td>${rows[q].filter(h => h.team === t.id).map(h => esc(h.result) + (h.points ? ` <b class="gold">${h.points > 0 ? '+' : ''}${h.points}</b>` : '')).join('<br>') || '—'}</td>`).join('') + '</tr>';
    }).join('') + `<tr><th>Jami</th>${s.teams.map(t => `<th class="gold">${t.score}</th>`).join('')}</tr></table>`;
}
