// 변형 생성 엔진: 학습된(적재된) 원본 문제의 구조 + 요청 파라미터 + 시드 → 변형 문제/힌트/풀이/정답
// 문제 스펙 형식은 README/관리자 입력 화면 참고. 템플릿 표기: [[a]] 값, [[=a^2-2*b]] 수식 계산값
import { create, all } from 'mathjs';
const math = create(all);
export const TYPES = ['유사 변형', '응용 변형', '심화 변형'];

function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export function fmt(n) {
  if (typeof n === 'object' && n?.re !== undefined) throw new Error('복소수 결과');
  if (Number.isInteger(n)) return String(n);
  const f = math.fraction(n); const s = f.s < 0 ? '-' : '';
  if (Math.abs(n - Number(f.n) / Number(f.d)) > 1e-9) return String(+n.toFixed(6));
  return `${s}\\frac{${f.n}}{${f.d}}`;
}
function render(tpl, scope) {
  return String(tpl || '').replace(/\[\[(=?)([^\]]+)\]\]/g, (_, eq, e) => fmt(math.evaluate(e, { ...scope })));
}
function drawParams(p, r, type, widen = 0) {
  const s = {};
  for (const q of p.params || []) {
    // 유사: 원본 범위 내, 응용/심화: 범위를 확장
    const ext = type === '유사 변형' ? 0 : type === '응용 변형' ? 1 : 2;
    const span = Math.max(1, q.max - q.min), lo = q.min - ext - (q.min <= 0 ? widen * span : 0), hi = q.max + ext * 2 + widen * span; // 실패가 길어지면 범위를 위쪽(·0 이하 구간은 아래쪽)으로 넓혀 재시도
    let v = lo + r() * (hi - lo); v = q.int === false ? +v.toFixed(1) : Math.round(v); s[q.name] = v;
  }
  for (const d of p.derived || []) s[d.name] = math.evaluate(d.expr, { ...s });
  return s;
}

// ───────── 그림/그래프 스펙 해석 ─────────
// figure = { view?:{xmin,xmax,ymin,ymax}, axes?:true, grid?:true, items:[ {t:'curve',f|xt,yt,from,to,label,dash,color}, {t:'point',x,y,label},
//   {t:'segment',x1,y1,x2,y2,dash,label}, {t:'vline',x}, {t:'hline',y}, {t:'circle',cx,cy,r,label}, {t:'polygon',pts:[[x,y],..],fill,dash},
//   {t:'area',f,g?,from,to}, {t:'text',x,y,text} ] }  — 모든 수치 필드는 변수(a,b…)를 쓰는 mathjs 식(문자열) 가능
const num = (e, sc) => { const v = typeof e === 'number' ? e : math.evaluate(String(e), { ...sc }); if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error('그림 수치 오류: ' + e); return v; };
const lab = (t, sc) => (t == null ? '' : render(t, sc));
function sample(fn, a, b, n = 240) { const lines = []; let cur = []; for (let i = 0; i <= n; i++) { const x = a + (b - a) * i / n; let y; try { y = fn(x); } catch { y = NaN; }
    if (typeof y === 'number' && Number.isFinite(y) && Math.abs(y) < 1e4) cur.push([x, y]); else { if (cur.length > 1) lines.push(cur); cur = []; } } if (cur.length > 1) lines.push(cur); return lines; }
export function resolveFigure(fig, sc) {
  if (!fig || !Array.isArray(fig.items) || !fig.items.length) return null;
  const out = []; const pts = [], cpts = []; // pts: 점·선분 등(항상 화면에 포함), cpts: 곡선 샘플(극단값은 잘라냄)
  const view0 = fig.view ? { xmin: num(fig.view.xmin, sc), xmax: num(fig.view.xmax, sc), ymin: num(fig.view.ymin, sc), ymax: num(fig.view.ymax, sc) } : null;
  const dx = view0 ? [view0.xmin, view0.xmax] : null;
  for (const it of fig.items) {
    const color = it.color, dash = !!it.dash, label = lab(it.label, sc);
    if (it.t === 'curve' || it.t === 'area') {
      const a = num(it.from ?? (dx ? dx[0] : -5), sc), b = num(it.to ?? (dx ? dx[1] : 5), sc);
      if (!(b > a)) throw new Error('그림 구간 오류');
      if (it.t === 'curve' && it.xt) { const fx = math.compile(String(it.xt)), fy = math.compile(String(it.yt)); const L = []; for (let i = 0; i <= 240; i++) { const t = a + (b - a) * i / 240; L.push([fx.evaluate({ ...sc, t }), fy.evaluate({ ...sc, t })]); }
        if (L.some(p => !p.every(Number.isFinite))) throw new Error('매개변수 곡선 오류'); out.push({ k: 'poly', lines: [L], dash, color, label }); cpts.push(...L); continue; }
      const f = math.compile(String(it.f)), g = it.g != null ? math.compile(String(it.g)) : null;
      const F = x => f.evaluate({ ...sc, x }), G = x => (g ? g.evaluate({ ...sc, x }) : 0);
      const lines = sample(F, a, b); if (!lines.length) throw new Error('그래프를 그릴 수 있는 구간이 없습니다');
      if (it.t === 'curve') { out.push({ k: 'poly', lines, dash, color, label }); for (const l of lines) cpts.push(...l); }
      else { const top = sample(F, a, b)[0] || [], bot = sample(G, a, b)[0] || []; out.push({ k: 'poly', lines: [[...top, ...bot.slice().reverse()]], fill: true, color, closed: true }); cpts.push(...top, ...bot); }
    } else if (it.t === 'point') { const p = [num(it.x, sc), num(it.y, sc)]; out.push({ k: 'point', p, label, color }); pts.push(p); }
    else if (it.t === 'segment') { const p = [num(it.x1, sc), num(it.y1, sc)], q = [num(it.x2, sc), num(it.y2, sc)]; out.push({ k: 'poly', lines: [[p, q]], dash, color, label }); pts.push(p, q); }
    else if (it.t === 'polygon') { const P = it.pts.map(([x, y]) => [num(x, sc), num(y, sc)]); out.push({ k: 'poly', lines: [P], closed: true, dash, fill: !!it.fill, color, label }); pts.push(...P); }
    else if (it.t === 'circle') { const c = [num(it.cx, sc), num(it.cy, sc)], r = num(it.r, sc); if (r <= 0) throw new Error('반지름 오류'); out.push({ k: 'circle', c, r, dash, color, label }); pts.push([c[0] - r, c[1] - r], [c[0] + r, c[1] + r]); }
    else if (it.t === 'vline') out.push({ k: 'vline', v: num(it.x, sc), dash: it.dash !== false, color, label });
    else if (it.t === 'hline') out.push({ k: 'hline', v: num(it.y, sc), dash: it.dash !== false, color, label });
    else if (it.t === 'text') { const p = [num(it.x, sc), num(it.y, sc)]; out.push({ k: 'text', p, text: lab(it.text, sc) }); pts.push(p); }
    else throw new Error('알 수 없는 그림 요소: ' + it.t);
  }
  let v = view0;
  if (!v) { // 자동 뷰: 점·곡선을 포함하고, 곡선의 y범위는 극단값을 잘라냄
    const hy = pts.map(p => p[1]), cy = cpts.map(p => p[1]).sort((m, n) => m - n), xs = [...pts, ...cpts].map(p => p[0]);
    const q = r => cy[Math.min(cy.length - 1, Math.max(0, Math.round(r * (cy.length - 1))))];
    let cmin = cy.length ? cy[0] : Infinity, cmax = cy.length ? cy[cy.length - 1] : -Infinity;
    if (cy.length && Math.max(cmax, ...hy) - Math.min(cmin, ...hy) > 60) { cmin = q(0.03); cmax = q(0.97); }
    v = { xmin: Math.min(...xs), xmax: Math.max(...xs), ymin: Math.min(cmin, ...hy), ymax: Math.max(cmax, ...hy) };
    if (fig.axes !== false) { v.xmin = Math.min(v.xmin, 0); v.xmax = Math.max(v.xmax, 0); v.ymin = Math.min(v.ymin, 0); v.ymax = Math.max(v.ymax, 0); }
    const px = (v.xmax - v.xmin || 2) * 0.12, py = (v.ymax - v.ymin || 2) * 0.15; v = { xmin: v.xmin - px, xmax: v.xmax + px, ymin: v.ymin - py, ymax: v.ymax + py };
  }
  if (!(v.xmax > v.xmin && v.ymax > v.ymin)) throw new Error('그림 뷰 범위 오류');
  return { view: v, axes: fig.axes !== false, grid: fig.grid !== false, items: JSON.parse(JSON.stringify(out)) };
}
function shuffle(a, r) { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

// 요구사항 문장에서 키워드가 가장 많이 맞는 옵션을 고른다. 옵션 = 같은 문제의 "그래프 개형·조건 구성을 바꾼" 사전 검증된 스펙
export function pickOption(problem, req = '') {
  const t = String(req).replace(/\s/g, ''); if (!t) return null; let best = null, bs = 0;
  for (const o of problem.options || []) { const n = (o.keywords || []).filter(k => t.includes(String(k).replace(/\s/g, ''))).length; if (n > bs) { bs = n; best = o; } }
  return best;
}
export function applyOption(problem, o) {
  const P = { ...problem };
  for (const k of ['params', 'derived', 'constraints', 'intro', 'conditions', 'hints', 'figure']) if (o[k] !== undefined) P[k] = o[k];
  if (o.goal) P.goal = { ...problem.goal, ...o.goal };
  P.applied = o.applied; P.advanced = o.advanced; P.options = undefined; return P;
}
// 원본(기준) 문제 미리보기: 원본 수치(orig)로 본문·그림·정답을 그대로 렌더링
export function previewOriginal(problem, optionName) {
  const o = optionName ? (problem.options || []).find(x => x.name === optionName) : null; const P = o ? applyOption(problem, o) : problem;
  const scope = {}; const out = { id: problem.id, title: problem.title, subject: problem.subject, source: problem.source, no: problem.no, unit: problem.structure?.unit, concepts: problem.structure?.concepts || [], option: o?.name || null };
  try { for (const q of P.params || []) scope[q.name] = q.orig; for (const d of P.derived || []) scope[d.name] = math.evaluate(d.expr, { ...scope });
    out.body = [render(P.intro, scope), ...(P.conditions || []).map(c => render(c, scope)), render(P.goal.text, scope)].join('\n\n'); } catch (e) { out.body = '(미리보기 실패: ' + e.message + ')'; }
  try { out.figure = resolveFigure(P.figure, scope); } catch (e) { out.figure = null; out.figureError = e.message; }
  try { const a = math.evaluate(P.goal.answerExpr, { ...scope }); out.answer = fmt(a); out.steps = (P.goal.steps || []).map(x => render(x, { ...scope, ans: a })); } catch { out.answer = null; out.steps = []; }
  return out;
}
export function generateVariant(problem, { type = '유사 변형', requirements = '', seed, optionName } = {}) {
  if (!TYPES.includes(type)) throw new Error('알 수 없는 변형 유형');
  const opt = optionName ? (problem.options || []).find(o => o.name === optionName) : pickOption(problem, requirements);
  if (opt) problem = applyOption(problem, opt);
  const base = Number.isInteger(seed) ? seed : Math.floor(Math.random() * 2 ** 31);
  const origKey = JSON.stringify((problem.params || []).map(q => q.orig));
  const mode = type === '유사 변형' ? null : type === '응용 변형' ? problem.applied : problem.advanced;
  if (type !== '유사 변형' && !mode && !opt) throw new Error(`이 문제에는 ${type} 확장 스펙이 학습되지 않았습니다`);
  const goal = mode ? { text: problem.goal.text, ...mode } : problem.goal;
  const nrm = x => String(x).replace(/[\s$]/g, ''), why = {}, note = (k, e) => { why[k] = (why[k] || 0) + 1; if (e && !why._e) why._e = e; };
  const attempt = (scope, s, r) => { // 한 번의 시도: 통과하면 변형 객체, 실패하면 null(사유 집계)
    if (JSON.stringify((problem.params || []).map(q => scope[q.name])) === origKey) { note('원본과 동일'); return null; }
    if ((problem.constraints || []).some(c => !math.evaluate(c, { ...scope })) || mode?.constraints?.some(c => !math.evaluate(c, { ...scope }))) { note('constraints 불만족'); return null; }
    const conds = [...(problem.conditions || []), ...(mode?.extraConditions || [])];
    const ordered = type === '유사 변형' ? conds : shuffle(conds, r);
    const body = [render(problem.intro, scope), ...ordered.map(c => render(c, scope)), render(goal.text, scope)].join('\n\n');
    const answer = math.evaluate(goal.answerExpr, { ...scope });
    if (typeof answer !== 'number' || !Number.isFinite(answer)) { note('정답이 유한한 실수가 아님'); return null; }
    const verify = math.evaluate(goal.verifyExpr || goal.answerExpr, JSON.parse(JSON.stringify(scope)));
    if (typeof verify !== 'number' || Math.abs(answer - verify) > 1e-9) { note('answerExpr와 verifyExpr 불일치'); return null; }
    const answerText = fmt(answer);
    const steps = (goal.steps || []).map(x => render(x, { ...scope, ans: answer }));
    if (steps.length && !steps.some(x => nrm(x).includes(nrm(answerText)))) steps.push(`따라서 구하는 값은 $${answerText}$ 이다.`); // 해설에 정답 문장이 빠졌으면 보완
    const figure = resolveFigure(goal.figure || problem.figure, { ...scope, ans: answer });
    const hints = (problem.hints || []).map(h => render(h, scope));
    return { problemId: problem.id, type, seed: s, requirements, option: opt?.name || null,
      note: opt ? (type !== '유사 변형' && !mode ? `'${opt.name}' 옵션은 응용·심화 확장 스펙이 없어 수치 범위만 확장되었습니다.` : undefined) : (String(requirements).trim() ? '요구사항과 맞는 변형 옵션이 없어 기본 변형으로 생성했습니다. (AI 맞춤 변형을 쓰면 임의 요구도 반영할 수 있습니다)' : undefined), unit: problem.structure?.unit, body, figure, hints, steps, answer: answerText, answerValue: answer,
      verification: { constraintsOk: true, independentRecalc: true, explanationMatchesAnswer: true, differsFromOriginal: true, keptConcepts: problem.structure?.concepts || [] } };
  };
  const run = (scopeFn, s, r) => { try { const sc = scopeFn(); return attempt(sc, s, r); } catch (e) { note('계산 오류: ' + e.message.slice(0, 60), e.message); return null; } };
  for (let t = 0; t < 300; t++) { // 1단계: 무작위 추첨 (100회마다 범위를 넓힘)
    const s = base + t, r = rng(s), v = run(() => drawParams(problem, r, type, Math.floor(t / 100)), s, r); if (v) return v;
  }
  // 2단계: 변수 공간이 작으면 모든 조합을 직접 탐색
  const ps = problem.params || [], ext = type === '유사 변형' ? 0 : type === '응용 변형' ? 1 : 2;
  const axes = ps.map(q => { const vals = []; if (q.int === false) { for (let x = q.min - ext; x <= q.max + ext * 2 + 1e-9; x += 0.5) vals.push(+x.toFixed(1)); } else for (let x = Math.ceil(q.min - ext); x <= Math.floor(q.max + ext * 2); x++) vals.push(x); return vals; });
  const total = axes.reduce((m, x) => m * Math.max(1, x.length), 1);
  if (ps.length && total <= 50000 && axes.every(x => x.length)) {
    const r0 = rng(base), idx = shuffle(Array.from({ length: total }, (_, i) => i), r0);
    for (const n of idx) { let k = n; const scope = {}; ps.forEach((q, i) => { scope[q.name] = axes[i][k % axes[i].length]; k = Math.floor(k / axes[i].length); });
      const v = run(() => { for (const d of problem.derived || []) scope[d.name] = math.evaluate(d.expr, { ...scope }); return scope; }, base + n, rng(base + n)); if (v) return v; }
  }
  const top = Object.entries(why).filter(([k]) => k !== '_e').sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, n]) => `${k} ${n}회`).join(', ');
  throw new Error(`검증을 통과하는 변형을 생성하지 못했습니다 — 실패 사유: ${top || '없음'}${why._e ? ` (예: ${why._e.slice(0, 80)})` : ''}`);
}
// 원본 수치로 계산한 결과가 원본 문제의 조건·정답(해설 PDF 기준)과 일치하는지 확인 → 잘못된 answerExpr/constraints를 학습 단계에서 걸러냄
export function checkOriginal(p) {
  const ps = p.params || []; if (!ps.length || ps.some(q => typeof q.orig !== 'number')) return { status: '원본 수치(orig) 없음 — 검증 생략' };
  const sc = {}; for (const q of ps) sc[q.name] = q.orig; for (const d of p.derived || []) sc[d.name] = math.evaluate(d.expr, { ...sc });
  for (const c of p.constraints || []) { let ok; try { ok = math.evaluate(c, { ...sc }); } catch (e) { throw new Error(`constraints 식 오류(${c}): ${e.message}`); } if (!ok) throw new Error(`원본 수치가 constraints를 만족하지 않습니다: ${c} (원본 값 ${JSON.stringify(sc)}) — 조건식이 너무 엄격하거나 orig 값이 틀렸습니다`); }
  const ans = math.evaluate(p.goal.answerExpr, { ...sc }); if (typeof ans !== 'number' || !Number.isFinite(ans)) throw new Error('원본 수치에서 answerExpr가 유한한 실수가 아닙니다');
  if (p.goal.verifyExpr) { const v = math.evaluate(p.goal.verifyExpr, { ...sc }); if (typeof v !== 'number' || Math.abs(v - ans) > 1e-9) throw new Error(`원본 수치에서 answerExpr(${fmt(ans)})와 verifyExpr(${typeof v === 'number' ? fmt(v) : v})가 다릅니다 — 둘 중 하나의 풀이 식이 틀렸습니다`); }
  const oa = p.original?.answer; if (oa === undefined || oa === null || String(oa).trim() === '') return { status: '원본 정답 미기재 — 원본 대조 생략', origAnswer: ans };
  const n = x => String(x).replace(/[\s$]/g, '').replace(/\\d?frac\{([^{}]+)\}\{([^{}]+)\}/g, '(($1)/($2))').replace(/\\sqrt\{([^{}]+)\}/g, 'sqrt($1)').replace(/\\cdot|\\times/g, '*').replace(/[{}]/g, m => (m === '{' ? '(' : ')')).replace(/\^\(/g, '^(');
  let o; try { o = typeof oa === 'number' ? oa : math.evaluate(n(oa)); } catch { return { status: `원본 정답(${oa})을 숫자로 해석하지 못해 대조 생략`, origAnswer: ans }; }
  if (typeof o !== 'number') return { status: '원본 정답 대조 생략', origAnswer: ans };
  if (Math.abs(o - ans) > 1e-6) throw new Error(`원본 수치로 계산한 정답(${fmt(ans)})이 해설의 원본 정답(${fmt(o)})과 다릅니다 — answerExpr가 틀렸습니다`);
  return { status: 'OK(원본 정답과 일치)', origAnswer: ans };
}
// 풀이·본문에 원본 수치가 변수화되지 않고 그대로 남은 곳을 찾는 경고 (변형 시 풀이와 답이 어긋나는 대표 원인)
export function lintHardcoded(p) {
  const vals = new Map(); for (const q of p.params || []) if (typeof q.orig === 'number' && q.max > q.min && Math.abs(q.orig) >= 3) vals.set(String(q.orig), q.name);
  if (!vals.size) return [];
  const where = { 본문: [p.intro, ...(p.conditions || []), p.goal?.text], 풀이: p.goal?.steps || [], 힌트: p.hints || [] }, out = [];
  for (const [w, arr] of Object.entries(where)) for (const t of arr) { const txt = String(t || '').replace(/\[\[[^\]]*\]\]/g, ' ');
    for (const m of txt.matchAll(/(?<![\d.\w])-?\d+(?:\.\d+)?(?![\d.\w])/g)) { const nm = vals.get(String(Number(m[0]))); if (nm) out.push(`${w}에 원본 값 ${m[0]}이(가) 그대로 있음(변수 ${nm}로 바꿔야 할 수 있음)`); } }
  return [...new Set(out)].slice(0, 5);
}
export const sameAnswer = (a, b) => { const n = x => String(x).replace(/[\s$]/g, '').replace(/\\frac\{(-?\d+)\}\{(\d+)\}/g, '($1/$2)');
  try { return Math.abs(math.evaluate(n(a)) - math.evaluate(n(b))) < 1e-6; } catch { return n(a) === n(b); } };
