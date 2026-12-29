// 檔案 ⇄ 編輯資料。存檔只改寫真的有變動的欄位／項目，其餘文字原封不動保留（含未知欄位、空值、換行、引號寫法）
import { parseDocument, stringify, isMap, isSeq } from 'yaml';

export function same(a, b) {
  if (a === b) return true;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return Number.isNaN(a) && Number.isNaN(b);
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) return a.length === b.length && a.every((x, i) => same(x, b[i]));
  const ka = Object.keys(a).filter((k) => a[k] !== undefined), kb = Object.keys(b).filter((k) => b[k] !== undefined);
  return ka.length === kb.length && ka.every((k) => k in b && same(a[k], b[k]));
}

function split(text) {
  const m = text.match(/^---\r?\n([\s\S]*?)(?:\r?\n)?---[ \t]*(?:\r?\n|$)([\s\S]*)$/);
  return m ? { yaml: m[1] ? m[1] + '\n' : '', body: m[2] } : { yaml: '', body: text };
}
export function parse(path, text) {
  if (path.endsWith('.json')) return JSON.parse(text);
  const { yaml, body } = split(text);
  const doc = parseDocument(yaml);
  if (doc.errors.length) throw new Error('檔案格式有誤，無法讀取：' + doc.errors[0].message);
  const data = doc.toJS() ?? {};
  if (body.trim() || !('body' in data)) Object.defineProperty(data, BODY, { value: body, writable: true, enumerable: false, configurable: true });
  return data;
}
export const BODY = '\u0000body'; // 內文（Markdown）另外存，不和欄位混在一起

const opts = (quote) => ({ lineWidth: 0, singleQuote: quote });
const lineStart = (s, i) => s.lastIndexOf('\n', i - 1) + 1;

function patchYaml(src, next) {
  const doc = parseDocument(src);
  const quote = (src.match(/: '/g)?.length ?? 0) >= (src.match(/: "/g)?.length ?? 0);
  const whole = (v) => stringify(v, opts(quote));
  if (!isMap(doc.contents) || doc.contents.flow) return whole(next);
  const pairs = doc.contents.items;
  const starts = pairs.map((p) => lineStart(src, p.key.range[0]));
  let out = src.slice(0, starts[0] ?? 0);
  const seen = new Set();
  pairs.forEach((p, i) => {
    const key = String(p.key.value ?? p.key);
    const chunk = src.slice(starts[i], starts[i + 1] ?? src.length);
    seen.add(key);
    if (next[key] === undefined) return; // 欄位已移除
    const old = p.value?.toJS ? p.value.toJS(doc) : p.value;
    if (same(old ?? null, next[key])) { out += chunk; return; }
    out += (isSeq(p.value) && !p.value.flow && Array.isArray(next[key]) && next[key].length && patchSeq(src, chunk, starts[i], p, old, key, next[key], quote)) || whole({ [key]: next[key] });
  });
  for (const k of Object.keys(next)) if (!seen.has(k) && next[k] !== undefined) { if (out && !out.endsWith('\n')) out += '\n'; out += whole({ [k]: next[k] }); }
  return out;
}
// 清單：沒變的項目沿用原文字，只重寫有變的項目
function patchSeq(src, chunk, start, pair, old, key, next, quote) {
  const items = pair.value.items;
  if (!items.length || items.some((n) => !n?.range)) return null;
  const at = items.map((n) => lineStart(src, n.range[0]));
  if (new Set(at).size !== at.length || at.some((a) => !/^ {2}- /.test(src.slice(a, a + 4)))) return null;
  const texts = at.map((a, i) => src.slice(a, at[i + 1] ?? start + chunk.length));
  const used = new Set();
  let out = src.slice(start, at[0]);
  next.forEach((v, i) => {
    let j = !used.has(i) && same(old[i], v) ? i : old.findIndex((o, k) => !used.has(k) && same(o, v));
    if (j >= 0) { used.add(j); out += texts[j].endsWith('\n') ? texts[j] : texts[j] + '\n'; } else out += stringify({ k: [v] }, opts(quote)).replace(/^k:\n/, '');
  });
  return out;
}

// 回傳新檔案文字；寫出後一定重新讀回比對，內容不一致就拒絕存檔
export function serialize(path, baseText, next) {
  if (path.endsWith('.json')) {
    if (baseText != null && same(JSON.parse(baseText), next)) return baseText;
    const eol = baseText?.includes('\r\n') ? '\r\n' : '\n';
    const tail = baseText == null || /\n$/.test(baseText) ? eol : '';
    return JSON.stringify(next, null, 2).replace(/\n/g, eol) + tail;
  }
  const body = next[BODY] ?? '';
  const plain = { ...next };
  if (baseText == null) return check(`---\n${stringify(plain, opts(true))}---\n${body}`);
  const cur = split(baseText);
  const base = parse(path, baseText);
  if (same(base, plain) && (base[BODY] ?? '') === body) return baseText;
  const eol = baseText.includes('\r\n') ? '\r\n' : '\n';
  const src = cur.yaml.replace(/\r\n/g, '\n');
  let y = same(base, plain) ? src : patchYaml(src, plain);
  if (y && !y.endsWith('\n')) y += '\n';
  const text = `---\n${y}---\n`.replace(/\n/g, eol) + body;
  try { return check(text); } catch { return check(`---\n${stringify(plain, opts(true))}---\n`.replace(/\n/g, eol) + body); }

  function check(t) {
    const back = parse(path, t);
    if (!same(back, plain) || (back[BODY] ?? '') !== body) throw new Error('存檔前檢查發現內容無法正確寫入，已停止，沒有更改任何資料。');
    return t;
  }
}

// 三方合併：base＝開始編輯時、mine＝我的、theirs＝目前線上版。回傳 { value, conflicts:[{path, base, mine, theirs}] }
export function merge(base, mine, theirs, path = []) {
  const obj = (v) => v && typeof v === 'object' && !Array.isArray(v);
  const out = {}, conflicts = [];
  for (const k of new Set([...Object.keys(theirs), ...Object.keys(mine)])) {
    const b = base?.[k], m = mine[k], t = theirs[k];
    if (same(m, t) || same(m, b)) { if (t !== undefined) out[k] = t; } else if (same(t, b)) { if (m !== undefined) out[k] = m; } else if (obj(m) && obj(t)) { const r = merge(b, m, t, [...path, k]); out[k] = r.value; conflicts.push(...r.conflicts); } else { if (m !== undefined) out[k] = m; conflicts.push({ path: [...path, k], base: b, mine: m, theirs: t }); }
  }
  return { value: out, conflicts };
}
