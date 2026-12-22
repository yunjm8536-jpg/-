// HTTP 서버: 정적 파일(public/) + REST(/api/*) + SSE(/api/events). 외부 의존성은 mathjs 하나뿐.
// 실행: node server.js   (환경변수: PORT, DATA_FILE, ADMIN_ID, ADMIN_PASSWORD, ALLOW_ORIGIN)
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { createApp } from './app.js'; import { createStore } from './store.js';
const ROOT = path.dirname(fileURLToPath(import.meta.url)), PUB = path.join(ROOT, 'public');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.map': 'application/json' };
export function createServer(app, { env = process.env } = {}) {
  const cors = h => { if (env.ALLOW_ORIGIN) { h['Access-Control-Allow-Origin'] = env.ALLOW_ORIGIN; h['Access-Control-Allow-Headers'] = 'Authorization, Content-Type'; h['Access-Control-Allow-Methods'] = 'GET,POST,PUT,DELETE,OPTIONS'; } return h; };
  const json = (res, status, body) => { const t = JSON.stringify(body); res.writeHead(status, cors({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })); res.end(t); };
  const readBody = (req, max = 2e6) => new Promise((ok, no) => { let n = 0; const c = []; req.on('data', d => { n += d.length; if (n > max) { no(Object.assign(new Error('요청이 너무 큽니다'), { status: 413 })); req.destroy?.(); } else c.push(d); }); req.on('end', () => ok(Buffer.concat(c).toString('utf8'))); req.on('error', no); });
  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://x'), p = decodeURIComponent(url.pathname), q = Object.fromEntries(url.searchParams);
      if (req.method === 'OPTIONS') { res.writeHead(204, cors({})); return res.end(); }
      if (p === '/api/events') { // SSE: 실시간 알림(게시판/랭킹 갱신, 대결 이벤트)
        const ss = app.store.data.sessions[q.token || ''], uid = ss && ss.exp > Date.now() ? ss.userId : null;
        if (!uid) return json(res, 401, { error: '로그인이 필요합니다' });
        res.writeHead(200, cors({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' })); res.write('retry: 3000\n\n');
        const close = app.hub.connect(uid, (e, d) => res.write(`event: ${e}\ndata: ${JSON.stringify(d)}\n\n`));
        const hb = setInterval(() => res.write(': ping\n\n'), 25000); req.on('close', () => { clearInterval(hb); close(); }); return;
      }
      if (p === '/api/llm-proxy' && req.method === 'POST') { // BAZE API 중계: 브라우저가 api.baze.co를 직접 못 부를 때(CORS) 로그인한 사용자의 요청만 전달
        const tok = String(req.headers.authorization || '').replace(/^Bearer /i, ''), ss = app.store.data.sessions[tok];
        if (!ss || ss.exp < Date.now()) return json(res, 401, { error: '로그인이 필요합니다' });
        const t = await readBody(req, 80e6); let b; try { b = JSON.parse(t); } catch { return json(res, 400, { error: 'JSON 형식 오류' }); }
        if (typeof b.url !== 'string' || !b.url.startsWith('https://api.baze.co/')) return json(res, 400, { error: '허용되지 않은 주소입니다 (api.baze.co만 가능)' });
        const H = {}; for (const k of ['authorization', 'content-type', 'anthropic-version', 'x-api-key']) { const v = Object.entries(b.headers || {}).find(([n]) => n.toLowerCase() === k); if (v) H[k] = String(v[1]); }
        const m = b.method === 'GET' ? 'GET' : 'POST'; let r; try { r = await fetch(b.url, { method: m, headers: H, body: m === 'GET' ? undefined : b.bodyText ?? '', signal: AbortSignal.timeout(600000) }); } catch (e) { return json(res, 502, { error: 'BAZE 서버에 연결하지 못했습니다: ' + e.message }); }
        const out = await r.text(); res.writeHead(r.status, cors({ 'Content-Type': r.headers.get('content-type') || 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })); return res.end(out);
      }
      if (p.startsWith('/api/')) {
        let body = {}; if (req.method === 'POST' || req.method === 'PUT') { const t = await readBody(req, p === "/api/posts" ? 16e6 : p === "/api/admin/restore" ? 80e6 : 2e6); if (t) { try { body = JSON.parse(t); } catch { return json(res, 400, { error: 'JSON 형식 오류' }); } } }
        const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '?').split(',')[0].trim();
        const r = await app.handle({ method: req.method, path: p, query: q, body, headers: req.headers, ip }); return json(res, r.status, r.body);
      }
      // 정적 파일 (경로 탈출 방지) + SPA 폴백
      let f = path.normalize(path.join(PUB, p === '/' ? 'index.html' : p)); if (!f.startsWith(PUB)) { res.writeHead(403); return res.end('forbidden'); }
      if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(PUB, 'index.html');
      if (!fs.existsSync(f)) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('public/index.html 이 없습니다. 클라이언트를 빌드해 public/ 에 넣으세요 (README 참고)'); }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Cache-Control': f.endsWith('index.html') ? 'no-cache' : 'public, max-age=86400' }); fs.createReadStream(f).pipe(res);
    } catch (e) { if (!res.headersSent) json(res, e.status || 500, { error: e.message }); else res.end(); }
  });
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const store = createStore(process.env.DATA_FILE || path.join(ROOT, 'data', 'db.json')), app = createApp({ store });
  const PORT = +process.env.PORT || 4000; createServer(app).listen(PORT, () => console.log(`변기 서버 실행 중: http://localhost:${PORT}  (관리자 ID: ${process.env.ADMIN_ID || 'admin-mathteacher123'})`));
  const bye = () => { store.flush(); process.exit(0); }; process.on('SIGINT', bye); process.on('SIGTERM', bye);
}
