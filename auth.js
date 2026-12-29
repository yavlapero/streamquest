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
  // токены Twitch стримера в базе только зашифрованными (AES-256-GCM)
  const tkey = crypto.createHash('sha256').update(key + ':twitch-token-v1').digest();
  const enc = t => { const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', tkey, iv), x = Buffer.concat([c.update(t, 'utf8'), c.final()]); return [iv, c.getAuthTag(), x].map(b => b.toString('base64url')).join('.'); };
  const dec = v => { const [iv, tag, x] = String(v).split('.').map(b => Buffer.from(b, 'base64url')); const d = crypto.createDecipheriv('aes-256-gcm', tkey, iv); d.setAuthTag(tag); return Buffer.concat([d.update(x), d.final()]).toString('utf8'); };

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
  let meExtra = null; // что ещё показать хозяину профиля
  const safeNext = n => (typeof n === 'string' && /^\/[A-Za-z0-9/_\-?=&.]*$/.test(n) && !n.startsWith('//') ? n : '/');

  const banned = new Set(); // удалённые аккаунты: старая кука на другом устройстве больше не пускает
  function session(req) {
    const o = verify(cookies(req).sq_s);
    return o && !banned.has(o.u) ? { id: o.u, login: o.l, name: o.n, avatar: o.a } : null;
  }
  // для живой связи: пользователь только со своей страницы, чужие сайты не могут подключиться от его имени
  function wsUser(req) {
    const origin = req.headers.origin;
    if (origin) { try { if (new URL(origin).host !== req.headers.host) return null; } catch { return null; } }
    return session(req);
  }

  async function login(req, res, tw, next, tok = null) {
    const u = await store.user(tw);
    if (tok?.refresh_token) await store.saveToken(u.id, { access: enc(tok.access_token), refresh: enc(tok.refresh_token), expires: tok.expires_in });
    const avatar = u.avatar && /^https:\/\/static-cdn\.jtvnw\.net\//.test(u.avatar) ? u.avatar : null;
    res.writeHead(302, { Location: safeNext(next), 'Set-Cookie': [setCookie(req, 'sq_s', sign({ u: u.id, l: u.login, n: u.name, a: avatar, e: Date.now() + 30 * DAY }), 30 * DAY), setCookie(req, 'sq_st', '', 0)], 'Cache-Control': 'no-store' });
    res.end();
  }

  function fail(res, text) {
    res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(`<!doctype html><meta charset="utf-8"><script src="/i18n.js"></script><meta name="viewport" content="width=device-width"><body style="font:16px system-ui;padding:24px;max-width:480px;margin:auto"><h1 style="font-size:22px">Не получилось войти</h1><p>${text}</p><p><a href="/">На главную</a></p>`);
  }

  // маршруты /auth/* и /api/me. Возвращает true, если запрос обработан
  async function handle(req, res, url, origin) {
    const p = url.pathname;
    if (p === '/auth/twitch') {
      if (!twitch) { fail(res, 'Вход через Twitch ещё не настроен на сервере.'); return true; }
      const state = crypto.randomBytes(16).toString('hex');
      const redirect = (env.PUBLIC_URL || origin) + '/auth/twitch/callback';
      // стример включает билеты: просим только право видеть список зрителей в чате
      const tix = url.searchParams.get('mode') === 'tickets';
      const q = new URLSearchParams({ response_type: 'code', client_id: cid, redirect_uri: redirect, state, ...(tix ? { scope: 'moderator:read:chatters', force_verify: 'true' } : {}) });
      res.writeHead(302, { Location: `${ID}/oauth2/authorize?${q}`, 'Set-Cookie': setCookie(req, 'sq_st', sign({ s: state, n: safeNext(url.searchParams.get('next')), t: tix ? 1 : 0, e: Date.now() + 600e3 }), 600e3), 'Cache-Control': 'no-store' });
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
        // обычный вход: токен выбрасываем. Стример, включивший билеты: храним зашифрованным, чтобы раз в минуту смотреть список чата
        const keep = st.t && String(tok.scope || '').includes('moderator:read:chatters') ? tok : null;
        await login(req, res, { id: d.id, login: d.login, name: d.display_name || d.login, avatar: d.profile_image_url, created: d.created_at || null }, st.n, keep);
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
      if (s) { body.user = s; try { body.data = await store.profile(s.id); if (meExtra) Object.assign(body, await meExtra(s)); } catch (e) { console.error('профиль:', e.message); } }
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(body));
      return true;
    }
    return false;
  }

  // запрос к Twitch от имени стримера; просроченный токен обновляем сами
  async function helix(user, path) {
    const t = await store.token(user);
    if (!t) return null;
    let access = dec(t.access);
    const go = a => fetch(`${API}/helix/${path}`, { headers: { Authorization: `Bearer ${a}`, 'Client-Id': cid } });
    let r = new Date(t.expires_at) > new Date(Date.now() + 60e3) ? await go(access) : { status: 401 };
    if (r.status === 401) {
      const nt = await fetch(`${ID}/oauth2/token`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: cid, client_secret: csec, grant_type: 'refresh_token', refresh_token: dec(t.refresh) }) }).then(x => x.json()).catch(() => ({}));
      if (!nt.access_token) { await store.dropToken(user); return null; } // стример отозвал доступ
      await store.saveToken(user, { access: enc(nt.access_token), refresh: enc(nt.refresh_token || dec(t.refresh)), expires: nt.expires_in });
      access = nt.access_token;
      r = await go(access);
    }
    return r.ok ? r.json() : null;
  }
  // идёт ли эфир и кто сидит в чате (twitch id). Список чата листаем по 1000
  async function chatters(user, twitchId) {
    const live = await helix(user, `streams?user_id=${twitchId}`);
    if (!live?.data?.length) return null;
    const ids = [];
    let after = '';
    for (let page = 0; page < 20; page++) {
      const j = await helix(user, `chat/chatters?broadcaster_id=${twitchId}&moderator_id=${twitchId}&first=1000${after ? '&after=' + after : ''}`);
      if (!j) break;
      for (const c of j.data || []) ids.push(String(c.user_id));
      after = j.pagination?.cursor || '';
      if (!after) break;
    }
    return ids;
  }

  return { sign: mac, extra: f => { meExtra = f; }, ban: id => banned.add(id), bye: req => setCookie(req, 'sq_s', '', 0), on: twitch || dev, twitch, session, wsUser, handle, chatters };
}
