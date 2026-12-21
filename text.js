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
