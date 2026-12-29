// 進入點：登入、路由、外框（側欄、頂列、右側編輯面板）、狀態列
import './style.css';
import { h, btn, iconBtn, icon, note, dialog, toast, menu, trap } from './ui.js';
import * as gh from './gh.js';
import { loadConfig, getConfig, collection, sitePages, itemOf, itemName, ext, fieldOf, wname } from './schema.js';
import { Entry, idOf, media, defaults, clone } from './entry.js';
import { same } from './doc.js';
import { fieldGroup } from './fields.js';
import { fullTitle } from './records.js';
import { homeView, pageView, collectionView, mediaView, sectionView, sections, publishFlow, historyFlow, deleteFlow, entryHash, when } from './views.js';
import { openPreview, pagesFor } from './preview.js';

const root = document.getElementById('app');
const prefKey = () => 'studio-prefs:' + (gh.currentUser()?.login || '');
let prefs = { theme: 'system', mode: 'simple' };
const savePrefs = () => { try { localStorage.setItem(prefKey(), JSON.stringify(prefs)); } catch { /* 無痕模式存不了偏好 */ } };
function applyTheme() { const dark = prefs.theme === 'dark' || (prefs.theme === 'system' && matchMedia('(prefers-color-scheme:dark)').matches); document.documentElement.dataset.theme = dark ? 'dark' : 'light'; }
matchMedia('(prefers-color-scheme:dark)').addEventListener('change', applyTheme);
applyTheme();

const states = new Map(), scrolls = new Map(), entries = new Map();
const app = {
  canWrite: false, entry: null, ctx: null, drawers: [], deploy: null,
  listState(k) { if (!states.has(k)) states.set(k, { q: '', cat: '', year: '', show: '', sort: '', page: 0, sel: new Set() }); return states.get(k); },
  render, setStep(s) { this.step = s; paintStatus(); },
  fail(e, retry) {
    console.error(e); paintStatus();
    if (e.kind === 'auth') return void dialog({ title: '需要重新登入', body: '登入已過期。你的編輯內容仍保留，重新登入後可以繼續。', buttons: [{ label: '稍後', value: false }, { label: '重新登入', value: true, kind: 'gold' }] }).then(async (y) => { if (y) try { await gh.login(); toast('已重新登入'); retry?.(); } catch (x) { toast(x.message, 'bad'); } });
    toast((e.message || '發生錯誤') + (retry ? '　內容沒有遺失。' : ''), 'bad', retry && { label: '重試', run: retry });
  },
  watchDeploy(sha) {
    if (!sha) return;
    const d = (this.deploy = { sha, state: 'pending', t: Date.now() }); paintStatus();
    const tick = async () => {
      if (this.deploy !== d) return;
      try { d.state = await gh.deployState(sha); } catch { /* 查不到狀態時下次再試 */ }
      if (d.state === 'pending' && Date.now() - d.t > 600000) d.state = 'unknown';
      paintStatus();
      if (d.state === 'pending') setTimeout(tick, 10000); else if (d.state === 'success') toast('網站已更新完成'); else if (d.state === 'failure') toast('內容已存檔，但網站更新失敗，前台仍是舊版。請通知網站管理者檢查 Cloudflare 建置紀錄。', 'bad');
    };
    setTimeout(tick, 15000);
  },
  created(E) { entries.delete('new:' + E.coll.name); entries.set(E.path, E); bypass = true; location.replace(entryHash(E.coll.name, E.path.split('/').pop().replace(/\.[^.]+$/, '')) + (route().sec ? '?s=' + route().sec : '')); },
  gone(E) { entries.delete(E.path); this.entry = null; location.hash = '#/collections/' + E.coll.name; },
  jump(p) { // 跳到有問題的欄位（必要時開啟清單項目的編輯面板）
    const top = p.at[0], sec = sections(this.entry).find((s) => s.list === top.field || s.fields?.includes(top.field));
    closeAll(); go({ sec: sec?.id, tab: 'list' });
    setTimeout(() => { let parent = this.entry.data; for (let i = 1; i < p.at.length; i++) { const f = i === 1 ? fieldOf(this.entry.fields, p.at[0].field) : null, item = this.entry.find(p.at[i].obj); if (f && item) openItem(parent, f, item); parent = item; } const l = p.at.at(-1); const el = document.getElementById(`f${l.obj}-${l.field}`); el?.closest('details')?.setAttribute('open', ''); el?.scrollIntoView({ block: 'center' }); (el?.matches('input,textarea,select') ? el : el?.querySelector('input,textarea,select,button'))?.focus(); }, 60);
  },
};
window.__studio = { app, gh }; // 測試與除錯用

// ── 路由：與舊版後台相同的網址格式（#/collections/faculty/entries/吳禹），另加 ?s=分區&t=分頁 ──
function route() {
  const [p, q] = location.hash.replace(/^#\/?/, '').split('?'), a = p.split('/').filter(Boolean).map((x) => { try { return decodeURIComponent(x); } catch { return x; } }), s = new URLSearchParams(q || '');
  const r = { path: p, sec: s.get('s') || '', tab: s.get('t') || '' };
  if (a[0] === 'media') return { ...r, view: 'media' };
  if (a[0] === 'page' && sitePages().some((x) => x.id === a[1])) return { ...r, view: 'page', page: a[1] };
  if (a[0] === 'collections' && collection(a[1])) { if (a[2] === 'new') return { ...r, view: 'new', coll: a[1], from: s.get('from') }; if (a[2] === 'entries' && a[3]) return { ...r, view: 'entry', coll: a[1], slug: a.slice(3).join('/') }; return { ...r, view: 'coll', coll: a[1] }; }
  return { ...r, view: 'home' };
}
const hashFor = (sec, tab) => { const r = route(), s = new URLSearchParams(); if (r.from) s.set('from', r.from); if (sec) s.set('s', sec); if (tab && tab !== 'list') s.set('t', tab); return '#/' + r.path.split('/').filter(Boolean).join('/') + (String(s) ? '?' + s : ''); };
const go = ({ sec, tab }) => { const x = hashFor(sec, tab); if (x !== location.hash) location.hash = x; else render(); };

let bypass = false, last = '', lastKey = '';
const keyOf = (r) => [r.view, r.coll || r.page, r.slug].join('|');
async function onHash() {
  const r = route(), k = keyOf(r), E = app.entry;
  if (!bypass && E?.dirty && k !== lastKey) { // 離開有修改的資料
    const want = location.hash; history.replaceState(null, '', last);
    const a = await leaveDialog(E);
    if (!a) return;
    if (a === 'drop') { await E.dropDraft(); entries.delete(E.draftPath || E.path); } else await E.writeDraft();
    bypass = true; history.pushState(null, '', want); return onHash();
  }
  bypass = false;
  if (lastKey) scrolls.set(last.split('?')[0] + (k === lastKey ? '' : ''), scrollY);
  const same = k === lastKey; last = location.hash; lastKey = k;
  closeAll(true); nav.close?.();
  if (!same) { app.entry = null; await open(r); if (keyOf(route()) !== k) return; }
  render();
  if (!same) { const y = scrolls.get(last.split('?')[0]) || 0; const v = main.firstElementChild; await v?.ready; scrollTo(0, r.view === 'coll' || r.view === 'media' ? y : 0); } else scrollTo(0, 0);
  main.querySelector('h1,h2')?.setAttribute('tabindex', '-1');
}
const leaveDialog = (E) => dialog({ title: '有尚未發布的修改', body: '要怎麼處理這筆資料的修改？\n「保留」會暫存在這台電腦，下次打開可以繼續。', buttons: [{ label: '取消', value: null }, { label: '放棄修改', value: 'drop', kind: 'danger-line' }, { label: '保留並離開', value: 'keep', kind: 'gold' }] });
addEventListener('hashchange', onHash);
addEventListener('beforeunload', (e) => { if ([...entries.values()].some((x) => x.saving) || app.entry?.dirty) { app.entry?.writeDraft(); e.preventDefault(); e.returnValue = ''; } });

async function open(r) {
  paintTop(r, null); paintStatus();
  main.replaceChildren(h('div', { class: 'page' }, note('載入中…')));
  try {
    await gh.sync();
    if (r.view === 'new') {
      const c = collection(r.coll), path = 'new:' + c.name; let data = defaults(c.fields);
      if (r.from) { const p = `${c.folder}/${r.from}.${ext(c)}`, t = await gh.read(p); if (t) { const src = new Entry({ coll: c, path: p, sha: t.sha, text: t.text }); data = JSON.parse(JSON.stringify(src.data)); const k = c.identifier_field || 'title'; data[k] = c.name === 'curriculum_map' ? '' : data[k] + '（複製）'; if ('published' in data) data.published = false; } }
      const E = new Entry({ coll: c, path: '', data });
      if (r.from) E.first = {};
      await attach(E, path);
    } else if (r.view === 'entry') {
      const c = collection(r.coll), f = c.files?.find((x) => x.name === r.slug), path = f ? f.file : `${c.folder}/${r.slug}.${ext(c)}`;
      const t = await gh.read(path);
      if (!t) { app.missing = '找不到這筆資料，可能已被刪除或改名。'; return; }
      app.missing = '';
      const kept = entries.get(path);
      if (kept && kept.status === 'saved' && !kept.dirty && kept.sha === t.sha) { app.entry = kept; app.ctx = makeCtx(kept); return; } // 剛發布完，沿用同一份狀態
      await attach(new Entry({ coll: c, file: f, path, sha: t.sha, text: t.text }), path);
    }
  } catch (e) { app.missing = e.message; if (e.kind === 'auth') app.fail(e, () => onHash()); }
}
async function attach(E, key) {
  if (E.isNew) E.draftPath = key; // 新增中的內容用固定代號存暫存
  const d = await Entry.loadDraft(key);
  if (d) {
    const diff = d.sha !== E.sha && d.text != null;
    const a = await dialog({ title: '有上次未發布的內容', body: `這台電腦在 ${when(d.at)} 暫存了尚未發布的修改。${diff ? '\n之後線上版有更新過；恢復後發布時，會先請你確認差異。' : ''}`, buttons: [{ label: '不要，用線上版', value: 'drop' }, { label: '恢復上次內容', value: 'use', kind: 'gold' }] });
    if (a === 'use') E.applyDraft(d); else if (a === 'drop') await E.dropDraft();
  }
  entries.set(key, E); app.entry = E; app.missing = '';
  E.on((k) => { if (k === 'all') render(); else paintStatus(); });
  app.ctx = makeCtx(E);
}

// ── 編輯情境 ──
const openSet = new Set();
function makeCtx(E) {
  return {
    get entry() { return E; }, get prefs() { return prefs; }, get readOnly() { return !app.canWrite; }, open: openSet, showErrors: false,
    get tab() { return route().tab || 'list'; }, setTab: (t) => { history.replaceState(null, '', hashFor(route().sec, t)); last = location.hash; render(); focusKey('tab' + t); }, hash: (s) => hashFor(s),
    refresh: render, listState: (k) => app.listState(E.path + '|' + k), openItem,
    focus: (k) => focusKey(k), focusItem: (id) => { const el = document.querySelector(`[id^="f${id}-"]`); el?.focus(); el?.scrollIntoView({ block: 'center' }); },
    scopeOf(obj) { const id = idOf(obj); return (E.data.custom_sections || []).find((s) => (s.entries || []).some((x) => idOf(x) === id)); },
  };
}
const focusKey = (k) => requestAnimationFrame(() => document.querySelector(`[data-k="${CSS.escape(k)}"]`)?.focus());

// ── 右側編輯面板（可多層：領域 › 課程、欄目 › 項目）──
function openItem(parent, f, item, fresh, plain) {
  const E = app.entry; idOf(item);
  const d = { parent: idOf(parent), f, item: idOf(item), snap: clone(item), fresh, plain, from: document.activeElement?.dataset?.k };
  d.el = h('aside', { class: 'drawer', role: 'dialog', 'aria-modal': 'true', 'aria-label': '編輯' + (f.label_singular || '項目'), tabindex: '-1' });
  d.wrap = h('div', { class: 'overlay over-side', onmousedown: (e) => { if (e.target === d.wrap) askClose(d); } }, d.el);
  trap(d.el, () => askClose(d));
  app.drawers.push(d); document.body.append(d.wrap); document.body.classList.add('locked'); paintDrawer(d);
  (d.el.querySelector('.drawer-body input:not([type=checkbox]),.drawer-body textarea,.drawer-body select') || d.el).focus({ preventScroll: true });
  void E;
}
function paintDrawer(d) {
  const E = app.entry, item = E.find(d.item), parent = E.find(d.parent);
  if (!item || !parent) { drop(d); return; }
  const list = parent[d.f.name] || [], i = list.indexOf(item), step = (n) => { const stack = d; restorePlain(d); let to = list[n]; if (to) { const plain = typeof to === 'string'; if (plain) to = list[n] = { text: to }; stack.item = idOf(to); stack.snap = clone(to); stack.fresh = false; stack.plain = plain; paintDrawer(stack); stack.el.querySelector('.drawer-body').scrollTop = 0; } };
  keep(d.el, () => {
    d.el.replaceChildren(h('header', { class: 'drawer-head' }, h('div', { class: 'grow' }, h('small', null, `${d.f.label_singular || '項目'}　第 ${i + 1}／${list.length} 筆`), h('h2', null, fullTitle(d.f.name, item))), iconBtn('up', '上一筆', () => step(i - 1), { disabled: i <= 0, k: 'dprev' }), iconBtn('down', '下一筆', () => step(i + 1), { disabled: i >= list.length - 1, k: 'dnext' }), iconBtn('close', '關閉', () => askClose(d))),
      h('div', { class: 'drawer-body form' }, fieldGroup(app.ctx, item, d.f.fields, { id: d.f.name })),
      h('footer', { class: 'drawer-foot' }, note('完成後記得按上方「發布」，才會更新網站。'), h('span', { class: 'grow' }), app.canWrite && btn('放棄這次修改', () => revert(d), { kind: 'quiet', k: 'drev' }), btn('完成', () => drop(d), { kind: 'gold', k: 'dok' })));
  });
}
const touched = (d) => { const x = app.entry?.find(d.item); return x && (d.fresh || !same(x, d.snap)); };
function revert(d) {
  const E = app.entry, x = E.find(d.item), p = E.find(d.parent);
  if (touched(d)) E.edit(() => { const l = p[d.f.name], i = l.indexOf(x); if (d.fresh) { l.splice(i, 1); if (!l.length) E.put(p, d.f.name, l); } else l[i] = clone(d.snap); });
  drop(d);
}
async function askClose(d) {
  if (!touched(d)) return drop(d);
  const a = await dialog({ title: '保留這一筆的修改？', body: '保留的內容會留在編輯畫面，按「發布」才會更新網站。', buttons: [{ label: '繼續編輯', value: null }, { label: '放棄修改', value: 'drop', kind: 'danger-line' }, { label: '保留修改', value: 'keep', kind: 'gold' }] });
  if (a === 'drop') revert(d); else if (a === 'keep') drop(d);
}
function restorePlain(d) { if (!d.plain) return; const x = app.entry?.find(d.item), l = app.entry?.find(d.parent)?.[d.f.name]; if (x && l && same(x, d.snap)) l[l.indexOf(x)] = x.text; }
function drop(d) { const i = app.drawers.indexOf(d); if (i < 0) return; restorePlain(d); app.drawers.splice(i).forEach((x) => x.wrap.remove()); if (!app.drawers.length) document.body.classList.remove('locked'); render(); if (d.from) focusKey(d.from); }
function closeAll() { app.drawers.splice(0).forEach((x) => x.wrap.remove()); document.body.classList.remove('locked'); }

// ── 重畫時保留焦點、游標與捲動位置 ──
function keep(el, paint) {
  const a = document.activeElement, k = el.contains(a) ? a.dataset?.k : null, s = k && 'selectionStart' in a ? (() => { try { return [a.selectionStart, a.selectionEnd]; } catch { return null; } })() : null;
  const b = el.querySelector('.drawer-body'), top = b?.scrollTop, y = scrollY;
  paint();
  const nb = el.querySelector('.drawer-body'); if (nb && top) nb.scrollTop = top; if (scrollY !== y) scrollTo(0, y);
  if (k) { const n = el.querySelector(`[data-k="${CSS.escape(k)}"]`); if (n && !n.disabled) { n.focus({ preventScroll: true }); if (s && s[0] !== null) try { n.setSelectionRange(...s); } catch { /* 數字欄位沒有游標位置 */ } } else (el.querySelector('.drawer-foot .gold') || el).focus?.({ preventScroll: true }); }
}

// ── 外框 ──
const side = h('nav', { class: 'side', 'aria-label': '後台導覽' }), top = h('header', { class: 'top' }), main = h('main', { class: 'main', id: 'main' }), nav = {};
const status = h('span', { class: 'status', role: 'status', 'aria-live': 'polite' });
const pubBtn = btn('發布', () => app.entry && publishFlow(app, app.entry), { kind: 'gold', k: 'publish' });
const undoBtn = iconBtn('undo', '復原', () => app.entry?.undo(), { k: 'undo' }), redoBtn = iconBtn('redo', '重做', () => app.entry?.redo(), { k: 'redo' });
function titleOfEntry(E) { const d = E.data; return E.file ? itemOf(E.coll.name, E.file.name).label : E.coll.name === 'curriculum_map' ? (d.year ? d.year + ' 學年度入學' : '新的屆別') : d[E.coll.identifier_field || 'title'] || d.title || '（尚未命名）'; }

function paintStatus() {
  const E = app.entry, D = app.deploy;
  let t = '', c = '';
  if (E) {
    if (E.saving) [t, c] = [app.step || '發布中…', 'busy']; else if (E.status === 'failed') [t, c] = ['發布失敗，內容已保留', 'bad']; else if (E.status === 'conflict') [t, c] = ['版本衝突，尚未發布', 'bad'];
    else if (E.dirty) [t, c] = [E.isNew ? '新增中，尚未發布' : '有未發布的修改', 'edit']; else if (E.isNew) [t, c] = ['新增中，尚未發布', 'edit']; else if (D && E.status === 'saved') [t, c] = { pending: ['已存檔，網站更新中', 'busy'], success: ['已發布', 'ok'], failure: ['已存檔，網站更新失敗', 'bad'], unknown: ['已存檔，網站狀態未知', 'edit'] }[D.state]; else [t, c] = ['已發布', 'ok'];
  }
  if (status.dataset.t !== t) { status.dataset.t = t; status.className = 'status ' + c; status.replaceChildren(h('i'), t); }
  status.hidden = !E;
  pubBtn.disabled = !E || E.saving || !app.canWrite || (!E.dirty && !E.isNew); pubBtn.hidden = !E;
  undoBtn.disabled = !E?.undoStack.length || E.saving; redoBtn.disabled = !E?.redoStack.length || E.saving; undoBtn.hidden = redoBtn.hidden = !E;
}
function render() {
  const r = route(), E = app.entry;
  keep(document.body, () => { paintSide(r, E); paintTop(r, E); paintMain(r, E); });
  [...app.drawers].forEach(paintDrawer); paintStatus();
  document.title = (E ? titleOfEntry(E) + '｜' : '') + '影傳系網站後台';
}
function paintSide(r, E) {
  const link = (href, ic, label, on, extra) => h('a', { href, class: on ? 'on' : '', 'aria-current': on ? 'page' : undefined, 'data-k': 'n' + href }, ic && icon(ic, 20), h('span', { class: 'grow' }, label), extra);
  let body;
  if (E) {
    const secs = sections(E), cur = secs.find((s) => s.id === r.sec) || secs[0], bad = app.ctx.showErrors ? E.problems().filter((p) => p.block) : []; let group = '';
    const up = E.file && itemOf(E.coll.name, E.file.name).page;
    body = [up ? (up.single ? link('#/', 'back', '返回後台首頁', false) : link(up.href, 'back', '返回' + up.label, false)) : link('#/collections/' + E.coll.name, 'back', '返回' + E.coll.label + '列表', false), h('p', { class: 'side-title' }, titleOfEntry(E)),
      secs.map((s) => { const n = s.kind === 'records' ? (E.data[s.list] || []).length : null, err = bad.some((p) => s.list === p.at[0].field || s.fields?.includes(p.at[0].field)); const g = (s.group || '') !== group ? ((group = s.group || ''), h('p', { class: 'side-group' }, group)) : null; return [g, link(hashFor(s.id), null, s.label, s.id === cur.id, err ? h('span', { class: 'badge red' }, '需修正') : n !== null && h('small', null, n || '—'))]; })];
  } else {
    const on = (i) => r.coll === i.coll.name && !i.file, sub = (i) => { const a = link(i.href, null, i.label, on(i)); a.classList.add('sub'); return a; };
    body = [link('#/', 'menu', '後台首頁', r.view === 'home'), h('p', { class: 'side-group' }, '網站頁面'),
      sitePages().filter((p) => !p.shared).map((p) => [link(p.href, p.icon, p.label, r.page === p.id || (p.single && on(p.items[0]))), !p.single && p.items.map(sub)]),
      h('p', { class: 'side-group' }, '全站共用'), sitePages().filter((p) => p.shared).flatMap((p) => p.items).map((i) => link(i.href, 'page', i.label, on(i))), link('#/media', 'image', '媒體庫', r.view === 'media')];
  }
  const u = gh.currentUser();
  side.replaceChildren(h('a', { class: 'brand', href: '#/' }, h('strong', null, '影視傳播系'), h('small', null, '網站後台')), h('div', { class: 'side-body' + (E ? '' : ' site') }, body),
    h('div', { class: 'side-foot' }, E && h('label', { class: 'pref' }, '切換頁面', h('select', { 'aria-label': '切換頁面', value: '', onchange: (e) => { if (e.target.value) location.hash = e.target.value; e.target.value = ''; } }, h('option', { value: '' }, '選擇…'), h('option', { value: '#/' }, '後台首頁'), sitePages().flatMap((p) => p.items).map((i) => h('option', { value: i.href }, itemName(i))), h('option', { value: '#/media' }, '媒體庫'))),
      h('label', { class: 'pref' }, '檢視', h('select', { 'data-k': 'pmode', value: prefs.mode, onchange: (e) => { prefs.mode = e.target.value; savePrefs(); render(); } }, h('option', { value: 'simple' }, '簡易'), h('option', { value: 'advanced' }, '進階（展開全部）'))),
      h('label', { class: 'pref' }, '外觀', h('select', { 'data-k': 'ptheme', value: prefs.theme, onchange: (e) => { prefs.theme = e.target.value; savePrefs(); applyTheme(); } }, h('option', { value: 'system' }, '跟隨系統'), h('option', { value: 'light' }, '淺色'), h('option', { value: 'dark' }, '深色'))),
      h('div', { class: 'row user' }, u?.avatar_url && h('img', { src: u.avatar_url, alt: '', width: 28, height: 28 }), h('span', { class: 'grow' }, u?.login), h('a', { href: '/', target: '_blank', rel: 'noopener', title: '開啟網站', 'aria-label': '開啟網站' }, icon('eye', 18)), iconBtn('out', '登出', logout))));
}
async function logout() { const E = app.entry; if (E?.dirty) { const a = await leaveDialog(E); if (!a) return; if (a === 'drop') await E.dropDraft(); else await E.writeDraft(); app.entry = null; } gh.logout(); location.reload(); }
function paintTop(r, E) {
  const c = r.coll && collection(r.coll), it = c && itemOf(c.name, E ? E.file?.name : c.files && r.slug), pg = it?.page, multi = pg && !pg.single && !pg.shared, sep = () => h('span', { class: 'sep' }, '／'), secs = E && sections(E), cur = E && (secs.find((s) => s.id === r.sec) || secs[0]);
  top.replaceChildren(iconBtn('menu', '開啟選單', () => openNav(), { class: 'burger', k: 'burger' }), h('nav', { class: 'crumbs', 'aria-label': '目前位置' }, c ? [multi && [h('a', { href: pg.href }, pg.label), sep()], E?.file || !E ? h('strong', null, it?.label || c.label) : [h('a', { href: '#/collections/' + c.name }, c.label), sep(), h('strong', null, E.isNew ? '新增' + (c.label_singular || '') : titleOfEntry(E))], E && [sep(), h('span', null, cur.label)]] : h('strong', null, r.view === 'media' ? '媒體庫' : r.view === 'page' ? sitePages().find((p) => p.id === r.page).label : '後台首頁')), h('span', { class: 'grow' }),
    ...(E ? [status, undoBtn, redoBtn, pagesFor(E).length ? btn('預覽', () => openPreview(E), { icon: 'eye', k: 'preview', class: 'pvbtn' }) : '', pubBtn, menu([
      !E.isNew && { label: '歷史版本', icon: 'clock', run: () => historyFlow(app, E) }, !E.isNew && E.coll.create && { label: '複製成新的一筆', icon: 'copy', run: () => { location.hash = `#/collections/${E.coll.name}/new?from=${encodeURIComponent(E.path.split('/').pop().replace(/\.[^.]+$/, ''))}`; } },
      { label: '在舊版後台開啟', icon: 'out', run: () => window.open(`/admin/#/collections/${E.coll.name}/${E.isNew ? 'new' : 'entries/' + encodeURIComponent(E.file ? E.file.name : E.path.split('/').pop().replace(/\.[^.]+$/, ''))}`, '_blank') },
      !E.isNew && E.dirty && app.canWrite && { label: '放棄所有修改', icon: 'undo', run: async () => { E.edit(() => { E.data = clone(E.base); }); await E.dropDraft(); toast('已回到線上版內容', '', { label: '復原', run: () => E.undo() }); } },
      !E.isNew && !E.file && E.coll.delete !== false && app.canWrite && { label: '刪除整筆資料…', icon: 'trash', kind: 'danger', run: () => deleteFlow(app, E) }])] : []));
}
function openNav() { document.body.classList.add('nav-open'); const from = document.activeElement, out = (e) => { if (!side.contains(e.target)) nav.close(); }, esc = (e) => { if (e.key === 'Escape') nav.close(); }; nav.close = () => { document.body.classList.remove('nav-open'); document.removeEventListener('pointerdown', out, true); document.removeEventListener('keydown', esc); nav.close = null; from?.isConnected && from.focus(); }; document.addEventListener('pointerdown', out, true); document.addEventListener('keydown', esc); side.querySelector('a.on,a')?.focus(); }
let mainKey = '';
function paintMain(r, E) {
  let v;
  if (app.missing && (r.view === 'entry' || r.view === 'new') && !E) v = h('div', { class: 'page' }, h('h1', null, '無法開啟'), note(app.missing), h('a', { class: 'btn', href: '#/collections/' + r.coll }, '返回列表'));
  else if (E) { const secs = sections(E), sec = secs.find((s) => s.id === r.sec) || secs[0]; v = h('div', { class: 'page' + (sec.kind === 'records' ? ' wide' : '') }, !app.canWrite && h('p', { class: 'banner' }, '這個帳號只有檢視權限，無法修改。'), sectionView(app.ctx, sec)); } else if (r.view === 'page') v = pageView(sitePages().find((p) => p.id === r.page)); else if (r.view === 'coll') v = collectionView(app, collection(r.coll)); else if (r.view === 'media') v = mediaView(app); else v = homeView(app);
  mainKey = keyOf(r); main.replaceChildren(v); void mainKey;
}

// ── 啟動 ──
function loginView(msg) {
  root.replaceChildren(h('div', { class: 'login' }, h('div', { class: 'panel' }, h('h1', null, '影視傳播系　網站後台'), h('p', null, '請用有權限的 GitHub 帳號登入。'), msg && h('p', { class: 'error' }, msg), btn('用 GitHub 登入', async (e) => { const b = e.currentTarget; b.disabled = true; try { await gh.login(); start(); } catch (x) { loginView(x.message); } }, { kind: 'gold' }), h('p', null, h('a', { href: '/admin/' }, '改用舊版後台')))));
}
async function start() {
  try { prefs = { ...prefs, ...JSON.parse(localStorage.getItem(prefKey()) || '{}') }; } catch { /* 偏好格式不符就用預設 */ }
  applyTheme(); app.canWrite = gh.currentUser().canWrite;
  root.replaceChildren(h('a', { class: 'skip', href: '#main', onclick: (e) => { e.preventDefault(); main.tabIndex = -1; main.focus(); } }, '跳到主要內容'), side, h('div', { class: 'body' }, top, main));
  lastKey = ''; await onHash();
}
addEventListener('keydown', (e) => {
  if (!(e.ctrlKey || e.metaKey) || !app.entry || document.querySelector('.overlay:not(.over-side),.pv')) return;
  const k = e.key.toLowerCase();
  if (k === 's') { e.preventDefault(); if (!pubBtn.disabled) publishFlow(app, app.entry); } else if (k === 'z' && !e.target.matches?.('input,textarea')) { e.preventDefault(); e.shiftKey ? app.entry.redo() : app.entry.undo(); }
});
(async () => {
  root.replaceChildren(h('p', { class: 'boot' }, '載入中…'));
  try { await loadConfig(); gh.setRepo(getConfig().backend); const u = await gh.restore(); u ? await start() : loginView(); } catch (e) { if (e.kind === 'auth') { loginView('登入已過期，請重新登入。'); } else loginView(e.message); }
})();
export { wname, media };
