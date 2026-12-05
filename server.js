const express = require('express'), http = require('http'), os = require('os'), fs = require('fs'), path = require('path');
const { Server } = require('socket.io');
process.on('uncaughtException', e => console.error('ERR', e));
process.on('unhandledRejection', e => console.error('REJ', e));
const app = express(), server = http.createServer(app), io = new Server(server);
app.use(express.static(path.join(__dirname, 'public')));
app.use('/pdfjs', express.static(path.join(__dirname, 'node_modules/pdfjs-dist/build')));
const SAVE = path.join(__dirname, 'saves'); fs.mkdirSync(SAVE, { recursive: true });

const DEF = { values: '10,20,30,40,50', timerSec: 7, retimerSec: 5, maxAttempts: 3, penaltyPct: 100, answerSec: 3,
  autoNextDelay: 2, maxPlayers: 40, earlyBuzz: true, reopenAfterWrong: true, autoNext: true,
  soundHost: true, soundPlayers: true, vibrate: true };
const PRESETS = {
  official: { timerSec: 7, retimerSec: 5, answerSec: 3, maxAttempts: 3, earlyBuzz: true, penaltyPct: 100 },
  simple:   { timerSec: 10, retimerSec: 10, answerSec: 0, maxAttempts: 3, earlyBuzz: true, penaltyPct: 100 } };
const games = {}, fails = {};
app.set('trust proxy', true);
app.get('/health', (q, r) => r.send('ok'));
require('./breyn')(app, io, __dirname);
app.get('/join/:code', (q, r) => r.redirect('/?code=' + encodeURIComponent(q.params.code)));
app.get('/qr/:code', async (q, r) => {
  try { const QR = require('qrcode'); r.type('svg').send(await QR.toString(location(q) + '/join/' + q.params.code, { type: 'svg', margin: 1 })); }
  catch (e) { r.status(404).end(); }
});
const location = q => q.protocol + '://' + q.get('host');
const cyc = g => String(g.settings.values).split(',').map(Number).filter(n => n > 0);
const value = g => g.valueOverride ?? g.qValues[g.q - 1] ?? (cyc(g).length ? cyc(g)[(g.q - 1) % cyc(g).length] : 10);
const rnd = () => Math.random().toString(36).slice(2);

for (const f of fs.readdirSync(SAVE)) if (f.endsWith('.json')) try {
  const d = JSON.parse(fs.readFileSync(path.join(SAVE, f)));
  d.blocked = new Set(d.blocked); d.undo = []; d.touched = Date.now();
  Object.values(d.players).forEach(p => { p.online = false; p.sid = null; p.uid = p.uid || rnd(); });
  if (d.state === 'timer') d.state = 'reading';
  games[d.code] = d;
} catch (e) {}

function save(g) {
  clearTimeout(g.sv);
  g.sv = setTimeout(() => {
    const { sv, t, nt, undo, ...rest } = g;
    try { fs.writeFileSync(path.join(SAVE, g.code + '.json'), JSON.stringify({ ...rest, blocked: [...g.blocked] })); } catch (e) {}
  }, 300);
}
function pub(g) {
  g.touched = Date.now();
  io.to(g.code).emit('state', {
    code: g.code, format: g.format, gname: g.gname, state: g.state, q: g.q, total: g.total, value: value(g), winner: g.winner, reactionMs: g.reactionMs,
    scores: g.scores, blocked: [...g.blocked], settings: g.settings, history: g.history.slice(-1000), duration: g.deadline ? g.deadline - g.openedAt : 0,
    deadline: g.deadline, answerDeadline: g.answerDeadline, attempts: g.attempts, flash: g.flash, now: Date.now(),
    canUndo: g.undo.length > 0,
    players: Object.values(g.players).map(p => ({ id: p.uid, name: p.name, online: p.online })),
  });
  io.to(g.code + ':H').emit('hostSecret', { code: g.code, players: Object.entries(g.players).map(([pid, p]) => ({ id: pid, name: p.name })) });
  save(g);
}
const snap = g => { g.undo.push(JSON.stringify({ scores: g.scores, blocked: [...g.blocked], state: g.state, q: g.q,
  valueOverride: g.valueOverride, winner: g.winner, attempts: g.attempts, history: g.history, flash: g.flash })); if (g.undo.length > 60) g.undo.shift(); };
const clr = g => { clearTimeout(g.t); clearTimeout(g.nt); g.deadline = 0; g.answerDeadline = 0; };

function startTimer(g, sec = g.settings.timerSec) {
  clr(g); g.state = 'timer'; g.openedAt = Date.now(); g.deadline = g.openedAt + sec * 1000;
  g.t = setTimeout(() => {
    if (g.state !== 'timer') return;
    g.state = 'done'; g.deadline = 0; g.flash = { none: true };
    if (g.settings.autoNext) g.nt = setTimeout(() => { snap(g); nextQ(g); pub(g); }, g.settings.autoNextDelay * 1000);
    pub(g);
  }, sec * 1000);
}
function gotoQ(g, n) {
  clr(g); g.q = Math.max(1, n); g.valueOverride = null; g.blocked.clear(); g.attempts = 0;
  g.winner = null; g.reactionMs = null; g.flash = null; g.state = 'reading'; g.openedAt = Date.now();
}
function nextQ(g) { if (g.total && g.q >= g.total) { clr(g); g.state = 'ended'; g.winner = null; } else gotoQ(g, g.q + 1); }
function judge(g, ok) {
  if (g.state !== 'buzzed' || !g.winner) return;
  if (!g.scores[g.winner.name]) { g.winner = null; g.state = 'reading'; return; }
  snap(g); clr(g);
  const name = g.winner.name, s = g.scores[name], v = value(g);
  const delta = ok ? v : -Math.round(v * g.settings.penaltyPct / 100);
  s.pts += delta; ok ? s.ok++ : s.bad++;
  g.history.push({ q: g.q, name, correct: ok, delta, ms: g.reactionMs });
  g.flash = { correct: ok, name, delta }; g.winner = null; g.attempts++;
  if (ok) g.state = 'done';
  else {
    g.blocked.add(name);
    if (g.attempts >= g.settings.maxAttempts || g.blocked.size >= Object.keys(g.players).length) {
      g.state = 'done';
      if (g.settings.autoNext) g.nt = setTimeout(() => { snap(g); nextQ(g); pub(g); }, g.settings.autoNextDelay * 1000);
    } else if (g.settings.reopenAfterWrong) startTimer(g, g.settings.retimerSec || g.settings.timerSec); else g.state = 'reading';
  }
}

io.on('connection', socket => {
  const G = () => games[socket.data.code];
  const H = () => { const g = G(); return g && g.hostKey === socket.data.hostKey ? g : null; };
  const attach = (code, host) => { socket.data.code = code; socket.join(code); if (host) socket.join(code + ':H'); };
  const ip = socket.handshake.headers['x-forwarded-for']?.split(',')[0] || socket.handshake.address;
  const recent = () => (fails[ip] = (fails[ip] || []).filter(t => Date.now() - t < 60000));
  const bad = () => recent().push(Date.now()), limited = () => recent().length >= 15;
  socket.on('latency', cb => typeof cb === 'function' && cb(Date.now()));

  socket.on('host:create', (opts, cb) => {
    opts = opts || {}; if (opts.format && opts.format !== 'shaxsiy') return cb({ error: 'Bu format hali tayyor emas' });
    const AL = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let code;
    do { code = Array.from({ length: 6 }, () => AL[Math.floor(Math.random() * AL.length)]).join(''); } while (games[code]);
    const g = games[code] = { code, hostKey: rnd() + rnd(), format: 'shaxsiy', gname: String(opts.name || 'Shaxsiy o‘yin').slice(0, 60), settings: { ...DEF, ...(PRESETS[opts.preset] || {}) }, players: {}, scores: {}, blocked: new Set(),
      state: 'waiting', q: 1, total: 0, qValues: [], valueOverride: null, winner: null, reactionMs: null, openedAt: Date.now(),
      deadline: 0, answerDeadline: 0, attempts: 0, history: [], undo: [], flash: null };
    socket.data.hostKey = g.hostKey; attach(code, true); cb({ code, hostKey: g.hostKey }); pub(g);
  });
  socket.on('host:resume', ({ code, hostKey }, cb) => {
    const g = games[code]; if (!g || g.hostKey !== hostKey) return cb({ error: 1 });
    socket.data.hostKey = hostKey; attach(code, true); cb({ ok: 1 }); pub(g);
  });
  socket.on('host:restore', ({ code, hostKey, snap }, cb) => {
    if (games[code] || !/^[A-Z2-9]{6}$/.test(code || '') || typeof hostKey !== 'string' || hostKey.length < 8 || !snap) return cb({ error: 1 });
    const scores = {}; for (const [n, v] of Object.entries(snap.scores || {})) scores[String(n).slice(0, 24)] = { pts: +v.pts || 0, ok: +v.ok || 0, bad: +v.bad || 0 };
    const settings = { ...DEF }; for (const k of Object.keys(DEF)) if (snap.settings && typeof snap.settings[k] === typeof DEF[k]) settings[k] = snap.settings[k];
    const g = games[code] = { code, hostKey, format: 'shaxsiy', gname: String(snap.gname || '').slice(0, 60), settings, players: {}, scores,
      blocked: new Set(), state: ['waiting', 'done', 'ended'].includes(snap.state) ? snap.state : 'reading', q: Math.max(1, +snap.q || 1), total: +snap.total || 0,
      qValues: [], valueOverride: null, winner: null, reactionMs: null, openedAt: Date.now(), deadline: 0, answerDeadline: 0, attempts: 0,
      history: Array.isArray(snap.history) ? snap.history.slice(-1000) : [], undo: [], flash: null };
    for (const p of snap.players || []) if (p && typeof p.id === 'string' && scores[p.name]) g.players[p.id.slice(0, 40)] = { name: p.name, online: false, sid: null, uid: rnd() };
    socket.data.hostKey = hostKey; attach(code, true); cb({ ok: 1 }); pub(g);
  });
  socket.on('display:join', ({ code }, cb) => { code = String(code || '').toUpperCase(); const g = games[code]; if (!g) return cb({ error: 'O‘yin topilmadi' }); attach(code); cb({ ok: 1 }); pub(g); });

  socket.on('player:join', ({ code, name, pid }, cb) => {
    code = String(code || '').toUpperCase().trim(); if (limited()) return cb({ error: 'Juda ko‘p urinish. 1 daqiqa kuting' });
    const g = games[code]; if (!g) { bad(); return cb({ error: 'Xona topilmadi. Kodni tekshiring' }); }
    let p = pid && g.players[pid];
    if (!p) {
      name = (name || '').trim().slice(0, 24); if (!name) return cb({ error: 'Ismingizni yozing' });
      if (Object.keys(g.players).length >= g.settings.maxPlayers) return cb({ error: 'O‘yinchilar soni to‘lgan' });
      let n = name, i = 2; while (Object.values(g.players).some(x => x.name.toLowerCase() === n.toLowerCase())) n = name + ' ' + i++;
      pid = rnd(); p = g.players[pid] = { name: n, uid: rnd() }; g.scores[n] ??= { pts: 0, ok: 0, bad: 0 };
    }
    p.sid = socket.id; p.online = true; socket.data.pid = pid; attach(code);
    cb({ ok: 1, pid, name: p.name }); pub(g);
  });

  socket.on('player:leave', cb => {
    const g = G(), pid = socket.data.pid, p = g && g.players[pid];
    if (p) {
      if (g.state === 'waiting') { delete g.scores[p.name]; delete g.players[pid]; }
      else { p.online = false; p.sid = null; }
      socket.data.pid = null; socket.leave(g.code); pub(g);
    }
    if (typeof cb === 'function') cb({ ok: 1 });
  });

  // Atomic: Node finishes this handler before handling the next event.
  socket.on('player:buzz', () => {
    const g = G(); if (!g) return;
    if (!(g.state === 'timer' || (g.state === 'reading' && g.settings.earlyBuzz))) return;
    const p = g.players[socket.data.pid]; if (!p || g.blocked.has(p.name)) return;
    clr(g); g.state = 'buzzed'; g.winner = { name: p.name }; g.reactionMs = Date.now() - g.openedAt;
    if (g.settings.answerSec) g.answerDeadline = Date.now() + g.settings.answerSec * 1000;
    pub(g);
  });

  const H1 = fn => (...a) => { const g = H(); if (g) { fn(g, ...a); pub(g); } };
  socket.on('host:start', H1(g => { if (g.state === 'waiting') { g.state = 'reading'; g.openedAt = Date.now(); } }));
  socket.on('host:timer', H1(g => { if (g.state === 'reading' || g.state === 'timer') startTimer(g); }));
  socket.on('host:judge', H1((g, ok) => judge(g, !!ok)));
  socket.on('host:next', H1(g => { snap(g); nextQ(g); }));
  socket.on('host:prev', H1(g => { snap(g); gotoQ(g, g.q - 1); }));
  socket.on('host:goto', H1((g, n) => { snap(g); gotoQ(g, Math.min(+n || 1, g.total || 9999)); }));
  socket.on('host:reset', H1(g => { snap(g); gotoQ(g, g.q); }));
  socket.on('host:value', H1(g => { const c = cyc(g), v = value(g); g.valueOverride = c[(c.indexOf(v) + 1) % c.length] || 10; }));
  socket.on('host:setValues', H1((g, { values, total }) => { g.qValues = (values || []).map(v => v || null); g.total = total || 0; }));
  socket.on('host:adjust', H1((g, { name, delta }) => { if (!g.scores[name]) return; const d = Math.round(+delta) || 0; if (!d) return; snap(g); g.scores[name].pts += d; g.history.push({ q: g.q, name, correct: d > 0, delta: d, ms: null, adj: true }); }));
  socket.on('host:rename', H1((g, { from, to }) => {
    to = (to || '').trim().slice(0, 24); if (!g.scores[from] || !to || g.scores[to]) return; snap(g);
    g.scores[to] = g.scores[from]; delete g.scores[from];
    Object.values(g.players).forEach(p => { if (p.name === from) p.name = to; });
    g.history.forEach(h => { if (h.name === from) h.name = to; });
    if (g.blocked.delete(from)) g.blocked.add(to);
  }));
  socket.on('host:kick', H1((g, uid) => {
    const pid = Object.keys(g.players).find(k => g.players[k].uid === uid), p = g.players[pid]; if (!p) return; snap(g);
    if (p.sid) io.to(p.sid).emit('kicked'); delete g.scores[p.name]; delete g.players[pid];
    if (g.winner && g.winner.name === p.name) { g.winner = null; g.state = 'reading'; }
  }));
  socket.on('host:settings', H1((g, s) => {
    for (const k of Object.keys(DEF)) if (k in s) g.settings[k] = typeof DEF[k] === 'number' ? Math.max(0, +s[k] || 0)
      : typeof DEF[k] === 'boolean' ? !!s[k] : String(s[k]).replace(/[^0-9,]/g, '') || DEF[k];
  }));
  socket.on('host:undo', H1(g => {
    const d = g.undo.pop(); if (!d) return; clr(g); const o = JSON.parse(d);
    Object.assign(g, o, { blocked: new Set(o.blocked) });
    if (g.state === 'timer') startTimer(g); else if (g.state === 'buzzed' && g.settings.answerSec) g.answerDeadline = Date.now() + g.settings.answerSec * 1000;
  }));
  socket.on('host:end', H1(g => { snap(g); clr(g); g.state = 'ended'; }));

  socket.on('disconnect', () => {
    const g = G(), p = g && g.players[socket.data.pid];
    if (p && p.sid === socket.id) { p.online = false; pub(g); }
  });
});

app.get('/export/:code', (req, res) => {
  const g = games[req.params.code];
  if (!g || g.hostKey !== req.query.key) return res.status(403).send('Ruxsat yo‘q');
  const rows = [['Oyinchi', 'Ball', 'Togri', 'Notogri'], ...Object.entries(g.scores).sort((a, b) => b[1].pts - a[1].pts).map(([n, s]) => [n, s.pts, s.ok, s.bad]),
    [], ['Savol', 'Oyinchi', 'Natija', 'Ball', 'ms'], ...g.history.map(h => [h.q, h.name, h.adj ? 'tuzatish' : h.correct ? 'togri' : 'notogri', h.delta, h.ms ?? ''])];
  res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="natija-' + g.code + '.csv"' });
  res.send('\ufeff' + rows.map(r => r.map(c => '"' + String(c).replace(/"/g, '""') + '"').join(',')).join('\n'));
});

const PORT = process.env.PORT || 3000;
setInterval(() => { for (const [c, g] of Object.entries(games)) if (Date.now() - (g.touched || 0) > 48 * 3600e3) { delete games[c]; try { fs.unlinkSync(path.join(SAVE, c + '.json')); } catch (e) {} } }, 3600e3);
server.listen(PORT, () => {
  console.log('\nZAKOVAT — SHAXSIY O‘YIN ishga tushdi\n  Boshlovchi: http://localhost:' + PORT + '/host.html');
  for (const l of Object.values(os.networkInterfaces())) for (const i of l) if (i.family === 'IPv4' && !i.internal) console.log('  Telefonlar: http://' + i.address + ':' + PORT);
});
