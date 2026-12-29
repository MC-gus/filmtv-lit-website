// 圖片：媒體庫挑選、上傳、三種取景（單張圖片／相簿、教師照片、代表作品封面）。儲存格式與舊版後台、前台完全相同
import { h, btn, iconBtn, note, dialog, confirm, toast, clamp, sortable, icon, add } from './ui.js';
import { media, MEDIA_DIR, mediaUrl, thumbUrl, addMedia } from './entry.js';
import * as gh from './gh.js';

const OK = /\.(jpe?g|png|webp)$/i, ANY_IMG = /\.(jpe?g|png|webp|gif|svg|avif)$/i, MAX = 15;
export const mb = (n) => (n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');
const r1 = (n) => Math.round(n * 10) / 10, r2 = (n) => Math.round(n * 100) / 100;

// 縮圖：先用壓縮版；還沒建置好的新圖退回原檔；都讀不到就顯示保底圖示
export function thumb(src, cls = '') {
  if (!src) return h('span', { class: 'thumb empty ' + cls }, icon('image', 20));
  let step = 0;
  const p = String(src).split('#crop=')[0];
  const img = h('img', { class: 'thumb ' + cls, src: thumbUrl(src), alt: '', loading: 'lazy', decoding: 'async', onerror: () => {
    step++;
    if (step === 1) img.src = mediaUrl(src); else if (step === 2 && p.startsWith('/images/uploads/')) img.src = gh.rawUrl('public' + p); else if (step >= 2) img.replaceWith(h('span', { class: 'thumb empty broken ' + cls, title: '圖片讀取失敗' }, icon('warn', 20)));
  } });
  return img;
}
function fullImg(src, props = {}) {
  let tried = 0; const p = String(src).split('#crop=')[0];
  const img = h('img', { alt: '', draggable: 'false', ...props, src: mediaUrl(src) });
  img.addEventListener('error', () => { if (!tried++ && p.startsWith('/images/uploads/')) img.src = gh.rawUrl('public' + p); });
  return img;
}

export function takeFiles(files, any = false) {
  const good = [], bad = [];
  for (const f of files) { if (!(any ? /\.[a-z0-9]{2,5}$/i : OK).test(f.name)) bad.push(`${f.name}（只接受 JPG、PNG、WebP）`); else if (f.size > (any ? 25 : MAX) * 1048576) bad.push(`${f.name}（超過 ${any ? 25 : MAX}MB）`); else good.push(addMedia(f)); }
  if (bad.length) toast('未加入：' + bad.join('、'), 'bad');
  return good;
}
export function pickFiles({ multiple = false, any = false } = {}) {
  return new Promise((ok) => { const i = h('input', { type: 'file', accept: any ? undefined : '.jpg,.jpeg,.png,.webp' }); i.multiple = multiple; i.onchange = () => ok(takeFiles(i.files, any)); i.addEventListener('cancel', () => ok([])); i.click(); });
}
export const mediaList = () => [...new Map([...[...gh.files()].filter(([p]) => p.startsWith(MEDIA_DIR)).map(([p, f]) => [p, { path: p, src: p.slice(6), name: p.slice(MEDIA_DIR.length), size: f.size }]), ...[...media.pending].map(([p, f]) => [p, { path: p, src: p.slice(6), name: p.slice(MEDIA_DIR.length), size: f.size, pending: !gh.files().has(p) }])]).values()].sort((a, b) => a.name.localeCompare(b.name, 'zh-Hant'));

// 從媒體庫挑選；回傳路徑陣列
export function pickMedia({ multiple = false, any = false } = {}) {
  const sel = new Set(); let q = '';
  const grid = h('div', { class: 'media-grid' });
  const draw = () => {
    const list = mediaList().filter((m) => (any || OK.test(m.name)) && m.name.toLowerCase().includes(q.toLowerCase()));
    grid.replaceChildren(...(list.length ? list.map((m) => h('button', { type: 'button', class: 'media-item' + (sel.has(m.src) ? ' on' : ''), 'aria-pressed': String(sel.has(m.src)), onclick: () => { if (sel.has(m.src)) sel.delete(m.src); else { if (!multiple) sel.clear(); sel.add(m.src); } draw(); } }, ANY_IMG.test(m.name) ? thumb(m.src) : h('span', { class: 'thumb empty' }, icon('page', 24)), h('span', { class: 'media-name' }, m.name), h('small', null, mb(m.size) + (m.pending ? '・尚未發布' : '')))) : [note('找不到符合的檔案。')]));
  };
  draw();
  return dialog({
    title: '從媒體庫選擇', wide: true,
    body: [h('div', { class: 'row' }, h('input', { type: 'search', placeholder: '搜尋檔名', 'aria-label': '搜尋檔名', autofocus: true, oninput: (e) => { q = e.target.value; draw(); } }), btn('上傳新檔案', async () => { const n = await pickFiles({ multiple, any }); n.forEach((x) => { if (!multiple) sel.clear(); sel.add(x); }); draw(); }, { icon: 'upload' })), grid],
    buttons: [{ label: '取消', value: null }, { label: '使用選取的檔案', value: 'ok', kind: 'gold', guard: () => sel.size > 0 || (toast('請先點選一個檔案', 'bad'), false) }],
  }).then((v) => (v === 'ok' ? [...sel] : []));
}

// ── 取景對話框 ──
// kind：fill（一定填滿：單張圖片、相簿、教師照片）／ free（代表作品封面，可超出或小於框）
const SPEC = { fill: { x: [0, 100], y: [0, 100], zoom: [1, 4] }, photo: { x: [0, 100], y: [0, 100], zoom: [1, 2.5] }, free: { x: [-50, 150], y: [-50, 150], zoom: [0.2, 5] } };
export const ratioOf = (r) => { const [a, b] = String(r || '16/9').split('/').map(parseFloat); return a > 0 && b > 0 ? a / b : 16 / 9; };

export function frame(src, v, ratio, width, kind = 'fill', label) {
  const box = h('div', { class: 'frame ' + kind, style: { width: width + 'px', aspectRatio: String(ratio) } });
  if (!src) return add(box, [kind === 'free' && h('img', { src: '/images/defaults/work-cover-icon.svg', alt: '', class: 'frame-fallback' })]), box;
  if (kind === 'free') {
    if (v.legacy) box.append(fullImg(src, { class: 'f-cover' }));
    else {
      if (v.mode === 'blur') box.append(fullImg(src, { class: 'f-blur', style: { filter: `blur(${(v.blur * width) / 220}px) brightness(${v.dim})` } }));
      box.append(fullImg(src, { class: 'f-free', style: { left: v.x + '%', top: v.y + '%', transform: `translate(-50%,-50%) scale(${v.zoom})` } }));
    }
  } else box.append(fullImg(src, { class: 'f-cover', style: { objectPosition: `${v.x}% ${v.y}%`, transform: `scale(${v.zoom})`, transformOrigin: `${v.x}% ${v.y}%` } }));
  if (label) box.append(h('span', { class: 'frame-label' }, label));
  return box;
}
function dragFrame(box, kind, get, set) {
  const pts = new Map(); let start, dist0;
  const lim = SPEC[kind];
  const natural = () => { const i = box.querySelector('.f-cover'); return i?.naturalWidth ? [i.naturalWidth, i.naturalHeight] : null; };
  const begin = () => { start = { v: { ...get() }, p: [...pts.values()].map((p) => ({ ...p })) }; dist0 = pts.size > 1 ? Math.hypot(start.p[0].x - start.p[1].x, start.p[0].y - start.p[1].y) : 0; };
  box.addEventListener('pointerdown', (e) => { e.preventDefault(); box.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); begin(); box.focus(); });
  box.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const p = [...pts.values()], r = box.getBoundingClientRect(), s = start.v;
    if (p.length > 1 && dist0) return set({ zoom: clamp((s.zoom * Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y)) / dist0, ...lim.zoom) });
    const dx = p[0].x - start.p[0].x, dy = p[0].y - start.p[0].y;
    if (kind === 'free') return set({ x: clamp(s.x + (dx / r.width) * 100, ...lim.x), y: clamp(s.y + (dy / r.height) * 100, ...lim.y) });
    const n = natural(), k = n ? Math.max(r.width / n[0], r.height / n[1]) : 0;
    const ox = n ? n[0] * k * s.zoom - r.width : r.width, oy = n ? n[1] * k * s.zoom - r.height : r.height;
    set({ x: ox > 1 ? clamp(s.x - (dx / ox) * 100, 0, 100) : s.x, y: oy > 1 ? clamp(s.y - (dy / oy) * 100, 0, 100) : s.y });
  });
  const end = (e) => { pts.delete(e.pointerId); if (pts.size) begin(); };
  box.addEventListener('pointerup', end); box.addEventListener('pointercancel', end);
  box.addEventListener('wheel', (e) => { e.preventDefault(); set({ zoom: clamp(get().zoom * Math.exp(-e.deltaY * 0.0015), ...lim.zoom) }); }, { passive: false });
  box.tabIndex = 0; box.setAttribute('role', 'application'); box.setAttribute('aria-label', '取景框：方向鍵移動，加減鍵縮放');
  box.addEventListener('keydown', (e) => {
    const v = get(), d = kind === 'free' ? 1 : -1, m = { ArrowLeft: { x: v.x - d }, ArrowRight: { x: v.x + d }, ArrowUp: { y: v.y - d }, ArrowDown: { y: v.y + d }, '+': { zoom: v.zoom * 1.05 }, '=': { zoom: v.zoom * 1.05 }, '-': { zoom: v.zoom / 1.05 } }[e.key];
    if (!m) return; e.preventDefault();
    for (const k in m) m[k] = clamp(m[k], ...lim[k]); set(m);
  });
}
// views：[{ id, label, ratio }]；split 表示可以替手機另設取景。回傳新的 { views: {id: v} } 或 null
export async function cropDialog({ src, kind, views, values, split, reset, extra }) {
  const cur = Object.fromEntries(views.map((v) => [v.id, { ...(values[v.id] || values[views[0].id]) }]));
  let on = split ? !!values[views[1].id] : false, tab = views[0].id;
  const before = JSON.stringify([cur, on]);
  const stage = h('div', { class: 'crop' });
  const vals = () => cur[tab];
  const set = (p) => { Object.assign(cur[tab], p); if (split && !on) cur[views[1].id] = { ...cur[views[0].id] }; paint(); };
  let main, minis, sliders;
  const paint = () => {
    const upd = (box, v) => { const i = box.querySelector('.f-cover,.f-free'); if (!i) return; if (kind === 'free') { i.style.left = v.x + '%'; i.style.top = v.y + '%'; i.style.transform = `translate(-50%,-50%) scale(${v.zoom})`; const b = box.querySelector('.f-blur'); if (b) b.style.filter = `blur(${(v.blur * box.clientWidth) / 220}px) brightness(${v.dim})`; } else { i.style.objectPosition = i.style.transformOrigin = `${v.x}% ${v.y}%`; i.style.transform = `scale(${v.zoom})`; } };
    upd(main, cur[tab]); minis.forEach(([b, id]) => upd(b, cur[id])); sliders.forEach((f) => f());
  };
  const build = () => {
    const view = views.find((v) => v.id === tab), locked = split && tab === views[1].id && !on, lim = SPEC[kind];
    const room = Math.min(520, Math.min(innerWidth - 72, 520)), W = Math.min(room, Math.round(Math.min(380, innerHeight * 0.45) * view.ratio));
    main = frame(src, cur[tab], view.ratio, W, kind, view.label); main.classList.add('main');
    if (!locked) dragFrame(main, kind, vals, set);
    minis = views.filter((v) => kind === 'photo' || kind === 'free' || v.id !== tab).map((v) => [frame(src, cur[v.id], v.ratio, Math.min(130, Math.round(130 * v.ratio)), kind, kind === 'free' ? '手機大小' : v.label), v.id]);
    sliders = [];
    const slider = (label, key, [min, max], step, fmt) => { const out = h('output'), i = h('input', { type: 'range', min, max, step, value: cur[tab][key], 'aria-label': label, oninput: (e) => set({ [key]: parseFloat(e.target.value) }) }); sliders.push(() => { i.value = cur[tab][key]; out.textContent = fmt(cur[tab][key]); }); return h('label', { class: 'slider' }, h('span', null, label, out), i); };
    const pct = (n) => Math.round(n) + '%', x100 = (n) => Math.round(n * 100) + '%';
    stage.replaceChildren(...add(h('div'), [
      split && h('div', { class: 'row' }, h('div', { class: 'tabs small', role: 'tablist' }, views.map((v) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(tab === v.id), onclick: () => { tab = v.id; build(); } }, v.label + '取景'))), h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: on, onchange: (e) => { on = e.target.checked; if (!on) cur[views[1].id] = { ...cur[views[0].id] }; tab = on ? views[1].id : views[0].id; build(); } }), '手機版另外設定取景')),
      note(locked ? '目前手機版沿用電腦版的取景。勾選「手機版另外設定取景」才能單獨調整。' : '按住圖片拖曳移動，滾輪或雙指縮放；也可以用下方滑桿或鍵盤方向鍵。'),
      h('div', { class: 'crop-stage' }, main, minis.map((m) => m[0])),
      !locked && h('div', { class: 'sliders' }, slider('縮放', 'zoom', lim.zoom, 0.01, x100), slider('水平位置', 'x', lim.x, 0.5, pct), slider('垂直位置', 'y', lim.y, 0.5, pct),
        kind === 'free' && h('label', { class: 'slider' }, h('span', null, '背景填充'), h('select', { value: cur[tab].mode, onchange: (e) => { set({ mode: e.target.value }); build(); } }, h('option', { value: 'blur' }, '同圖模糊背景'), h('option', { value: 'base' }, '黑金漸層底色'))),
        kind === 'free' && cur[tab].mode === 'blur' && [slider('背景模糊', 'blur', [0, 40], 1, Math.round), slider('背景亮度', 'dim', [0.2, 1], 0.01, x100)]),
      !locked && btn('重設取景', async () => set(await reset()), { icon: 'undo' }), extra,
    ]).childNodes);
    paint();
  };
  build();
  const ok = await dialog({ title: '調整取景', wide: true, body: stage, buttons: [{ label: '取消', value: false }, { label: '套用取景', value: true, kind: 'gold' }] });
  return ok && JSON.stringify([cur, on]) !== before ? { values: cur, split: on } : null; // 沒有調整就不寫入
}

// ── 單張圖片：「路徑」或「路徑#crop=x,y,z[;mx,my,mz]」──
export function parsePic(v) {
  if (!v || typeof v !== 'string') return null;
  const i = v.indexOf('#crop='), o = { src: i < 0 ? v : v.slice(0, i), d: { x: 50, y: 50, zoom: 1 } };
  if (i >= 0) { const [a, b] = v.slice(i + 6).split(';').map((s) => s.split(',').map(parseFloat)); const n = (x, d) => (Number.isFinite(x) ? x : d); o.d = { x: n(a[0], 50), y: n(a[1], 50), zoom: n(a[2], 1) }; if (b?.length === 3 && b.every(Number.isFinite)) o.m = { x: b[0], y: b[1], zoom: b[2] }; }
  return o;
}
export function picString(o) {
  const t = (v) => [r1(v.x), r1(v.y), r2(v.zoom)].join(',');
  return t(o.d) === '50,50,1' && !o.m ? o.src : `${o.src}#crop=${t(o.d)}${o.m ? ';' + t(o.m) : ''}`;
}
const viewsOf = (f) => [{ id: 'd', label: '電腦版', ratio: ratioOf(f.ratio) }, { id: 'm', label: '手機版', ratio: ratioOf(f.mratio || f.ratio) }];
const center = async () => ({ x: 50, y: 50, zoom: 1 });

export function imageField(f, value, commit) {
  const p = parsePic(value), crop = f.widget === 'image-editor', R = ratioOf(f.ratio || '4/3');
  const use = (paths) => paths[0] && commit(paths[0]);
  const actions = h('div', { class: 'row wrap' },
    btn(p ? '更換（上傳）' : '上傳圖片', async () => use(await pickFiles()), { icon: 'upload', kind: p ? '' : 'gold-line' }), btn('從媒體庫選擇', async () => use(await pickMedia()), { icon: 'image' }),
    p && crop && btn('調整取景', async () => { const r = await cropDialog({ src: p.src, kind: 'fill', views: viewsOf(f), split: true, values: { d: p.d, m: p.m }, reset: center }); if (r) commit(picString({ src: p.src, d: r.values.d, m: r.split ? r.values.m : null })); }),
    p && btn('移除', async () => { if (await confirm('移除這張圖片？', '只移除這裡的引用，原始檔案仍保留在媒體庫，可以再選回來。', '移除', 'danger')) commit(''); }, { kind: 'quiet' }));
  return h('div', { class: 'imgfield' }, p ? (crop ? frame(p.src, p.d, R, Math.min(240, 170 * R)) : thumb(p.src, 'big')) : h('div', { class: 'noimg' }, icon('image', 26), h('span', null, '目前沒有圖片。' + (f.empty_note || ''))),
    h('div', { class: 'imgside' }, p && h('p', { class: 'note' }, p.src.split('/').pop() + (p.m ? '（手機版另設取景）' : '')), actions, note('JPG、PNG、WebP，15MB 以內。原圖完整保留，網站會自動壓縮。')));
}

// ── 教師／業師照片取景：「左右,上下,放大」字串 ──
export function photoCropField(f, value, src, commit) {
  if (!src) return note('先上傳照片，才能調整取景。');
  const n = String(value || '').split(',').map(parseFloat), v = { x: Number.isFinite(n[0]) ? n[0] : 50, y: Number.isFinite(n[1]) ? n[1] : 0, zoom: Number.isFinite(n[2]) ? n[2] : 1 };
  const frames = f.frames || [{ ratio: '3/4', label: '預覽' }];
  const edit = async () => {
    const views = [{ id: 'a', label: frames[0].label, ratio: ratioOf(frames[0].ratio) }];
    const r = await cropDialog({ src, kind: 'photo', views, values: { a: v }, reset: async () => ({ x: 50, y: 0, zoom: 1 }) });
    if (r) commit([Math.round(r.values.a.x), Math.round(r.values.a.y), r.values.a.zoom.toFixed(2)].join(','));
  };
  return h('div', null, h('div', { class: 'row wrap' }, frames.map((x) => frame(src, v, ratioOf(x.ratio), 150, 'photo', x.label))), h('div', { class: 'row wrap' }, btn('調整取景', edit), value && btn('恢復預設', () => commit(''), { kind: 'quiet', icon: 'undo' })));
}

// ── 代表作品封面：{ src, x, y, zoom, mode, blur, dim } ──
export function coverValue(v) {
  if (!v) return null;
  if (typeof v === 'string') return { src: v, legacy: true, x: 50, y: 50, zoom: 1, mode: 'blur', blur: 18, dim: 0.55 };
  if (!v.src) return null;
  const n = (x, d) => (Number.isFinite(parseFloat(x)) ? parseFloat(x) : d);
  return { src: v.src, x: n(v.x, 50), y: n(v.y, 50), zoom: n(v.zoom, 1), mode: v.mode === 'base' ? 'base' : 'blur', blur: n(v.blur, 18), dim: n(v.dim, 0.55) };
}
const cleanCover = (c) => ({ src: c.src, x: r1(c.x), y: r1(c.y), zoom: r2(c.zoom), mode: c.mode, blur: Math.round(c.blur), dim: r2(c.dim) });
const sizeOf = (src) => new Promise((ok) => { const i = new Image(); i.onload = () => ok([i.naturalWidth, i.naturalHeight]); i.onerror = () => ok(null); i.src = mediaUrl(src); });
async function coverDefault(src) { // 直式海報自然填滿；橫式完整顯示、模糊背景補滿
  const s = await sizeOf(src), ar = s ? s[0] / s[1] : 1; let zoom = 1;
  if (ar < 1) { const c = ar < 0.75 ? 0.75 / ar : ar / 0.75; zoom = c <= 1.4 ? c : 1; }
  return { src, x: 50, y: 50, zoom: r2(zoom), mode: 'blur', blur: 18, dim: 0.55 };
}
export async function editCover(value, commit) {
  const c = coverValue(value); if (!c) return;
  const r = await cropDialog({ src: c.src, kind: 'free', views: [{ id: 'a', label: '封面', ratio: 0.75 }], values: { a: { ...c, legacy: false } }, reset: async () => coverDefault(c.src) });
  if (r) commit(cleanCover({ ...r.values.a, src: c.src }));
}
export function coverField(f, value, commit) {
  const c = coverValue(value);
  const use = async (paths) => { if (paths[0]) commit(await coverDefault(paths[0])); };
  return h('div', { class: 'imgfield' }, frame(c?.src, c, 0.75, 130, 'free'), h('div', { class: 'imgside' }, note(c ? c.src.split('/').pop() + (c.legacy ? '（還沒調整過構圖，前台以填滿方式顯示）' : '') : '沒有圖片時，前台顯示預設底圖。'),
    h('div', { class: 'row wrap' }, btn(c ? '更換（上傳）' : '上傳圖片', async () => use(await pickFiles()), { icon: 'upload' }), btn('從媒體庫選擇', async () => use(await pickMedia()), { icon: 'image' }), c && btn('調整封面構圖', () => editCover(value, commit)),
      c && btn('移除', async () => { if (await confirm('移除這張封面？', '原始檔案仍保留在媒體庫。', '移除', 'danger')) commit(''); }, { kind: 'quiet' }))));
}

// ── 相簿 ──
const normP = (p = {}) => { const n = (v, d, a, b) => clamp(Number.isFinite(parseFloat(v)) ? parseFloat(v) : d, a, b); const o = { ...p, src: String(p.src || ''), alt: String(p.alt || ''), caption: String(p.caption || ''), x: n(p.x, 50, 0, 100), y: n(p.y, 50, 0, 100), zoom: n(p.zoom, 1, 1, 4) }; return o; };
export function galleryField(f, value, commit, live) {
  const list = Array.isArray(value) ? value : [], R = ratioOf(f.ratio);
  const put = (a) => commit(a), move = (from, to) => { const a = [...list]; a.splice(to, 0, a.splice(from, 1)[0]); put(a); };
  const addAll = (paths) => paths.length && put([...list, ...paths.map((src) => normP({ src }))]);
  const rows = list.map((raw, i) => {
    const p = normP(raw), split = p.mx !== undefined && p.mx !== null && p.mx !== '';
    const handle = h('span', { class: 'handle', title: '拖曳排序' }, icon('drag'));
    const swap = (paths) => { if (!paths[0]) return; const a = [...list]; a[i] = normP({ src: paths[0], alt: p.alt, caption: p.caption }); put(a); };
    const row = h('li', { class: 'photo-row' }, handle, h('div', { class: 'rel' }, frame(p.src, p, R, 130), h('span', { class: 'badge over' }, i ? String(i + 1) : '首張')),
      h('div', { class: 'grow' }, h('input', { type: 'text', value: p.caption, placeholder: '照片說明（可留空，會顯示在前台）', 'aria-label': `第 ${i + 1} 張照片說明`, oninput: (e) => live(raw, 'caption', e.target.value) }), h('input', { type: 'text', value: p.alt, placeholder: '替代文字（描述照片內容，給讀屏與搜尋引擎）', 'aria-label': `第 ${i + 1} 張替代文字`, oninput: (e) => live(raw, 'alt', e.target.value) }),
        h('div', { class: 'row wrap' }, btn('調整取景', async () => {
          const r = await cropDialog({ src: p.src, kind: 'fill', views: viewsOf(f), split: true, values: { d: p, m: split ? { x: p.mx, y: p.my, zoom: p.mzoom ?? 1 } : undefined }, reset: center });
          if (!r) return; const { mx, my, mzoom, ...rest } = { ...raw }, d = r.values.d, m = r.values.m;
          const a = [...list]; a[i] = { ...rest, x: r1(d.x), y: r1(d.y), zoom: r2(d.zoom), ...(r.split ? { mx: r1(m.x), my: r1(m.y), mzoom: r2(m.zoom) } : {}) }; put(a);
        }), iconBtn('up', '往前移', () => move(i, i - 1), { disabled: !i }), iconBtn('down', '往後移', () => move(i, i + 1), { disabled: i === list.length - 1 }), i > 0 && btn('設為首張', () => move(i, 0)), btn('更換', async () => swap(await pickFiles())), btn('從媒體庫更換', async () => swap(await pickMedia())),
          btn('移除', async () => { if (await confirm(`移除第 ${i + 1} 張照片？`, '原始檔案仍保留在媒體庫。', '移除', 'danger')) put(list.filter((_, j) => j !== i)); }, { kind: 'quiet' })), split && note('手機版另設取景。')));
    sortable(row, handle, i, 'photo', move);
    return row;
  });
  return h('div', null, note(list.length ? `目前 ${list.length} 張照片` + (list.length > 1 ? '，前台可左右切換，第一張為首張。' : '。') : `目前沒有照片，前台顯示「${f.fallback || '預設圖示'}」。`), h('ul', { class: 'plain' }, rows),
    h('div', { class: 'row wrap' }, btn('上傳照片（可多選）', async () => addAll(await pickFiles({ multiple: true })), { icon: 'upload', kind: 'gold-line' }), btn('從媒體庫選擇', async () => addAll(await pickMedia({ multiple: true })), { icon: 'image' })));
}
