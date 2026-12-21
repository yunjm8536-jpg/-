// LLM/입력 텍스트 정리: 글자 그대로 나온 \n, 짝 안 맞는 $, 이중 이스케이프된 \\alpha 등을 바로잡는다.
export function cleanTex(t) {
  let s = String(t ?? '');
  s = s.replace(/\\\(([\s\S]+?)\\\)/g, (_, m) => `$${m}$`).replace(/\\\[([\s\S]+?)\\\]/g, (_, m) => `$$${m}$$`); // \( \) \[ \] → $ $$
  s = s.replace(/\\\\(?=[A-Za-z]{2,})/g, '\\');                // \\alpha → \alpha
  s = s.replace(/\\\$/g, '\uE000');                              // 이스케이프된 \$ 보호
  const re = /(\$\$[\s\S]+?\$\$|\$[^$\n]+?\$)/g; let out = '', last = 0, m;
  const plain = x => x.replace(/\\r\\n|\\n(?!(?:eq?|u|eg|abla|ot|otin|i|mid|less|gtr|leq|geq|parallel|earrow|warrow)(?![A-Za-z]))/g, '\n').replace(/\/n(?=\s|$)/g, '\n').replace(/\$+/g, '').replace(/\uE000/g, '$');
  while ((m = re.exec(s))) {
    out += plain(s.slice(last, m.index));
    const d = m[0].startsWith('$$'), inner = m[0].slice(d ? 2 : 1, d ? -2 : -1).trim().replace(/\+\s*-/g, '-').replace(/\uE000/g, '\\$');
    out += inner ? (d ? `$$${inner}$$` : `$${inner}$`) : ''; last = m.index + m[0].length;
  }
  return (out + plain(s.slice(last))).replace(/\n{3,}/g, '\n\n').trim();
}
const SKIP = new Set(['answerExpr', 'verifyExpr', 'expr', 'constraints', 'name', 'subject', 'id', 'orig']);
export function cleanSpec(v, key) { // 스펙 JSON의 문장 필드만 정리 (수식 필드는 그대로)
  if (typeof v === 'string') return SKIP.has(key) ? v : cleanTex(v);
  if (Array.isArray(v)) return v.map(x => cleanSpec(x, key));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, cleanSpec(x, k)]));
  return v;
}

// 과목명 정규화: 2022 교육과정 문제집의 과목명을 이 프로그램의 분류로 맞춘다 (수학Ⅰ→대수, 수학Ⅱ→미적분 I, 미적분→미적분 Ⅱ)
export function normSubject(v) {
  const raw = String(v ?? '').trim(); if (!raw) return raw;
  const k = raw.replace(/[\s·_\-()]/g, '').replace(/Ⅱ|II|ⅱ|ii/g, '2').replace(/Ⅰ|I|ⅰ|i/g, '1');
  if (/^(수학|수)1$/.test(k)) return '대수';
  if (/^(수학|수)2$/.test(k)) return '미적분 I';
  if (/^미적분2$/.test(k)) return '미적분 Ⅱ';
  if (/^미적분1$/.test(k)) return '미적분 I';
  if (k === '미적분') return '미적분 Ⅱ';
  if (k === '공통수학1') return '공통수학 1';
  if (k === '공통수학2') return '공통수학 2';
  if (k === '확률과통계') return '확률과 통계';
  return raw;
}
