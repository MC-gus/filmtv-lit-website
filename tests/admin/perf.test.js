// 新舊後台效能比較：同一瀏覽器、同一份測試資料、同樣的模擬延遲。每個情境各跑 n 次，結果放 window.__perf
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f, ms = 30000) => { const t = performance.now(); for (;;) { let v; try { v = f(); } catch { v = null; } if (v) return v; if (performance.now() - t > ms) throw new Error('逾時 ' + f.toString().slice(0, 80)); await new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); }); if (performance.now() - t > 50) await wait(4); } };
const post = (p, b = {}) => fetch(p, { method: 'POST', body: JSON.stringify(b) }).then((r) => r.json());
const LIEN = encodeURIComponent('連嘉宏');
async function frame(url) { document.getElementById('pf')?.remove(); const f = document.createElement('iframe'); f.id = 'pf'; f.style.cssText = 'position:fixed;left:0;top:0;width:1280px;height:800px;border:0;z-index:999;background:#fff'; f.src = url; document.body.append(f); return f; }
const native = (el, v) => { const p = el.ownerDocument.defaultView; Object.getOwnPropertyDescriptor(el.tagName === 'TEXTAREA' ? p.HTMLTextAreaElement.prototype : p.HTMLInputElement.prototype, 'value').set.call(el, v); el.dispatchEvent(new p.Event('input', { bubbles: true })); };
const paint = (f) => new Promise((r) => setTimeout(r, 0)); // 視窗隱藏時不會觸發 requestAnimationFrame，改量同步工作完成時間
const sides = {
  新版: {
    list: ['/admin/studio/?perf#/collections/faculty', (d) => d.querySelectorAll('.recs .rec').length === 7],
    open: ['/admin/studio/?perf#/collections/faculty/entries/' + LIEN, (d) => d.querySelector('.main input')?.value === '連嘉宏'],
    typing: (d) => d.querySelectorAll('.main input')[1], search: (d) => d.querySelector('.filters input'), searched: (d) => d.querySelectorAll('.recs .rec').length === 1,
  },
  舊版: {
    list: ['/admin/?mock#/collections/faculty', (d) => [...d.querySelectorAll('a[href*="/entries/"]')].length >= 7],
    open: ['/admin/?mock#/collections/faculty/entries/' + LIEN, (d) => [...d.querySelectorAll('input')].some((i) => i.value === '連嘉宏')],
    typing: (d) => { const l = [...d.querySelectorAll('input[type=text]')]; return l[l.findIndex((i) => i.value === '連嘉宏') + 1]; },
  },
};
export async function run(n = 5, ms = 60) {
  const out = (window.__perf = { 狀態: '執行中' }), stat = (a) => { const s = [...a].sort((x, y) => x - y); return `中位 ${Math.round(s[s.length >> 1])}／最慢 ${Math.round(s.at(-1))} ms`; };
  await post('/__delay', { ms });
  for (const [k, s] of Object.entries(sides)) {
    const r = { 列表可操作: [], 開啟最大紀錄: [], 打一個字: [] }; let req = 0, bytes = 0;
    for (let i = 0; i < n; i++) {
      await fetch('/__log'); let t = performance.now(), f = await frame(s.list[0]); await until(() => s.list[1](f.contentDocument)); r.列表可操作.push(performance.now() - t);
      if (i === n - 1) { await wait(800); req = (await fetch('/__log').then((x) => x.json())).length; bytes = f.contentWindow.performance.getEntriesByType('resource').reduce((a, x) => a + (x.decodedBodySize || 0), 0); }
      if (s.search && i === 0) { r.搜尋 = []; for (let j = 0; j < n; j++) { const q = s.search(f.contentDocument); t = performance.now(); native(q, '張俊忠'); await until(() => s.searched(f.contentDocument)); r.搜尋.push(performance.now() - t); native(q, ''); await wait(200); } }
      t = performance.now(); f = await frame(s.open[0]); await until(() => s.open[1](f.contentDocument)); r.開啟最大紀錄.push(performance.now() - t);
      const el = s.typing(f.contentDocument), v = el.value; for (let j = 0; j < 4; j++) { t = performance.now(); native(el, v + '測'.repeat(j + 1)); await paint(); r.打一個字.push(performance.now() - t); await wait(30); } f.contentWindow.onbeforeunload = null;
      if (i === n - 1) out[k + ' 編輯頁'] = { 畫面元素數: f.contentDocument.querySelectorAll('*').length, 頁面高度: Math.max(...[...f.contentDocument.querySelectorAll('*')].slice(0, 400).map((x) => x.scrollHeight)) };
      await wait(700); indexedDB.deleteDatabase('studio-drafts');
    }
    out[k] = { ...Object.fromEntries(Object.entries(r).map(([a, b]) => [a, stat(b)])), 列表API請求數: req, 列表載入量KB: Math.round(bytes / 1024) };
  }
  document.getElementById('pf')?.remove(); await post('/__delay', { ms: 0 }); out.狀態 = '完成';
}
