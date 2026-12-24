// Танки: живая картинка на canvas. Свой танк считаем на телефоне сразу (без ожидания сервера),
// чужие продлеваем по последнему снимку. Экран игрока и вид для сцены OBS.
(() => {
  const { el, frame } = SQ;
  if (!CanvasRenderingContext2D.prototype.roundRect) CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h) { this.rect(x, y, w, h); };
  const wrap = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

  function pushOut(C, walls, t) {
    for (const w of walls) {
      const cx = Math.max(w[0], Math.min(t.x, w[0] + w[2])), cy = Math.max(w[1], Math.min(t.y, w[1] + w[3]));
      const dx = t.x - cx, dy = t.y - cy, d = Math.hypot(dx, dy);
      if (d < C.R && d > 1e-6) { t.x = cx + dx / d * C.R; t.y = cy + dy / d * C.R; }
    }
    t.x = Math.max(C.R, Math.min(C.W - C.R, t.x));
    t.y = Math.max(C.R, Math.min(C.H - C.R, t.y));
  }

  const decode = s => ({
    T: s.T,
    k: s.k.map(a => ({ x: a[0] / 10, y: a[1] / 10, a: a[2] / 1000, hold: !!a[3], dir: a[4], hp: a[5], alive: !!a[6], ready: !!a[7] })),
    b: s.b.map(a => ({ x: a[0] / 10, y: a[1] / 10, vx: a[2] / 10, vy: a[3] / 10, o: a[4] })),
  });

  function make(root, g, spec) {
    root.className = spec ? 'spec tk tk-spec' : 'g tk';
    let F = null, cv, list, hold;
    if (spec) {
      root.innerHTML = '<canvas></canvas><div class="tk-list"></div>';
      cv = root.querySelector('canvas'); list = root.querySelector('.tk-list');
    } else {
      F = frame(root, `<div class="tk-list" data-k="list"></div><canvas data-k="cv" aria-label="Поле боя"></canvas>
        <button class="hold" type="button" data-k="hold">Держи, чтобы ехать<small>Отпусти, чтобы выстрелить</small></button>`);
      cv = F.k('cv'); list = F.k('list'); hold = F.k('hold');
    }
    const ctx = cv.getContext('2d');
    let V = null, M0 = null, C = null, snap = null, snapAt = 0, L = null, lastIn = 0, held = false, fx = [], hitAt = [], raf = 0, prevT = performance.now(), listSig = '';

    function setSnap(s) {
      const d = decode(s);
      if (snap && d.T < snap.T) return;
      snap = d; snapAt = performance.now();
      for (const e of s.e || []) {
        const t = snap.k[e[1]];
        if (e[0] === 'f' && t) fx.push({ k: 'f', x: t.x + Math.cos(t.a) * (C.R + 1.5), y: t.y + Math.sin(t.a) * (C.R + 1.5), t0: snapAt, life: 120 });
        if (e[0] === 'h') { fx.push({ k: 'h', x: e[2], y: e[3], t0: snapAt, life: 380 }); hitAt[e[1]] = snapAt; if (e[1] === V?.me) navigator.vibrate?.(120); }
        if (e[0] === 'd' && t) for (let n = 0; n < 18; n++) { const a = Math.random() * 6.3, v = 8 + Math.random() * 22; fx.push({ k: 'p', x: t.x, y: t.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t0: snapAt, life: 700 + Math.random() * 400, c: V?.colors[e[1]] }); }
        if (e[0] === 'w') fx.push({ k: 'w', x: e[1], y: e[2], t0: snapAt, life: 260 });
      }
      drawList();
    }

    function drawList() {
      if (!V || !snap) return;
      const hp = snap.k.map(t => t.hp), sig = hp.join() + V.ids.join();
      if (sig === listSig) return;
      listSig = sig;
      list.replaceChildren(...V.ids.map((id, i) => {
        const d = el('div', 'tk-p' + (snap.k[i].alive ? '' : ' dead') + (i === V.me ? ' me' : ''));
        const dot = el('i'); dot.style.background = V.colors[i];
        d.append(dot, el('span', '', (M0.names[id] || '—') + (i === V.me ? ' (ты)' : '')));
        const h = el('b', '', '●'.repeat(Math.max(0, hp[i])) + '○'.repeat(Math.max(0, C.HP - hp[i])));
        h.setAttribute('aria-label', `${hp[i]} из ${C.HP} жизней`);
        d.append(h);
        return d;
      }));
    }

    // нажатия: держишь — едешь, отпустил — выстрел
    function press(e) {
      e?.preventDefault();
      if (spec || held || !V || V.over || V.me < 0) return;
      held = true; lastIn = performance.now();
      if (L) L.hold = true;
      hold?.classList.add('on');
      g({ k: 'in', d: 1 });
    }
    function release(e) {
      e?.preventDefault();
      if (!held) return;
      held = false; lastIn = performance.now();
      hold?.classList.remove('on');
      let a;
      if (L) { L.hold = false; L.dir = -L.dir; a = +L.a.toFixed(3); }
      g({ k: 'in', d: 0, a });
    }
    const keyD = e => { if (e.code === 'Space' && !e.repeat) press(e); };
    const keyU = e => { if (e.code === 'Space') release(e); };
    if (!spec) {
      for (const t of [hold, cv]) {
        t.addEventListener('pointerdown', e => { try { t.setPointerCapture(e.pointerId); } catch {} press(e); });
        t.addEventListener('pointerup', release);
        t.addEventListener('pointercancel', release);
        t.addEventListener('contextmenu', e => e.preventDefault());
      }
      addEventListener('keydown', keyD);
      addEventListener('keyup', keyU);
    }

    // где танк сейчас, если продлить снимок на age секунд
    function ahead(t, age, on) {
      const e = { ...t };
      if (!on || !t.alive) return e;
      if (t.hold) { e.x += Math.cos(t.a) * C.SPEED * age; e.y += Math.sin(t.a) * C.SPEED * age; pushOut(C, V.walls, e); }
      else e.a = wrap(t.a + t.dir * C.ROT * age);
      return e;
    }

    function size() {
      const r = cv.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
      const w = Math.round(r.width * dpr), h = Math.round(r.height * dpr);
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
      return Math.min(w, h) / C.W;
    }

    function tank(t, color, k, me, flash) {
      ctx.save();
      ctx.translate(t.x * k, t.y * k);
      if (me) { ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 0.35 * k; ctx.beginPath(); ctx.arc(0, 0, (C.R + 1.6) * k, 0, 7); ctx.stroke(); }
      ctx.rotate(t.a);
      const r = C.R * k;
      ctx.fillStyle = t.alive ? '#0c1626' : '#2a2f38';
      ctx.fillRect(-r * 0.95, -r * 0.95, r * 1.9, r * 0.45);
      ctx.fillRect(-r * 0.95, r * 0.5, r * 1.9, r * 0.45);
      ctx.fillStyle = !t.alive ? '#4a505a' : flash ? '#fff' : color;
      ctx.beginPath(); ctx.roundRect(-r * 0.8, -r * 0.62, r * 1.6, r * 1.24, r * 0.25); ctx.fill();
      ctx.fillRect(0, -r * 0.16, r * 1.45, r * 0.32);
      ctx.fillStyle = t.alive ? 'rgba(0,0,0,.28)' : '#3a3f48';
      ctx.beginPath(); ctx.arc(0, 0, r * 0.42, 0, 7); ctx.fill();
      ctx.restore();
    }

    function draw(now) {
      raf = requestAnimationFrame(draw);
      if (!V || !snap || !C) return;
      const dt = Math.min(0.05, (now - prevT) / 1000); prevT = now;
      const k = size(), W = C.W * k;
      const age = Math.min(0.25, (now - snapAt) / 1000), T = snap.T + age * 1000, on = T >= 0 && !V.over;
      ctx.clearRect(0, 0, cv.width, cv.height);
      ctx.fillStyle = '#141418'; ctx.fillRect(0, 0, W, W);
      ctx.strokeStyle = 'rgba(173,173,184,.07)'; ctx.lineWidth = 1;
      for (let x = 10; x < C.W; x += 10) { ctx.beginPath(); ctx.moveTo(x * k, 0); ctx.lineTo(x * k, W); ctx.moveTo(0, x * k); ctx.lineTo(W, x * k); ctx.stroke(); }
      ctx.fillStyle = '#c9d3e0';
      for (const w of V.walls) { ctx.beginPath(); ctx.roundRect(w[0] * k, w[1] * k, w[2] * k, w[3] * k, 0.8 * k); ctx.fill(); }

      snap.k.forEach((t, i) => {
        let p = ahead(t, age, on);
        if (i === V.me && !spec) {
          if (!L || !t.alive || !on) L = { ...p, hold: held };
          else {
            if (L.hold) { L.x += Math.cos(L.a) * C.SPEED * dt; L.y += Math.sin(L.a) * C.SPEED * dt; pushOut(C, V.walls, L); }
            else L.a = wrap(L.a + L.dir * C.ROT * dt);
            // плавно подтягиваемся к серверу, когда игрок ничего не нажимал
            if (now - lastIn > 350) {
              if (Math.hypot(L.x - p.x, L.y - p.y) > 8) { L.x = p.x; L.y = p.y; }
              L.x += (p.x - L.x) * 0.12; L.y += (p.y - L.y) * 0.12;
              L.a = wrap(L.a + wrap(p.a - L.a) * 0.15);
              L.dir = t.dir;
            }
          }
          p = { ...p, x: L.x, y: L.y, a: L.a };
        }
        const flash = hitAt[i] && now - hitAt[i] < 220 && Math.floor((now - hitAt[i]) / 60) % 2 === 0;
        tank(p, V.colors[i], k, i === V.me && !spec, flash);
      });

      const ba = Math.min(0.12, age);
      for (const b of snap.b) {
        const x = (b.x + b.vx * ba) * k, y = (b.y + b.vy * ba) * k;
        ctx.fillStyle = V.colors[b.o]; ctx.beginPath(); ctx.arc(x, y, C.BR * 1.35 * k, 0, 7); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x, y, C.BR * 0.6 * k, 0, 7); ctx.fill();
      }

      fx = fx.filter(f => now - f.t0 < f.life);
      for (const f of fx) {
        const u = (now - f.t0) / f.life;
        if (f.k === 'f') { ctx.fillStyle = `rgba(255,230,150,${1 - u})`; ctx.beginPath(); ctx.arc(f.x * k, f.y * k, 1.6 * k, 0, 7); ctx.fill(); }
        if (f.k === 'h') { ctx.strokeStyle = `rgba(255,255,255,${1 - u})`; ctx.lineWidth = 0.5 * k; ctx.beginPath(); ctx.arc(f.x * k, f.y * k, (1 + u * 4) * k, 0, 7); ctx.stroke(); }
        if (f.k === 'w') { ctx.fillStyle = `rgba(201,211,224,${0.7 - u * 0.7})`; ctx.beginPath(); ctx.arc(f.x * k, f.y * k, (0.6 + u * 1.6) * k, 0, 7); ctx.fill(); }
        if (f.k === 'p') { const s = (now - f.t0) / 1000; ctx.fillStyle = f.c; ctx.globalAlpha = 1 - u; ctx.fillRect((f.x + f.vx * s) * k - 0.5 * k, (f.y + f.vy * s) * k - 0.5 * k, k, k); ctx.globalAlpha = 1; }
      }

      // отсчёт и итог поверх поля
      const big = (txt, sub) => {
        ctx.fillStyle = 'rgba(14,14,16,.6)'; ctx.fillRect(0, 0, W, W);
        ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.font = `800 ${Math.round(16 * k)}px "Sofia Sans Extra Condensed", Onest, sans-serif`;
        ctx.fillText(I18N.t(txt), W / 2, W / 2 - (sub ? 4 * k : 0));
        if (sub) { ctx.font = `700 ${Math.round(4.2 * k)}px Onest, sans-serif`; ctx.fillText(I18N.t(sub), W / 2, W / 2 + 9 * k); }
      };
      if (V.over) big(V.win ? 'ПОБЕДА' : M0.names[V.winner] ? 'ФИНИШ' : '', M0.names[V.winner] ? `победил ${M0.names[V.winner]}` : '');
      else if (T < 0) big(String(Math.ceil(-T / 1000)), spec ? 'танки на старте' : 'держи кнопку, чтобы ехать');
      else if (T < 700) { ctx.fillStyle = '#ffd83d'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `800 ${Math.round(14 * k)}px "Sofia Sans Extra Condensed", Onest, sans-serif`; ctx.fillText(I18N.t('В БОЙ!'), W / 2, W / 2); }
    }
    raf = requestAnimationFrame(draw);

    return {
      update(M) {
        M0 = M; V = M.v; C = V.consts;
        if (V.snap && (!snap || V.snap.T > snap.T)) setSnap(V.snap);
        listSig = ''; drawList();
        if (F) {
          F.head(M);
          F.msg(V.msg, false);
          F.timer(V.over ? null : V.startIn > 0 ? Math.ceil(V.startIn / 1000) : Math.ceil(V.limitIn / 1000), s => (V.startIn > 0 ? `старт через ${s} с` : `осталось ${s} с`));
          const alive = V.me >= 0 && V.alive[V.me];
          hold.disabled = V.over || !alive;
          if (hold.disabled && held) release();
        }
      },
      rt(s) { if (C) setSnap(s); },
      destroy() { cancelAnimationFrame(raf); F?.destroy(); removeEventListener('keydown', keyD); removeEventListener('keyup', keyU); },
    };
  }

  SQ.games.tanks = (root, g, opts) => make(root, g, !!opts.spec);
})();
