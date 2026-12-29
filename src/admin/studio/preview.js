// 預覽：用正式前台的頁面模板渲染目前（尚未發布）的內容，樣式與互動腳本取自線上同一頁
import { h, btn, iconBtn, note, icon, trap } from './ui.js';
import { parse } from './doc.js';
import { media, clone, getBody } from './entry.js';
import { collections, ext } from './schema.js';
import * as gh from './gh.js';

const ENGINE = '/admin/studio/engine.js' + new URL(import.meta.url).search; // 與 app.js 同一版
let mod;
const engine = () => (mod ??= import(/* @vite-ignore */ ENGINE).catch((e) => { mod = null; throw e; }));
const shells = new Map();
async function shell(url) { // 線上頁面的 <link>/<style> 與模組腳本
  if (!shells.has(url)) shells.set(url, fetch(url).then((r) => { if (!r.ok) throw new Error('404'); return r.text(); }).then((t) => { const d = new DOMParser().parseFromString(t, 'text/html'); return { css: [...d.querySelectorAll('link[rel=stylesheet],style')].map((x) => x.outerHTML).join('\n'), js: [...d.querySelectorAll('script[type=module]')].map((x) => x.outerHTML).join('\n') }; }).catch((e) => { shells.delete(url); throw e; }));
  return shells.get(url);
}
// 每種資料對應的前台頁面（第一個為預設）
export function pagesFor(E) {
  const c = E.coll.name, slug = E.targetPath().split('/').pop().replace(/\.[^.]+$/, '');
  return {
    faculty: [{ label: '個人頁', page: 'teacher', url: `/faculty/${slug}/`, like: '/faculty/' }, { label: '師資總覽', page: 'faculty', url: '/faculty/' }],
    mentors: [{ label: '師資頁（業師區）', page: 'faculty', url: '/faculty/' }],
    news: [{ label: '文章頁', page: 'newsItem', url: `/news/${slug}/`, like: '/news/' }, { label: '消息列表', page: 'news', url: '/news/' }, { label: '首頁', page: 'home', url: '/' }],
    works: [{ label: '作品預告', page: 'works', url: '/works/' }], curriculum_map: [{ label: '課程地圖', page: 'curriculumMap', url: '/curriculum/map/' }],
    explore: [{ label: '課程規劃', page: 'curriculum', url: '/curriculum/' }],
    pages: { home: [{ label: '首頁', page: 'home', url: '/' }], about: [{ label: '學系簡介', page: 'about', url: '/about/' }], faculty_page: [{ label: '師資總覽', page: 'faculty', url: '/faculty/' }], facilities: [{ label: '設備環境', page: 'facilities', url: '/facilities/' }], admission: [{ label: '招生資訊', page: 'admission', url: '/admission/' }], site: [{ label: '作品預告', page: 'works', url: '/works/' }, { label: '首頁', page: 'home', url: '/' }] }[E.file?.name],
  }[c] || [];
}
async function siteData(E) {
  const want = [], cols = collections();
  for (const c of cols) { if (c.files) want.push(...c.files.map((f) => f.file)); else want.push(...[...gh.files().keys()].filter((p) => p.startsWith(c.folder + '/') && p.endsWith('.' + ext(c)))); }
  const texts = await gh.readMany(want), files = {}, collectionsData = {};
  const put = (path, data, body) => {
    const c = cols.find((x) => x.folder && path.startsWith(x.folder + '/'));
    if (!c || ext(c) === 'json') { files[path] = data; return; }
    const d = { ...data }; if (d.date) d.date = new Date(d.date);
    (collectionsData[c.name] ||= []).push({ slug: path.split('/').pop().replace(/\.md$/, ''), id: path.split('/').pop(), data: d, body });
  };
  const mine = E.targetPath();
  for (const [p, t] of texts) if (p !== mine) { const d = parse(p, t.text); put(p, d, getBody(d)); }
  put(mine, clone(E.data), getBody(E.data));
  Object.values(collectionsData).forEach((l) => l.sort((a, b) => (a.slug < b.slug ? -1 : 1)));
  return { files, collections: collectionsData, mine };
}
const blobData = (f) => new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(f); });

export async function buildHtml(E, target) {
  const [{ render }, data, sh] = await Promise.all([engine(), siteData(E), shell(target.url).catch(() => shell(target.like || '/'))]);
  const slug = data.mine.split('/').pop().replace(/\.md$/, ''), props = {};
  const me = data.collections[E.coll.name]?.find((x) => x.slug === slug);
  if (target.page === 'teacher') props.teacher = me; if (target.page === 'newsItem') props.item = me;
  let html = await render(target.page, target.url, data, props);
  html = html.replace(/<script[^>]+src="\/__preview-script__"[^>]*><\/script>/g, '');
  for (const [p, f] of media.pending) { // 還沒上線的圖片改用本機檔案
    const name = p.split('/').pop(), base = name.replace(/\.[^.]+$/, ''), esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (!html.includes(name) && !html.includes(encodeURIComponent(base))) continue;
    const url = URL.createObjectURL(f);
    html = html.replace(new RegExp(`/_img/${esc(encodeURIComponent(base))}-\\d+\\.webp( \\d+w)?`, 'g'), (m, w) => url + (w || '')).replace(new RegExp(`/images/uploads/${esc(name)}`, 'g'), url);
  }
  // 已存檔但網站還在更新的圖片：壓縮版還沒產生時改讀原檔
  const guard = `<script>document.addEventListener('error',function(e){var t=e.target;if(!t||t.tagName!=='IMG'||t.dataset.pv)return;var m=(t.getAttribute('src')||'').match(/^\\/_img\\/(.+)-\\d+\\.webp$/);if(!m)return;var n=(window.parent.__studioMedia||{})[decodeURIComponent(m[1])];if(!n)return;t.dataset.pv=1;e.stopImmediatePropagation();t.removeAttribute('srcset');t.src=n},true);document.addEventListener('click',function(e){var a=e.target.closest&&e.target.closest('a[href]');if(a&&a.getAttribute('href').charAt(0)!=='#'){e.preventDefault()}},true)</script>`;
  window.__studioMedia = Object.fromEntries([...gh.files().keys()].filter((p) => p.startsWith('public/images/uploads/')).map((p) => [p.split('/').pop().replace(/\.[^.]+$/, ''), gh.rawUrl(p)]));
  return html.replace('<head>', `<head><base href="${location.origin}/">` + guard).replace('</head>', sh.css + '</head>').replace('</body>', sh.js + '</body>');
}

export function openPreview(E) {
  const targets = pagesFor(E); let at = 0, size = innerWidth < 800 ? 'phone' : 'desk', y = 0;
  const stage = h('div', { class: 'pv-stage' }), msg = h('div', { class: 'pv-msg', role: 'status' });
  const close = () => { removeEventListener('resize', fit); wrap.remove(); from?.focus?.(); };
  let frameEl, stamp = 0;
  const fit = () => {
    if (!frameEl) return;
    const w = size === 'phone' ? 390 : Math.max(1280, stage.clientWidth), room = stage.clientWidth - (size === 'phone' ? 24 : 0), k = Math.min(1, room / w), H = stage.clientHeight - (size === 'phone' ? 24 : 0);
    Object.assign(frameEl.style, { width: w + 'px', height: H / k + 'px', transform: `scale(${k})`, marginLeft: size === 'phone' ? Math.max(0, (stage.clientWidth - w * k) / 2) + 'px' : 0 });
  };
  const draw = async () => {
    const me = ++stamp; msg.textContent = '正在產生預覽…'; msg.hidden = false;
    try {
      const t = targets[at], html = await buildHtml(E, t); if (me !== stamp) return;
      y = frameEl?.contentWindow?.scrollY || 0;
      const f = h('iframe', { title: '前台預覽：' + t.label, class: size }); f.srcdoc = html;
      f.addEventListener('load', () => { f.contentWindow.scrollTo(0, y); msg.hidden = true; });
      stage.replaceChildren(f); frameEl = f; fit();
    } catch (e) { msg.textContent = '預覽產生失敗：' + (e.message || e) + '（不影響編輯與發布）'; console.error(e); }
  };
  const bar = h('div', { class: 'pv-bar' });
  const paintBar = () => bar.replaceChildren(h('strong', null, '前台預覽'), targets.length > 1 ? h('div', { class: 'tabs small' }, targets.map((t, i) => h('button', { type: 'button', 'aria-selected': String(i === at), onclick: () => { at = i; y = 0; frameEl = null; paintBar(); draw(); } }, t.label))) : '', h('span', { class: 'grow' }),
    h('div', { class: 'tabs small' }, [['desk', '電腦'], ['phone', '手機']].map(([k, l]) => h('button', { type: 'button', 'aria-selected': String(k === size), onclick: () => { size = k; paintBar(); draw(); } }, l))), iconBtn('close', '關閉預覽', close));
  const wrap = h('div', { class: 'pv', role: 'dialog', 'aria-modal': 'true', 'aria-label': '前台預覽', tabindex: '-1' }, bar, h('p', { class: 'pv-note' }, icon('eye', 16), '這是尚未發布的內容，用正式前台的版面顯示。'), h('div', { class: 'pv-wrap' }, stage, msg));
  const from = trap(wrap, close);
  document.body.append(wrap); paintBar(); wrap.focus(); addEventListener('resize', fit); draw();
}
export { btn, note };
