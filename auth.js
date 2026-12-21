// Вход через Twitch (OAuth 2.0, код авторизации) и сессия в подписанной куке.
// Без TWITCH_CLIENT_ID и TWITCH_CLIENT_SECRET вход выключен, и всё работает как раньше: гости с ником.
import crypto from 'node:crypto';

const DAY = 86400e3;
const b64 = s => Buffer.from(s).toString('base64url');
const unb64 = s => Buffer.from(s, 'base64url').toString();

export function makeAuth(store, env = process.env) {
  const ID = env.TWITCH_ID_BASE || 'https://id.twitch.tv';
  const API = env.TWITCH_API_BASE || 'https://api.twitch.tv';
  const cid = env.TWITCH_CLIENT_ID, csec = env.TWITCH_CLIENT_SECRET;
  const dev = env.SQ_DEV_LOGIN === '1';
  const twitch = !!(cid && csec);
  // ключ подписи: свой, или выводим из секрета Twitch, чтобы сессии переживали перезапуск без лишней настройки
  const key = env.SESSION_SECRET || (csec ? crypto.createHmac('sha256', csec).update('sq-session-v1').digest('hex') : crypto.randomBytes(32).toString('hex'));
  const mac = s => crypto.createHmac('sha256', key).update(s).digest('base64url');

  const sign = o => { const p = b64(JSON.stringify(o)); return `${p}.${mac(p)}`; };
  function verify(v) {
    if (typeof v !== 'string') return null;
    const [p, s] = v.split('.');
    if (!p || !s) return null;
    const want = mac(p);
    if (s.length !== want.length || !crypto.timingSafeEqual(Buffer.from(s), Buffer.from(want))) return null;
    try { const o = JSON.parse(unb64(p)); return o.e > Date.now() ? o : null; } catch { return null; }
  }
  const cookies = req => Object.fromEntries(String(req.headers.cookie || '').split(';').map(x => x.trim().split('=')).filter(x => x[0]).map(([k, ...v]) => [k, decodeURIComponent(v.join('='))]));
  const secure = req => String(req.headers['x-forwarded-proto'] || '').startsWith('https');
  const setCookie = (req, name, val, maxAge) => `${name}=${encodeURIComponent(val)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.floor(maxAge / 1000)}${secure(req) ? '; Secure' : ''}`;
  const safeNext = n => (typeof n === 'string' && /^\/[A-Za-z0-9/_\-?=&.]*$/.test(n) && !n.startsWith('//') ? n : '/');

  function session(req) {
    const o = verify(cookies(req).sq_s);
    return o ? { id: o.u, login: o.l, name: o.n, avatar: o.a } : null;
  }
  // для живой связи: пользователь только со своей страницы, чужие сайты не могут подключиться от его имени
  function wsUser(req) {
    const origin = req.headers.origin;
    if (origin) { try { if (new URL(origin).host !== req.headers.host) return null; } catch { return null; } }
    return session(req);
  }

  async function login(req, res, tw, next) {
    const u = await store.user(tw);
    const avatar = u.avatar && /^https:\/\/static-cdn\.jtvnw\.net\//.test(u.avatar) ? u.avatar : null;
    res.writeHead(302, { Location: safeNext(next), 'Set-Cookie': [setCookie(req, 'sq_s', sign({ u: u.id, l: u.login, n: u.name, a: avatar, e: Date.now() + 30 * DAY }), 30 * DAY), setCookie(req, 'sq_st', '', 0)], 'Cache-Control': 'no-store' });
    res.end();
  }

  function fail(res, text) {
    res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><body style="font:16px system-ui;padding:24px;max-width:480px;margin:auto"><h1 style="font-size:22px">Не получилось войти</h1><p>${text}</p><p><a href="/">На главную</a></p>`);
  }

  // маршруты /auth/* и /api/me. Возвращает true, если запрос обработан
  async function handle(req, res, url, origin) {
    const p = url.pathname;
    if (p === '/auth/twitch') {
      if (!twitch) { fail(res, 'Вход через Twitch ещё не настроен на сервере.'); return true; }
      const state = crypto.randomBytes(16).toString('hex');
      const redirect = (env.PUBLIC_URL || origin) + '/auth/twitch/callback';
      const q = new URLSearchParams({ response_type: 'code', client_id: cid, redirect_uri: redirect, state });
      res.writeHead(302, { Location: `${ID}/oauth2/authorize?${q}`, 'Set-Cookie': setCookie(req, 'sq_st', sign({ s: state, n: safeNext(url.searchParams.get('next')), e: Date.now() + 600e3 }), 600e3), 'Cache-Control': 'no-store' });
      res.end();
      return true;
    }
    if (p === '/auth/twitch/callback') {
      if (!twitch) { fail(res, 'Вход через Twitch ещё не настроен на сервере.'); return true; }
      const st = verify(cookies(req).sq_st);
      if (url.searchParams.get('error')) { fail(res, 'Ты отменил вход в Twitch. Можно играть гостем или попробовать ещё раз.'); return true; }
      if (!st || st.s !== url.searchParams.get('state')) { fail(res, 'Ссылка входа устарела. Нажми «Войти через Twitch» ещё раз.'); return true; }
      try {
        const redirect = (env.PUBLIC_URL || origin) + '/auth/twitch/callback';
        const tok = await fetch(`${ID}/oauth2/token`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: cid, client_secret: csec, code: url.searchParams.get('code') || '', grant_type: 'authorization_code', redirect_uri: redirect }) }).then(r => r.json());
        if (!tok.access_token) throw new Error('нет токена: ' + (tok.message || 'неизвестно'));
        const me = await fetch(`${API}/helix/users`, { headers: { Authorization: `Bearer ${tok.access_token}`, 'Client-Id': cid } }).then(r => r.json());
        const d = me.data?.[0];
        if (!d?.id) throw new Error('Twitch не отдал профиль');
        // токен больше не нужен: храним только id, логин, имя и аватар
        await login(req, res, { id: d.id, login: d.login, name: d.display_name || d.login, avatar: d.profile_image_url }, st.n);
      } catch (e) {
        console.error('вход через Twitch:', e.message);
        fail(res, 'Twitch не ответил как надо. Попробуй ещё раз через минуту.');
      }
      return true;
    }
    if (p === '/auth/dev' && dev) { // только для тестов
      const n = String(url.searchParams.get('name') || 'tester').replace(/[^a-z0-9_]/gi, '').slice(0, 20) || 'tester';
      await login(req, res, { id: 'dev-' + n, login: n.toLowerCase(), name: n, avatar: null }, url.searchParams.get('next'));
      return true;
    }
    if (p === '/auth/out') {
      res.writeHead(302, { Location: safeNext(url.searchParams.get('next')), 'Set-Cookie': setCookie(req, 'sq_s', '', 0), 'Cache-Control': 'no-store' });
      res.end();
      return true;
    }
    if (p === '/api/me') {
      const s = session(req);
      const body = { acc: twitch || dev, user: null, data: null };
      if (s) { body.user = s; try { body.data = await store.profile(s.id); } catch (e) { console.error('профиль:', e.message); } }
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(body));
      return true;
    }
    return false;
  }

  return { on: twitch || dev, session, wsUser, handle };
}
