// 수주·수행 프로세스 트래커 — Cloudflare Worker (D1 + 이메일 코드 로그인)
import { ROLES, STAGE_NAMES, PROCESS, currentStage, findTask } from './process.js';

const SESSION_DAYS = 30;
const CODE_TTL_MS = 10 * 60 * 1000;     // 로그인 코드 유효시간 10분
const CODE_RESEND_MS = 60 * 1000;       // 같은 주소로 재발송 간격 1분
const CODE_MAX_ATTEMPTS = 5;            // 코드 입력 시도 제한

// ───────────────────────── 공통 유틸 ─────────────────────────
const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
  });
const fail = (msg, status = 400) => json({ error: msg }, status);

const enc = new TextEncoder();
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const sha256 = async (s) => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
const randomToken = () => hex(crypto.getRandomValues(new Uint8Array(32)));
const randomCode = () => {
  const n = crypto.getRandomValues(new Uint32Array(1))[0] % 1000000;
  return String(n).padStart(6, '0');
};
const now = () => Date.now();
const clean = (v, max = 100) => String(v ?? '').trim().slice(0, max);

function getCookie(req, name) {
  const c = req.headers.get('cookie') || '';
  for (const part of c.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return decodeURIComponent(v.join('='));
  }
  return null;
}
/** Secure는 HTTPS(또는 배포)에서만. 로컬 wrangler(http://localhost) E2E·DEV_SHOW_CODE용. */
const sessionCookie = (token, maxAge, secure) => {
  const parts = [`sid=${token || ''}`, 'Path=/', 'HttpOnly', 'SameSite=Lax', `Max-Age=${maxAge}`];
  if (secure) parts.push('Secure');
  return parts.join('; ');
};

async function readJson(req) {
  if (!(req.headers.get('content-type') || '').includes('application/json')) throw new HttpError('JSON 요청만 받습니다', 415);
  try { return await req.json(); } catch { throw new HttpError('요청 형식이 올바르지 않습니다', 400); }
}
class HttpError extends Error {
  constructor(msg, status) { super(msg); this.status = status; }
}

const domainOf = (env) => (env.ALLOWED_DOMAIN || 'didim.com').toLowerCase();
function normalizeEmail(env, raw) {
  const email = clean(raw, 200).toLowerCase();
  const d = domainOf(env).replace(/\./g, '\\.');
  if (!new RegExp(`^[a-z0-9._%+-]+@${d}$`).test(email)) return null;
  return email;
}
const adminEmails = (env) => (env.ADMIN_EMAILS || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);

// ───────────────────────── 메일 발송 ─────────────────────────
async function sendMail(env, to, subject, text, html) {
  const from = env.MAIL_FROM;
  const fromName = env.MAIL_FROM_NAME || '수주·수행 트래커';
  // 로컬 `.dev.vars` — EMAIL/Resend 바인딩보다 우선 (e2e·메일 없이 코드 표시)
  if (env.DEV_SHOW_CODE === '1') return 'dev';
  if (env.EMAIL) {
    // Cloudflare Email Service (send_email 바인딩) — structured API
    await env.EMAIL.send({
      to,
      from: fromName ? { email: from, name: fromName } : from,
      subject,
      text,
      html,
    });
    return 'cloudflare';
  }
  if (env.RESEND_API_KEY) {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from: `${fromName} <${from}>`, to: [to], subject, text, html }),
    });
    if (!r.ok) throw new Error('Resend 발송 실패: ' + r.status + ' ' + (await r.text()).slice(0, 200));
    return 'resend';
  }
  throw new Error('메일 발송 설정이 없습니다 (send_email 바인딩 또는 RESEND_API_KEY 필요)');
}

// ───────────────────────── 인증 ─────────────────────────
async function currentUser(req, env) {
  const token = getCookie(req, 'sid');
  if (!token || !/^[0-9a-f]{64}$/.test(token)) return null;
  const th = await sha256(token);
  const row = await env.DB.prepare(
    `SELECT u.id, u.email, u.name, u.role, u.active, s.expires_at
       FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?`
  ).bind(th).first();
  if (!row || row.expires_at < now() || !row.active) return null;
  return { id: row.id, email: row.email, name: row.name, role: row.role, tokenHash: th };
}
const isAdmin = (u) => u && u.role === '관리자';
function needUser(u) { if (!u) throw new HttpError('로그인이 필요합니다', 401); return u; }
function needAdmin(u) { needUser(u); if (!isAdmin(u)) throw new HttpError('관리자만 할 수 있습니다', 403); return u; }

async function requestCode(req, env) {
  const body = await readJson(req);
  const email = normalizeEmail(env, body.email);
  if (!email) return fail(`@${domainOf(env)} 메일 주소만 사용할 수 있습니다`);
  const user = await env.DB.prepare('SELECT active FROM users WHERE email = ?').bind(email).first();
  if (user && !user.active) return fail('사용이 중지된 계정입니다. 관리자에게 문의하세요', 403);

  const prev = await env.DB.prepare('SELECT sent_at FROM login_codes WHERE email = ?').bind(email).first();
  if (prev && now() - prev.sent_at < CODE_RESEND_MS) return fail('잠시 후 다시 요청하세요 (1분에 1회)', 429);

  const code = randomCode();
  await env.DB.prepare(
    `INSERT INTO login_codes (email, code_hash, expires_at, attempts, sent_at) VALUES (?, ?, ?, 0, ?)
     ON CONFLICT(email) DO UPDATE SET code_hash = excluded.code_hash, expires_at = excluded.expires_at, attempts = 0, sent_at = excluded.sent_at`
  ).bind(email, await sha256(email + ':' + code), now() + CODE_TTL_MS, now()).run();

  const subject = `[수주·수행 트래커] 로그인 코드 ${code}`;
  const text = `로그인 코드: ${code}\n\n10분 안에 화면에 입력하세요.\n본인이 요청하지 않았다면 이 메일을 무시하세요.`;
  const html = `<div style="font-family:sans-serif;font-size:15px;color:#111"><p>수주·수행 트래커 로그인 코드입니다.</p>
    <p style="font-size:32px;font-weight:800;letter-spacing:6px;margin:16px 0">${code}</p>
    <p>10분 안에 화면에 입력하세요. 본인이 요청하지 않았다면 이 메일을 무시하세요.</p></div>`;
  let via;
  try { via = await sendMail(env, email, subject, text, html); }
  catch (e) {
    const code = e && typeof e === 'object' && e.code != null ? String(e.code) : '';
    const detail = code || (e instanceof Error ? e.message : String(e));
    console.error('mail error', detail, e);
    await env.DB.prepare('DELETE FROM login_codes WHERE email = ?').bind(email).run();
    // CF Email 진단 토큰만(짧게); 수신자·본문은 넣지 않음
    const hint = String(detail).replace(/\s+/g, ' ').slice(0, 120);
    return fail(`메일을 보내지 못했습니다 (${hint}). 관리자에게 문의하세요`, 502);
  }
  return json({ ok: true, ...(via === 'dev' ? { devCode: code } : {}) });
}

async function verifyCode(req, env, secureCookie) {
  const body = await readJson(req);
  const email = normalizeEmail(env, body.email);
  const code = clean(body.code, 10);
  if (!email || !/^\d{6}$/.test(code)) return fail('메일 주소와 6자리 코드를 확인하세요');

  const row = await env.DB.prepare('SELECT code_hash, expires_at, attempts FROM login_codes WHERE email = ?').bind(email).first();
  if (!row || row.expires_at < now()) return fail('코드가 만료되었습니다. 다시 요청하세요', 401);
  if (row.attempts >= CODE_MAX_ATTEMPTS) return fail('시도 횟수를 넘었습니다. 코드를 다시 요청하세요', 429);
  if ((await sha256(email + ':' + code)) !== row.code_hash) {
    await env.DB.prepare('UPDATE login_codes SET attempts = attempts + 1 WHERE email = ?').bind(email).run();
    return fail('코드가 일치하지 않습니다', 401);
  }
  await env.DB.prepare('DELETE FROM login_codes WHERE email = ?').bind(email).run();

  // 처음 로그인하는 사람은 자동 등록 (ADMIN_EMAILS 에 있으면 관리자, 아니면 역할 미지정)
  let user = await env.DB.prepare('SELECT id, active, role FROM users WHERE email = ?').bind(email).first();
  if (!user) {
    const role = adminEmails(env).includes(email) ? '관리자' : '';
    const r = await env.DB.prepare('INSERT INTO users (email, name, role, created_at) VALUES (?, ?, ?, ?)')
      .bind(email, email.split('@')[0], role, now()).run();
    user = { id: r.meta.last_row_id, active: 1, role };
  } else if (!user.active) {
    return fail('사용이 중지된 계정입니다', 403);
  } else if (adminEmails(env).includes(email) && user.role !== '관리자') {
    await env.DB.prepare(`UPDATE users SET role = '관리자' WHERE id = ?`).bind(user.id).run();
  }

  const token = randomToken();
  const maxAge = SESSION_DAYS * 86400;
  await env.DB.batch([
    env.DB.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').bind(await sha256(token), user.id, now() + maxAge * 1000),
    env.DB.prepare('UPDATE users SET last_login = ? WHERE id = ?').bind(now(), user.id),
    env.DB.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(now()),
  ]);
  return json({ ok: true }, 200, { 'set-cookie': sessionCookie(token, maxAge, secureCookie) });
}

// ───────────────────────── 프로젝트 ─────────────────────────
async function listProjects(env) {
  const [ps, ds] = await env.DB.batch([
    env.DB.prepare('SELECT id, name, client, pm, pm_name, amount, start_date, created_at FROM projects ORDER BY created_at DESC'),
    env.DB.prepare('SELECT project_id, task_id, user_name, role, skip, at FROM task_done'),
  ]);
  const map = new Map(ps.results.map((p) => [p.id, {
    id: p.id, name: p.name, client: p.client, pm: p.pm, pmName: p.pm_name, amount: p.amount, start: p.start_date, created: p.created_at, done: {},
  }]));
  for (const d of ds.results) {
    const p = map.get(d.project_id);
    if (p) p.done[d.task_id] = { by: d.user_name, role: d.role, at: d.at, skip: !!d.skip };
  }
  return [...map.values()];
}

async function createProject(req, env, user) {
  if (!user.role) throw new HttpError('역할이 지정된 사용자만 등록할 수 있습니다', 403);
  const b = await readJson(req);
  const p = {
    id: 'pj' + now().toString(36) + randomToken().slice(0, 6),
    name: clean(b.name, 80), client: clean(b.client, 60),
    pm: b.pm === 'out' ? 'out' : 'our', pmName: clean(b.pmName, 30),
    amount: Math.max(0, Math.min(Number(String(b.amount ?? '').replace(/,/g, '')) || 0, 1e13)),
    start: /^\d{4}-\d{2}-\d{2}$/.test(b.start || '') ? b.start : '',
  };
  if (!p.name || !p.client) return fail('프로젝트명과 고객사를 입력하세요');
  await env.DB.batch([
    env.DB.prepare('INSERT INTO projects (id, name, client, pm, pm_name, amount, start_date, created_at, created_by) VALUES (?,?,?,?,?,?,?,?,?)')
      .bind(p.id, p.name, p.client, p.pm, p.pmName, p.amount, p.start, now(), user.id),
    env.DB.prepare('INSERT INTO events (project_id, task_id, action, user_name, role, at) VALUES (?, NULL, ?, ?, ?, ?)')
      .bind(p.id, 'create', user.name, user.role, now()),
  ]);
  return json({ ok: true, id: p.id });
}

async function taskAction(req, env, user, projectId, taskId) {
  const { action } = await readJson(req);
  if (!['done', 'skip', 'undo'].includes(action)) return fail('알 수 없는 동작입니다');
  const p = await env.DB.prepare('SELECT id, pm FROM projects WHERE id = ?').bind(projectId).first();
  if (!p) return fail('프로젝트가 없습니다', 404);
  const found = findTask(p.pm, taskId);
  if (!found) return fail('업무가 없습니다', 404);

  const rows = (await env.DB.prepare('SELECT task_id, user_id FROM task_done WHERE project_id = ?').bind(projectId).all()).results;
  const done = Object.fromEntries(rows.map((r) => [r.task_id, r]));
  const cur = currentStage(p.pm, done);
  const canDo = isAdmin(user) || found.task.main.includes(user.role);

  if (action === 'undo') {
    const rec = done[taskId];
    if (!rec) return fail('완료되지 않은 업무입니다');
    if (!isAdmin(user) && rec.user_id !== user.id) return fail('본인이 처리한 업무만 되돌릴 수 있습니다', 403);
  } else {
    if (!canDo) return fail(`이 업무의 주담당(${found.task.main.join('·')})만 처리할 수 있습니다`, 403);
    if (done[taskId]) return fail('이미 처리된 업무입니다', 409);
    if (found.stage !== cur) return fail('현재 진행 중인 단계의 업무만 처리할 수 있습니다', 409);
    if (action === 'skip' && !found.task.opt) return fail('해당 없음 처리를 할 수 없는 업무입니다');
  }

  const stmts = action === 'undo'
    ? [env.DB.prepare('DELETE FROM task_done WHERE project_id = ? AND task_id = ?').bind(projectId, taskId)]
    : [env.DB.prepare('INSERT INTO task_done (project_id, task_id, user_id, user_name, role, skip, at) VALUES (?,?,?,?,?,?,?)')
        .bind(projectId, taskId, user.id, user.name, user.role, action === 'skip' ? 1 : 0, now())];
  stmts.push(env.DB.prepare('INSERT INTO events (project_id, task_id, action, user_name, role, at) VALUES (?,?,?,?,?,?)')
    .bind(projectId, taskId, action, user.name, user.role, now()));
  await env.DB.batch(stmts);

  if (action !== 'undo') done[taskId] = { user_id: user.id };
  else delete done[taskId];
  return json({ ok: true, before: cur, after: currentStage(p.pm, done) });
}

// ───────────────────────── 라우터 ─────────────────────────
async function api(req, env, url) {
  const path = url.pathname.replace(/\/+$/, '');
  const m = req.method;
  const user = await currentUser(req, env);
  const secureCookie = url.protocol === 'https:';
  let r;

  // CSRF 보호: 상태를 바꾸는 요청은 같은 출처에서만
  if (m !== 'GET' && m !== 'HEAD') {
    const origin = req.headers.get('origin');
    if (origin && origin !== url.origin) return fail('허용되지 않은 요청입니다', 403);
  }

  if (path === '/api/config' && m === 'GET') return json({ domain: domainOf(env), roles: ROLES, stageNames: STAGE_NAMES, process: PROCESS });
  if (path === '/api/auth/request' && m === 'POST') return requestCode(req, env);
  if (path === '/api/auth/verify' && m === 'POST') return verifyCode(req, env, secureCookie);
  if (path === '/api/auth/logout' && m === 'POST') {
    if (user) await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(user.tokenHash).run();
    return json({ ok: true }, 200, { 'set-cookie': sessionCookie('', 0, secureCookie) });
  }

  if (path === '/api/me' && m === 'GET') {
    if (!user) return fail('로그인이 필요합니다', 401);
    const { tokenHash, ...u } = user; return json(u);
  }
  if (path === '/api/me' && m === 'PATCH') {
    needUser(user);
    const name = clean((await readJson(req)).name, 30);
    if (!name) return fail('이름을 입력하세요');
    await env.DB.prepare('UPDATE users SET name = ? WHERE id = ?').bind(name, user.id).run();
    return json({ ok: true });
  }

  if (path === '/api/projects' && m === 'GET') { needUser(user); return json(await listProjects(env)); }
  if (path === '/api/projects' && m === 'POST') return createProject(req, env, needUser(user));

  if ((r = path.match(/^\/api\/projects\/([\w-]+)$/)) && m === 'DELETE') {
    needAdmin(user);
    await env.DB.batch([
      env.DB.prepare('DELETE FROM task_done WHERE project_id = ?').bind(r[1]),
      env.DB.prepare('DELETE FROM events WHERE project_id = ?').bind(r[1]),
      env.DB.prepare('DELETE FROM projects WHERE id = ?').bind(r[1]),
    ]);
    return json({ ok: true });
  }
  if ((r = path.match(/^\/api\/projects\/([\w-]+)\/events$/)) && m === 'GET') {
    needUser(user);
    const ev = await env.DB.prepare('SELECT task_id, action, user_name, role, at FROM events WHERE project_id = ? ORDER BY at DESC LIMIT 300').bind(r[1]).all();
    return json(ev.results);
  }
  if ((r = path.match(/^\/api\/projects\/([\w-]+)\/tasks\/(\w+)$/)) && m === 'POST') {
    needUser(user);
    if (!user.role) return fail('역할이 지정되지 않았습니다. 관리자에게 요청하세요', 403);
    return taskAction(req, env, user, r[1], r[2]);
  }

  // 사용자 관리 (관리자)
  if (path === '/api/users' && m === 'GET') {
    needAdmin(user);
    const us = await env.DB.prepare('SELECT id, email, name, role, active, created_at, last_login FROM users ORDER BY role = \'\' DESC, name').all();
    return json(us.results);
  }
  if ((r = path.match(/^\/api\/users\/(\d+)$/)) && m === 'PATCH') {
    needAdmin(user);
    const b = await readJson(req);
    const id = Number(r[1]);
    const sets = [], vals = [];
    if (b.name !== undefined) { const n = clean(b.name, 30); if (!n) return fail('이름을 입력하세요'); sets.push('name = ?'); vals.push(n); }
    if (b.role !== undefined) {
      if (b.role !== '' && !ROLES.includes(b.role)) return fail('알 수 없는 역할입니다');
      if (id === user.id && b.role !== '관리자') return fail('본인의 관리자 권한은 해제할 수 없습니다');
      sets.push('role = ?'); vals.push(b.role);
    }
    if (b.active !== undefined) {
      if (id === user.id) return fail('본인 계정은 중지할 수 없습니다');
      sets.push('active = ?'); vals.push(b.active ? 1 : 0);
    }
    if (!sets.length) return fail('변경할 내용이 없습니다');
    const stmts = [env.DB.prepare(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`).bind(...vals, id)];
    if (b.active === false) stmts.push(env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(id));
    await env.DB.batch(stmts);
    return json({ ok: true });
  }

  return fail('없는 주소입니다', 404);
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(req);
    try {
      return await api(req, env, url);
    } catch (e) {
      if (e instanceof HttpError) return fail(e.message, e.status);
      console.error(e);
      return fail('서버 오류가 발생했습니다', 500);
    }
  },
};
