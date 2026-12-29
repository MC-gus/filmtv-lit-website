// 版面檢查：水平溢出、觸控目標、文字對比、字級。在目前視窗尺寸下跑主要畫面，回傳問題清單
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const lum = (c) => { const a = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2]; };
const rgb = (s) => { const m = s.match(/[\d.]+/g).map(Number); return { c: m.slice(0, 3), a: m[3] ?? 1 }; };
const bgOf = (el) => { for (let e = el; e; e = e.parentElement) { const b = rgb(getComputedStyle(e).backgroundColor); if (b.a > 0.9) return b.c; } return [255, 255, 255]; };
const vis = (el) => { const r = el.getBoundingClientRect(), s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && el.offsetParent !== null; };
const name = (el) => `${el.tagName.toLowerCase()}.${el.className?.baseVal ?? el.className}「${(el.textContent || el.getAttribute('aria-label') || el.value || '').trim().slice(0, 16)}」`;
export async function check(label) {
  const out = new Set(), W = document.documentElement.clientWidth, touch = W < 861, add = (t) => out.add(`${label} ${t}`);
  if (document.documentElement.scrollWidth > W + 1) add(`水平溢出 ${document.documentElement.scrollWidth}>${W}`);
  const scope = document.querySelector('.overlay .dialog') || document.querySelector('.drawer') || document.body;
  for (const el of scope.querySelectorAll('*')) {
    if (!vis(el) || el.closest('.frame,svg,.pv-stage')) continue;
    const r = el.getBoundingClientRect(), s = getComputedStyle(el);
    if (r.right > W + 2 && !el.closest('.tabs')) add(`超出右側 ${name(el)} ${Math.round(r.right)}`);
    const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (own) {
      if (parseFloat(s.fontSize) < 14) add(`字太小 ${s.fontSize} ${name(el)}`);
      if (!el.closest('[disabled],:disabled,.off') && +s.opacity > 0.9) { const f = lum(rgb(s.color).c), b = lum(bgOf(el)), c = (Math.max(f, b) + 0.05) / (Math.min(f, b) + 0.05); if (c < 4.5) add(`對比不足 ${c.toFixed(2)} ${name(el)}`); }
    }
    if (touch && el.matches('button,a.btn,select,input:not([type=checkbox]):not([type=radio]):not([type=range]),.side a') && Math.min(r.height, el.matches('button.icon') ? r.width : 99) < 40) add(`觸控區過小 ${Math.round(r.width)}×${Math.round(r.height)} ${name(el)}`);
    if (el.matches('button,a[href],input,select,textarea') && !(el.textContent.trim() || el.getAttribute('aria-label') || el.getAttribute('title') || el.labels?.length || el.placeholder)) add(`沒有名稱 ${name(el)}`);
  }
  return [...out];
}
export async function run(themes = ['light', 'dark']) {
  const app = window.__studio.app, res = [], T = '#/collections/faculty/entries/' + encodeURIComponent('連嘉宏');
  const pages = ['#/', '#/collections/faculty', '#/media', T, T + '?s=photo', T + '?s=works', T + '?s=works&t=featured', T + '?s=works&t=cats', T + '?s=works&t=show', T + '?s=projects', T + '?s=papers', T + '?s=licenses', T + '?s=layout', T + '?s=custom', '#/collections/pages/entries/home', '#/collections/pages/entries/facilities', '#/collections/explore/entries/explore_tracks', '#/collections/curriculum_map/entries/114', '#/collections/news/new'];
  for (const t of themes) {
    document.documentElement.dataset.theme = t;
    for (const p of pages) {
      app.drawers.length = 0; document.querySelectorAll('.overlay').forEach((x) => x.remove());
      location.hash = p; await wait(350); res.push(...(await check(`${t} ${p.split('/').slice(2).join('/').replace(/%\w\w/g, '')}`)));
      const b = document.querySelector('.main .rec-main'); if (b && p.includes('/entries/')) { b.click(); await wait(80); res.push(...(await check(`${t} 面板 ${p.split('?')[1] || p}`))); }
    }
  }
  app.drawers.length = 0; document.querySelectorAll('.overlay').forEach((x) => x.remove()); document.body.classList.remove('locked');
  const g = {}; for (const r of res) { const k = r.replace(/^(light|dark) .*? (?=水平|超出|字太|對比|觸控|沒有)/, ''); (g[k] ||= []).push(r.split(' ')[1]); }
  return { 寬: innerWidth, 問題: Object.entries(g).slice(0, 40).map(([k, v]) => `${k} ×${v.length} @${v[0]}`) };
}

// 預覽與正式頁面在同尺寸下逐元素比對位置與大小（結果放在 window.__cmp，因為每頁要等動畫結束）
export async function compare() {
  const W = wait, out = (window.__cmp = []), S = window.__studio;
  const rects = (f) => [...f.contentDocument.querySelectorAll('main *, header *, footer *')].map((e) => { const r = e.getBoundingClientRect(); return e.tagName + [r.x, r.y + f.contentWindow.scrollY, r.width, r.height].map(Math.round).join(); });
  const work = [...S.gh.files().keys()].find((p) => p.startsWith('src/content/works/')).split('/').pop().replace('.md', '');
  const list = [...['連嘉宏', '張俊忠', '吳家綿', '吳禹', '江孟謙', '錢俞安', '陳亮廷'].map((n) => ['faculty/entries/' + n, `/faculty/${n}/`]), ['pages/entries/home', '/'], ['pages/entries/about', '/about/'], ['pages/entries/faculty_page', '/faculty/'], ['pages/entries/facilities', '/facilities/'], ['pages/entries/admission', '/admission/'], ['works/entries/' + work, '/works/'], ['curriculum_map/entries/114', '/curriculum/map/'], ['explore/entries/explore_tracks', '/curriculum/']];
  for (const [h, u] of list) {
    location.hash = '#/collections/' + h; await W(700);
    for (const phone of [0, 1]) {
      document.querySelector('.pv')?.remove(); document.querySelector('[data-k=preview]').click(); await W(200); [...document.querySelectorAll('.pv-bar .tabs')].at(-1).children[phone].click(); await W(1500);
      const f = document.querySelector('.pv iframe'), g = document.createElement('iframe'); g.style.cssText = `position:fixed;left:0;top:0;border:0;visibility:hidden;width:${f.style.width};height:${f.style.height}`; g.src = u; document.body.append(g); await new Promise((r) => { g.onload = r; }); await W(1500);
      const a = rects(f), b = rects(g), i = a.findIndex((x, j) => x !== b[j]); out.push(`${u}${phone ? ' 手機' : ' 電腦'} ${a.length}/${b.length} ${i < 0 && a.length === b.length ? '相同' : `不同 ${a.filter((x, j) => x !== b[j]).length} ${a[i]} vs ${b[i]}`}`); g.remove();
    }
  }
  document.querySelector('.pv')?.remove(); out.push('完成');
}
