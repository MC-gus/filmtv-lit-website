// 逐欄核對：config.yml 的每個欄位在新後台都有入口，並產生功能對照表 docs/admin-studio.md 的「欄位對照」段落
// 用法：node tests/admin/mapping.mjs
import fs from 'node:fs';
import { register } from 'node:module';
globalThis.fetch = async () => ({ ok: true, text: async () => fs.readFileSync('public/admin/config.yml', 'utf8') });
void register;
const S = await import('../../src/admin/studio/schema.js');
const src = ['fields', 'records', 'images', 'cats'].map((f) => fs.readFileSync(`src/admin/studio/${f}.js`, 'utf8')).join('\n');
await S.loadConfig();
const handled = (w) => ['string', 'hidden'].includes(w) || src.includes(`case '${w}'`);
const rows = [], missing = []; let n = 0;
const nested = (f, d = 0) => (f.fields || (f.field ? [] : [])).flatMap((x) => { n++; if (!handled(S.wname(x))) missing.push(x.name + ' ' + S.wname(x)); return [`${x.name}(${S.wname(x)})`, ...nested(x, d + 1)]; });
for (const c of S.collections()) for (const file of c.files || [null]) {
  const secs = S.sectionsOf(c, file);
  for (const f of (file || c).fields) {
    n++;
    const w = S.wname(f), s = secs.find((x) => x.list === f.name || x.fields?.includes(f.name) || x.cats === f.name);
    if (w !== 'hidden' && !s) missing.push(`${c.name}/${file?.name || ''} ${f.name}：沒有入口`);
    if (!handled(w)) missing.push(`${f.name}：沒有處理 ${w}`);
    const sub = nested(f);
    rows.push(`| ${c.label}${file ? '／' + file.label : ''} | ${S.strip(f.label || f.name)} | \`${f.name}\` ${w}${sub.length ? '<br>內含：' + sub.join('、') : ''} | ${w === 'hidden' ? '不顯示，原樣保留' : s ? s.label + (s.cats === f.name ? ' › 分類管理' : '') : '缺'} |`);
  }
}
// 後台選單必須和前台導覽列同名、同順序，而且每個集合、檔案都有歸類
const nav = [...fs.readFileSync('src/components/Navbar.astro', 'utf8').split('];')[0].matchAll(/label: '([^']+)'/g)].map((m) => m[1]), menu = S.sitePages().filter((p) => !p.shared).map((p) => p.label);
if (nav.join() !== menu.join()) missing.push(`選單不一致：前台 ${nav}；後台 ${menu}`);
if (S.sitePages().some((p) => p.id === 'other')) missing.push('有內容還沒歸到任何頁面');
const mark = '<!-- 欄位對照：由 tests/admin/mapping.mjs 產生 -->', p = 'docs/admin-studio.md';
if (fs.existsSync(p)) { const t = fs.readFileSync(p, 'utf8').split(mark)[0]; fs.writeFileSync(p, `${t}${mark}\n\n| 模組 | 舊入口（同一表單由上往下捲動） | 資料鍵與型別 | 新入口 |\n|---|---|---|---|\n${rows.join('\n')}\n`); }
console.log(`共 ${n} 個欄位（含巢狀），缺漏 ${missing.length} 個`, missing);
process.exit(missing.length ? 1 : 0);
