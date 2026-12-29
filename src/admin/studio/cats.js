// 分類與欄目：資料格式與前台 src/lib/faculty.ts 相同（分類改名、停用、刪除後轉移的規則都沿用）
import { DEFAULT_CATS, DEFAULT_SECTIONS } from '../../lib/faculty.ts';

export function catValue(raw, section, always, rows = []) {
  const v = raw && typeof raw === 'object' ? raw : {};
  let defs = [...(DEFAULT_CATS[section] || [])];
  if (!v.items?.length) { // 還沒管理過分類：照資料中出現的順序列出（與前台目前顯示的順序一致）
    const seen = [];
    rows.forEach((r) => { const c = r?.category; if (c && !seen.includes(c)) seen.push(c); });
    seen.forEach((c) => { if (!defs.includes(c)) defs.push(c); });
    const pos = (n) => { const i = seen.indexOf(n); return i < 0 ? 1000 + defs.indexOf(n) : i; };
    defs = [...defs].sort((a, b) => pos(a) - pos(b));
  }
  return { enabled: !!always || !!v.enabled, items: (v.items?.length ? v.items : defs.map((n) => ({ id: n, name: n }))).map((c) => ({ ...c })) };
}
export function resolveCat(items, raw) {
  let id = raw || '';
  for (let g = 0; id && g < 20; g++) {
    const c = items.find((x) => x.id === id);
    if (!c) return { id, name: id, legacy: true };
    if (!c.deleted) return c;
    id = c.moved_to || '';
  }
  return null;
}
export const liveCats = (items) => items.filter((c) => !c.deleted);

export function sectionRows(data) {
  const len = (k) => (data[k] || []).length;
  const defs = DEFAULT_SECTIONS.filter((d) => d.id !== 'feedback').map((d) => ({ id: d.id, title: d.title, kind: '預設', count: d.id === 'selected' ? (data.works || []).filter((w) => w?.featured).length : d.id === 'credits' ? len('works') : len(d.id) }));
  (data.custom_sections || []).forEach((s, i) => { if (s) defs.push({ id: 'custom:' + (s.id || 'c' + i), title: s.title || '（未命名欄目）', kind: '自訂', count: (s.entries || []).length + (s.items || []).length + (s.body ? 1 : 0), off: !!s.hidden }); });
  defs.push({ id: 'feedback', title: '學生回饋', kind: '預設', count: len('feedback'), fixed: true });
  const saved = data.section_layout || [], legacy = data.hidden_sections || [];
  const pos = (id) => { const i = saved.findIndex((r) => r.id === id); return i < 0 ? 1000 + defs.findIndex((d) => d.id === id) : i; };
  return defs.map((d) => { const r = saved.find((x) => x.id === d.id); return { ...d, name: r?.title || '', hidden: r ? !!r.hidden : legacy.includes(d.id) }; })
    .sort((a, b) => (a.fixed ? 1 : b.fixed ? -1 : pos(a.id) - pos(b.id)));
}
export const layoutValue = (rows) => rows.map((r) => ({ id: r.id, ...(r.name.trim() ? { title: r.name.trim() } : {}), ...(r.hidden ? { hidden: true } : {}) }));
