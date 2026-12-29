// 各頁面：首頁、集合列表、媒體庫、單筆編輯內容、發布與版本衝突、歷史版本
import { h, btn, iconBtn, note, icon, dialog, confirm, toast, menu, sortable, debounce } from './ui.js';
import * as gh from './gh.js';
import { parse, same } from './doc.js';
import { Entry, idOf, media, mediaUrl, MEDIA_DIR, clone, getBody, setBody, adopt } from './entry.js';
import { collections, collection, collIcon, sitePages, itemOf, itemName, ext, sectionsOf, fieldOf, REC, strip } from './schema.js';
import { fieldGroup, fieldView, categoryManager, sectionManager } from './fields.js';
import { records, fullTitle } from './records.js';
import { sectionRows } from './cats.js';
import { frame, coverValue, editCover, mediaList, mb, thumb, pickFiles } from './images.js';

const fileSlug = (p) => p.split('/').pop().replace(/\.[^.]+$/, '');
export const entryHash = (c, slug) => `#/collections/${c}/entries/${encodeURIComponent(slug)}`;
const when = (t) => new Date(t).toLocaleString('zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });

// ── 首頁 ──
export function homeView(app) {
  const box = h('div', null);
  Entry.drafts().then((l) => { if (l.length) box.append(h('section', { class: 'panel' }, h('h2', null, '尚未發布的編輯'), note('這些內容只暫存在這台電腦，還沒寫入網站。'), h('ul', { class: 'plain' }, l.map((p) => { const c = collections().find((x) => (x.folder ? p.startsWith(x.folder + '/') : x.files.some((f) => f.file === p))); const f = c?.files?.find((x) => x.file === p); const isNew = !gh.files().has(p); return c && h('li', { class: 'line' }, h('span', { class: 'grow' }, f ? itemName(itemOf(c.name, f.name)) : `${c.label}：${isNew ? '新增中的內容' : fileSlug(p)}`), h('a', { class: 'btn', href: isNew ? `#/collections/${c.name}/new` : entryHash(c.name, f ? f.name : fileSlug(p)) }, '繼續編輯')); })))); });
  return h('div', { class: 'page' }, h('h1', null, '後台首頁'), box,
    h('section', null, h('h2', null, '選擇要管理的頁面'), note('名稱和順序與網站上方的選單相同。'), h('div', { class: 'tiles' }, sitePages().filter((p) => !p.shared).map((p) => h('a', { class: 'tile', href: p.href }, icon(p.icon, 24), h('span', null, h('strong', null, p.label), h('small', null, p.items.length > 1 ? p.items.map((i) => i.label).join('、') : p.items.length ? itemCount(p.items[0]) : '目前沒有可編輯的內容')))))),
    h('section', null, h('h2', null, '全站共用'), h('div', { class: 'tiles' }, sitePages().filter((p) => p.shared).flatMap((p) => p.items).map((i) => h('a', { class: 'tile', href: i.href }, icon('page', 24), h('span', null, h('strong', null, i.label)))), h('a', { class: 'tile', href: '#/media' }, icon('image', 24), h('span', null, h('strong', null, '媒體庫'), h('small', null, mediaList().length + ' 個檔案'))))),
    h('section', { class: 'panel' }, h('h2', null, '發布方式'), note('按「發布」會直接更新正式網站，沒有另外的草稿審核；網站約 1～2 分鐘後更新。發布前可以先按「預覽」確認。'), h('a', { href: '/admin/', class: 'btn' }, '改用舊版後台')));
}

const itemCount = (i) => (i.file ? '' : [...gh.files().keys()].filter((p) => p.startsWith(i.coll.folder + '/') && p.endsWith('.' + ext(i.coll))).length + ' 筆');
// 前台某一頁底下可以編輯的內容
export function pageView(p) {
  return h('div', { class: 'page' }, h('div', { class: 'row wrap head' }, h('h1', null, p.label), h('span', { class: 'grow' }), p.url && h('a', { class: 'btn', href: p.url, target: '_blank', rel: 'noopener' }, icon('eye', 18), h('span', null, '看前台這一頁'))),
    p.items.length ? h('div', { class: 'tiles' }, p.items.map((i) => h('a', { class: 'tile', href: i.href }, icon(i.file ? p.icon : collIcon(i.coll.name), 24), h('span', null, h('strong', null, i.label), itemCount(i) && h('small', null, itemCount(i)))))) : note(p.empty || '目前沒有可編輯的內容。'));
}

// ── 集合列表 ──
const LIST = {
  faculty: { title: 'name', sub: 'title', img: 'photo', sort: [['order', '前台順序'], ['name', '姓名']], hide: 'hidden', extra: (d) => (d.works?.length ? d.works.length + ' 件作品' : '') },
  mentors: { title: 'name', sub: 'title', img: 'photo', sort: [['order', '前台順序'], ['name', '姓名']], extra: (d) => d.semester },
  news: { title: 'title', sub: 'summary', img: 'cover', filter: ['category', '分類'], sort: [['-date', '日期新到舊'], ['date', '日期舊到新'], ['title', '標題']], extra: (d) => [d.category, d.date && new Date(d.date).toLocaleDateString('zh-TW')].filter(Boolean).join('・') },
  works: { title: 'title', sub: 'award', img: 'cover', yt: 'youtube', filter: ['type', '類型'], sort: [['-year', '年份新到舊'], ['title', '名稱']], extra: (d) => [d.year, d.type].filter(Boolean).join('・') },
  curriculum_map: { title: (d) => `${d.year} 學年度入學`, sort: [['-year', '新到舊']], pub: 'published', extra: (d) => `${d.courses?.length || 0} 門課程` },
};
export function collectionView(app, c) {
  if (c.files) return h('div', { class: 'page' }, h('h1', null, c.label), c.description && note(c.description), h('div', { class: 'tiles' }, c.files.map((f) => h('a', { class: 'tile', href: entryHash(c.name, f.name) }, icon(collIcon(c.name), 24), h('span', null, h('strong', null, f.label))))));
  const S = LIST[c.name] || { title: c.identifier_field || 'title', sort: [['title', '名稱']] }, st = app.listState('coll:' + c.name);
  st.sort ||= S.sort[0][0];
  const paths = [...gh.files().keys()].filter((p) => p.startsWith(c.folder + '/') && p.endsWith('.' + ext(c)));
  const ul = h('ul', { class: 'plain recs' }), info = h('span', { class: 'note' }), root = h('div', { class: 'page wide' });
  let items = null;
  const title = (d) => (typeof S.title === 'function' ? S.title(d) : d[S.title]) || '（未命名）';
  const draw = () => {
    if (!items) return;
    const q = st.q.trim().toLowerCase(), k = st.sort.replace('-', ''), dir = st.sort.startsWith('-') ? -1 : 1;
    const l = items.filter(({ d }) => (!q || JSON.stringify(d).toLowerCase().includes(q)) && (!st.cat || d[S.filter[0]] === st.cat) && (!st.show || (st.show === 'hidden') === !!(S.hide ? d[S.hide] : S.pub ? !d[S.pub] : false)))
      .sort((a, b) => { const x = a.d[k] ?? '', y = b.d[k] ?? ''; return dir * (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'zh-Hant', { numeric: true })) || a.path.localeCompare(b.path); });
    info.textContent = l.length === items.length ? `共 ${items.length} 筆` : `符合 ${l.length} 筆，共 ${items.length} 筆`;
    ul.replaceChildren(...(l.length ? l.map(({ d, path }) => {
      const off = S.hide ? d[S.hide] : S.pub ? !d[S.pub] : false, yt = S.yt && !d[S.img] && String(d[S.yt] || '').match(/(?:youtu\.be\/|v=|embed\/|shorts\/)([\w-]{11})/)?.[1], href = entryHash(c.name, fileSlug(path));
      return h('li', { class: 'rec' + (off ? ' off' : '') }, S.img && thumb(yt ? `https://i.ytimg.com/vi/${yt}/mqdefault.jpg` : d[S.img], 'mid'), h('a', { class: 'rec-main', href, 'data-k': 'e' + path }, h('span', { class: 'rec-title' }, title(d)), S.sub && d[S.sub] && h('span', { class: 'rec-sub' }, d[S.sub])), h('span', { class: 'rec-year' }, S.extra?.(d) || ''), off && h('span', { class: 'badge' }, '未公開'), h('span', { class: 'rec-act' }, h('a', { class: 'btn', href, 'aria-label': '編輯 ' + title(d) }, '編輯')));
    }) : [h('li', { class: 'none' }, items.length ? '沒有符合條件的資料。' : '目前沒有資料，按右上角「新增」建立第一筆。')]));
  };
  root.append(h('div', { class: 'row wrap head' }, h('h1', null, c.label), h('span', { class: 'grow' }), c.create && app.canWrite && h('a', { class: 'btn gold', href: `#/collections/${c.name}/new` }, icon('plus', 18), h('span', null, '新增' + (c.label_singular || '一筆')))),
    h('div', { class: 'row wrap filters' }, h('span', { class: 'searchbox' }, icon('search', 18), h('input', { type: 'search', value: st.q, placeholder: '搜尋', 'aria-label': '搜尋' + c.label, 'data-k': 'cq', oninput: debounce((e) => { st.q = e.target.value; draw(); }, 100) })),
      S.filter && h('select', { 'aria-label': S.filter[1], value: st.cat, onchange: (e) => { st.cat = e.target.value; draw(); } }, h('option', { value: '' }, '全部' + S.filter[1]), (fieldOf(c.fields, S.filter[0])?.options || []).map((o) => h('option', { value: o.value ?? o }, o.label ?? o))),
      (S.hide || S.pub) && h('select', { 'aria-label': '狀態', value: st.show, onchange: (e) => { st.show = e.target.value; draw(); } }, h('option', { value: '' }, '全部狀態'), h('option', { value: 'live' }, '公開中'), h('option', { value: 'hidden' }, '未公開')),
      h('select', { 'aria-label': '排序', value: st.sort, onchange: (e) => { st.sort = e.target.value; draw(); } }, S.sort.map(([v, t]) => h('option', { value: v }, t))), info), ul);
  ul.append(h('li', { class: 'none' }, '載入中…'));
  root.ready = gh.readMany(paths).then((m) => { items = [...m].map(([path, t]) => { try { return { path, d: parse(path, t.text) }; } catch { return { path, d: { [S.title]: fileSlug(path) + '（檔案格式有誤）' } }; } }); draw(); }).catch((e) => { ul.replaceChildren(h('li', { class: 'none' }, e.message, btn('重試', () => app.render()))); });
  return root;
}

// ── 媒體庫 ──
async function usage() {
  const paths = [...gh.files().keys()].filter((p) => /^src\/(content|data)\/.+\.(md|json)$/.test(p)), m = await gh.readMany(paths);
  return (src) => [...m].filter(([, t]) => t.text.includes(src)).map(([p]) => p);
}
const placeOf = (p) => { const c = collections().find((x) => (x.folder ? p.startsWith(x.folder + '/') : x.files.some((f) => f.file === p))); const f = c?.files?.find((x) => x.file === p); return c ? { label: f ? itemName(itemOf(c.name, f.name)) : `${c.label}：${fileSlug(p)}`, href: entryHash(c.name, f ? f.name : fileSlug(p)) } : { label: p }; };
export function mediaView(app) {
  const st = app.listState('media'), grid = h('div', { class: 'media-grid big' }), info = h('span', { class: 'note' });
  const draw = () => { const l = mediaList().filter((m) => m.name.toLowerCase().includes(st.q.toLowerCase())); info.textContent = `${l.length} 個檔案`; grid.replaceChildren(...l.map((m) => h('button', { type: 'button', class: 'media-item', 'data-k': 'm' + m.name, onclick: () => detail(m) }, /\.(jpe?g|png|webp|gif|svg|avif)$/i.test(m.name) ? thumb(m.src) : h('span', { class: 'thumb empty' }, icon('page', 26)), h('span', { class: 'media-name' }, m.name), h('small', null, mb(m.size) + (m.pending ? '・尚未發布' : ''))))); if (!l.length) grid.append(note('沒有符合的檔案。')); };
  async function detail(m) {
    const refs = m.pending ? [] : (await usage())(m.src);
    const act = await dialog({ title: m.name, wide: true, body: [h('img', { class: 'media-full', src: mediaUrl(m.src), alt: '', onerror: (e) => e.target.replaceWith(note('無法預覽這個檔案。')) }), h('p', null, `${mb(m.size)}　${m.src}`), h('h3', null, refs.length ? `使用中的位置（${refs.length}）` : '目前沒有任何頁面使用'), h('ul', { class: 'names' }, refs.map((p) => { const x = placeOf(p); return h('li', null, x.href ? h('a', { href: x.href, onclick: (e) => e.target.closest('.overlay').remove() }, x.label) : x.label); }))],
      buttons: [app.canWrite && !m.pending && { label: '替換檔案', value: 'swap' }, app.canWrite && { label: '刪除檔案', value: 'del', kind: 'danger-line' }, { label: '複製路徑', value: 'copy' }, { label: '關閉', value: null, kind: 'gold' }].filter(Boolean) });
    if (act === 'copy') { await navigator.clipboard?.writeText(m.src).catch(() => {}); toast('已複製 ' + m.src); }
    if (act === 'del') {
      if (m.pending) { media.pending.delete(m.path); media.urls.delete(m.path); draw(); return; }
      if (refs.length) return void dialog({ title: '這個檔案正在使用中', body: `有 ${refs.length} 個地方使用這個檔案，直接刪除會造成破圖。\n請先到那些頁面移除或更換圖片，再回來刪除。`, buttons: [{ label: '知道了', value: 1, kind: 'gold' }] });
      if (await confirm(`刪除「${m.name}」？`, '會直接從網站移除這個檔案。之後需要時，可請管理者從 GitHub 歷史版本找回。', '刪除', 'danger')) await run(() => gh.commit(`Delete “${m.path}”`, [{ path: m.path, remove: true }], { [m.path]: gh.files().get(m.path).sha }), '已刪除', () => { media.pending.delete(m.path); media.urls.delete(m.path); });
    }
    if (act === 'swap') {
      const inp = h('input', { type: 'file', accept: '.' + m.name.split('.').pop() });
      inp.onchange = async () => { const f = inp.files[0]; if (!f) return; if (f.name.split('.').pop().toLowerCase() !== m.name.split('.').pop().toLowerCase()) return toast('新檔案的格式要和原本相同（.' + m.name.split('.').pop() + '）', 'bad'); if (f.size > 25 * 1048576) return toast('檔案超過 25MB', 'bad'); if (await confirm(`用「${f.name}」替換？`, `檔名與網址維持不變，使用中的 ${refs.length} 個地方會一起換成新檔案，並直接發布到正式網站。`, '替換並發布')) await run(() => gh.commit(`Replace “${m.path}”`, [{ path: m.path, blob: f }], { [m.path]: gh.files().get(m.path).sha }), '已替換', () => { media.pending.set(m.path, f); media.urls.delete(m.path); media.sent.add(m.path); }); };
      inp.click();
    }
  }
  async function run(f, ok, after) { try { const sha = await f(); after?.(); toast(ok + '，網站更新中'); app.watchDeploy(sha); draw(); } catch (e) { app.fail(e); } }
  const upload = async () => {
    const n = await pickFiles({ multiple: true, any: true }); if (!n.length) return;
    draw();
    await run(async () => { const list = n.map((s) => ({ path: 'public' + s, blob: media.pending.get('public' + s) })); return gh.commit(`Upload ${n.length} 個檔案`, list, Object.fromEntries(list.map((x) => [x.path, null]))); }, `已上傳 ${n.length} 個檔案`, () => n.forEach((s) => media.sent.add('public' + s)));
  };
  draw();
  return h('div', { class: 'page wide' }, h('div', { class: 'row wrap head' }, h('h1', null, '媒體庫'), h('span', { class: 'grow' }), app.canWrite && btn('上傳檔案', upload, { icon: 'upload', kind: 'gold' })), h('div', { class: 'row wrap filters' }, h('span', { class: 'searchbox' }, icon('search', 18), h('input', { type: 'search', value: st.q, placeholder: '搜尋檔名', 'aria-label': '搜尋檔名', oninput: (e) => { st.q = e.target.value; draw(); } })), info), note('同一個檔案可能用在多個地方。點開檔案可以看到使用位置。'), grid);
}

// ── 單筆編輯：分區內容 ──
export function sectionView(ctx, sec) {
  const E = ctx.entry, D = E.data;
  if (sec.kind !== 'records') {
    const extra = unknown(E, sec);
    return h('div', { class: 'form' }, h('h2', null, sec.label), fieldGroup(ctx, D, sec.fields.map((n) => fieldOf(E.fields, n)), sec), extra);
  }
  const f = fieldOf(E.fields, sec.list), tabs = [['list', sec.featured ? '作品清單' : '內容']];
  if (sec.featured) tabs.push(['featured', '代表作品']);
  if (sec.cats) tabs.push(['cats', '分類管理']);
  if (sec.section && sec.section !== 'custom') tabs.push(['show', '顯示設定']);
  const tab = tabs.some(([k]) => k === ctx.tab) ? ctx.tab : 'list', n = (D[sec.list] || []).length;
  let body;
  if (tab === 'list') body = [sec.id === 'custom' && note('可以新增這位老師專屬的欄目。每個欄目可放文字段落、條列清單、詳細清單，也能各自使用分類。前台順序請到「頁面設定」調整。'), records(ctx, D, f)];
  if (tab === 'featured') body = featured(ctx);
  if (tab === 'cats') body = h('div', { class: 'form' }, categoryManager(ctx, D, fieldOf(E.fields, sec.cats)));
  if (tab === 'show') body = h('div', { class: 'form' }, sectionManager(ctx, sec.featured ? ['selected', 'credits'] : [sec.section]), h('a', { class: 'btn', href: ctx.hash('layout') }, '調整所有欄目的順序'));
  return h('div', null, h('h2', null, sec.label, h('small', { class: 'h-count' }, `${n} ${(REC[sec.list]?.unit || '筆')}`)), tabs.length > 1 && h('div', { class: 'tabs', role: 'tablist' }, tabs.map(([k, l]) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(k === tab), 'data-k': 'tab' + k, onclick: () => ctx.setTab(k) }, l))), body);
}
// 設定檔裡沒有定義、但檔案裡存在的資料：列出來並保證原樣保留
function unknown(E, sec) {
  if (sections(E).at(-1).id !== sec.id && !(E.coll.name !== 'faculty' && sections(E)[0].id === sec.id)) return null;
  const known = new Set(E.fields.map((f) => f.name)), keys = Object.keys(E.data).filter((k) => !known.has(k));
  return keys.length ? note('這筆資料另外有目前表單沒有的欄位（' + keys.join('、') + '），存檔時會原樣保留。') : null;
}
export const sections = (E) => sectionsOf(E.coll, E.file);

function featured(ctx) {
  const E = ctx.entry, f = fieldOf(E.fields, 'works'), l = (E.data.works || []).filter((w) => w.featured).sort((a, b) => (a.featured_order ?? 99) - (b.featured_order ?? 99));
  const move = (a, b) => E.edit(() => { l.splice(b, 0, l.splice(a, 1)[0]); l.forEach((w, i) => { w.featured_order = i + 1; }); });
  if (!l.length) return note('還沒有代表作品。到「作品清單」按作品旁的星號，就會出現在這裡。');
  return h('div', null, note('這裡的順序就是前台「代表作品」的順序，不影響作品清單。取消代表作只會拿掉標記，作品和海報都會保留。'), h('ul', { class: 'covers' }, l.map((w, i) => {
    const c = coverValue(w.image), k = 'fw' + idOf(w), handle = h('span', { class: 'handle', title: '拖曳排序' }, icon('drag'));
    const el = h('li', { class: w.hidden ? 'off' : '' }, frame(c?.src, c, 0.75, 150, 'free'), h('strong', null, fullTitle('works', w)), w.hidden && h('span', { class: 'badge' }, '已隱藏，前台不顯示'),
      h('div', { class: 'row wrap' }, handle, iconBtn('up', '往前移', () => move(i, i - 1), { disabled: !i, k: k + 'u' }), iconBtn('down', '往後移', () => move(i, i + 1), { disabled: i === l.length - 1, k: k + 'd' }), iconBtn('star', '取消代表作品', () => E.set(w, 'featured', false, true), { class: 'starred' })),
      h('div', { class: 'row wrap' }, btn(c ? '編輯／換海報' : '加入海報', () => ctx.openItem(E.data, f, w), { k }), c && btn('調整構圖', () => editCover(w.image, (v) => E.set(w, 'image', v, true)))));
    sortable(el, handle, i, 'feat', move);
    return el;
  })));
}

// ── 發布 ──
export async function publishFlow(app, E) {
  const bad = E.problems(), block = bad.filter((p) => p.block);
  if (block.length) {
    app.ctx.showErrors = true; app.render();
    const list = (l) => h('ul', { class: 'names' }, l.map((p) => h('li', null, h('button', { type: 'button', class: 'btn link', onclick: (e) => { e.target.closest('.overlay').remove(); app.jump(p); } }, `${strip(p.label)}：${p.msg}`))));
    return void dialog({ title: '有欄位需要修正', body: [h('p', null, '點選可以跳到該欄位：'), list(block)], buttons: [{ label: '返回編輯', value: 1, kind: 'gold' }] });
  }
  const ch = E.isNew ? [{ label: '新增', text: `建立新的${E.coll.label_singular || E.coll.label}` }] : E.changes();
  if (!ch.length) return toast('沒有需要發布的變更');
  if (E.isNew && gh.files().has(E.targetPath())) return void dialog({ title: '已經有同一屆的課程表', body: `「${E.data.year}」已經存在，請改用其他入學年度，或直接編輯原本那一份。`, buttons: [{ label: '知道了', value: 1, kind: 'gold' }] });
  const ok = await dialog({ title: '發布到正式網站？', body: [h('p', null, '發布後會直接更新正式網站，約 1～2 分鐘生效。'), h('ul', { class: 'names' }, ch.map((c) => h('li', { class: c.warn ? 'warn-text' : '' }, `${c.label}：${c.text}`))), bad.length > 0 && note(`另有 ${bad.length} 個舊資料的欄位不完整（${bad.slice(0, 3).map((b) => strip(b.label)).join('、')}${bad.length > 3 ? '…' : ''}），這次不受影響，可以之後再補。`)], buttons: [{ label: '繼續編輯', value: false }, { label: '發布', value: true, kind: 'gold', k: 'do-publish' }] });
  if (ok) await doPublish(app, E);
}
async function doPublish(app, E) {
  try {
    const r = await E.publish((s) => app.setStep(s));
    if (!r) return;
    if (!r.sha) return toast('內容和線上版相同，沒有需要發布的變更');
    toast('已發布，網站更新中'); app.watchDeploy(r.sha);
    if (r.wasNew) app.created(E); else app.render();
  } catch (e) { if (e.kind === 'conflict') await resolveConflict(app, E); else app.fail(e, () => doPublish(app, E)); }
}
const brief = (v) => { if (v === undefined || v === '') return '（空白）'; if (Array.isArray(v)) return `${v.length} 筆：` + v.slice(0, 6).map((x) => (x && typeof x === 'object' ? x.title || x.name || x.text || x.org || x.citation || x.id : x)).join('、') + (v.length > 6 ? '…' : ''); if (typeof v === 'object') return JSON.stringify(v).slice(0, 200); return typeof v === 'boolean' ? (v ? '是' : '否') : String(v).slice(0, 300); };
async function resolveConflict(app, E) {
  let m;
  try { m = await E.prepareMerge(); } catch (e) { return app.fail(e, () => resolveConflict(app, E)); }
  if (m.gone) return void dialog({ title: '這筆資料已被刪除', body: '其他人在你編輯期間刪除了這筆資料（或同名檔案已存在）。你的內容仍保留在畫面上，可以先複製出來，或到歷史版本確認。', buttons: [{ label: '知道了', value: 1, kind: 'gold' }] });
  const picks = m.conflicts.map(() => 'mine');
  const name = (p) => p.map((k) => strip(E.fields.find((f) => f.name === k)?.label || k)).join(' › ');
  const ok = await dialog({ title: '其他人剛更新過這筆資料', wide: true, body: [h('p', null, m.conflicts.length ? `兩邊改到不同欄位的內容會自動合併。以下 ${m.conflicts.length} 個欄位兩邊都改過，請選擇要保留哪一邊：` : '你們改的是不同欄位，可以自動合併，雙方的修改都會保留。'),
    m.conflicts.map((c, i) => h('fieldset', { class: 'conflict' }, h('legend', null, name(c.path)), [['mine', '我的版本', c.mine], ['theirs', '線上最新版本', c.theirs]].map(([k, l, v]) => h('label', { class: 'check top' }, h('input', { type: 'radio', name: 'c' + i, value: k, checked: k === 'mine', onchange: () => { picks[i] = k; } }), h('span', null, h('strong', null, l), h('span', { class: 'brief' }, brief(v)))))))], buttons: [{ label: '先不要發布', value: false }, { label: '合併到編輯畫面', value: true, kind: 'gold' }] });
  if (!ok) return;
  E.applyMerge(m, picks); app.render(); toast('已合併，請確認內容後再按一次「發布」');
}

// ── 歷史版本 ──
export async function historyFlow(app, E) {
  let l;
  try { l = await gh.history(E.path); } catch (e) { return app.fail(e); }
  const v = await dialog({ title: '歷史版本', wide: true, body: [note('選一個版本載入到編輯畫面。載入後還不會更新網站，確認後再按「發布」。'), h('ul', { class: 'plain' }, l.map((c, i) => h('li', { class: 'line' }, h('span', { class: 'grow' }, h('strong', null, new Date(c.commit.committer.date).toLocaleString('zh-TW')), h('small', { class: 'block' }, `${c.author?.login || c.commit.author.name}：${c.commit.message.split('\n')[0]}`)), i ? btn('載入', (e) => { e.target.closest('.overlay').querySelector('.dialog').dispatchEvent(new CustomEvent('pick', { detail: c.sha })); }) : h('span', { class: 'badge' }, '目前版本'))))], buttons: [{ label: '關閉', value: null }], setup: (box, close) => box.addEventListener('pick', (e) => close(e.detail)) });
  if (!v) return;
  try { const d = clone(parse(E.path, await gh.readAt(E.path, v))); const b = getBody(d); E.edit(() => { E.data = adopt(d, E.data); setBody(E.data, b); }); app.render(); toast('已載入舊版本，尚未發布', '', { label: '復原', run: () => E.undo() }); } catch (e) { app.fail(e); }
}
export async function deleteFlow(app, E) {
  const t = E.data[E.coll.identifier_field || 'title'] || E.data.title; let typed = '';
  const has = E.coll.name === 'faculty';
  const ok = await dialog({ title: `刪除「${t}」整筆資料？`, body: [h('p', { class: 'warn-text' }, '會直接從正式網站移除，包含所有欄目。' + (has ? '只是暫時不顯示的話，請改用「基本資料」裡的「在前台隱藏這位老師」。' : '')), h('label', { class: 'field' }, `請輸入「${t}」確認`, h('input', { type: 'text', autofocus: true, oninput: (e) => { typed = e.target.value; } })), note('圖片檔會保留在媒體庫。')], buttons: [{ label: '取消', value: false }, { label: '永久刪除', value: true, kind: 'danger', guard: () => typed.trim() === String(t).trim() || (toast('輸入的名稱不一致', 'bad'), false) }] });
  if (!ok) return;
  try { const sha = await gh.commit(`Delete ${E.coll.label_singular || E.coll.label} “${t}”`, [{ path: E.path, remove: true }], { [E.path]: E.sha }); await E.dropDraft(); app.gone(E); toast('已刪除，網站更新中'); app.watchDeploy(sha); } catch (e) { app.fail(e); }
}
export { same, menu, fieldView, sectionRows, when, MEDIA_DIR, collection };
