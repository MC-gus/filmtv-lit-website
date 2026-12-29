// 清單（作品、經歷、計畫、課程…）：搜尋、篩選、勾選、批次操作、排序、分頁。點一筆從右側開啟完整欄位
import { h, btn, iconBtn, note, icon, sortable, dialog, confirm, toast, menu, debounce } from './ui.js';
import { idOf, defaults, clone } from './entry.js';
import { REC, wname, fieldOf } from './schema.js';
import { resolveCat, liveCats } from './cats.js';
import { catInfo } from './fields.js';
import { thumb } from './images.js';

const CATS = ['共同必修', '院訂必修', '專業必修', '專業選修', '通識'];
const calc = {
  '@period': (r) => [r.start, r.current ? '至今' : r.end].filter(Boolean).join(' – '),
  '@teaching': (r) => (r.works || []).join('、'),
  '@custom': (r) => [r.body && '文字段落', r.items?.length && `條列 ${r.items.length} 項`, r.entries?.length && `詳細清單 ${r.entries.length} 筆`].filter(Boolean).join('、') || '空欄目',
  '@course': (r) => (r.credits === undefined ? r.desc : `${'大' + '一二三四'[r.year - 1]}${r.sem === 2 ? '下' : '上'}・${CATS[r.cat] ?? ''}・${r.credits} 學分`),
  '@track': (r) => `${(r.courses || []).length} 門代表課程`,
};
const val = (r, k) => (r && typeof r === 'object' ? (calc[k] ? calc[k](r) : r[k]) : '') ?? '';
export const titleOf = (listName, r) => String(typeof r === 'string' ? r : val(r, REC[listName]?.title || 'title') || '（未命名）');
export const fullTitle = (listName, r) => { const y = REC[listName]?.year && r?.[REC[listName].year]; return titleOf(listName, r) + (y ? `（${y}）` : ''); };

const SIZE = 50;
export function records(ctx, parent, f, o = {}) {
  const E = ctx.entry, S = REC[f.name] || { title: 'title', unit: '筆' }, key = idOf(parent) + ':' + f.name, ro = ctx.readOnly;
  const st = ctx.listState(key), root = h('div', { class: 'records' + (o.compact ? ' compact' : '') });
  const catF = S.cat && fieldOf(f.fields, S.cat), info = catF && catInfo(ctx, parent, catF), unit = S.unit;
  const course = f.name === 'courses' && fieldOf(f.fields, 'sem');
  const all = () => (Array.isArray(parent[f.name]) ? parent[f.name] : []);
  // 舊格式：證照、服務可能是純文字。開啟編輯時才轉成有欄位的格式，沒改內容就關閉會還原，其他筆不動
  const rid = (r, i) => (r && typeof r === 'object' ? idOf(r) : 's' + i);
  const catOf = (r) => (info ? resolveCat(info.items, r?.category) : null);
  const years = S.year ? [...new Set(all().map((r) => String(r?.[S.year] ?? '')).filter(Boolean))].sort().reverse() : [];

  function visible() {
    const q = st.q.trim().toLowerCase();
    let l = all().map((r, i) => ({ r, i, id: rid(r, i) })).filter(({ r }) => {
      if (q && !JSON.stringify(typeof r === 'string' ? r : Object.values(r)).toLowerCase().includes(q)) return false;
      if (st.cat && (st.cat === '_none' ? catOf(r) : catOf(r)?.id !== st.cat)) return false;
      if (st.year && String(r?.[S.year] ?? '') !== (st.year === '_none' ? '' : st.year)) return false;
      if (st.show === 'featured' && !r.featured) return false;
      if (st.show === 'hidden' && !r.hidden) return false;
      if (st.show === 'live' && r.hidden) return false;
      if (course && ((st.grade && String(r.year) !== st.grade) || (st.sem && String(r.sem) !== st.sem) || (st.kind && String(r.cat) !== st.kind))) return false;
      return true;
    });
    if (st.sort === 'new') l = [...l].sort((a, b) => String(b.r?.[S.year] ?? '').localeCompare(String(a.r?.[S.year] ?? '')));
    if (st.sort === 'name') l = [...l].sort((a, b) => titleOf(f.name, a.r).localeCompare(titleOf(f.name, b.r), 'zh-Hant'));
    return l;
  }
  const setFilter = (p) => { const n = st.sel.size; Object.assign(st, p); st.page = 0; const ok = new Set(visible().map((x) => x.id)); for (const s of st.sel) if (!ok.has(s)) st.sel.delete(s); if (n > st.sel.size) toast(`篩選後看不到的 ${n - st.sel.size} 筆已取消勾選`); draw(); };
  const filtered = () => !!(st.q || st.cat || st.year || st.show || st.grade || st.sem || st.kind);
  const free = () => !filtered() && !st.sort;
  const sel = (label, k, options) => h('select', { 'aria-label': label, 'data-k': key + k, value: st[k] || '', onchange: (e) => setFilter({ [k]: e.target.value }) }, options.map(([v, t]) => h('option', { value: v }, t)));

  const edit = (item, i) => { const plain = typeof item === 'string'; if (plain) { item = { text: item }; all()[i] = item; } ctx.openItem(parent, f, item, false, plain); };
  const move = (from, to) => E.edit(() => { const a = all(); a.splice(to, 0, a.splice(from, 1)[0]); });
  const picks = () => all().filter((r, i) => st.sel.has(rid(r, i)));
  const names = (l) => h('ul', { class: 'names' }, l.slice(0, 60).map((r) => h('li', null, fullTitle(f.name, r))), l.length > 60 && h('li', null, `…另外 ${l.length - 60} 筆`));

  // ── 批次：整批一次套用，算一步復原 ──
  const objs = (l, fn) => l.forEach((r) => { if (typeof r === 'string') { const a = all(), i = a.indexOf(r), n = { text: r }; a[i] = n; fn(n); } else fn(r); });
  async function bulkCat() {
    const l = picks(); let to = '';
    const ok = await dialog({ title: `更改 ${l.length} ${unit}的分類`, body: [h('label', { class: 'field' }, '移到分類', h('select', { autofocus: true, onchange: (e) => { to = e.target.value; } }, h('option', { value: '' }, '未分類'), liveCats(info.items).map((c) => h('option', { value: c.id }, c.name + (c.hidden ? '（已停用）' : ''))))), names(l), note('只會改分類，其他欄位不變。')], buttons: [{ label: '取消', value: false }, { label: '套用', value: true, kind: 'gold' }] });
    if (!ok) return;
    E.edit(() => objs(l, (r) => E.put(r, 'category', to))); done(`已更改 ${l.length} 筆分類`);
  }
  async function bulkShow(hidden) {
    const l = picks().filter((r) => !!r.hidden !== hidden);
    if (!l.length) return toast(hidden ? '勾選的項目都已經是隱藏' : '勾選的項目都已經在顯示');
    if (!(await dialog({ title: `${hidden ? '隱藏' : '顯示'} ${l.length} ${unit}`, body: [names(l), note(hidden ? '隱藏後前台看不到，資料仍保留。' : '')], buttons: [{ label: '取消', value: false }, { label: hidden ? '隱藏' : '顯示', value: true, kind: 'gold' }] }))) return;
    E.edit(() => objs(l, (r) => E.put(r, 'hidden', hidden))); done(`已${hidden ? '隱藏' : '顯示'} ${l.length} 筆`);
  }
  async function bulkMove() {
    const l = picks(); let where = 'top';
    const others = all().filter((r) => !l.includes(r));
    if (!others.length) return toast('已經選取全部，沒有可移動的位置');
    const ok = await dialog({ title: `移動 ${l.length} ${unit}`, body: [h('label', { class: 'field' }, '移到', h('select', { autofocus: true, onchange: (e) => { where = e.target.value; } }, h('option', { value: 'top' }, '最前面'), h('option', { value: 'end' }, '最後面'), others.map((r, i) => h('option', { value: String(i) }, `「${fullTitle(f.name, r).slice(0, 40)}」之後`)))), names(l)], buttons: [{ label: '取消', value: false }, { label: '移動', value: true, kind: 'gold' }] });
    if (!ok) return;
    const at = where === 'top' ? 0 : where === 'end' ? others.length : +where + 1;
    E.edit(() => { parent[f.name] = [...others.slice(0, at), ...l, ...others.slice(at)]; }); done(`已移動 ${l.length} 筆`);
  }
  async function bulkDel(list = picks()) {
    if (!(await dialog({ title: `刪除 ${list.length} ${unit}？`, body: [names(list), h('p', null, '發布前可以按「復原」救回；發布後可以從「歷史版本」還原。'), f.name === 'custom_sections' && list.some((r) => r.entries?.length || r.items?.length || r.body) && h('p', { class: 'warn-text' }, '欄目裡的內容會一起刪除。只是不想顯示的話，請改用「隱藏」。')], buttons: [{ label: '取消', value: false }, { label: '刪除', value: true, kind: 'danger' }] }))) return;
    E.edit(() => { E.put(parent, f.name, all().filter((r) => !list.includes(r))); }); done(`已刪除 ${list.length} 筆`);
  }
  const done = (m) => { st.sel.clear(); toast(m, '', { label: '復原', run: () => E.undo() }); ctx.refresh(); };

  const addNew = () => { const n = defaults(f.fields); E.edit(() => { (parent[f.name] ||= []).push(n); }); ctx.openItem(parent, f, n, true); };
  const has = (n) => !!fieldOf(f.fields, n);

  function row({ r, i, id }, pos, page) {
    const isStr = typeof r === 'string', t = titleOf(f.name, r), c = catOf(r), handle = !ro && free() && f.allow_reorder !== false ? h('span', { class: 'handle', title: '拖曳排序' }, icon('drag')) : null;
    const sub = (S.sub || []).map((k) => val(r, k)).filter(Boolean).join('・');
    const el = h('li', { class: 'rec' + (r?.hidden ? ' off' : '') + (st.sel.has(id) ? ' picked' : ''), 'data-id': id },
      !ro && f.allow_remove !== false && h('input', { type: 'checkbox', class: 'pick', checked: st.sel.has(id), 'data-k': 'p' + id, 'aria-label': '選取 ' + fullTitle(f.name, r), onchange: (e) => { e.target.checked ? st.sel.add(id) : st.sel.delete(id); el.classList.toggle('picked', e.target.checked); tools(); } }), handle,
      S.image && (() => { const v = r[S.image]; const s = Array.isArray(v) ? v[0]?.src : v?.src || v; return thumb(s); })(),
      h('button', { type: 'button', class: 'rec-main', 'data-k': 'r' + id, onclick: () => edit(r, i) }, h('span', { class: 'rec-title' }, t), sub && h('span', { class: 'rec-sub' }, sub)),
      S.year && h('span', { class: 'rec-year' }, r?.[S.year] || '—'),
      info?.enabled && h('span', { class: 'rec-cat' + (c ? '' : ' none') }, c ? c.name : '未分類'),
      r?.hidden && h('span', { class: 'badge' }, '已隱藏'),
      has('featured') && iconBtn('star', r.featured ? '取消代表作品' : '設為代表作品', () => { E.set(r, 'featured', !r.featured, true); }, { class: r.featured ? 'starred' : 'star', pressed: !!r.featured, disabled: ro, k: 's' + id }),
      h('span', { class: 'rec-act' }, btn(ro ? '查看' : '編輯', () => edit(r, i), { k: 'e' + id }), !ro && menu([
        free() && f.allow_reorder !== false && { label: '上移', icon: 'up', disabled: !i, run: () => move(i, i - 1) }, free() && f.allow_reorder !== false && { label: '下移', icon: 'down', disabled: i === all().length - 1, run: () => move(i, i + 1) },
        has('hidden') && !isStr && { label: r.hidden ? '在前台顯示' : '在前台隱藏', icon: 'eye', run: () => E.set(r, 'hidden', !r.hidden, true) },
        f.allow_add !== false && !isStr && { label: '複製一筆', icon: 'copy', run: () => { const n = JSON.parse(JSON.stringify(r)), d = defaults(f.fields); f.fields.filter((x) => wname(x) === 'auto-id').forEach((x) => { n[x.name] = d[x.name]; }); delete n.featured; delete n.featured_order; E.edit(() => all().splice(i + 1, 0, n)); toast('已複製，接在原本那筆後面'); } },
        f.allow_remove !== false && { label: '刪除…', icon: 'trash', kind: 'danger', run: () => bulkDel([r]) }], { aria: t + ' 的更多操作' })));
    if (handle) sortable(el, handle, i, 'rec' + f.name, move);
    return el;
  }
  const bar = h('div', { class: 'bulk', hidden: true }), body = h('ul', { class: 'plain recs' }), foot = h('div', { class: 'row pager' }), head = h('div', { class: 'rec-info' });
  function tools() {
    const l = visible(), page = l.slice(st.page * SIZE, (st.page + 1) * SIZE), n = st.sel.size;
    bar.hidden = !n;
    if (n) bar.replaceChildren(h('strong', null, `已選 ${n} 筆`), l.length > page.length && n < l.length ? btn(`選取全部篩選結果（${l.length} 筆）`, () => { l.forEach((x) => st.sel.add(x.id)); draw(); }, { kind: 'link' }) : '', info?.enabled ? btn('改分類', bulkCat) : '', has('hidden') ? btn('顯示', () => bulkShow(false)) : '', has('hidden') ? btn('隱藏', () => bulkShow(true)) : '', btn('移動', bulkMove), btn('刪除', () => bulkDel(), { kind: 'danger-line' }), btn('取消選取', () => { st.sel.clear(); draw(); }, { kind: 'link' }));
    const on = page.filter((x) => st.sel.has(x.id)).length;
    head.replaceChildren(!ro && f.allow_remove !== false && page.length ? h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: on > 0 && on === page.length, indeterminate: on > 0 && on < page.length, onchange: (e) => { page.forEach((x) => (e.target.checked ? st.sel.add(x.id) : st.sel.delete(x.id))); draw(); } }), '本頁全選') : '', h('span', { class: 'note' }, filtered() ? `符合 ${l.length} 筆，共 ${all().length} ${unit}` : `共 ${all().length} ${unit}`), !free() && f.allow_reorder !== false && all().length > 1 ? h('span', { class: 'note' }, '（篩選或改變排序檢視時不能調整順序）') : '');
  }
  function draw() {
    const l = visible(), pages = Math.max(1, Math.ceil(l.length / SIZE)); st.page = Math.min(st.page, pages - 1);
    body.replaceChildren(...l.slice(st.page * SIZE, (st.page + 1) * SIZE).map(row));
    if (!l.length) body.append(h('li', { class: 'none' }, all().length ? ['沒有符合條件的資料。', btn('清除篩選', () => { Object.assign(st, { q: '', cat: '', year: '', show: '', grade: '', sem: '', kind: '' }); ctx.refresh(); }, { kind: 'link' })] : '目前沒有資料。'));
    foot.replaceChildren(...(pages > 1 ? [btn('上一頁', () => { st.page--; draw(); root.scrollIntoView(); }, { disabled: !st.page }), h('span', null, `第 ${st.page + 1}／${pages} 頁`), btn('下一頁', () => { st.page++; draw(); root.scrollIntoView(); }, { disabled: st.page >= pages - 1 })] : []));
    tools();
  }
  const search = debounce((v) => setFilter({ q: v }), 120), many = all().length > 5 || filtered();
  const none = info?.enabled ? all().filter((r) => !catOf(r)).length : 0;
  root.append(...[h('div', { class: 'row wrap filters' },
    many && h('span', { class: 'searchbox' }, icon('search', 18), h('input', { type: 'search', value: st.q, placeholder: '搜尋', 'aria-label': '搜尋' + unit.slice(1), 'data-k': key + 'q', oninput: (e) => search(e.target.value) })),
    many && info?.enabled && sel('依分類篩選', 'cat', [['', '全部分類'], ...liveCats(info.items).map((c) => [c.id, c.name]), ['_none', `未分類（${none}）`]]),
    many && years.length > 1 && sel('依年份篩選', 'year', [['', '全部年份'], ...years.map((y) => [y, y]), ['_none', '沒有年份']]),
    course && [sel('年級', 'grade', [['', '全部年級'], ['1', '大一'], ['2', '大二'], ['3', '大三'], ['4', '大四']]), sel('學期', 'sem', [['', '上下學期'], ['1', '上學期'], ['2', '下學期']]), sel('類別', 'kind', [['', '全部類別'], ...CATS.map((c, i) => [String(i), c])])],
    many && has('hidden') && sel('依狀態篩選', 'show', [['', '全部狀態'], has('featured') ? ['featured', '代表作品'] : null, ['live', '顯示中'], ['hidden', '已隱藏']].filter(Boolean)),
    many && h('select', { 'aria-label': '排序檢視', 'data-k': key + 'sort', value: st.sort || '', onchange: (e) => setFilter({ sort: e.target.value }) }, h('option', { value: '' }, '原本順序'), S.year && h('option', { value: 'new' }, '年份新到舊'), h('option', { value: 'name' }, '名稱')),
    h('span', { class: 'grow' }), !ro && f.allow_add !== false && btn('新增' + (f.label_singular || '項目'), addNew, { icon: 'plus', kind: o.compact ? '' : 'gold', k: key + 'add' })), bar, head, body, foot].filter(Boolean));
  draw();
  return root;
}
export { clone, note, confirm };
