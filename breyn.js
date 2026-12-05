// PLYUS — Breyn-ring dvigateli (Shaxsiy o'yindan alohida, /breyn kanali)
const fs = require('fs'), path = require('path'), crypto = require('crypto');

module.exports = function (app, io, root) {
  const nsp = io.of('/breyn'), games = {}, fails = {};
  const DIR = path.join(root, 'saves-breyn'); fs.mkdirSync(DIR, { recursive: true });
  const TEAMS = [{ id: 'red', name: 'Qizil jamoa' }, { id: 'green', name: 'Yashil jamoa' }, { id: 'blue', name: 'Ko‘k jamoa' },
    { id: 'yellow', name: 'Sariq jamoa' }, { id: 'purple', name: 'Binafsha jamoa' }];
  const DEF = { thinkSec: 20, retrySec: 20, afterWrong: 'new', target: 5, limit: 0, accumulate: true, captainOnly: true };
  const rnd = () => crypto.randomBytes(12).toString('hex');
  const num = (v, min, max, d) => Number.isFinite(+v) ? Math.min(max, Math.max(min, Math.round(+v))) : d;
  const clean = (s, d) => String(s || '').trim().slice(0, 24) || d;
  const settingsFrom = (s, base) => {
    s = s || {}; const b = base || DEF;
    return {
      thinkSec: num(s.thinkSec ?? b.thinkSec, 5, 120, 20), retrySec: num(s.retrySec ?? b.retrySec, 5, 120, 20),
      afterWrong: (s.afterWrong ?? b.afterWrong) === 'rest' ? 'rest' : 'new',
      target: num(s.target ?? b.target, 0, 50, 5), limit: num(s.limit ?? b.limit, 0, 200, 0),
      accumulate: !!(s.accumulate ?? b.accumulate), captainOnly: !!(s.captainOnly ?? b.captainOnly),
    };
  };

  function save(g) {
    clearTimeout(g.sv);
    g.sv = setTimeout(() => {
      const { sv, t, undo, ...rest } = g;
      try { fs.writeFileSync(path.join(DIR, g.code + '.json'), JSON.stringify(rest)); } catch (e) {}
    }, 300);
  }
  function view(g) {
    return {
      code: g.code, gname: g.gname, state: g.state, q: g.q, carry: g.carry, value: 1 + g.carry, settings: g.settings,
      teams: g.teams, locked: g.locked, winner: g.winner, champion: g.champion, flash: g.flash, history: g.history,
      deadline: g.deadline, duration: g.duration, now: Date.now(), canUndo: g.undo.length > 0,
      players: Object.values(g.players).map(p => ({ id: p.uid, name: p.name, team: p.team, online: p.online, ping: p.ping, captain: g.captains[p.team] === p.uid })),
    };
  }
  function pub(g) {
    g.touched = Date.now();
    nsp.to(g.code).emit('state', view(g));
    nsp.to(g.code + ':H').emit('secret', Object.entries(g.players).map(([pid, p]) => ({ pid, uid: p.uid, name: p.name, team: p.team })));
    save(g);
  }

  const stop = g => { clearTimeout(g.t); g.deadline = 0; };
  function run(g, ms) {
    stop(g); g.state = 'running'; g.winner = null; g.duration = Math.max(g.duration || 0, ms);
    g.deadline = Date.now() + ms;
    g.t = setTimeout(() => { if (g.state !== 'running') return; unplayed(g, 'time'); pub(g); }, ms);
  }
  // Hech kim topmadi: ochko keyingi savolga o'tadi (sozlamaga qarab)
  function unplayed(g, why) {
    stop(g); g.state = 'done'; g.winner = null; g.flash = { type: why };
    g.history.push({ q: g.q, team: null, result: why === 'time' ? 'vaqt' : 'topilmadi', points: 0 });
    if (g.settings.accumulate) g.carry++;
    checkLimit(g);
  }
  const leaders = g => { const max = Math.max(...g.teams.map(t => t.score)); return g.teams.filter(t => t.score === max); };
  function finish(g) { stop(g); g.state = 'ended'; g.winner = null; const l = leaders(g); g.champion = l.length === 1 ? l[0].id : null; }
  // Savollar soni tugasa o'yin yopiladi; durang bo'lsa qo'shimcha savol davom etadi
  function checkLimit(g) { if (g.settings.limit && g.q >= g.settings.limit && leaders(g).length === 1) finish(g); }
  function newQ(g, q) { stop(g); g.q = q; g.state = 'reading'; g.locked = {}; g.winner = null; g.flash = null; g.duration = 0; g.left = 0; }

  const snap = g => {
    const left = g.state === 'running' ? Math.max(1000, g.deadline - Date.now()) : g.left;
    g.undo.push(JSON.stringify({ state: g.state, q: g.q, carry: g.carry, scores: Object.fromEntries(g.teams.map(t => [t.id, t.score])), locked: g.locked,
      winner: g.winner, champion: g.champion, flash: g.flash, history: g.history, duration: g.duration, left }));
    if (g.undo.length > 60) g.undo.shift();
  };

  for (const f of fs.readdirSync(DIR)) if (f.endsWith('.json')) try {
    const g = JSON.parse(fs.readFileSync(path.join(DIR, f)));
    g.undo = []; g.deadline = 0; if (g.state === 'running') g.state = 'reading';
    Object.values(g.players).forEach(p => { p.online = false; p.sid = null; });
    games[g.code] = g;
  } catch (e) {}

  app.get('/breyn-exists/:code', (q, r) => r.json({ ok: !!games[String(q.params.code).toUpperCase()] }));
  app.get('/b/:code', (q, r) => r.redirect('/breyn.html?code=' + encodeURIComponent(q.params.code)));
  app.get('/breyn-qr/:code', async (q, r) => {
    try { r.type('svg').send(await require('qrcode').toString(q.protocol + '://' + q.get('host') + '/b/' + q.params.code, { type: 'svg', margin: 1 })); }
    catch (e) { r.status(404).end(); }
  });

  function newGame(code, hostKey, o) {
    const n = num(o.teamCount, 2, TEAMS.length, 2), names = Array.isArray(o.teamNames) ? o.teamNames : [];
    return games[code] = {
      code, hostKey, gname: String(o.name || 'Breyn-ring').slice(0, 60), settings: settingsFrom(o.settings),
      teams: TEAMS.slice(0, n).map((t, i) => ({ id: t.id, name: clean(names[i], t.name), score: 0 })),
      players: {}, captains: {}, state: 'waiting', q: 1, carry: 0, locked: {}, winner: null, champion: null,
      flash: null, history: [], undo: [], deadline: 0, duration: 0, left: 0, touched: Date.now(),
    };
  }

  nsp.on('connection', socket => {
    const G = () => games[socket.data.code];
    const ip = socket.handshake.headers['x-forwarded-for']?.split(',')[0] || socket.handshake.address;
    const attach = (code, host) => { socket.data.code = code; socket.join(code); if (host) socket.join(code + ':H'); };
    const on = (ev, fn) => socket.on(ev, (data, cb) => {
      try { fn(data || {}, typeof cb === 'function' ? cb : () => {}); } catch (e) { console.error('BREYN', ev, e); }
    });
    const host = (ev, fn) => on(ev, d => {
      const g = G(); if (!g || g.hostKey !== socket.data.hostKey) return;
      fn(g, d); pub(g);
    });

    on('latency', (d, cb) => cb(Date.now()));
    on('ping:report', d => { const p = G()?.players[socket.data.pid]; if (p) p.ping = num(d.ms, 0, 9999, 0); });

    on('host:create', (d, cb) => {
      const AL = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let code;
      do { code = Array.from({ length: 6 }, () => AL[crypto.randomInt(AL.length)]).join(''); } while (games[code]);
      const g = newGame(code, rnd(), d);
      socket.data.hostKey = g.hostKey; attach(code, true); cb({ code, hostKey: g.hostKey }); pub(g);
    });
    on('host:resume', (d, cb) => {
      const g = games[d.code]; if (!g || g.hostKey !== d.hostKey) return cb({ error: 1 });
      socket.data.hostKey = d.hostKey; attach(g.code, true); cb({ ok: 1 }); pub(g);
    });
    // Server qayta ishga tushsa, boshlovchi brauzeridagi nusxadan tiklash
    on('host:restore', (d, cb) => {
      const s = d.snap;
      if (games[d.code] || !/^[A-Z2-9]{6}$/.test(d.code || '') || typeof d.hostKey !== 'string' || d.hostKey.length < 8 || !s || !Array.isArray(s.teams)) return cb({ error: 1 });
      const g = newGame(d.code, d.hostKey, { name: s.gname, settings: s.settings, teamCount: s.teams.length, teamNames: s.teams.map(t => t.name) });
      const kept = s.teams.map(x => TEAMS.find(t => t.id === x?.id) && { id: x.id, name: clean(x.name, 'Jamoa'), score: num(x.score, 0, 999, 0) }).filter(Boolean);
      if (kept.length >= 2) g.teams = kept.slice(0, TEAMS.length);
      g.q = num(s.q, 1, 999, 1); g.carry = num(s.carry, 0, 99, 0);
      g.history = Array.isArray(s.history) ? s.history.slice(-300) : [];
      g.state = ['waiting', 'done', 'ended'].includes(s.state) ? s.state : 'reading';
      g.champion = g.state === 'ended' ? s.champion || null : null;
      for (const p of d.players || []) if (p && typeof p.pid === 'string' && g.teams.some(t => t.id === p.team)) {
        g.players[p.pid.slice(0, 40)] = { uid: String(p.uid).slice(0, 40), name: clean(p.name, 'O‘yinchi'), team: p.team, online: false, sid: null, ping: 0 };
        if ((s.players || []).some(x => x.id === p.uid && x.captain)) g.captains[p.team] = p.uid;
      }
      socket.data.hostKey = d.hostKey; attach(g.code, true); cb({ ok: 1 }); pub(g);
    });

    on('watch', (d, cb) => {
      const g = games[String(d.code || '').toUpperCase()]; if (!g) return cb({ error: 'Xona topilmadi' });
      attach(g.code); cb({ ok: 1, teams: g.teams }); socket.emit('state', view(g));
    });
    on('player:join', (d, cb) => {
      const recent = fails[ip] = (fails[ip] || []).filter(t => Date.now() - t < 60000);
      if (recent.length >= 15) return cb({ error: 'Juda ko‘p urinish. 1 daqiqa kuting' });
      const g = games[String(d.code || '').toUpperCase().trim()];
      if (!g) { recent.push(Date.now()); return cb({ error: 'Xona topilmadi. Kodni tekshiring' }); }
      let pid = typeof d.pid === 'string' && Object.hasOwn(g.players, d.pid) ? d.pid : null, p = pid && g.players[pid];
      if (!p) {
        const name = clean(d.name, ''); if (!name) return cb({ error: 'Ismingizni yozing' });
        if (!g.teams.some(t => t.id === d.team)) return cb({ error: 'Jamoani tanlang' });
        if (Object.keys(g.players).length >= 60) return cb({ error: 'Xona to‘lgan' });
        pid = rnd(); p = g.players[pid] = { uid: rnd(), name, team: d.team, ping: 0 };
        if (!g.captains[d.team]) g.captains[d.team] = p.uid;
      }
      p.sid = socket.id; p.online = true; socket.data.pid = pid; attach(g.code);
      cb({ ok: 1, pid, uid: p.uid, name: p.name, team: p.team, code: g.code }); pub(g);
    });
    function remove(g, pid) {
      const p = g.players[pid]; delete g.players[pid];
      if (g.captains[p.team] === p.uid) g.captains[p.team] = Object.values(g.players).find(x => x.team === p.team)?.uid;
    }
    on('player:leave', (d, cb) => {
      const g = G(), pid = socket.data.pid;
      if (g && g.players[pid]) { remove(g, pid); socket.data.pid = null; socket.leave(g.code); pub(g); }
      cb({ ok: 1 });
    });

    // Birinchi yetib kelgan bosish hisoblanadi (Node hodisalarni navbat bilan bajaradi)
    on('buzz', () => {
      const g = G(), p = g?.players[socket.data.pid]; if (!p) return;
      if (g.settings.captainOnly && g.captains[p.team] !== p.uid) return;
      if (g.locked[p.team]) return;
      if (g.state === 'reading') {
        snap(g); g.locked[p.team] = 'falstart'; g.flash = { type: 'falstart', team: p.team };
        g.history.push({ q: g.q, team: p.team, result: 'falstart', points: 0 });
        if (g.teams.every(t => g.locked[t.id])) unplayed(g, 'none');
        return pub(g);
      }
      if (g.state !== 'running' || Date.now() > g.deadline) return;
      g.left = g.deadline - Date.now(); stop(g);
      g.state = 'buzzed'; g.flash = null; g.winner = { team: p.team, name: p.name, ms: g.duration - g.left };
      pub(g);
    });

    host('host:start', g => { if (g.state === 'waiting') newQ(g, 1); });
    host('host:time', g => { if (g.state === 'reading') { snap(g); g.duration = 0; run(g, g.settings.thinkSec * 1000); g.flash = null; } });
    host('host:judge', (g, d) => {
      if (g.state !== 'buzzed') return;
      snap(g);
      const team = g.teams.find(t => t.id === g.winner.team);
      if (d.ok === true) {
        const points = 1 + g.carry; team.score += points; g.carry = 0; g.state = 'done';
        g.flash = { type: 'correct', team: team.id, points };
        g.history.push({ q: g.q, team: team.id, result: 'to‘g‘ri', points });
        g.winner = null;
        if (g.settings.target && team.score >= g.settings.target) finish(g); else checkLimit(g);
        return;
      }
      g.locked[team.id] = 'wrong';
      g.history.push({ q: g.q, team: team.id, result: 'noto‘g‘ri', points: 0 });
      if (g.teams.every(t => g.locked[t.id])) return unplayed(g, 'none');
      const ms = g.settings.afterWrong === 'rest' ? g.left : g.settings.retrySec * 1000;
      g.duration = 0; run(g, Math.max(1000, ms)); g.flash = { type: 'wrong', team: team.id };
    });
    host('host:next', g => {
      if (g.state === 'waiting' || g.state === 'ended') return;
      snap(g);
      if (g.state === 'done') return newQ(g, g.q + 1);
      // Hal bo'lmagan savolni o'tkazib yuborish: ochko to'planmaydi
      g.history.push({ q: g.q, team: null, result: 'o‘tkazildi', points: 0 }); newQ(g, g.q + 1);
    });
    // Savolni qayta: faqat hali hal bo'lmagan savol uchun
    host('host:replay', g => { if (['reading', 'running', 'buzzed'].includes(g.state)) { snap(g); newQ(g, g.q); } });
    host('host:undo', g => {
      const raw = g.undo.pop(); if (!raw) return;
      const { scores, left, ...o } = JSON.parse(raw);
      stop(g); Object.assign(g, o, { left });
      g.teams.forEach(t => t.score = scores[t.id] ?? t.score);
      if (g.state === 'running') run(g, left || g.settings.thinkSec * 1000);
    });
    host('host:adjust', (g, d) => {
      const t = g.teams.find(x => x.id === d.team); if (!t || ![1, -1].includes(d.delta) || t.score + d.delta < 0) return;
      snap(g); t.score += d.delta; g.history.push({ q: g.q, team: t.id, result: 'tuzatish', points: d.delta });
    });
    host('host:addTeam', g => {
      const t = TEAMS.find(x => !g.teams.some(y => y.id === x.id));
      if (t && g.state !== 'ended') g.teams.push({ id: t.id, name: t.name, score: 0 });
    });
    // Faqat o'yinchisi yo'q jamoani o'chirish mumkin; kamida 2 jamoa qoladi
    host('host:removeTeam', (g, d) => {
      if (g.teams.length <= 2 || g.winner?.team === d.team || g.state === 'ended' || Object.values(g.players).some(p => p.team === d.team)) return;
      if (!g.teams.some(t => t.id === d.team)) return;
      g.teams = g.teams.filter(t => t.id !== d.team); delete g.locked[d.team]; delete g.captains[d.team];
      g.history = g.history.filter(h => h.team !== d.team); g.undo = [];
      if (g.flash?.team === d.team) g.flash = null;
      if (g.state === 'running' && g.teams.every(t => g.locked[t.id])) unplayed(g, 'none');
    });
    host('host:renameTeam', (g, d) => { const t = g.teams.find(x => x.id === d.team); if (t) t.name = clean(d.name, t.name); });
    host('host:captain', (g, d) => { const p = Object.values(g.players).find(x => x.uid === d.uid); if (p) g.captains[p.team] = p.uid; });
    host('host:kick', (g, d) => {
      const pid = Object.keys(g.players).find(k => g.players[k].uid === d.uid); if (!pid) return;
      if (g.players[pid].sid) nsp.to(g.players[pid].sid).emit('kicked');
      remove(g, pid);
    });
    host('host:settings', (g, d) => { g.settings = settingsFrom(d, g.settings); });
    host('host:end', g => { if (g.state !== 'ended') { snap(g); finish(g); } });

    socket.on('disconnect', () => {
      const g = G(), p = g?.players[socket.data.pid];
      if (p && p.sid === socket.id) { p.online = false; pub(g); }
    });
  });

  setInterval(() => {
    for (const [c, g] of Object.entries(games)) if (Date.now() - (g.touched || 0) > 48 * 3600e3) {
      delete games[c]; try { fs.unlinkSync(path.join(DIR, c + '.json')); } catch (e) {}
    }
  }, 3600e3).unref();
};
