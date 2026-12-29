// 介面共用工具：建立元素、圖示、對話框、提示訊息
const SVG = {
  back: 'M15 5l-7 7 7 7', search: 'M11 4a7 7 0 105 12l4 4M16 16', plus: 'M12 5v14M5 12h14', close: 'M6 6l12 12M18 6L6 18', up: 'M12 19V5M6 11l6-6 6 6', down: 'M12 5v14M6 13l6 6 6-6',
  more: 'M12 5.5v.01M12 12v.01M12 18.5v.01', drag: 'M9 6v.01M15 6v.01M9 12v.01M15 12v.01M9 18v.01M15 18v.01', star: 'M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.5 9.7l5.9-.8z', menu: 'M4 7h16M4 12h16M4 17h16',
  undo: 'M9 7L4 12l5 5M4 12h10a6 6 0 010 12', redo: 'M15 7l5 5-5 5M20 12H10a6 6 0 000 12', eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 9.5a2.5 2.5 0 100 5 2.5 2.5 0 000-5', check: 'M5 12.5l4.5 4.5L19 7.5', warn: 'M12 4L2.8 19.5h18.4zM12 10v4M12 17v.01', home: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z',
  news: 'M5 4h11v16H7a2 2 0 01-2-2zM16 9h3v9a2 2 0 01-2 2M8 8h5M8 12h5M8 16h5', people: 'M9 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM2.5 20c0-4 3-6 6.5-6s6.5 2 6.5 6M16 4.5a3.5 3.5 0 010 6.5M18 14.5c2.200.8 3.500 2.700 3.500 5.500', mic: 'M12 3a3 3 0 00-3 3v5a3 3 0 006 0V6a3 3 0 00-3-3zM6 11a6 6 0 0012 0M12 17v4', film: 'M4 5h16v14H4zM8 5v14M16 5v14M4 9.500h4M4 14.500h4M16 9.500h4M16 14.500h4', compass: 'M12 3a9 9 0 100 18 9 9 0 000-18zM15.500 8.500l-2 5-5 2 2-5z', map: 'M4 6l5-2 6 2 5-2v14l-5 2-6-2-5 2zM9 4v14M15 6v14', page: 'M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6', image: 'M4 5h16v14H4zM4 16l5-5 4 4 2.500-2.500L20 17M15.500 9v.01', gear: 'M12 9a3 3 0 100 6 3 3 0 000-6zM12 3v3M12 18v3M3 12h3M18 12h3M5.600 5.600l2.100 2.100M16.300 16.300l2.100 2.100M5.600 18.400l2.100-2.100M16.300 7.700l2.100-2.100', out: 'M10 4H5v16h5M14 8l4 4-4 4M18 12H9', trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13', copy: 'M9 9h11v11H9zM5 15H4V4h11v1', clock: 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 7.500V12l3 2', sun: 'M12 8a4 4 0 100 8 4 4 0 000-8zM12 2.500v2M12 19.500v2M2.500 12h2M19.500 12h2M5.300 5.300l1.400 1.400M17.300 17.300l1.400 1.400M5.300 18.700l1.400-1.400M17.300 6.700l1.400-1.400', link: 'M10 14a4 4 0 005.700 0l3-3A4 4 0 0013 5.300l-1 1M14 10a4 4 0 00-5.700 0l-3 3A4 4 0 0011 18.700l1-1', upload: 'M12 16V4M7 9l5-5 5 5M4 16v4h16v-4', book: 'M4 5a3 3 0 013-1.500h13V18H7a3 3 0 00-3 1.500zM4 5v14.500A2 2 0 006 21h14v-3',
};
export function icon(name, size = 20) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) s.setAttribute(k, v);
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', SVG[name] || '');
  if (name === 'drag' || name === 'more') s.setAttribute('stroke-width', 3);
  s.append(p);
  return s;
}

export function h(tag, props, ...kids) {
  if (typeof tag === 'function') return tag(props || {}, kids);
  const el = document.createElement(tag);
  let value;
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') for (const [a, b] of Object.entries(v)) a.startsWith('--') ? el.style.setProperty(a, b) : (el.style[a] = b);
    else if (k === 'value') value = v;
    else if (k === 'ref') v(el);
    else if (k === 'checked' || k === 'disabled' || k === 'indeterminate' || k === 'multiple' || k === 'draggable') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  add(el, kids);
  if (value !== undefined) el.value = value;
  return el;
}
export const add = (el, kids) => { for (const k of [kids].flat(Infinity)) if (k !== null && k !== undefined && k !== false && k !== true) el.append(k); return el; };

export function btn(label, onclick, o = {}) {
  return h('button', { type: 'button', class: ['btn', o.kind, o.class].filter(Boolean).join(' '), onclick, disabled: o.disabled, title: o.title, 'aria-label': o.aria, 'aria-pressed': o.pressed === undefined ? undefined : String(o.pressed), 'aria-expanded': o.expanded === undefined ? undefined : String(o.expanded), 'data-k': o.k }, o.icon && icon(o.icon, o.size || 18), label && h('span', null, label));
}
export const iconBtn = (name, aria, onclick, o = {}) => btn('', onclick, { ...o, icon: name, aria, title: o.title || aria, class: 'icon ' + (o.class || '') });
export const note = (t, kind = '') => h('p', { class: 'note ' + kind }, t);

// ── 焦點管理的對話框 ──
const focusable = 'a[href],button:not([disabled]),input:not([disabled]):not([type=hidden]),select:not([disabled]),textarea:not([disabled]),summary,[tabindex="0"]';
export function trap(el, onEsc) {
  const from = document.activeElement;
  const key = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onEsc(); return; }
    if (e.key !== 'Tab') return;
    const f = [...el.querySelectorAll(focusable)].filter((x) => x.offsetParent !== null);
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1], a = document.activeElement;
    if (e.shiftKey && (a === first || a === el)) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && a === last) { e.preventDefault(); first.focus(); }
  };
  el.addEventListener('keydown', key);
  return from;
}
// buttons: [{ label, value, kind }]；body 可以是文字、元素或陣列。取消／Esc 回傳 null
export function dialog({ title, body, buttons, wide, setup }) {
  return new Promise((resolve) => {
    let from;
    const close = (v) => { wrap.remove(); from?.isConnected && from.focus?.(); resolve(v); };
    const box = h('div', { class: 'dialog' + (wide ? ' wide' : ''), role: 'alertdialog', 'aria-modal': 'true', 'aria-label': title, tabindex: '-1' },
      h('h2', null, title), h('div', { class: 'dialog-body' }, typeof body === 'string' ? body.split('\n').map((l) => h('p', null, l)) : body),
      h('div', { class: 'dialog-foot' }, buttons.map((b) => btn(b.label, async () => { if (b.guard && !(await b.guard())) return; close(b.value); }, { kind: b.kind, k: b.k }))));
    const wrap = h('div', { class: 'overlay', onmousedown: (e) => { if (e.target === wrap) close(null); } }, box);
    from = trap(box, () => close(null));
    document.body.append(wrap);
    setup?.(box, close);
    (box.querySelector('[autofocus]') || box.querySelector('.dialog-foot button:last-child') || box).focus();
  });
}
export const confirm = (title, body, yes = '確定', kind = 'gold') => dialog({ title, body, buttons: [{ label: '取消', value: false }, { label: yes, value: true, kind }] });

let live;
export function toast(text, kind = '', action) {
  live ??= document.body.appendChild(h('div', { class: 'toasts', role: 'status', 'aria-live': 'polite' }));
  const t = h('div', { class: 'toast ' + kind }, icon(kind === 'bad' ? 'warn' : 'check', 18), h('span', null, text), action && btn(action.label, () => { action.run(); t.remove(); }, { kind: 'link' }), iconBtn('close', '關閉訊息', () => t.remove(), { size: 16 }));
  live.append(t);
  if (kind !== 'bad') setTimeout(() => t.remove(), action ? 9000 : 5000);
}

// 選單（更多操作）
export function menu(items, o = {}) {
  const list = h('div', { class: 'menu-list', role: 'menu', hidden: true }, items.filter(Boolean).map((i) => h('button', { type: 'button', role: 'menuitem', class: i.kind, disabled: i.disabled, onclick: () => { shut(); i.run(); } }, i.icon && icon(i.icon, 18), h('span', null, i.label, i.sub && h('small', null, i.sub)))));
  const b = o.label ? btn(o.label, toggle, { icon: o.icon || 'more', expanded: false, class: o.class }) : iconBtn('more', o.aria || '更多操作', toggle, { expanded: false });
  const w = h('div', { class: 'menu', onkeydown: (e) => {
    if (list.hidden) return;
    const f = [...list.querySelectorAll('button:not([disabled])')], i = f.indexOf(document.activeElement);
    if (e.key === 'Escape') { e.stopPropagation(); shut(); b.focus(); } else if (e.key === 'ArrowDown') { e.preventDefault(); f[(i + 1) % f.length]?.focus(); } else if (e.key === 'ArrowUp') { e.preventDefault(); f[(i - 1 + f.length) % f.length]?.focus(); } else if (e.key === 'Tab') shut();
  } }, b, list);
  const out = (e) => { if (!w.contains(e.target)) shut(); };
  function shut() { list.hidden = true; b.setAttribute('aria-expanded', 'false'); document.removeEventListener('pointerdown', out, true); }
  function toggle() {
    if (!list.hidden) return shut();
    list.hidden = false; b.setAttribute('aria-expanded', 'true');
    list.classList.remove('up'); if (list.getBoundingClientRect().bottom > innerHeight - 8) list.classList.add('up');
    document.addEventListener('pointerdown', out, true); list.querySelector('button:not([disabled])')?.focus();
  }
  return w;
}

// 拖曳排序（桌機）；一律另有上下移按鍵
export function sortable(row, handle, i, key, onMove) {
  handle.draggable = true;
  handle.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/x-' + key, String(i)); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setDragImage(row, 10, 10); row.classList.add('dragging'); });
  handle.addEventListener('dragend', () => row.classList.remove('dragging'));
  row.addEventListener('dragover', (e) => { if (!e.dataTransfer.types.includes('text/x-' + key)) return; e.preventDefault(); const r = row.getBoundingClientRect(); row.classList.toggle('drop-after', e.clientY > r.top + r.height / 2); row.classList.toggle('drop-before', e.clientY <= r.top + r.height / 2); });
  const clear = () => row.classList.remove('drop-after', 'drop-before');
  row.addEventListener('dragleave', clear);
  row.addEventListener('drop', (e) => { const d = e.dataTransfer.getData('text/x-' + key); if (d === '') return; e.preventDefault(); const after = row.classList.contains('drop-after'); clear(); const from = +d; let to = i + (after ? 1 : 0); if (from < to) to--; if (to !== from) onMove(from, to); });
}
export const uid = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const debounce = (f, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => f(...a), ms); }; };
