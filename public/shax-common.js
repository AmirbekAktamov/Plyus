// Shaxsiy o'yin: taymer ko'rinishlari, ovoz va umumiy natija jadvali
(() => {
  const css = document.createElement('style');
  css.textContent = `
.clk{text-align:center;font-weight:900;font-variant-numeric:tabular-nums;line-height:1.1}.clk.low{color:var(--red)}
.clk .num{font-size:var(--ts,58px)}.clk small{display:block;font-size:14px;color:var(--mut)}
.clk svg{width:calc(var(--ts,58px)*2);height:calc(var(--ts,58px)*2);display:block;margin:auto}
.clk .track{height:18px;background:#22306b;border-radius:99px;overflow:hidden}.clk .track i{display:block;height:100%;background:currentColor}
.grid-wrap{overflow-x:auto}.sgrid{width:auto;min-width:100%;white-space:nowrap}.sgrid td,.sgrid th{text-align:center;padding:8px}
.sgrid td:first-child,.sgrid th:first-child{position:sticky;left:0;background:var(--panel);text-align:left;max-width:40vw;overflow:hidden;text-overflow:ellipsis}
.plus{color:var(--green);font-weight:800}.minus{color:var(--red);font-weight:800}
@keyframes zkflash{0%,100%{filter:none}50%{filter:brightness(2.2)}}.zkflash{animation:zkflash .4s 2}
@media(prefers-reduced-motion:reduce){.zkflash{animation:none}}`;
  document.head.appendChild(css);
})();
const escS = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Har bir savol bo'yicha barcha + va − ballar
function scoreGrid(s, me) {
  const names = Object.keys(s.scores).sort((a, b) => s.scores[b].pts - s.scores[a].pts);
  const qs = [...new Set(s.history.map(h => h.q))].sort((a, b) => a - b);
  const cell = (n, q) => s.history.filter(h => h.name === n && h.q === q)
    .map(h => `<span class="${h.delta < 0 || (!h.delta && !h.correct) ? 'minus' : 'plus'}">${h.delta > 0 ? '+' : ''}${h.delta}${h.adj ? '*' : ''}</span>`).join(' ') || '·';
  return `<div class="grid-wrap"><table class="sgrid"><tr><th>Ism</th><th>Jami</th>${qs.map(q => `<th>${q}-s</th>`).join('')}</tr>` +
    names.map(n => `<tr><td ${n === me ? 'class="gold"' : ''}>${escS(n)}</td><td class="gold"><b>${s.scores[n].pts}</b></td>${qs.map(q => `<td>${cell(n, q)}</td>`).join('')}</tr>`).join('') +
    `</table></div>${s.history.some(h => h.adj) ? '<div class="mut">* boshlovchi qo‘lda o‘zgartirgan</div>' : ''}`;
}

// kind: digital | ring | bar | analog | sand
function drawClock(el, leftMs, durMs, kind, running, label) {
  const sec = Math.ceil(leftMs / 1000), p = durMs ? Math.max(0, Math.min(1, leftMs / durMs)) : 0;
  let h;
  if (kind === 'ring') h = `<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="44" fill="none" stroke="#22306b" stroke-width="9"/><circle cx="50" cy="50" r="44" fill="none" stroke="currentColor" stroke-width="9" pathLength="100" stroke-dasharray="${p * 100} 100" transform="rotate(-90 50 50)"/><text x="50" y="62" text-anchor="middle" font-size="34" fill="currentColor">${sec}</text></svg>`;
  else if (kind === 'analog') {
    const a = (1 - p) * 360;
    h = `<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="46" fill="#0b1230" stroke="currentColor" stroke-width="4"/>${Array.from({ length: 12 }, (_, i) => `<line x1="50" y1="8" x2="50" y2="14" stroke="currentColor" stroke-width="2" transform="rotate(${i * 30} 50 50)"/>`).join('')}<line x1="50" y1="50" x2="50" y2="15" stroke="#ffc83d" stroke-width="4" stroke-linecap="round" transform="rotate(${a} 50 50)"/><circle cx="50" cy="50" r="4" fill="#ffc83d"/></svg><small>${sec} s</small>`;
  } else if (kind === 'sand') {
    const t = 38 * p, b = 38 * (1 - p);
    h = `<svg viewBox="0 0 100 100"><defs><clipPath id="sandT"><polygon points="22,10 78,10 50,50"/></clipPath><clipPath id="sandB"><polygon points="50,50 78,90 22,90"/></clipPath></defs><rect x="0" y="${50 - t}" width="100" height="${t}" fill="#ffc83d" clip-path="url(#sandT)"/><rect x="0" y="${90 - b}" width="100" height="${b}" fill="#ffc83d" clip-path="url(#sandB)"/><path d="M22 10H78L50 50L78 90H22L50 50Z" fill="none" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/></svg><small>${sec} s</small>`;
  } else if (kind === 'bar') h = `<div class="num">${sec}</div><div class="track"><i style="width:${p * 100}%"></i></div>`;
  else h = `<div class="num">${sec}</div>`;
  if (label) h += `<small>${label}</small>`;
  if (el.dataset.h !== h) { el.dataset.h = h; el.innerHTML = h; }
  el.classList.toggle('low', running && sec <= 5);
}

let zkCtx, zkBus;
function zkAudio() {
  try {
    if (!zkCtx) { zkCtx = new (window.AudioContext || window.webkitAudioContext)(); zkBus = zkCtx.createDynamicsCompressor(); zkBus.connect(zkCtx.destination); }
    if (zkCtx.state === 'suspended') zkCtx.resume();
  } catch (e) {}
  return zkCtx;
}
document.addEventListener('pointerdown', zkAudio);
function loud(freq, dur, when = 0, type = 'square') {
  const c = zkAudio(); if (!c) return;
  const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + when;
  o.type = type; o.frequency.value = freq; o.connect(g); g.connect(zkBus);
  g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.9, t + .01);
  g.gain.setValueAtTime(.9, t + dur * .7); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
  o.start(t); o.stop(t + dur + .02);
}
const zkVibrate = p => { try { navigator.vibrate && navigator.vibrate(p); } catch (e) {} };
const zkFlash = () => { const b = document.body; b.classList.remove('zkflash'); void b.offsetWidth; b.classList.add('zkflash'); };
