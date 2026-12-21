// 파일 기반 저장소(JSON). 운영에서 데이터가 커지면 PostgreSQL/SQLite 등으로 교체  ← [DB 연동 지점]
// data 객체를 그대로 읽고 쓰며, save()는 디바운스되어 임시 파일에 쓴 뒤 rename(원자적)한다.
import fs from 'node:fs'; import path from 'node:path';
export function createStore(file) {
  const empty = () => ({ problems: [], users: [], accounts: [], sessions: {}, archive: [], posts: [] });
  let data = empty();
  if (file && fs.existsSync(file)) { try { data = { ...empty(), ...JSON.parse(fs.readFileSync(file, 'utf8')) }; } catch (e) { fs.copyFileSync(file, file + '.broken-' + Date.now()); console.error('DB 파일이 손상되어 백업 후 새로 시작합니다:', e.message); } }
  let timer = null;
  const flush = () => { clearTimeout(timer); timer = null; if (!file) return; fs.mkdirSync(path.dirname(file), { recursive: true }); const tmp = file + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(data)); fs.renameSync(tmp, file); };
  const save = (now = false) => { if (now) return flush(); if (!timer) { timer = setTimeout(flush, 250); timer.unref?.(); } };
  return { get data() { return data; }, save, flush };
}
