// 無修改往返、單欄修改、清單操作：node tests/admin/doc.test.mjs
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { parse, serialize, same, merge, BODY } from '../../src/admin/studio/doc.js';
const lf = (s) => s.replace(/\r\n/g, '\n');
const all = ['faculty', 'mentors', 'works', 'news', 'settings'].map((d) => 'src/content/' + d).concat('src/data/curriculum-map', 'src/data/explore')
  .flatMap((d) => (fs.existsSync(d) ? fs.readdirSync(d).map((f) => d + '/' + f) : []));
const copy = (v) => { const c = structuredClone(v); if (v[BODY] !== undefined) Object.defineProperty(c, BODY, { value: v[BODY], writable: true, enumerable: false }); return c; };
const lines = (a, b) => { const A = a.split('\n'), B = b.split('\n'); let i = 0, j = 0; while (i < A.length && A[i] === B[i]) i++; while (j < A.length - i && j < B.length - i && A[A.length - 1 - j] === B[B.length - 1 - j]) j++; return [A.length - i - j, B.length - i - j]; };
let n = 0;
for (const raw of [0, 1]) for (const f of all) {
  const text = raw ? fs.readFileSync(f, 'utf8') : lf(fs.readFileSync(f, 'utf8'));
  const d = parse(f, text);
  assert.equal(serialize(f, text, copy(d)), text, '無修改應完全相同 ' + f);
  if (raw) { n++; continue; }
  // 每個欄位逐一修改、再改回
  for (const k of Object.keys(d)) {
    const c = copy(d);
    if (typeof c[k] === 'string') c[k] += '測試：# \' " 換行\n  第二行';
    else if (typeof c[k] === 'number') c[k] += 1;
    else if (typeof c[k] === 'boolean') c[k] = !c[k];
    else if (Array.isArray(c[k]) && c[k].length) {
      const m = Math.floor(c[k].length / 2);
      if (c[k][m] && typeof c[k][m] === 'object') c[k][m].title = '改過的標題'; else c[k][m] = String(c[k][m]) + 'x';
    } else continue;
    const out = serialize(f, text, c);
    assert.ok(same(parse(f, out), c), f + ' ' + k);
    for (const o of Object.keys(d)) if (o !== k) assert.ok(same(parse(f, out)[o], d[o]), '其他欄位被動到 ' + f + ' ' + o);
    n++;
  }
  for (const k of Object.keys(d)) if (Array.isArray(d[k]) && d[k].length > 2) {
    const c = copy(d); c[k].splice(1, 1); assert.ok(same(parse(f, serialize(f, text, c)), c));
    const r = copy(d); r[k].reverse(); assert.ok(same(parse(f, serialize(f, text, r)), r));
    const back = copy(r); back[k].reverse(); assert.equal(f.endsWith('.json') ? serialize(f, text, back) : lf(serialize(f, serialize(f, text, r), back)).length, f.endsWith('.json') ? text : text.length);
    n += 3;
  }
}
// 最小差異：改一件作品只動那一件
const p = 'src/content/faculty/張俊忠.md', t = lf(fs.readFileSync(p, 'utf8')), c = copy(parse(p, t));
c.works[3].note = '備註'; const l = lines(t, serialize(p, t, c)); console.log('改一欄影響行數（刪,增）', l); assert.ok(l[1] <= 9);
// 三方合併
const m = merge({ a: 1, b: 1, c: [1] }, { a: 2, b: 1, c: [1, 2] }, { a: 1, b: 3, c: [0] });
assert.deepEqual([m.value, m.conflicts.length], [{ a: 2, b: 3, c: [1, 2] }, 1]);
console.log('通過', n, '項檢查，', all.length, '個檔案');
