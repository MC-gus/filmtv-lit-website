// 招生探索頁互動：相簿切換（含讀不到的照片自動跳過）、專業領域與課程切換、照片放大檢視
const reduce = matchMedia('(prefers-reduced-motion: reduce)');

type G = { el: HTMLElement; imgs: HTMLImageElement[]; i: number; timer?: number; paused: boolean; go: (n: number, dir?: number) => void };
const galleries = new Map<HTMLElement, G>();

function valid(img: HTMLImageElement) { return !img.dataset.bad; }

function initGallery(el: HTMLElement) {
  const imgs = [...el.querySelectorAll<HTMLImageElement>('.cg-img')];
  const dots = [...el.querySelectorAll<HTMLElement>('.cg-dots span')];
  const count = el.querySelector<HTMLElement>('.cg-count b');
  const g: G = { el, imgs, i: 0, paused: false, go: () => {} };

  const sync = () => {
    imgs.forEach((im, k) => im.classList.toggle('on', k === g.i));
    dots.forEach((d, k) => d.classList.toggle('on', k === g.i));
    if (count) count.textContent = String(imgs.filter(valid).indexOf(imgs[g.i]) + 1);
    el.dispatchEvent(new CustomEvent('cg:change', { bubbles: true, detail: { caption: imgs[g.i]?.dataset.caption || '' } }));
  };
  // 往指定方向找下一張讀得到的照片
  g.go = (n: number, dir = 1) => {
    if (!imgs.some(valid)) return;
    let k = ((n % imgs.length) + imgs.length) % imgs.length;
    for (let t = 0; t < imgs.length && !valid(imgs[k]); t++) k = (((k + dir) % imgs.length) + imgs.length) % imgs.length;
    g.i = k;
    sync();
  };
  const refresh = () => {
    const ok = imgs.filter(valid);
    dots.forEach((d, k) => (d.hidden = !valid(imgs[k])));
    if (!ok.length) {
      // 全部讀不到：恢復保底圖示，拿掉切換控制
      el.classList.remove('cg-has', 'cg-zoom');
      el.querySelectorAll('.cg-nav,.cg-dots,.cg-count,.cg-pause,.cg-open').forEach((n) => n.remove());
      stop();
      return;
    }
    if (ok.length < 2) el.querySelectorAll<HTMLElement>('.cg-nav,.cg-dots,.cg-count,.cg-pause').forEach((n) => (n.hidden = true));
    const total = el.querySelector('.cg-count');
    if (total?.lastChild) total.lastChild.textContent = ` / ${ok.length}`;
    if (!valid(imgs[g.i])) g.go(g.i + 1, 1);
    else sync();
  };
  imgs.forEach((im) => {
    const bad = () => { if (im.dataset.bad) return; im.dataset.bad = '1'; im.remove(); refresh(); };
    im.addEventListener('error', bad, { once: true });
    if (im.complete && im.naturalWidth === 0 && im.getAttribute('src')) bad();
  });

  el.querySelector('[data-cg-prev]')?.addEventListener('click', (e) => { e.stopPropagation(); g.go(g.i - 1, -1); hold(); });
  el.querySelector('[data-cg-next]')?.addEventListener('click', (e) => { e.stopPropagation(); g.go(g.i + 1, 1); hold(); });

  // 觸控／滑鼠左右滑動
  let sx = 0, sy = 0, down = false;
  el.addEventListener('pointerdown', (e) => { if ((e.target as HTMLElement).closest('button:not(.cg-open)')) return; down = true; sx = e.clientX; sy = e.clientY; });
  el.addEventListener('pointerup', (e) => {
    if (!down) return;
    down = false;
    const dx = e.clientX - sx, dy = e.clientY - sy;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.2 && imgs.filter(valid).length > 1) {
      el.dataset.swiped = '1';
      setTimeout(() => delete el.dataset.swiped, 50);
      g.go(g.i + (dx < 0 ? 1 : -1), dx < 0 ? 1 : -1);
      hold();
    }
  });
  el.addEventListener('pointercancel', () => (down = false));

  // 自動輪播（後台開啟才有；尊重「減少動態效果」設定，滑鼠移入或聚焦時暫停）
  const pauseBtn = el.querySelector<HTMLButtonElement>('[data-cg-pause]');
  function stop() { if (g.timer) clearInterval(g.timer); g.timer = undefined; }
  function start() {
    stop();
    if (!el.hasAttribute('data-autoplay') || reduce.matches || g.paused || imgs.filter(valid).length < 2) return;
    g.timer = window.setInterval(() => { if (!document.hidden) g.go(g.i + 1, 1); }, 5000);
  }
  function hold() { if (g.timer) start(); }
  if (el.hasAttribute('data-autoplay')) {
    if (reduce.matches) { g.paused = true; pauseBtn?.setAttribute('aria-pressed', 'true'); if (pauseBtn) { pauseBtn.textContent = '▶'; pauseBtn.setAttribute('aria-label', '播放輪播'); } }
    pauseBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      g.paused = !g.paused;
      pauseBtn.setAttribute('aria-pressed', String(g.paused));
      pauseBtn.textContent = g.paused ? '▶' : 'Ⅱ';
      pauseBtn.setAttribute('aria-label', g.paused ? '播放輪播' : '暫停輪播');
      g.paused ? stop() : start();
    });
    el.addEventListener('pointerenter', stop);
    el.addEventListener('pointerleave', start);
    el.addEventListener('focusin', stop);
    el.addEventListener('focusout', start);
    start();
  }

  el.querySelector('[data-cg-open]')?.addEventListener('click', (e) => { e.stopPropagation(); if (!el.dataset.swiped) openLightbox(g); });
  galleries.set(el, g);
}

// ── 放大檢視 ──
const lb = document.getElementById('cg-lightbox') as HTMLDialogElement | null;
let lbG: G | null = null, lbI = 0, lbReturn: HTMLElement | null = null;
function lbList() { return lbG ? lbG.imgs.filter(valid) : []; }
function lbShow() {
  if (!lb) return;
  const list = lbList(); if (!list.length) return;
  lbI = ((lbI % list.length) + list.length) % list.length;
  const im = list[lbI], big = lb.querySelector('img')!, cap = lb.querySelector('figcaption')!;
  big.src = im.dataset.full || im.currentSrc || im.src;
  big.alt = im.alt;
  cap.textContent = im.dataset.caption || '';
  cap.hidden = !im.dataset.caption;
  lb.querySelector('.lb-count')!.textContent = list.length > 1 ? `${lbI + 1} / ${list.length}` : '';
  lb.querySelectorAll<HTMLElement>('.lb-nav').forEach((b) => (b.hidden = list.length < 2));
}
function openLightbox(g: G) {
  if (!lb || typeof lb.showModal !== 'function') return;
  lbG = g; lbI = lbList().indexOf(g.imgs[g.i]); lbReturn = document.activeElement as HTMLElement;
  lbShow();
  lb.showModal();
  document.documentElement.style.overflow = 'hidden';
}
if (lb) {
  const step = (d: number) => { lbI += d; lbShow(); };
  lb.querySelector('.lb-close')?.addEventListener('click', () => lb.close());
  lb.querySelector('.lb-prev')?.addEventListener('click', () => step(-1));
  lb.querySelector('.lb-next')?.addEventListener('click', () => step(1));
  lb.addEventListener('click', (e) => { if (e.target === lb) lb.close(); });
  lb.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft') step(-1); if (e.key === 'ArrowRight') step(1); });
  lb.querySelector('img')?.addEventListener('error', () => { const im = lbList()[lbI]; if (im) { im.dispatchEvent(new Event('error')); } if (!lbList().length) lb.close(); else lbShow(); });
  let sx = 0;
  lb.addEventListener('pointerdown', (e) => (sx = e.clientX));
  lb.addEventListener('pointerup', (e) => { const dx = e.clientX - sx; if (Math.abs(dx) > 50) step(dx < 0 ? 1 : -1); });
  lb.addEventListener('close', () => {
    document.documentElement.style.overflow = '';
    if (lbG && lbI >= 0) { const list = lbList(); if (list[lbI]) lbG.go(lbG.imgs.indexOf(list[lbI])); }
    lbReturn?.focus();
  });
}

document.querySelectorAll<HTMLElement>('[data-cg]').forEach(initGallery);

// 相簿進入畫面附近時，預先載入其餘照片：切換不用等，讀不到的照片也能提早排除
const warm = (el: Element) => el.querySelectorAll<HTMLImageElement>('.cg-img[loading="lazy"]').forEach((im) => (im.loading = 'eager'));
if ('IntersectionObserver' in window) {
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { warm(e.target); io.unobserve(e.target); } }), { rootMargin: '200px' });
  galleries.forEach((g) => { if (g.imgs.length > 1) io.observe(g.el); });
}

// 課程照片說明跟著目前照片更新（沒有說明就隱藏）
document.addEventListener('cg:change', (e) => {
  const show = (e.target as HTMLElement).closest('[data-show]');
  const cap = show?.querySelector<HTMLElement>('[data-cap]');
  if (!cap) return;
  const text = (e as CustomEvent).detail.caption as string;
  cap.textContent = text;
  cap.hidden = !text;
});

// ── 專業領域 → 代表性課程 → 課程照片 ──
const cards = [...document.querySelectorAll<HTMLElement>('.track[data-track]')];
const panels = [...document.querySelectorAll<HTMLElement>('[data-panel]')];

function selectCourse(panel: HTMLElement, id: string | null) {
  const btns = [...panel.querySelectorAll<HTMLElement>('[data-course]')];
  if (!id) id = btns[0]?.dataset.course ?? null;
  btns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.course === id)));
  panel.querySelectorAll<HTMLElement>('[data-show]').forEach((s) => {
    const on = s.dataset.show === id;
    s.hidden = !on;
    if (on) s.querySelectorAll<HTMLElement>('[data-cg]').forEach((el) => galleries.get(el)?.go(0));
  });
}
function selectTrack(id: string, scroll: boolean) {
  cards.forEach((c) => {
    const on = c.dataset.track === id;
    c.classList.toggle('is-on', on);
    c.querySelector('.track-btn')?.setAttribute('aria-expanded', String(on));
  });
  let target: HTMLElement | null = null;
  panels.forEach((p) => {
    const on = p.dataset.panel === id;
    p.hidden = !on;
    if (on) { target = p; selectCourse(p, null); } // 換領域時一律回到該領域第一門課，不殘留上一個領域的照片
  });
  if (scroll && target) {
    const r = (target as HTMLElement).getBoundingClientRect();
    if (r.top < 90 || r.top > innerHeight * 0.75) (target as HTMLElement).scrollIntoView({ behavior: reduce.matches ? 'auto' : 'smooth', block: 'start' });
  }
}
cards.forEach((c) => {
  const id = c.dataset.track!;
  c.querySelector('.track-btn')?.addEventListener('click', () => selectTrack(id, true));
  // 點圖片區（切換鈕以外）也能選取領域；滑動切換照片時不觸發
  c.querySelector('.art')?.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    if (t.closest('button') || t.closest('[data-swiped]')) return;
    selectTrack(id, true);
  });
});
panels.forEach((p) => {
  p.querySelectorAll<HTMLElement>('[data-course]').forEach((b) => b.addEventListener('click', () => selectCourse(p, b.dataset.course!)));
});
