// 欄位：依 config.yml 的 widget 產生輸入元件，直接讀寫同一份編輯狀態
import { h, btn, iconBtn, note, icon, sortable, confirm, dialog, toast, uid, menu, add } from './ui.js';
import { idOf, defaults, getBody, setBody } from './entry.js';
import { isAdvanced, requiredField, wname, strip, REC } from './schema.js';
import { catValue, resolveCat, liveCats, sectionRows, layoutValue } from './cats.js';
import { imageField, photoCropField, coverField, galleryField, pickFiles, pickMedia, thumb } from './images.js';
import { records } from './records.js';

const labelOf = (f) => strip(f.label || f.name).replace(/^作品列表：|（選用）$/g, '');

// 一組欄位；進階欄位在簡易檢視時收合，並顯示已填的項目
export function fieldGroup(ctx, obj, fields, sec) {
  const shown = fields.filter((f) => wname(f) !== 'hidden' && !(f.name === 'section_layout' && sec?.id !== 'layout'));
  const simple = shown.filter((f) => !isAdvanced(f, sec)), adv = shown.filter((f) => isAdvanced(f, sec));
  const out = simple.map((f) => fieldView(ctx, obj, f));
  if (adv.length) {
    const has = adv.filter((f) => { const v = obj[f.name]; return v !== undefined && v !== '' && v !== false && !(Array.isArray(v) && !v.length); });
    const key = 'adv:' + (sec?.id || '') + ':' + adv.map((f) => f.name).join();
    out.push(h('details', { class: 'adv', 'data-k': key, open: ctx.prefs.mode === 'advanced' || ctx.open.has(key), ontoggle: (e) => { if (ctx.prefs.mode !== 'advanced') e.target.open ? ctx.open.add(key) : ctx.open.delete(key); } },
      h('summary', null, '進階設定', h('small', null, has.length ? '已設定：' + has.map(labelOf).join('、') : adv.map(labelOf).join('、'))), adv.map((f) => fieldView(ctx, obj, f))));
  }
  return out;
}

export function fieldView(ctx, obj, f) {
  const E = ctx.entry, w = wname(f), id = `f${idOf(obj)}-${f.name}`, ro = ctx.readOnly;
  const v = w === 'markdown' && f.name === 'body' ? getBody(E.data) : obj[f.name];
  const err = ctx.showErrors && E.problems().find((p) => p.at.at(-1).obj === idOf(obj) && p.at.at(-1).field === f.name);
  const type = (val) => { E.set(obj, f.name, val, false); const e = document.getElementById(id + '-e'); if (e) e.remove(); box.classList.remove('bad'); };
  const commit = (val) => E.set(obj, f.name, val, true);
  const base = { id, 'data-k': id, disabled: ro, 'aria-invalid': err ? 'true' : undefined, 'aria-describedby': [f.hint && id + '-h', err && id + '-e'].filter(Boolean).join(' ') || undefined };
  let input, group = false;
  switch (w) {
    case 'text': input = area({ ...base, value: v ?? '', oninput: (e) => type(e.target.value) }, f.name === 'bio' ? 10 : 3); break;
    case 'markdown': input = markdown(base, v, (val) => E.edit(() => setBody(E.data, val), 'body', false), ro); break;
    case 'number': input = h('input', { ...base, type: 'number', inputmode: 'numeric', min: f.min, max: f.max, class: 'short', value: v ?? '', oninput: (e) => type(e.target.value === '' ? '' : Number(e.target.value)) }); break;
    case 'boolean': return box0(h('label', { class: 'switch' }, h('input', { ...base, type: 'checkbox', role: 'switch', checked: !!v, onchange: (e) => E.set(obj, f.name, e.target.checked, true) }), h('span', { class: 'track' }), h('span', null, labelOf(f))));
    case 'datetime': input = h('input', { ...base, type: 'datetime-local', class: 'mid', value: toLocal(v), onchange: (e) => type(fromLocal(e.target.value, v)) }); break;
    case 'select': { const opts = (f.options || []).map((o) => (o && typeof o === 'object' ? o : { label: String(o), value: o }));
      if (f.multiple) { group = true; const cur = Array.isArray(v) ? v : []; const lost = cur.filter((x) => !opts.some((o) => o.value === x));
        input = h('div', { class: 'checks' }, [...opts, ...lost.map((x) => ({ label: x + '（舊選項）', value: x }))].map((o) => h('label', { class: 'check' }, h('input', { type: 'checkbox', disabled: ro, 'data-k': id + o.value, checked: cur.includes(o.value), onchange: (e) => commit(e.target.checked ? [...cur, o.value].sort((a, b) => opts.findIndex((x) => x.value === a) - opts.findIndex((x) => x.value === b)) : cur.filter((x) => x !== o.value)) }), abilityName(ctx, f, o)))); break; }
      const known = v === undefined || v === '' || opts.some((o) => o.value === v);
      input = h('select', { ...base, value: String(v ?? ''), onchange: (e) => commit(opts.find((o) => String(o.value) === e.target.value)?.value ?? '') }, (!v && v !== 0) || !requiredField(f) ? h('option', { value: '' }, '請選擇') : null, opts.map((o) => h('option', { value: String(o.value) }, o.label)), !known && h('option', { value: String(v) }, v + '（舊選項）')); break; }
    case 'category-select': input = categorySelect(ctx, obj, f, base, commit); break;
    case 'category-manager': group = true; input = categoryManager(ctx, obj, f); break;
    case 'section-manager': group = true; input = sectionManager(ctx); break;
    case 'image': case 'image-editor': group = true; input = imageField(f, v, commit); break;
    case 'photo-crop': group = true; input = photoCropField(f, v, obj[f.photo_field || 'photo'], commit); break;
    case 'cover-editor': group = true; input = coverField(f, v, commit); break;
    case 'gallery-editor': group = true; input = galleryField(f, v, commit, (item, k, val) => E.edit(() => { item[k] = val; }, 'g' + idOf(item) + k, false)); break;
    case 'file': group = true; input = h('div', null, h('input', { ...base, type: 'url', value: v ?? '', placeholder: '貼上 YouTube 網址，或上傳 MP4', oninput: (e) => type(e.target.value) }), h('div', { class: 'row wrap' }, btn('上傳檔案', async () => { const [p] = await pickFiles({ any: true }); if (p) commit(p); }, { icon: 'upload' }), btn('從媒體庫選擇', async () => { const [p] = await pickMedia({ any: true }); if (p) commit(p); }, { icon: 'image' }), v && btn('清除', () => commit(''), { kind: 'quiet' }))); break;
    case 'auto-id': return ctx.prefs.mode === 'advanced' ? h('p', { class: 'note' }, `識別碼（系統自動產生）：${v || '—'}`) : null;
    case 'list': group = true; input = f.fields ? (REC[f.name] ? records(ctx, obj, f, { compact: true }) : inlineList(ctx, obj, f)) : textList(ctx, obj, f, ro); break;
    default: input = h('input', { ...base, type: /^(url|youtube|facebook|instagram|youtube_channel|line|video)$/.test(f.name) ? 'url' : 'text', value: v ?? '', oninput: (e) => type(e.target.value) });
  }
  const box = h(group ? 'fieldset' : 'div', { class: 'field' + (err ? ' bad' : ''), disabled: group && ro, id: group ? id : undefined },
    h(group ? 'legend' : 'label', { for: group ? undefined : id }, labelOf(f), requiredField(f) && h('span', { class: 'req' }, '必填')), f.hint && h('p', { class: 'hint', id: id + '-h' }, f.hint), input, err && h('p', { class: 'error', id: id + '-e' }, icon('warn', 16), err.msg));
  return box;
  function box0(el) { return h('div', { class: 'field' }, el, f.hint && h('p', { class: 'hint', id: id + '-h' }, f.hint)); }
}
// 課程的能力選項：顯示這一屆自己設定的能力名稱
const abilityName = (ctx, f, o) => (f.name === 'abilities' && ctx.entry.coll.name === 'curriculum_map' && ctx.entry.data.abilities?.[o.value] ? ctx.entry.data.abilities[o.value] : o.label);

export function area(props, min = 3) {
  const fit = (t) => { t.style.height = 'auto'; t.style.height = Math.min(560, t.scrollHeight + 2) + 'px'; };
  const old = props.oninput;
  const t = h('textarea', { rows: min, ...props, oninput: (e) => { old?.(e); fit(t); } });
  requestAnimationFrame(() => t.isConnected && fit(t));
  return t;
}
const two = (n) => String(n).padStart(2, '0');
function toLocal(v) { if (!v) return ''; const d = new Date(v); return Number.isNaN(+d) ? '' : `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}T${two(d.getHours())}:${two(d.getMinutes())}`; }
const fromLocal = (s) => (s ? new Date(s).toISOString() : '');

function markdown(base, v, set, ro) {
  const t = area({ ...base, value: v ?? '', oninput: (e) => set(e.target.value), class: 'md' }, 14);
  const wrap = (a, b = a, ph = '文字') => () => { const s = t.selectionStart, e = t.selectionEnd, x = t.value.slice(s, e) || ph; t.setRangeText(a + x + b, s, e, 'end'); t.dispatchEvent(new Event('input')); t.focus(); };
  const line = (p) => () => { const s = t.value.lastIndexOf('\n', t.selectionStart - 1) + 1; t.setRangeText(p, s, s, 'end'); t.dispatchEvent(new Event('input')); t.focus(); };
  return h('div', null, !ro && h('div', { class: 'row wrap mdbar' }, btn('粗體', wrap('**')), btn('斜體', wrap('*')), btn('標題', line('## ')), btn('清單', line('- ')), btn('引言', line('> ')), btn('連結', wrap('[', '](https://)')), btn('插入圖片', async () => { const [p] = await pickMedia(); if (p) wrap('![', `](${p})`, '圖片說明')(); }, { icon: 'image' })), t, note('內文使用 Markdown 格式，按「預覽」可以看到前台實際排版。'));
}

// 純文字清單（學歷、標籤、獎項紀錄…）
function textList(ctx, obj, f, ro) {
  const E = ctx.entry, list = Array.isArray(obj[f.name]) ? obj[f.name] : [], sub = f.field || {}, num = wname(sub) === 'number', fixed = f.allow_add === false, unit = f.label_singular || '項目';
  const move = (a, b) => E.edit(() => { list.splice(b, 0, list.splice(a, 1)[0]); });
  const val = (x) => (num ? (x === '' ? 0 : Number(x)) : x);
  const cats = ['共同科目必修', '院訂專業必修', '專業必修', '專業選修', '通識科目選修'];
  return h('div', null, h('ul', { class: 'plain' }, list.map((x, i) => {
    const key = `l${idOf(obj)}-${f.name}-${i}`, attrs = { value: x ?? '', 'data-k': key, 'aria-label': `${unit} ${i + 1}`, oninput: (e) => E.edit(() => { list[i] = val(e.target.value); }, key, false) };
    const handle = h('span', { class: 'handle', title: '拖曳排序' }, icon('drag'));
    const row = h('li', { class: 'line' }, !fixed && handle, num && cats[i] && h('span', { class: 'line-name' }, cats[i]), wname(sub) === 'text' ? area(attrs, 1) : h('input', { type: num ? 'number' : 'text', ...attrs }),
      !fixed && [iconBtn('up', '上移', () => move(i, i - 1), { disabled: !i, k: key + 'u' }), iconBtn('down', '下移', () => move(i, i + 1), { disabled: i === list.length - 1, k: key + 'd' }), iconBtn('close', '移除這一筆', () => { E.edit(() => { list.splice(i, 1); if (!list.length) E.put(obj, f.name, list); }); toast('已移除', '', { label: '復原', run: () => E.undo() }); })]);
    if (!fixed) sortable(row, handle, i, 't' + f.name, move);
    return row;
  })), !fixed && !ro && btn('新增' + unit, () => { E.edit(() => { (obj[f.name] ||= []).push(''); }); ctx.focus(`l${idOf(obj)}-${f.name}-${list.length ? list.length - 1 : 0}`); }, { icon: 'plus' }));
}
// 欄位少的清單（連結、教育目標、FAQ…）直接展開編輯
function inlineList(ctx, obj, f) {
  const E = ctx.entry, list = Array.isArray(obj[f.name]) ? obj[f.name] : [], unit = f.label_singular || '項目';
  const move = (a, b) => E.edit(() => { list.splice(b, 0, list.splice(a, 1)[0]); });
  const single = f.fields.length === 1;
  return h('div', null, h('ul', { class: 'plain' }, list.map((x, i) => {
    const handle = h('span', { class: 'handle', title: '拖曳排序' }, icon('drag')), k = 'i' + idOf(x);
    const tools = f.allow_reorder !== false && [iconBtn('up', '上移', () => move(i, i - 1), { disabled: !i, k: k + 'u' }), iconBtn('down', '下移', () => move(i, i + 1), { disabled: i === list.length - 1, k: k + 'd' }), iconBtn('trash', '刪除這一筆', async () => { const at = i; E.edit(() => { list.splice(at, 1); if (!list.length) E.put(obj, f.name, list); }); toast('已刪除一筆', '', { label: '復原', run: () => E.undo() }); })];
    const row = h('li', { class: single ? 'line' : 'card' }, single ? [handle, h('div', { class: 'grow bare' }, fieldView(ctx, x, f.fields[0])), tools] : [h('div', { class: 'card-head' }, handle, h('strong', null, `${unit} ${i + 1}`), h('span', { class: 'grow' }), tools), fieldGroup(ctx, x, f.fields, { id: f.name })]);
    sortable(row, handle, i, 'i' + f.name, move);
    return row;
  })), f.allow_add !== false && btn('新增' + unit, () => { const o = defaults(f.fields); E.edit(() => { (obj[f.name] ||= []).push(o); }); ctx.focusItem(idOf(o)); }, { icon: 'plus' }));
}

// ── 分類 ──
export function catInfo(ctx, scope, f) { // f：category-select 或 category-manager 的欄位定義
  const nested = f.nested, holder = nested ? scope : ctx.entry.data, src = f.source || f.name;
  const mgr = nested ? null : ctx.entry.fields.find((x) => x.name === src);
  const target = mgr?.target || f.target || 'entries', rows = (holder?.[target] || []);
  const always = f.always || mgr?.always, section = f.section || '';
  return { holder, src, rows, ...catValue(holder?.[src], section, always, rows), always: !!always };
}
function categorySelect(ctx, obj, f, base, commit) {
  const scope = ctx.scopeOf(obj), info = catInfo(ctx, scope, f), r = resolveCat(info.items, obj[f.name]);
  return h('div', null, h('select', { ...base, value: r ? r.id : '', onchange: (e) => commit(e.target.value) }, h('option', { value: '' }, '未分類'), liveCats(info.items).map((c) => h('option', { value: c.id }, c.name + (c.hidden ? '（已停用）' : ''))), r?.legacy && h('option', { value: r.id }, r.name + '（舊分類）')), !info.enabled && note('這個欄目目前沒有啟用分類，前台不會出現分類按鈕。'));
}
export function categoryManager(ctx, obj, f) {
  const E = ctx.entry, info = catInfo(ctx, obj, { ...f, source: f.name }), live = liveCats(info.items);
  const save = (fn, tag = null, structural = true) => E.edit(() => { const v = { enabled: info.enabled, items: info.items }; fn(v); info.holder[f.name] = v; }, tag, structural);
  const count = (id) => info.rows.filter((x) => (resolveCat(info.items, x?.category)?.id ?? '') === id).length;
  const dup = (n, id) => live.some((c) => c.id !== id && c.name.trim() === n.trim());
  const move = (a, b) => save((v) => { const x = [...live]; x.splice(b, 0, x.splice(a, 1)[0]); v.items = [...x, ...info.items.filter((c) => c.deleted)]; });
  const drop = async (c, merge) => {
    const n = count(c.id), rest = live.filter((x) => x.id !== c.id); let to = merge && rest[0] ? rest[0].id : '';
    const hid = info.rows.filter((x) => x?.hidden && resolveCat(info.items, x.category)?.id === c.id).length;
    const ok = await dialog({ title: merge ? `合併「${c.name}」` : `刪除分類「${c.name}」`, body: [
      h('p', null, n ? `這個分類有 ${n} 筆資料${hid ? `（含 ${hid} 筆已隱藏）` : ''}。資料不會刪除，會改歸到下面選的分類：` : '這個分類沒有資料，可以直接刪除。'),
      (n > 0 || merge) && h('select', { 'aria-label': '移到哪個分類', value: to, onchange: (e) => { to = e.target.value; } }, !merge && h('option', { value: '' }, '未分類（只出現在「全部」）'), rest.map((x) => h('option', { value: x.id }, x.name + (x.hidden ? '（已停用）' : '')))), note('發布前都可以按「復原」取消。')],
      buttons: [{ label: '取消', value: false }, { label: merge ? '合併' : n ? '移轉並刪除' : '刪除', value: true, kind: 'danger' }] });
    if (ok) save((v) => { const x = v.items.find((y) => y.id === c.id); x.deleted = true; x.moved_to = to; delete x.hidden; });
  };
  const addCat = () => { const n = inp.value.trim(); if (!n) return toast('請輸入分類名稱', 'bad'); if (dup(n)) return toast('已經有同名的分類', 'bad'); save((v) => { v.items.push({ id: uid('c'), name: n }); v.enabled = true; }); ctx.focus('newcat-' + f.name); };
  const inp = h('input', { type: 'text', 'data-k': 'newcat-' + f.name, placeholder: '新分類名稱', 'aria-label': '新分類名稱', onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); addCat(); } } });
  const none = count('');
  return h('div', null,
    !info.always && h('label', { class: 'switch' }, h('input', { type: 'checkbox', role: 'switch', checked: info.enabled, 'data-k': 'encat-' + f.name, onchange: (e) => save((v) => { v.enabled = e.target.checked; }) }), h('span', { class: 'track' }), h('span', null, '使用分類（前台會出現分類按鈕）')),
    info.enabled ? [note('分類只影響這筆資料。停用只是前台不顯示分類按鈕，內容仍會出現在「全部」。'),
      h('ul', { class: 'plain' }, live.map((c, i) => {
        const handle = h('span', { class: 'handle', title: '拖曳排序' }, icon('drag')), n = count(c.id), k = 'cat' + c.id;
        const row = h('li', { class: 'line' + (c.hidden ? ' off' : '') }, handle,
          h('input', { type: 'text', value: c.name, 'aria-label': '分類名稱', 'data-k': k, oninput: (e) => { const x = e.target.value; const bad = !x.trim() || dup(x, c.id); e.target.classList.toggle('bad', bad); e.target.title = bad ? '名稱不能空白或重複' : ''; if (!bad) save((v) => { v.items.find((y) => y.id === c.id).name = x.trim(); c.name = x.trim(); }, k, false); }, onblur: (e) => { if (e.target.classList.contains('bad')) { toast('分類名稱不能空白或重複，已還原', 'bad'); e.target.value = c.name; e.target.classList.remove('bad'); } } }),
          h('span', { class: 'count' }, n + ' 筆'), c.hidden && h('span', { class: 'badge' }, '已停用'),
          iconBtn('up', '上移', () => move(i, i - 1), { disabled: !i, k: k + 'u' }), iconBtn('down', '下移', () => move(i, i + 1), { disabled: i === live.length - 1, k: k + 'd' }),
          menu([{ label: c.hidden ? '啟用' : '停用', run: () => save((v) => { const x = v.items.find((y) => y.id === c.id); if (x.hidden) delete x.hidden; else x.hidden = true; }) }, live.length > 1 && { label: '合併到其他分類…', run: () => drop(c, true) }, { label: '刪除…', kind: 'danger', run: () => drop(c) }], { aria: c.name + ' 的更多操作' }));
        sortable(row, handle, i, 'cat', move);
        return row;
      })), none > 0 && note(`另有 ${none} 筆未分類。`), h('div', { class: 'row' }, inp, btn('新增分類', addCat, { icon: 'plus' }))] : note('未使用分類時，前台依序列出全部資料。'));
}

// ── 欄目管理 ──
export function sectionManager(ctx, only) {
  const E = ctx.entry, rows = sectionRows(E.data), last = rows.length - 2;
  const save = (fn, tag, structural = true) => E.edit((d) => { const r = sectionRows(d); fn(r); d.section_layout = layoutValue(r); }, tag, structural);
  const move = (a, b) => { if (a <= last && b <= last) save((r) => { r.splice(b, 0, r.splice(a, 1)[0]); }); };
  const one = (r, i) => {
    const handle = h('span', { class: 'handle', title: '拖曳排序' }, icon('drag')), k = 'sec' + r.id;
    const row = h('li', { class: 'line' + (r.hidden ? ' off' : '') }, !only && (r.fixed ? h('span', { class: 'handle ghost' }) : handle),
      h('input', { type: 'text', value: r.name, placeholder: r.title, 'data-k': k, 'aria-label': `${r.title} 的前台顯示名稱`, oninput: (e) => save((x) => { x.find((y) => y.id === r.id).name = e.target.value; }, k, false) }),
      h('span', { class: 'count' }, r.count ? r.count + ' 筆' : '無資料'), r.kind === '自訂' && h('span', { class: 'badge' }, '自訂'), r.off && h('span', { class: 'badge' }, '欄目內設為隱藏'), r.fixed && !only && h('span', { class: 'badge' }, '固定在側欄'),
      !only && !r.fixed && [iconBtn('up', '上移', () => move(i, i - 1), { disabled: !i, k: k + 'u' }), iconBtn('down', '下移', () => move(i, i + 1), { disabled: i >= last, k: k + 'd' })],
      h('label', { class: 'switch' }, h('input', { type: 'checkbox', role: 'switch', checked: !r.hidden, 'data-k': k + 's', 'aria-label': `在前台顯示「${r.title}」`, onchange: (e) => save((x) => { x.find((y) => y.id === r.id).hidden = !e.target.checked; }) }), h('span', { class: 'track' }), h('span', null, r.hidden ? '隱藏' : '顯示')));
    if (!only && !r.fixed) sortable(row, handle, i, 'sec', move);
    return row;
  };
  return h('div', null, note(only ? '名稱留空＝使用預設名稱（灰字），前台的頁內導覽會一起改。' : '調整前台個人頁的欄目順序、名稱與顯示。後台左側選單的順序不受影響；沒有資料的欄目前台會自動隱藏。個人簡介固定在照片旁，不在這裡排序。'),
    h('ul', { class: 'plain' }, rows.map((r, i) => ((only ? only.includes(r.id) : true) ? one(r, i) : null))));
}
export { labelOf, add, thumb };
