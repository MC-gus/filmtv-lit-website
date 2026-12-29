// 一筆資料的編輯狀態（整筆共用一份）：修改、復原／重做、草稿保險、驗證、發布
import { parse, serialize, same, merge, BODY } from './doc.js';
import * as gh from './gh.js';
import { requiredField, wname, ext } from './schema.js';

// 清單項目沒有固定識別碼的（例如作品），以載入時配發的臨時編號辨識；同名、同年也不會認錯
const ids = new WeakMap();
let seq = 0;
export const idOf = (o) => { if (!ids.has(o)) ids.set(o, ++seq); return ids.get(o); };
export function clone(v) {
  if (Array.isArray(v)) return v.map(clone);
  if (v && typeof v === 'object') {
    const o = {};
    for (const k of Object.keys(v)) o[k] = clone(v[k]);
    if (v[BODY] !== undefined) setBody(o, v[BODY]);
    ids.set(o, idOf(v));
    return o;
  }
  return v;
}
export const getBody = (d) => d[BODY] ?? '';
export function setBody(d, t) { Object.defineProperty(d, BODY, { value: t, writable: true, enumerable: false, configurable: true }); }
const equal = (a, b) => same(a, b) && getBody(a) === getBody(b);

// ── 草稿保險（IndexedDB，只存在這台電腦，用來救回未儲存內容；正式資料仍以 GitHub 為準）──
const idb = () => new Promise((ok, no) => { const r = indexedDB.open('studio-drafts', 1); r.onupgradeneeded = () => r.result.createObjectStore('d'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
async function db(mode, fn) { try { const d = await idb(); return await new Promise((ok, no) => { const t = d.transaction('d', mode), q = fn(t.objectStore('d')); t.oncomplete = () => { d.close(); ok(q?.result); }; t.onerror = () => { d.close(); no(t.error); }; }); } catch { return undefined; } }
const draftKey = (p) => `${gh.currentUser()?.login}:${p}`;

export const media = { pending: new Map(), urls: new Map(), sent: new Set() }; // 上傳檔：path → File；sent＝已寫入網站，本機仍留著供預覽
export const MEDIA_DIR = 'public/images/uploads/';
export function mediaUrl(v) {
  const src = String(v || '').split('#crop=')[0];
  if (!src.startsWith('/images/uploads/')) return src;
  const p = 'public' + src;
  if (media.pending.has(p)) { if (!media.urls.has(p)) media.urls.set(p, URL.createObjectURL(media.pending.get(p))); return media.urls.get(p); }
  return src;
}
export function thumbUrl(v) {
  const u = mediaUrl(v);
  return /^\/images\/uploads\/.+\.(jpe?g|png|webp)$/i.test(u) ? '/_img/' + encodeURIComponent(u.slice(16).replace(/\.[^.]+$/, '')) + '-480.webp' : u;
}
export function addMedia(file) {
  const dot = file.name.lastIndexOf('.');
  const base = file.name.slice(0, dot).trim().toLowerCase().replace(/[^\p{L}\p{N}_~.-]+/gu, '-').replace(/^-+|-+$/g, '') || 'image', x = file.name.slice(dot).toLowerCase();
  let name = base + x, n = 1;
  const taken = (f) => media.pending.has(MEDIA_DIR + f) || gh.files().has(MEDIA_DIR + f) || [...gh.files().keys()].some((k) => k.toLowerCase() === (MEDIA_DIR + f).toLowerCase());
  while (taken(name)) name = `${base}-${n++}${x}`;
  media.pending.set(MEDIA_DIR + name, file);
  return '/images/uploads/' + name;
}

export class Entry {
  constructor({ coll, file, path, sha, text, data }) {
    Object.assign(this, { coll, file, path, sha: sha ?? null, text: text ?? null });
    this.isNew = text == null;
    this.data = data ?? parse(path, text);
    this.base = this.isNew ? null : clone(this.data);
    this.undoStack = []; this.redoStack = [];
    this.saving = false; this.status = this.isNew ? 'new' : 'clean'; this.subs = new Set(); this.keys = new Map();
    if (!this.isNew) this.index(this.data);
    if (this.isNew) this.first = clone(this.data);
  }
  get fields() { return (this.file || this.coll).fields; }
  index(v) { // 記下每個項目原本有哪些欄位：清空「原本就沒有」的欄位時不會多寫出空值
    if (Array.isArray(v)) v.forEach((x) => this.index(x));
    else if (v && typeof v === 'object') { this.keys.set(idOf(v), new Set(Object.keys(v))); Object.values(v).forEach((x) => this.index(x)); }
  }
  get dirty() { return this.isNew ? !equal(this.data, this.first) : !equal(this.data, this.base); }
  on(f) { this.subs.add(f); return () => this.subs.delete(f); }
  emit(kind) { this.subs.forEach((f) => f(kind)); }
  // tag 相同且間隔短的連續輸入（打字、拖滑桿）合併成一步復原
  edit(fn, tag = null, structural = true) {
    const now = Date.now(), last = this.last;
    if (!(tag && last?.tag === tag && now - last.t < 1200)) { this.undoStack.push(clone(this.data)); if (this.undoStack.length > 100) this.undoStack.shift(); }
    this.last = { tag, t: now };
    this.redoStack = [];
    fn(this.data);
    this.changed(structural);
  }
  changed(structural) { this.status = 'editing'; this.keepDraft(); this.emit(structural ? 'all' : 'value'); }
  set(obj, name, v, structural = false) {
    this.edit(() => this.put(obj, name, v), idOf(obj) + ':' + name, structural);
  }
  put(obj, name, v) {
    const empty = v === '' || v === undefined || v === null || v === false || (Array.isArray(v) && !v.length);
    if (empty && !this.keys.get(idOf(obj))?.has(name)) delete obj[name];
    else obj[name] = v === undefined || v === null ? '' : v;
  }
  step(from, to) { if (!from.length) return; to.push(clone(this.data)); this.data = from.pop(); this.last = null; this.changed(true); }
  undo() { this.step(this.undoStack, this.redoStack); }
  redo() { this.step(this.redoStack, this.undoStack); }
  find(id, v = this.data) {
    if (!v || typeof v !== 'object') return null;
    if (!Array.isArray(v) && ids.get(v) === id) return v;
    for (const x of Object.values(v)) { const r = this.find(id, x); if (r) return r; }
    return null;
  }
  baseOf(id) { return this.base ? this.find(id, this.base) : null; }

  // ── 草稿 ──
  keepDraft() { clearTimeout(this.dt); this.dt = setTimeout(() => this.writeDraft(), 600); }
  async writeDraft() {
    clearTimeout(this.dt);
    if (!this.dirty) return this.dropDraft();
    const used = this.usedMedia();
    return db('readwrite', (s) => s.put({ data: clone(this.data), body: getBody(this.data), sha: this.sha, text: this.text, at: Date.now(), media: used.map((p) => [p, media.pending.get(p)]) }, draftKey(this.draftPath || this.path)));
  }
  dropDraft() { clearTimeout(this.dt); return db('readwrite', (s) => s.delete(draftKey(this.draftPath || this.path))); }
  static loadDraft(path) { return db('readonly', (s) => s.get(draftKey(path))); }
  static drafts() { return db('readonly', (s) => s.getAllKeys()).then((k) => (k || []).filter((x) => x.startsWith(gh.currentUser()?.login + ':')).map((x) => x.slice(x.indexOf(':') + 1))); }
  applyDraft(d) {
    for (const [p, f] of d.media || []) media.pending.set(p, f);
    if (d.sha !== this.sha && d.text != null) { // 草稿之後線上又有新版本：以草稿當時的版本為基準，發布時會走版本比對
      this.sha = d.sha; this.text = d.text; this.data = parse(this.path, d.text); this.base = clone(this.data); this.index(this.data);
    }
    const back = clone(d.data); setBody(back, d.body || '');
    this.edit(() => { this.data = adopt(back, this.data); });
  }
  usedMedia() { const s = JSON.stringify(this.data) + getBody(this.data); return [...media.pending.keys()].filter((p) => !media.sent.has(p) && s.includes(p.slice(6))); }

  // ── 驗證：只擋這次新增或改過的欄位；舊資料的缺漏只提醒 ──
  problems() {
    const out = [];
    const walk = (fields, obj, base, trail) => {
      for (const f of fields) {
        const v = f.name === 'body' && wname(f) === 'markdown' ? getBody(this.data) : obj[f.name];
        const w = wname(f), at = [...trail, { obj: idOf(obj), field: f.name }];
        const empty = v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length);
        const old = base ? base[f.name] : undefined;
        const touched = !base || (f.name !== 'body' && !same(old, v));
        let msg = '';
        if (requiredField(f) && empty && f.name !== 'body') msg = '必填，請輸入內容';
        else if (!empty && f.pattern && !new RegExp(f.pattern[0]).test(String(v))) msg = f.pattern[1];
        else if (!empty && w === 'number' && (!Number.isFinite(Number(v)) || (f.min !== undefined && v < f.min) || (f.max !== undefined && v > f.max))) msg = `請輸入${f.min !== undefined ? ` ${f.min}` : ''}${f.max !== undefined ? `～${f.max}` : ' 以上'}的數字`;
        if (msg) out.push({ at, label: f.label || f.name, msg, block: touched });
        if (w === 'list' && f.fields && Array.isArray(v)) v.forEach((x) => { if (x && typeof x === 'object') walk(f.fields, x, this.baseOf(idOf(x)), at); });
      }
    };
    walk(this.fields, this.data, this.base, []);
    return out;
  }

  // ── 變更摘要 ──
  changes() {
    const out = [], base = this.base || {};
    for (const k of new Set([...Object.keys(base), ...Object.keys(this.data)])) {
      if (same(base[k], this.data[k])) continue;
      const f = this.fields.find((x) => x.name === k), a = base[k], b = this.data[k];
      const label = (f?.label || k).replace(/^[^\p{L}\p{N}]+/u, '');
      if (Array.isArray(b) && f?.fields) {
        const A = new Map((a || []).map((x) => [idOf(x), x])), B = new Map(b.map((x) => [idOf(x), x]));
        const plus = [...B.keys()].filter((i) => !A.has(i)).length, minus = [...A.keys()].filter((i) => !B.has(i)).length, mod = [...B].filter(([i, x]) => A.has(i) && !same(A.get(i), x)).length;
        const moved = !plus && !minus && [...A.keys()].join() !== [...B.keys()].join();
        out.push({ label, text: [plus && `新增 ${plus} 筆`, minus && `刪除 ${minus} 筆`, mod && `修改 ${mod} 筆`, moved && '調整順序'].filter(Boolean).join('、') || '已修改', warn: minus > 0 });
      } else out.push({ label, text: a === undefined || a === '' ? '新增內容' : b === undefined || b === '' ? '清空' : '已修改' });
    }
    if (getBody(base) !== getBody(this.data)) out.push({ label: '內文', text: '已修改' });
    return out;
  }

  targetPath() {
    if (!this.isNew) return this.path;
    const c = this.coll, d = this.data, now = new Date(), two = (n) => String(n).padStart(2, '0');
    const slug = (s) => String(s || '').trim().toLowerCase().normalize('NFC').replace(/[^\p{L}\p{N}_~.-]+/gu, '-').replace(/-{2,}/g, '-').replace(/^[-.]+|[-.]+$/g, '');
    const id = slug(d[c.identifier_field || 'title'] ?? d.title ?? d.name) || 'entry';
    const day = d.date ? new Date(d.date) : now;
    const s = (c.slug || '{{slug}}').replace('{{year}}', day.getFullYear()).replace('{{month}}', two(day.getMonth() + 1)).replace('{{day}}', two(day.getDate())).replace('{{slug}}', id);
    let p = `${c.folder}/${s}.${ext(c)}`, n = 1;
    if (c.name === 'curriculum_map') return p; // 同一屆只能有一份，重複時由發布流程擋下
    while (gh.files().has(p)) p = `${c.folder}/${s}-${n++}.${ext(c)}`;
    return p;
  }
  async publish(onStep) {
    if (this.saving) return null;
    this.saving = true; this.status = 'saving'; this.emit('status');
    const label = this.file ? `頁面內容 “${this.file.name}”` : `${this.coll.label_singular || this.coll.label} “${this.data[this.coll.identifier_field || 'title'] ?? this.data.title ?? ''}”`;
    try {
      const path = this.targetPath();
      const sending = clone(this.data);
      const text = serialize(path, this.text, sending);
      const used = this.usedMedia();
      if (text === this.text && !used.length) { this.status = 'clean'; return { sha: null }; }
      const sha = await gh.commit(`${this.isNew ? 'Create' : 'Update'} ${label}`, [...used.map((p) => ({ path: p, blob: media.pending.get(p) })), { path, text }], { [path]: this.sha }, onStep);
      this.path = path; this.text = text; this.sha = gh.files().get(path)?.sha ?? null;
      const wasNew = this.isNew; this.isNew = false;
      used.forEach((p) => media.sent.add(p)); // 網站更新完成前仍使用本機檔案顯示
      this.base = sending; this.index(this.data);
      this.status = this.dirty ? 'editing' : 'saved';
      await this.dropDraft(); this.draftPath = null; if (this.dirty) this.keepDraft();
      return { sha, wasNew };
    } catch (e) { this.status = e.kind === 'conflict' ? 'conflict' : 'failed'; this.error = e.message; await this.writeDraft(); throw e; } finally { this.saving = false; this.emit('status'); }
  }
  // 發生版本衝突：回傳合併結果，由使用者決定衝突欄位要用哪一邊
  async prepareMerge() {
    await gh.sync();
    const now = await gh.read(this.path);
    const theirs = now ? parse(this.path, now.text) : null;
    if (!theirs) return { gone: true };
    const r = merge(this.base ?? {}, this.data, theirs);
    if (getBody(theirs) !== getBody(this.base ?? {}) && getBody(this.data) !== getBody(this.base ?? {}) && getBody(theirs) !== getBody(this.data)) r.conflicts.push({ path: ['內文'], body: true, mine: getBody(this.data), theirs: getBody(theirs) });
    return { ...r, theirs, now };
  }
  applyMerge(m, picks) {
    const out = m.value; let body = getBody(this.data) !== getBody(this.base ?? {}) ? getBody(this.data) : getBody(m.theirs);
    m.conflicts.forEach((c, i) => {
      if (picks[i] !== 'theirs') return;
      if (c.body) { body = c.theirs; return; }
      let o = out; for (const k of c.path.slice(0, -1)) o = o[k];
      const k = c.path[c.path.length - 1]; if (c.theirs === undefined) delete o[k]; else o[k] = c.theirs;
    });
    const mine = clone(out); setBody(mine, body);
    this.text = m.now.text; this.sha = m.now.sha; this.base = clone(m.theirs); this.isNew = false;
    this.edit(() => { this.data = adopt(mine, this.base); }); this.index(this.base);
  }
}
// 內容相同的清單項目沿用同一個臨時編號，讓變更摘要、復原能對得起來
function adopt(next, ref) {
  const pair = (a, b) => {
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return;
    if (Array.isArray(a) && Array.isArray(b)) {
      const used = new Set();
      a.forEach((x, i) => { if (!x || typeof x !== 'object') return; let j = b.findIndex((y, k) => !used.has(k) && same(x, y)); if (j < 0 && a.length === b.length && !used.has(i)) j = i; if (j >= 0) { used.add(j); pair(x, b[j]); } });
    } else if (!Array.isArray(a) && !Array.isArray(b)) { ids.set(a, idOf(b)); for (const k of Object.keys(a)) pair(a[k], b[k]); }
  };
  pair(next, ref);
  return next;
}
export { adopt };

export function defaults(fields) {
  const o = {};
  for (const f of fields) { if (f.default !== undefined) o[f.name] = structuredClone(f.default); else if (wname(f) === 'datetime') o[f.name] = new Date(new Date().setSeconds(0, 0)).toISOString(); else if (wname(f) === 'auto-id') o[f.name] = (f.prefix || 's') + Date.now().toString(36) + Math.random().toString(36).slice(2, 5); }
  return o;
}
