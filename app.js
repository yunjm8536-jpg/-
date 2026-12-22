// 변기(RE:MATH) 서버 로직 — HTTP/SSE 어댑터(server.js)와 분리되어 있어 네트워크 없이도 테스트 가능.
// 관리자 권한: 문제 입력·학습(/api/admin/*)은 관리자 로그인 세션에서만 허용. 일반 사용자는 읽기·변형 생성만 가능.
import crypto from 'node:crypto'; import fs from 'node:fs';
import { checkOriginal, lintHardcoded, generateVariant, sameAnswer, previewOriginal, TYPES } from './engine.js'; import { cleanSpec, normSubject } from './text.js';
const readJson = f => JSON.parse(fs.readFileSync(new URL(f, import.meta.url), 'utf8'));
const DEFAULT_ADMIN = { id: 'admin-mathteacher123', salt: 'b7e1d94c2a6f80c35d1e49a7f2b06c88', hash: 'de5f6bea7f4dafb13ec98fa05409f908f7262056953407f3d0f20dfc6eda071b' }; // 비밀번호 원문은 저장하지 않는다(scrypt). 운영에서는 ADMIN_PASSWORD 환경변수로 교체 권장
export class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const sniff = buf => buf.subarray(0, 1024).includes('%PDF-') ? 'application/pdf' : buf.length > 8 && buf.toString('hex', 0, 8) === '89504e470d0a1a0a' ? 'image/png' : buf.length > 3 && buf.toString('hex', 0, 3) === 'ffd8ff' ? 'image/jpeg' : buf.length > 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP' ? 'image/webp' : null;
const bad = (m, s = 400) => { throw new HttpError(s, m); };
const rid = () => crypto.randomBytes(8).toString('hex'), now = () => Date.now();
const scrypt = (pw, salt) => crypto.scryptSync(String(pw), salt, 32).toString('hex');
const same = (a, b) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && crypto.timingSafeEqual(x, y); };
const SHOP=[{"id": "title0", "name": "수학 새싹", "emoji": "+", "price": 300, "grade": "일반", "color": "#606b79", "desc": "첫 문제 풀이 완료"}, {"id": "title1", "name": "오답 수집가", "emoji": "×", "price": 300, "grade": "일반", "color": "#606b79", "desc": "오답노트 10개 작성"}, {"id": "title2", "name": "개념 탐험가", "emoji": "√", "price": 700, "grade": "고급", "color": "#39825a", "desc": "개념 강의 20개 수강"}, {"id": "title3", "name": "개근 수학러", "emoji": "7", "price": 700, "grade": "고급", "color": "#39825a", "desc": "7일 연속 학습"}, {"id": "title4", "name": "연산 머신", "emoji": "Σ", "price": 700, "grade": "고급", "color": "#39825a", "desc": "연산 100문제 5분 내 정답"}, {"id": "title5", "name": "실수 제로", "emoji": "=", "price": 1200, "grade": "희귀", "color": "#435fd0", "desc": "50문제 연속 정답"}, {"id": "title6", "name": "킬러 문항 헌터", "emoji": "!", "price": 1200, "grade": "희귀", "color": "#435fd0", "desc": "최고 난이도 문제 30개 해결"}, {"id": "title7", "name": "확률의 지배자", "emoji": "%", "price": 1200, "grade": "희귀", "color": "#435fd0", "desc": "확률과 통계 단원 만점"}, {"id": "title8", "name": "미적분 정복자", "emoji": "∫", "price": 2500, "grade": "영웅", "color": "#6841c5", "desc": "미적분 전 단원 마스터"}, {"id": "title9", "name": "허수의 신", "emoji": "i", "price": 2500, "grade": "영웅", "color": "#6841c5", "desc": "복소수 단원 만점"}, {"id": "title10", "name": "만점 사냥꾼", "emoji": "100", "price": 2500, "grade": "영웅", "color": "#6841c5", "desc": "모의고사 만점 달성"}, {"id": "title11", "name": "현역 합격자", "emoji": "✓", "price": 5000, "grade": "전설", "color": "#a77729", "desc": "목표 대학 합격 인증"}, {"id": "title12", "name": "수학의 신", "emoji": "π", "price": 5000, "grade": "전설", "color": "#a77729", "desc": "모든 칭호 획득"}];
const tierOf=(p,r)=>p>=5000?(r && r<=10?'챌린저':'마스터'):['브론즈','실버','골드','플래티넘','다이아몬드'][Math.floor(p/1000)];
const BOT = { id: 'bot', username: '연습봇🤖', grade: '-', avatar: '🤖', points: 0, tier: '연습', practice: true };

export function learn(p) { // 관리자 서버의 "학습": 구조화 → 시험 생성 → 검증을 통과해야 학습 완료   ← [외부 LLM 연동 지점: 스펙 자동 구조화]
  p = Object.assign(p, cleanSpec(p)); p.subject = normSubject(p.subject);
  for (const k of ['subject', 'intro', 'goal']) if (!p[k]) throw new Error('필수 필드 누락: ' + k);
  p.structure = { unit: '', concepts: [], ...(p.structure || {}) }; const rep = {};
  const oc = checkOriginal(p); rep.원본대조 = oc.status; const lw = lintHardcoded(p); if (lw.length) rep.경고 = lw; // 원본 수치·정답 대조(실패 시 학습 거부)
  for (const t of TYPES) { if (t !== '유사 변형' && !(t === '응용 변형' ? p.applied : p.advanced)) { rep[t] = '스펙 없음'; continue; }
    try { generateVariant({ ...p, id: 't' }, { type: t, seed: 1 }); rep[t] = 'OK'; } catch (e) { rep[t] = '실패: ' + e.message; } }
  if (Array.isArray(p.options)) { rep.options = {}; p.options = p.options.filter(o => { try { if (!o.name) throw new Error('name 없음'); const v = generateVariant({ ...p, id: 't' }, { type: '유사 변형', seed: 1, optionName: o.name }); rep.options[o.name] = v.option === o.name ? 'OK' : '실패'; return v.option === o.name; } catch (e) { rep.options[o?.name || '?'] = '실패: ' + e.message; return false; } }); }
  if (rep['유사 변형'] !== 'OK') throw new Error('유사 변형 시험 생성 실패: ' + rep['유사 변형'] + ' (answerExpr/constraints/steps 마지막 단계에 정답 [[=answerExpr]] 포함 여부 점검)');
  p.learned = true; p.learnReport = rep; return p;
}

export function createApp({ store, env = process.env, fetchFn = globalThis.fetch, opts = {} } = {}) {
  const O = { roundMs: 90000, nextDelay: 3000, startDelay: 1500, botWaitMs: 30000, graceMs: 20000, sessionMs: 30 * 864e5, adminSessionMs: 12 * 36e5, ...opts };
  const D = store.data, save = () => store.save();
  for(const user of D.users){user.equipped=(user.equipped||[]).filter(id=>SHOP.some(t=>t.id===id)).slice(0,1)}
  // ───────── 백업·복원 / 패치 노트 ─────────
  const BUILTIN_NOTES = [
    { id: 'v03', title: '업데이트 03 · 칭호 상점과 모의시험', createdAt: Date.parse('2026-12-21'), body: '· 상점이 칭호 13종(일반 300 / 고급 700 / 희귀 1200 / 영웅 2500 / 전설 5000 PT)으로 바뀌었습니다. 프로필에서 착용할 수 있습니다.\n· 문제 아카이브에서 저장한 문제로 50분 모의시험을 보고 자동 채점을 받을 수 있습니다.\n· 게시판에 PDF·이미지를 첨부할 수 있습니다.' },
    { id: 'v04', title: '업데이트 04 · 안내 개편과 데이터 백업', createdAt: Date.parse('2026-12-22'), body: '· 모든 회원이 관리자 안내와 패치 노트를 볼 수 있습니다. 새 패치 노트가 있으면 NEW 표시가 나타납니다.\n· 게시판 첨부 업로드를 개선했습니다. 파일 종류를 내용으로 확인하므로 PDF가 인식되지 않던 문제가 줄어듭니다.\n· 관리자 화면에 데이터 백업·복원 기능이 생겼습니다.' }
  ];
  const normalize = () => {
    for (const u of D.users) { u.points = +u.points || 0; u.rp = +u.rp >= 0 && u.rp !== null && u.rp !== undefined && u.rp !== '' ? +u.rp : u.points; if (!Array.isArray(u.items)) u.items = []; u.equipped = (Array.isArray(u.equipped) ? u.equipped : []).filter(id => SHOP.some(t => t.id === id)).slice(0, 1); for (const k of ['w', 'l', 'd']) u[k] = +u[k] || 0; }
    for (const p of D.problems) p.subject = normSubject(p.subject);
    if (typeof D.notice !== 'string') D.notice = '';
    if (!Array.isArray(D.hiddenNotes)) D.hiddenNotes = [];
    if (!Array.isArray(D.patchNotes)) D.patchNotes = [];
    for (const n of BUILTIN_NOTES) if (!D.patchNotes.some(x => x.id === n.id) && !D.hiddenNotes.includes(n.id)) D.patchNotes.push({ ...n });
    D.patchNotes.sort((a, b) => b.createdAt - a.createdAt);
  };
  normalize(); store.save(true);
  const makeBackup = () => {
    const users = D.users.filter(u => !u.isAdmin), ids = new Set(users.map(u => u.id));
    const data = { problems: D.problems, users, accounts: D.accounts.filter(a => a.provider !== 'admin' && ids.has(a.userId)), archive: D.archive.filter(a => ids.has(a.userId)), posts: D.posts, notice: D.notice, patchNotes: D.patchNotes, hiddenNotes: D.hiddenNotes };
    return { format: 'remath-backup', version: 1, createdAt: now(), counts: { problems: data.problems.length, users: users.length, accounts: data.accounts.length, archive: data.archive.length, posts: data.posts.length }, data };
  };
  const restoreBackup = b => {
    const bk = b?.backup, mode = b?.mode === 'replace' ? 'replace' : 'merge';
    if (!bk || bk.version!==1 || bk.format !== 'remath-backup' || !bk.data || typeof bk.data !== 'object') bad('변기 백업 파일이 아닙니다');
    const d = bk.data, list = k => { const v = d[k]; if (!Array.isArray(v) || v.some(x => !x || typeof x !== 'object' || Array.isArray(x) || typeof x.id !== 'string' || !x.id)) bad(`백업 파일이 손상되었습니다 (${k})`); return v; };
    const problems = list('problems'), users = list('users').filter(u => !u.isAdmin), accounts = list('accounts').filter(a => a.provider !== 'admin'), archive = list('archive'), posts = list('posts');
    if (users.some(u => typeof u.username !== 'string')) bad('백업 파일이 손상되었습니다 (users)');
    if (accounts.some(a => typeof a.userId !== 'string' || (a.provider === 'local' && (typeof a.salt !== 'string' || typeof a.hash !== 'string')))) bad('백업 파일이 손상되었습니다 (accounts)');
    if (problems.some(p => typeof p.subject !== 'string')) bad('백업 파일이 손상되었습니다 (problems)');
    if(users.some(u=>D.users.some(x=>x.isAdmin&&x.id===u.id))||accounts.some(a=>a.id.toLowerCase()===ADMIN.id.toLowerCase()))bad('관리자 계정 충돌');
    if (store.file) { store.flush(); if (fs.existsSync(store.file)) fs.copyFileSync(store.file, store.file + '.before-restore-' + now()); } // 복원 직전 상태 보관
    const admins = D.users.filter(u => u.isAdmin), adminAcc = D.accounts.filter(a => a.provider === 'admin'), skipped = { users: 0, accounts: 0, problems: 0, posts: 0, archive: 0 };
    let U, A, P, R, X;
    if (mode === 'replace') { U = users; A = accounts.filter(a => users.some(u => u.id === a.userId)); P = problems; R = posts; X = archive; }
    else {
      const have = new Set(D.accounts.map(a => String(a.id).toLowerCase())), haveU = new Set(D.users.map(u => u.id));
      A = []; const okU = new Set(); for (const a of accounts) { const k = String(a.id).toLowerCase(); if (haveU.has(a.userId) || have.has(k) || !users.some(u => u.id === a.userId)) { skipped.accounts++; continue; } have.add(k); A.push(a); okU.add(a.userId); }
      U = users.filter(u => !haveU.has(u.id) && okU.has(u.id)); skipped.users = users.length - U.length;
      P = problems.filter(p => !D.problems.some(x => x.id === p.id)); skipped.problems = problems.length - P.length;
      R = posts.filter(p => !D.posts.some(x => x.id === p.id)); skipped.posts = posts.length - R.length;
      X = archive.filter(p => !D.archive.some(x => x.id === p.id)); skipped.archive = archive.length - X.length;
    }
    if (mode === 'replace') { D.users = [...admins, ...U]; D.accounts = [...adminAcc, ...A]; D.problems = [...P]; D.posts = [...R]; D.archive = [...X]; }
    else { D.users.push(...U); D.accounts.push(...A); D.problems.push(...P); D.posts.push(...R); D.archive.push(...X); }
    const ids = new Set(D.users.map(u => u.id)); D.archive = D.archive.filter(a => ids.has(a.userId)); // 주인 없는 데이터는 제외
    if (typeof d.notice === 'string' && (mode === 'replace' || !D.notice)) D.notice = d.notice.slice(0, 120);
    if (Array.isArray(d.hiddenNotes) && mode === 'replace') D.hiddenNotes = d.hiddenNotes.filter(x => typeof x === 'string');
    if (Array.isArray(d.patchNotes)) { const clean = d.patchNotes.filter(n => n && typeof n.id === 'string' && typeof n.title === 'string' && typeof n.body === 'string' && Number.isFinite(+n.createdAt)).map(n => ({ id: n.id, title: n.title.slice(0, 60), body: n.body.slice(0, 3000), createdAt: +n.createdAt })); D.patchNotes = mode === 'replace' ? clean : [...D.patchNotes, ...clean.filter(n => !D.patchNotes.some(x => x.id === n.id))]; }
    normalize(); store.save(true); for (const t of ['problems', 'board', 'rank', 'config']) sync(t);
    return { ok: true, mode, restored: { problems: P.length, users: U.length, accounts: A.length, posts: R.length, archive: X.length }, skipped };
  };
  const ADMIN = { id: (env.ADMIN_ID || DEFAULT_ADMIN.id).toLowerCase(), salt: DEFAULT_ADMIN.salt, hash: env.ADMIN_PASSWORD ? scrypt(env.ADMIN_PASSWORD, DEFAULT_ADMIN.salt) : DEFAULT_ADMIN.hash };
  let mig = false; for (const p of D.problems) { const n = normSubject(p.subject); if (n !== p.subject) { p.subject = n; mig = true; } } if (mig) store.save(true); // 이미 저장된 문제의 과목명도 새 분류로 정리
  // 최초 실행: 예시 문제 적재
  if (!D.problems.length) { D.problems.push(learn({ ...readJson('./seed.json'), id: 'seed-quad' }), learn({ ...readJson('./figseed.json'), id: 'seed-fig' })); store.save(true); }

  // ───────── SSE 허브 (실시간 푸시) ─────────
  const conns = new Map(); // userId -> Set(send)
  const hub = {
    connect(uid, send) { if (!conns.has(uid)) conns.set(uid, new Set()); conns.get(uid).add(send); resume(uid);
      return () => { const s = conns.get(uid); s?.delete(send); if (s && !s.size) { conns.delete(uid); disconnected(uid); } }; },
    emitTo(uid, e, d) { conns.get(uid)?.forEach(f => { try { f(e, d); } catch { } }); },
    broadcast(e, d) { conns.forEach(set => set.forEach(f => { try { f(e, d); } catch { } })); },
    online: () => conns.size,
  };
  const sync = topic => hub.broadcast('sync', { topic, at: now() });

  // ───────── 공통 헬퍼 ─────────
  for(const u of D.users) u.rp ??= u.points || 0;
  const rankList = () => D.users.filter(u => !u.isAdmin).sort((a, b) => b.rp - a.rp || b.w - a.w || a.createdAt - b.createdAt);
  const pub = u => { const x = { ...u };  x.winRate = u.w + u.l + u.d ? +(100 * u.w / (u.w + u.l + u.d)).toFixed(2) : 0; x.rank = u.isAdmin ? null : rankList().findIndex(r => r.id === u.id) + 1; x.tier=tierOf(u.rp,x.rank); return x; };
  const userOf = id => D.users.find(u => u.id === id);
  const nm = id => userOf(id)?.username || '(탈퇴)';
  const learnedProblems = () => D.problems.filter(p => p.learned);
  const mkUser = (name, extra = {}) => { const u = { id: rid(), username: String(name || 'user').trim().slice(0, 20) || 'user', grade: '고1', avatar: '🙂', points: 0, rp:0, w: 0, l: 0, d: 0, items: [], equipped: [], createdAt: now(), ...extra }; D.users.push(u); return u; };
  const newSession = (u, admin = false) => { const t = crypto.randomBytes(24).toString('hex'); for (const [k, v] of Object.entries(D.sessions)) if (v.exp < now()) delete D.sessions[k]; D.sessions[t] = { userId: u.id, admin, exp: now() + (admin ? O.adminSessionMs : O.sessionMs) }; save(); return { token: t, user: pub(u) }; };
  const normId = s => String(s || '').trim().toLowerCase();
  const checkId = raw => { const id = normId(raw); if (!id) return { ok: false, msg: '' };
    if (!/^[a-z0-9][a-z0-9_-]{3,19}$/.test(id)) return { ok: false, msg: '4~20자의 영문 소문자·숫자·_·- 만 사용할 수 있습니다 (대소문자 구분 없음)' };
    if (id === ADMIN.id || id.startsWith('admin')) return { ok: false, msg: '사용할 수 없는 아이디입니다 (admin 으로 시작하는 아이디는 예약됨)' };
    if (D.accounts.some(a => a.id === id)) return { ok: false, msg: '이미 사용 중인 아이디입니다' };
    return { ok: true, msg: '사용 가능한 아이디입니다' }; };
  const fails = new Map(); // 로그인 시도 제한(메모리)
  const guard = k => { const f = fails.get(k); if (f && now() < f.until) bad(`로그인 시도가 너무 많습니다. ${Math.ceil((f.until - now()) / 1000)}초 후 다시 시도하세요`, 429); };
  const failed = k => { const f = fails.get(k) || { n: 0, until: 0 }; f.n++; if (f.n >= 5) { f.n = 0; f.until = now() + 60000; } fails.set(k, f); };

  // ───────── 대결 (실제 유저 간 5판 3선승제) ─────────
  const Q = new Map(), M = new Map(), inMatch = new Map(); // Q: subject -> [{uid, t}], M: id -> match, inMatch: uid -> matchId
  const toMatch = (m, e, d) => m.ids.forEach(i => i !== 'bot' && hub.emitTo(i, e, d));
  const after = (m, ms, f) => { const t = setTimeout(() => { if (!m.ended) f(); }, ms); t.unref?.(); m.timers.push(t); return t; };
  const roundPayload = m => ({ choices:m.cur.choices,locked:m.cur.locked,used:m.cur.used, round: m.round, body: m.cur.v.body, figure: m.cur.v.figure, deadline: m.cur.deadline, score: { ...m.score } });
  function startMatch(key, ids, practice) { const [subject,mc]=JSON.parse(key);
    const m = { id: rid(), mc, subject, ids, practice, score: Object.fromEntries(ids.map(i => [i, 0])), round: 0, cur: null, ended: false, timers: [] };
    M.set(m.id, m); ids.forEach(i => i !== 'bot' && inMatch.set(i, m.id));
    m.players = ids.map(i => i === 'bot' ? BOT : pub(userOf(i)));
    toMatch(m, 'battle:start', { players: m.players, practice }); after(m, O.startDelay, () => nextRound(m));
  }
  function nextRound(m) {
    const pool = learnedProblems().filter(p => p.subject === m.subject); let v = null;
    for (let i = 0; i < 6 && !v && pool.length; i++) { try { v = generateVariant(pool[Math.floor(Math.random() * pool.length)], { type: '유사 변형' }); } catch { } }
    if (!v) { toMatch(m, 'battle:error', '문제를 생성하지 못해 대결을 종료합니다'); return finish(m, null, { silent: true }); }
    m.round++; m.cur = { used:[],locked:null,v, solved: false, deadline: now() + O.roundMs };
    if(m.mc){const c=m.cur,n=Number(v.answerValue),k=Math.floor(Math.random()*5); c.correct=k; c.choices=Array.from({length:5},(_,i)=>String(+(n+(i-k)*Math.max(1,Math.floor(Math.abs(n)/10))).toPrecision(14))); c.choices[k]=String(+n.toPrecision(14));}
    toMatch(m, 'battle:round', roundPayload(m)); m.cur.timer = after(m, O.roundMs, () => endRound(m, null));
    if (m.practice && !m.mc && Math.random() < 0.5) after(m, 8000 + Math.random() * 40000, () => endRound(m, 'bot'));
  }
  function endRound(m, winner) {
    if (!m.cur || m.cur.solved) return; m.cur.solved = true; clearTimeout(m.cur.timer); if (winner) m.score[winner]++;
    toMatch(m, 'battle:result', { winner, answer: String(m.cur.v.answer), score: { ...m.score } });
    const [a, b] = m.ids; if (m.score[a] === 3 || m.score[b] === 3 || m.round >= 5) { const w = m.score[a] === m.score[b] ? null : (m.score[a] > m.score[b] ? a : b); after(m, 1200, () => finish(m, w)); } else after(m, O.nextDelay, () => nextRound(m));
  }
  function finish(m, winner, { silent = false } = {}) {
    if (m.ended) return; m.ended = true; m.timers.forEach(clearTimeout); M.delete(m.id); m.ids.forEach(i => inMatch.get(i) === m.id && inMatch.delete(i));
    if (!m.practice && !silent) { for (const i of m.ids) { const u = userOf(i); if (!u) continue; if (!winner) u.d++; else if (winner === i) { u.w++; u.points += 100; u.rp+=100; } else {u.l++;u.rp=Math.max(0,u.rp-50);} } save(); sync('rank'); }
    if (!silent) m.ids.forEach(i => { if (i === 'bot') return; hub.emitTo(i, 'battle:end', { winner, reward: !m.practice && winner === i ? 100 : 0, practice: m.practice }); });
  }
  function leave(uid) { for (const [s, arr] of Q) { const k = arr.filter(x => { if (x.uid === uid) { clearTimeout(x.t); return false; } return true; }); k.length ? Q.set(s, k) : Q.delete(s); }
    const m = M.get(inMatch.get(uid)); if (m) { const other = m.ids.find(i => i !== uid); finish(m, m.practice ? null : other); } }
  function disconnected(uid) { const t = setTimeout(() => { if (!conns.has(uid)) leave(uid); }, O.graceMs); t.unref?.(); }
  function resume(uid) { const m = M.get(inMatch.get(uid)); if (!m) return; hub.emitTo(uid, 'battle:start', { players: m.players, practice: m.practice }); if (m.cur && !m.cur.solved) hub.emitTo(uid, 'battle:round', roundPayload(m)); }
  function matchReq(uid, subject,mc) {
    if (inMatch.has(uid)) bad('이미 진행 중인 대결이 있습니다'); if (!learnedProblems().some(p => p.subject === subject)) bad('해당 과목에 학습된 문제가 없습니다');
    subject=JSON.stringify([subject,mc]); leave(uid); const arr = Q.get(subject) || []; const other = arr.find(x => x.uid !== uid);
    if (other) { clearTimeout(other.t); Q.set(subject, arr.filter(x => x !== other)); return startMatch(subject, [other.uid, uid], false); }
    const ent = { uid, t: null }; ent.t = setTimeout(() => { Q.set(subject, (Q.get(subject) || []).filter(x => x !== ent)); if (conns.has(uid) && !inMatch.has(uid)) startMatch(subject, [uid, 'bot'], true); }, O.botWaitMs); ent.t.unref?.();
    Q.set(subject, [...arr, ent]); hub.emitTo(uid, 'battle:waiting', { botAfterMs: O.botWaitMs });
  }
  function answerReq(uid, answer,round) { const m = M.get(inMatch.get(uid)); if (!m?.cur || m.cur.solved) return;
    const c=m.cur;if(round!=null&&round!==m.round)return;
    if(m.mc){if(round!==m.round||c.locked===uid||!Number.isInteger(answer)||answer<0||answer>4||c.used.includes(answer))return;
      if(answer===c.correct)return endRound(m,uid);c.used.push(answer); c.locked=uid;
      const notify=()=>toMatch(m,'battle:turn',{locked:c.locked,used:c.used});notify();
      if(m.practice)after(m,1600,()=>{if(m.cur!==c||c.solved)return;const i=c.choices.findIndex((_,j)=>j!==c.correct&&!c.used.includes(j));if(i<0||Math.random()<.25)return endRound(m,'bot');c.used.push(i);c.locked='bot';notify()});return;}
    if (sameAnswer(String(answer ?? ''), String(m.cur.v.answerValue)) || String(answer)===String(c.v.answer)) endRound(m, uid); else hub.emitTo(uid, 'battle:wrong', {}); }

  // ───────── HTTP API ─────────
  async function handle({ method = 'GET', path: p, query = {}, body = {}, headers = {}, ip = '?' }) {
    try { return { status: 200, body: await route(method, p, query, body || {}, headers, ip) ?? {} }; }
    catch (e) { if (e instanceof HttpError) return { status: e.status, body: { error: e.message } }; console.error(e); return { status: 500, body: { error: '서버 오류: ' + e.message } }; }
  }
  async function route(method, path, q, b, headers, ip) {
    const s = path.replace(/^\/api\/?/, '').split('/').filter(Boolean), k = s[0];
    if (k === 'health') return { ok: true, online: hub.online() };
    if(k==='config')return {notice:D.notice||'',patchNotes:D.patchNotes};
    if (k === 'auth') return authRoute(method, s, q, b, headers, ip);
    const tok = (headers.authorization || '').replace(/^Bearer /i, '') || q.token || ''; const ss = D.sessions[tok];
    if (!ss || ss.exp < now()) bad('로그인이 필요합니다', 401); const me = userOf(ss.userId); if (!me) bad('로그인이 필요합니다', 401);
    // ── 관리자 전용: 문제 입력·학습 ──
    if (k === 'admin') { if (!ss.admin || !me.isAdmin) bad('Forbidden: 관리자 권한이 필요합니다', 403); return adminRoute(method, s, b); }
    if(k==='grade'&&method==='POST'){if(!Array.isArray(b.rows)||b.rows.length>50)bad('문항 수 오류');return b.rows.map(({id,value})=>{const x=D.archive.find(z=>z.userId===me.id&&z.id===id);if(!x)return null;const a=String(value??'').trim().replaceAll('π','pi').replaceAll('×','*').replaceAll('÷','/').replaceAll('−','-');if(!a||a.length>80)return false;return a===String(x.answer).trim()||(/^[0-9+*/(). \-]+$/.test(a.replace(/sqrt|pi/g,''))&&sameAnswer(a,x.answer))})}
    if(k==='notice'&&method==='PUT'){if(!ss.admin||!me.isAdmin)bad('관리자 전용',403);D.notice=String(b.text??'').replace(/[\r\n]/g,' ').slice(0,120);save();sync('config');return D.notice}
    if(k==='patchnotes'){if(!ss.admin||!me.isAdmin)bad('관리자 전용',403);
      if(method==='POST'){const title=String(b.title??'').trim().slice(0,60),body=String(b.body??'').trim().slice(0,3000);if(!title||!body)bad('제목과 내용을 입력하세요');D.patchNotes=[{id:rid(),title,body,createdAt:now()},...D.patchNotes].slice(0,30);save();sync('config');return D.patchNotes}
      if(method==='DELETE'){const id=s[1];D.patchNotes=D.patchNotes.filter(x=>x.id!==id);if(!D.hiddenNotes.includes(id))D.hiddenNotes.push(id);save();sync('config');return D.patchNotes}
      bad('허용되지 않은 요청',405)}
    if (k === 'me') { if (method === 'PUT') { for (const f of ['username', 'grade', 'avatar']) if (b[f]) me[f] = String(b[f]).slice(0, 20); save(); sync('rank'); } return pub(me); }
    if (k === 'rank') { const lim = Math.min(100, +q.limit || 20), all = rankList(); return { top: all.slice(0, lim).map((u, i) => ({ rank: i + 1, id: u.id, username: u.username, avatar: u.avatar, equipped: u.equipped, tier: tierOf(u.rp,i+1), rp:u.rp, points: u.points, w: u.w, l: u.l, d: u.d })), total: all.length, me: me.isAdmin ? null : all.findIndex(u => u.id === me.id) + 1 }; }
    if (k === 'problems') { if (method !== 'GET') bad('Forbidden: 문제 입력·학습은 관리자 서버(관리자 로그인)에서만 가능합니다', 403);
      if (s[2] === 'preview') { const x = learnedProblems().find(v => v.id === s[1]); if (!x) bad('학습된 문제가 없습니다', 404); return previewOriginal(x, q.option); }
      if (s[2] === 'spec') { const x = learnedProblems().find(v => v.id === s[1]); if (!x) bad('학습된 문제가 없습니다', 404); const { learnReport, ...sp } = x; return sp; }
      return learnedProblems().map(x => ({ id: x.id, code: x.id.slice(-4).toUpperCase(), subject: x.subject, title: x.title, source: x.source, no: x.no, unit: x.structure?.unit, concepts: x.structure?.concepts || [], hasFigure: !!x.figure, options: (x.options || []).map(o => ({ name: o.name, keywords: o.keywords || [] })), types: TYPES.filter(t => t === '유사 변형' || (t === '응용 변형' ? x.applied : x.advanced)) })); }
    if (k === 'variants') {
      if (s[1] === 'custom') { const base = learnedProblems().find(x => x.id === b.problemId); if (!base || !b.spec) bad('원본 문제 또는 스펙이 없습니다');
        let spec; try { spec = learn(JSON.parse(JSON.stringify({ ...b.spec, id: base.id + '_ai', subject: base.subject, options: undefined }))); } catch (e) { bad(e.message, 422); }
        try { const v = generateVariant(spec, { type: '유사 변형' }); return { ...v, problemId: base.id, type: TYPES.includes(b.type) ? b.type : v.type, ai: true, option: 'AI 맞춤: ' + String(b.requirements || '').slice(0, 100), note: undefined, unit: base.structure?.unit }; } catch (e) { bad(e.message, 422); } }
      const x = learnedProblems().find(v => v.id === b.problemId); if (!x) bad('학습된 문제가 없습니다', 404);
      try { return generateVariant(x, { type: b.type, requirements: String(b.requirements || '').slice(0, 200) }); } catch (e) { bad(e.message, 422); } }
    if (k === 'archive') { if (method === 'GET') return D.archive.filter(a => a.userId === me.id && (!q.subject || a.subject === q.subject) && (!q.type || a.type === q.type));
      if (method === 'POST') { const it = { id: rid(), userId: me.id, subject: D.problems.find(x => x.id === b.problemId)?.subject, savedAt: now() }; for (const f of ['problemId', 'type', 'seed', 'body', 'figure', 'hints', 'steps', 'answer', 'option', 'ai', 'unit']) if (b[f] !== undefined) it[f] = b[f]; D.archive.push(it); save(); return it; }
      D.archive = D.archive.filter(a => !(a.id === s[1] && a.userId === me.id)); save(); return null; }
    if (k === 'posts') return posts(method, s, b, me);
    if (k === 'shop') { if (!s[1]) return SHOP; const it = SHOP.find(i => i.id === b.itemId);
      if (s[1] === 'buy') { if (!it) bad('없는 아이템'); if (me.items.includes(it.id)) bad('이미 보유'); if (me.points < it.price) bad('포인트 부족'); me.points -= it.price; me.items.push(it.id); sync('rank'); }
      else { if (!it||!me.items.includes(b.itemId)) bad('미보유'); const i = me.equipped.indexOf(b.itemId); me.equipped=i<0?[it.id]:[];sync('rank'); } save(); return pub(me); }
    if (k === 'battle') { if (s[1] === 'match') matchReq(me.id, String(b.subject || ''),b.mode==='mc'); else if (s[1] === 'answer') answerReq(me.id, b.answer,b.round); else if (s[1] === 'leave') leave(me.id); else bad('404', 404); return { ok: true }; }
    bad('404', 404);
  }
  function posts(method, s, b, me) {
    const P = D.posts, find = id => P.find(x => x.id === id) || bad('게시글이 없습니다', 404), clip = (t, n) => String(t ?? '').slice(0, n);
    if (!s[1]) { if (method === 'GET') return P.map(p => ({ id: p.id, title: (p.file?'📎 ':'')+p.title, author: nm(p.userId), createdAt: p.createdAt, views: p.views, likes: p.likes.length, comments: p.comments.length, edited: !!p.editedAt })).reverse();
      if (!clip(b.title, 100).trim()) bad('제목을 입력하세요'); let file=null;if(b.file){const {data,name}=b.file;if(typeof data!=='string'||data.length>14500000)bad('10MB 이하만 가능합니다');const m=data.match(/^data:[^,;]*(?:;[^,]*)?;base64,/);if(!m)bad('파일 형식 오류');const buf=Buffer.from(data.slice(m[0].length),'base64'),mime=sniff(buf);if(buf.length>10485760)bad('10MB 이하만 가능합니다');if(!mime)bad('PDF, JPG, PNG, WebP 파일만 올릴 수 있습니다');file={name:String(name||'첨부').replace(/[\\/:*?"<>|\r\n]/g,'_').slice(0,100),data:'data:'+mime+';base64,'+buf.toString('base64')}}
      const p = { file,id: rid(), userId: me.id, title: clip(b.title, 100), content: clip(b.content, 5000), createdAt: now(), views: 0, likes: [], comments: [] }; P.push(p); save(); sync('board'); return p; }
    const p = find(s[1]);
    if (s[2] === 'comments') { if (!clip(b.text, 500).trim()) bad('댓글을 입력하세요'); p.comments.push({ id: rid(), userId: me.id, text: clip(b.text, 500), createdAt: now() }); save(); sync('board'); return {}; }
    if (s[2] === 'like') { const i = p.likes.indexOf(me.id); i < 0 ? p.likes.push(me.id) : p.likes.splice(i, 1); save(); sync('board'); return { likes: p.likes.length }; }
    if (method === 'GET') { p.views++; save(); return { ...p, author: nm(p.userId), edited: !!p.editedAt, comments: p.comments.map(c => ({ ...c, author: nm(c.userId) })) }; }
    if (p.userId !== me.id && !(me.isAdmin && method === "DELETE")) bad('권한 없음', 403);
    if (method === 'PUT') { if (!clip(b.title, 100).trim()) bad('제목을 입력하세요'); Object.assign(p, { title: clip(b.title, 100), content: clip(b.content, 5000), editedAt: now() }); save(); sync('board'); return p; }
    if(method!=="DELETE") bad("허용되지 않은 요청",405); D.posts = P.filter(x => x.id !== p.id); save(); sync('board'); return null;
  }
  function adminRoute(method, s, b) { // s[0] === 'admin'
    if (s[1] === 'backup' && method === 'GET') return makeBackup();
    if (s[1] === 'restore' && method === 'POST') return restoreBackup(b);
    if (s[1] !== 'problems') bad('404', 404);
    if (s[2] === 'check') { try { const q = learn(JSON.parse(JSON.stringify({ ...b, id: 'chk' }))); return { ok: true, report: q.learnReport }; } catch (e) { return { ok: false, error: e.message }; } }
    if (method === 'GET') return D.problems;
    if (method === 'POST') { let p; try { p = learn({ ...b, id: rid(), createdAt: now() }); } catch (e) { bad(e.message, 422); } let n = 1; const t0 = p.title || ((p.source || '') + ' ' + (p.no || '')).trim() || '제목 없음';
      while (D.problems.some(x => x.subject === p.subject && x.title === (n > 1 ? `${t0} (${n})` : t0))) n++; p.title = n > 1 ? `${t0} (${n})` : t0; D.problems.push(p); save(); sync('problems'); return p; }
    if (method === 'DELETE') { D.problems = D.problems.filter(x => x.id !== s[2]); save(); sync('problems'); return null; }
    bad('404', 404);
  }
  async function authRoute(method, s, q, b, headers, ip) {
    const a = s[1];
    if (a === 'check-id') return checkId(q.id);
    if (a === 'logout') { const t = (headers.authorization || '').replace(/^Bearer /i, ''); if (D.sessions[t]) { const uid = D.sessions[t].userId; delete D.sessions[t]; save(); if (![...Object.values(D.sessions)].some(v => v.userId === uid)) leave(uid); } return {}; }
    if (a === 'signup') { const c = checkId(b.loginId); if (!c.ok) bad(c.msg || '아이디를 입력하세요'); const pw = String(b.pw || '');
      if (pw.length < 6) bad('비밀번호는 6자 이상이어야 합니다'); if (pw.length > 100) bad('비밀번호가 너무 깁니다'); if (normId(pw) === normId(b.loginId)) bad('비밀번호는 아이디와 달라야 합니다');
      const id = normId(b.loginId), u = mkUser(String(b.name || '').trim() || id), salt = crypto.randomBytes(16).toString('hex'); D.accounts.push({ id, provider: 'local', salt, hash: scrypt(pw, salt), userId: u.id, createdAt: now() }); save(); sync('rank'); return newSession(u); }
    if (a === 'login') { const id = normId(b.loginId), key = id + '|' + ip; guard(key); const pw = String(b.pw || '');
      if (id === ADMIN.id) { if (!same(scrypt(pw, ADMIN.salt), ADMIN.hash)) { failed(key); bad('아이디 또는 비밀번호가 올바르지 않습니다', 401); }
        let acc = D.accounts.find(x => x.id === ADMIN.id); if (!acc) { const u = mkUser('관리자', { isAdmin: true, grade: '교사' }); acc = { id: ADMIN.id, provider: 'admin', userId: u.id, createdAt: now() }; D.accounts.push(acc); }
        fails.delete(key); return newSession(userOf(acc.userId), true); }
      const acc = D.accounts.find(x => x.id === id && x.provider === 'local'); if (!acc || !same(scrypt(pw, acc.salt), acc.hash)) { failed(key); bad('아이디 또는 비밀번호가 올바르지 않습니다', 401); } fails.delete(key); return newSession(userOf(acc.userId)); }
    bad('404', 404);
  }
  return { handle, hub, store, _internals: { M, Q, inMatch, D } };
}
