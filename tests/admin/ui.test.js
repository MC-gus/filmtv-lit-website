// 在測試伺服器的後台頁面裡執行：const t = await import('/__test.js'); await t.run()
// 用真實的點擊、輸入操作介面，再到模擬儲存庫比對實際寫入的差異
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f, what, ms = 6000) => { const t = Date.now(); for (;;) { const v = await f(); if (v) return v; if (Date.now() - t > ms) throw new Error('等不到：' + what); await wait(25); } };
const post = (p, b = {}) => fetch(p, { method: 'POST', body: JSON.stringify(b) }).then((r) => r.json()), diff = () => fetch('/__diff').then((r) => r.json());
const app = () => window.__studio.app, E = () => app().entry;
const ok = (c, m) => { if (!c) throw new Error(m); };
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m}：得到 ${JSON.stringify(a)?.slice(0, 200)}，預期 ${JSON.stringify(b)?.slice(0, 200)}`); };
const byText = (t, s = 'button,a', r = document) => $$(s, r).find((x) => x.textContent.trim() === t && x.offsetParent !== null);
const click = async (t, s, r) => { const b = typeof t === 'string' ? await until(() => byText(t, s, r), '按鈕「' + t + '」') : t; ok(!b.disabled, '按鈕停用中：' + t); b.focus(); b.click(); await wait(30); };
const type = (el, v) => { el.focus(); el.value = v; el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); };
const dlg = () => $$('.overlay:not(.over-side)').at(-1);
const dclick = async (t) => { await until(dlg, '對話框'); await click(t, 'button', dlg()); };
const drawer = () => $$('.drawer').at(-1);
const field = (label, r = document) => { const l = $$('label,legend', r).find((x) => x.textContent.replace('必填', '').trim() === label); ok(l, '找不到欄位：' + label); return l.htmlFor ? document.getElementById(l.htmlFor) : l.closest('fieldset'); };
const clearDrafts = () => new Promise((r) => { const q = indexedDB.open('studio-drafts', 1); q.onupgradeneeded = () => q.result.createObjectStore('d'); q.onsuccess = () => { const t = q.result.transaction('d', 'readwrite'); t.objectStore('d').clear(); t.oncomplete = () => { q.result.close(); r(); }; }; });
async function open(hash) { // 每個案例都從乾淨狀態開始
  clearTimeout(E()?.dt); app().entry = null; $('.toasts')?.replaceChildren();
  await wait(30); await clearDrafts();
  for (const o of $$('.overlay,.pv')) o.remove();
  app().drawers.length = 0; document.body.classList.remove('locked');
  let a0 = 0; await until(() => { if (location.hash !== '#/' && Date.now() - a0 > 700) { a0 = Date.now(); location.hash = '#/'; } return $('h1')?.textContent === '後台首頁'; }, '首頁', 60000); app().entry = null;
  let at = 0; await until(() => { const on = location.hash === hash || (hash.includes('?from') && location.hash.startsWith('#/collections')); if (!on && Date.now() - at > 700) { at = Date.now(); location.hash = hash; } return on; }, hash, 60000); await wait(60);
  if (hash.includes('/entries/') || hash.includes('/new')) await until(() => E(), '開啟 ' + hash, 40000); else await until(() => $('h1')?.textContent !== '後台首頁', hash);
  await wait(60);
}
const T = (n, s, t) => `#/collections/faculty/entries/${encodeURIComponent(n)}?s=${s}${t ? '&t=' + t : ''}`;
const publish = async () => { await click($('[data-k=publish]')); await until(dlg, '發布確認'); if (!byText('發布', 'button', dlg())) throw new Error('無法發布：' + dlg().textContent); await dclick('發布'); await until(() => E() && !E().saving && (E().status === 'saved' || E().status === 'failed' || E().status === 'conflict'), '發布完成', 15000); };
const reset = async () => { await post('/__reset'); await window.__studio.gh.sync(); };
const changedLines = (d) => d.diff.split('\n').filter((l) => /^[+-](?![+-]{2} )/.test(l));

export const cases = {
  async 全部資料開啟每一區不產生變更() {
    await reset(); const files = [...window.__studio.gh.files().keys()], n = { 筆: 0, 區: 0, 項目: 0 };
    const cfgs = [['faculty', 'src/content/faculty'], ['mentors', 'src/content/mentors'], ['works', 'src/content/works'], ['curriculum_map', 'src/data/curriculum-map']];
    const list = cfgs.flatMap(([c, d]) => files.filter((f) => f.startsWith(d + '/') && /\.(md|json)$/.test(f)).map((f) => [c, f.split('/').pop().replace(/\.\w+$/, '')]));
    ['site', 'home', 'about', 'faculty_page', 'facilities', 'admission'].forEach((x) => list.push(['pages', x])); ['explore_hero', 'explore_years', 'explore_tracks'].forEach((x) => list.push(['explore', x]));
    for (const [c, s] of list) {
      await open(`#/collections/${c}/entries/${encodeURIComponent(s)}`); n.筆++;
      for (const a of $$('.side-body a').slice(1).map((x) => x.getAttribute('href'))) {
        let at = 0; await until(() => { if (Date.now() - at > 700 && $('.side-body a.on')?.getAttribute('href') !== a) { at = Date.now(); location.hash = a; } return $('.side-body a.on')?.getAttribute('href') === a; }, a, 40000); await wait(10); n.區++;
        for (const t of $$('.main .tabs button').map((x) => x.dataset.k)) { $(`[data-k="${t}"]`).click(); await wait(5); }
        $('[data-k=tablist]')?.click();
        for (const b of $$('.main .recs .rec-main').slice(0, 4)) { const k = b.dataset.k; $(`[data-k="${k}"]`).click(); await until(drawer, '編輯面板'); n.項目++; [...app().drawers].reverse(); await click('完成', 'button', drawer()); }
      }
      if (E().dirty) { const str = E().changes(); throw new Error(`${c}/${s} 只開啟就被判定有修改：${JSON.stringify(str)}`); }
    }
    eq((await diff()).commits, 0, '沒有寫入'); return n;
  },
  async 連嘉宏筆數與來源相同() { await open(T('連嘉宏', 'projects')); const d = E().data; eq([d.projects.length, d.papers.length, d.licenses.length, d.services.length, d.works.length], [28, 26, 5, 8, 30], '筆數'); ok($('.rec-info').textContent.includes('共 28'), '畫面筆數'); eq($$('.recs .rec').length, 28, '列出筆數'); },
  async 只改一欄只動一行() {
    await reset(); await open(T('張俊忠', 'basic')); const f = field('職稱'); type(f, f.value + '（測試）'); ok(document.activeElement === f, '打字時焦點不跑掉'); await publish();
    const d = await diff(); eq(d.commits, 1, 'commit 數'); eq(changedLines(d).length, 2, '差異行數'); await open(T('張俊忠', 'basic')); ok(field('職稱').value.endsWith('（測試）'), '重開後保留');
  },
  async 同名不同年作品分開處理() {
    await reset(); await open(T('張俊忠', 'works')); const same = E().data.works.filter((w) => w.title.includes('全國運動會')); eq(same.length, 2, '全國運動會筆數');
    type($('.filters input'), '全國運動會'); await until(() => $$('.recs .rec').length === 2, '搜尋結果 2 筆');
    $$('.rec-main')[1].click(); await until(drawer, '面板'); type(field('老師職務', drawer()), '測試職務'); await click('完成', 'button', drawer());
    const w = E().data.works.filter((x) => x.title.includes('全國運動會')); ok(w[1].role === '測試職務' && w[0].role !== '測試職務', '只改到第二筆'); eq(E().changes().map((c) => c.text), ['修改 1 筆'], '摘要');
    ok($('.filters input').value === '全國運動會', '篩選保留'); await click($('[data-k=undo]')); ok(!E().dirty, '復原後無變更');
  },
  async 批次改分類隱藏移動刪除可復原() {
    await reset(); await open(T('張俊忠', 'works')); const before = JSON.stringify(E().data.works);
    for (const i of [0, 1, 2, 3, 4]) $$('.pick')[i].click(); ok($('.bulk').textContent.includes('已選 5 筆'), '選取數');
    await click('改分類', 'button', $('.bulk')); const s = $('select', dlg()); const to = s.options[s.options.length - 1].value; type(s, to); await dclick('套用');
    eq(E().data.works.slice(0, 5).map((w) => w.category), Array(5).fill(to), '前五筆分類'); eq(JSON.stringify(E().data.works.slice(5)), JSON.stringify(JSON.parse(before).slice(5)), '其餘不變');
    await click($('[data-k=undo]')); eq(JSON.stringify(E().data.works), before, '一次復原整批'); await click($('[data-k=redo]')); eq(E().data.works[4].category, to, '重做'); await click($('[data-k=undo]'));
    for (const i of [0, 1]) $$('.pick')[i].click(); await click('隱藏', 'button', $('.bulk')); await dclick('隱藏'); eq(E().data.works.filter((w) => w.hidden).length, 2, '隱藏兩筆'); await click($('[data-k=undo]'));
    const t = E().data.works.map((w) => w.title + w.year); for (const i of [0, 1]) $$('.pick')[i].click(); await click('移動', 'button', $('.bulk')); type($('select', dlg()), 'end'); await dclick('移動'); eq(E().data.works.map((w) => w.title + w.year), [...t.slice(2), t[0], t[1]], '移到最後'); await click($('[data-k=undo]'));
    for (const i of [0, 1]) $$('.pick')[i].click(); await click('刪除', 'button', $('.bulk')); ok(dlg().textContent.includes('全國運動會') || $$('.names li', dlg()).length === 2, '列出影響項目'); await dclick('取消'); eq(JSON.stringify(E().data.works), before, '取消不影響');
    await click('刪除', 'button', $('.bulk')); await dclick('刪除'); eq(E().data.works.length, JSON.parse(before).length - 2, '刪除兩筆'); await click($('[data-k=undo]')); eq(JSON.stringify(E().data.works), before, '全部復原'); ok(!E().dirty, '無變更');
  },
  async 篩選改變清除看不到的勾選() { await open(T('張俊忠', 'works')); $$('.pick').forEach((x) => x.click()); type($('.filters input'), '全國運動會'); await until(() => $$('.recs .rec').length === 2, '搜尋'); ok($('.bulk').textContent.includes('已選 2 筆'), '只剩看得到的 2 筆'); ok($('.toasts').textContent.includes('取消勾選'), '有提示'); },
  async 星號設為代表作與排序() {
    await open(T('張俊忠', 'works')); const c0 = E().data.works.filter((w) => w.featured).length, star = $('.rec .star'); await click(star); eq(E().data.works.filter((w) => w.featured).length, c0 + 1, '代表作 +1');
    $('[data-k=tabfeatured]').click(); await until(() => $$('.covers li').length === c0 + 1, '代表作分頁'); const order = E().data.works.map((w) => w.title); if (c0) { await click($$('.covers [aria-label="往後移"]')[0]); eq(E().data.works.map((w) => w.title), order, '作品清單順序不變'); eq(Math.min(...E().data.works.filter((w) => w.featured).map((w) => w.featured_order)), 1, '代表作順序'); }
  },
  async 分類新增改名排序停用合併刪除() {
    await reset(); await open(T('張俊忠', 'works', 'cats')); const n0 = E().data.works.map((w) => w.title);
    type($('[data-k^="newcat-"]'), '測試分類'); await click('新增分類'); const key = E().fields.find((f) => f.target === 'works' || f.name === 'works_categories' || f.name === 'credits_categories')?.name || Object.keys(E().data).find((k) => E().data[k]?.items); const items = () => E().data[key].items;
    const mine = items().find((c) => c.name === '測試分類'); ok(mine, '已新增'); type($(`[data-k="cat${mine.id}"]`), '改名分類'); ok(items().find((c) => c.id === mine.id).name === '改名分類', '改名'); type($(`[data-k="cat${mine.id}"]`), items()[0].name); ok(items().find((c) => c.id === mine.id).name === '改名分類', '重複名稱不接受'); $(`[data-k="cat${mine.id}"]`).blur();
    await click($(`[data-k="cat${mine.id}u"]`)); eq(items().filter((c) => !c.deleted).at(-2).id, mine.id, '上移'); eq(E().data.works.map((w) => w.title), n0, '作品順序不受影響');
    const row = () => $(`[data-k="cat${mine.id}"]`).closest('li'); await click($('.menu>button', row())); await click('停用', 'button', row()); ok(items().find((c) => c.id === mine.id).hidden, '停用'); await click($('.menu>button', row())); await click('啟用', 'button', row()); ok(!items().find((c) => c.id === mine.id).hidden, '啟用');
    const used = items().find((c) => E().data.works.some((w) => w.category === c.id)); const li = $(`[data-k="cat${used.id}"]`).closest('li'), cnt = E().data.works.filter((w) => w.category === used.id).length; await click($('.menu>button', li)); await click('刪除…', 'button', li); ok(dlg().textContent.includes(cnt + ' 筆'), '顯示筆數'); type($('select', dlg()), mine.id); await dclick('移轉並刪除');
    eq(E().data.works.length, n0.length, '作品沒有少'); ok($(`[data-k="cat${mine.id}"]`).closest('li').textContent.includes(cnt + ' 筆'), '已移轉到新分類'); await publish(); await open(T('張俊忠', 'works', 'cats')); ok($(`[data-k="cat${mine.id}"]`), '重開後保留');
  },
  async 自訂欄目新增內含分類與項目() {
    await reset(); await open(T('陳亮廷', 'custom')); await click($('[data-k$=":custom_sectionsadd"]')); const d = drawer(); type($('input[type=text]', d), '測試欄目'); await wait(20);
    const add = $$('button', d).filter((b) => b.dataset.k?.endsWith('entriesadd'))[0]; ok(add, '巢狀清單新增鈕'); await click(add); eq($$('.drawer').length, 2, '第二層面板'); type($('input[type=text]', drawer()), '第一筆'); await click('完成', 'button', drawer()); eq(E().data.custom_sections[0].entries[0].title, '第一筆', '巢狀項目'); await click('完成', 'button', drawer());
    location.hash = T('陳亮廷', 'layout'); await until(() => $(`[data-k="seccustom:${E().data.custom_sections[0].id}"]`), '頁面設定列出自訂欄目'); await click($(`[data-k="seccustom:${E().data.custom_sections[0].id}u"]`)); ok(E().data.section_layout.length > 5, '寫入排序'); eq(E().data.section_layout.at(-1).id, 'feedback', '學生回饋固定最後'); await publish(); eq(E().status, 'saved', '發布');
  },
  async 編輯面板關閉時三選一() {
    await open(T('張俊忠', 'works')); const t0 = E().data.works[0].title; $('.rec-main').click(); await until(drawer, '面板'); type($('input[type=text]', drawer()), '改名了'); await click($('[aria-label="關閉"]', drawer())); await dclick('繼續編輯'); ok(drawer(), '仍在編輯'); await click($('[aria-label="關閉"]', drawer())); await dclick('放棄修改'); ok(!drawer(), '已關閉'); eq(E().data.works[0].title, t0, '已放棄'); ok(!E().dirty, '無變更');
  },
  async 離開頁面三選一且草稿可恢復() {
    await open(T('吳禹', 'basic')); const f = field('職稱'), v = f.value; type(f, '草稿測試'); location.hash = '#/collections/faculty'; await until(dlg, '離開提示'); await dclick('取消'); ok(E() && field('職稱').value === '草稿測試', '取消＝留在原處'); location.hash = '#/collections/faculty'; await dclick('保留並離開'); await until(() => $('h1')?.textContent === '師資資料', '列表');
    location.hash = T('吳禹', 'basic'); await dclick('恢復上次內容'); await until(() => E(), '開啟'); eq(field('職稱').value, '草稿測試', '已恢復'); location.hash = '#/collections/faculty'; await dclick('放棄修改'); await until(() => $('h1')?.textContent === '師資資料', '列表'); location.hash = T('吳禹', 'basic'); await until(() => E(), '開啟'); eq(field('職稱').value, v, '放棄後回到線上版');
  },
  async 返回列表保留搜尋() { await open('#/collections/faculty'); await until(() => $$('.recs .rec').length === 7, '7 位老師'); type($('.filters input'), '張俊忠'); await until(() => $$('.recs .rec').length === 1, '篩選'); await click($('.rec-main')); await until(() => E(), '開啟'); history.back(); await until(() => $('h1')?.textContent === '師資資料' && $$('.recs .rec').length === 1, '返回後仍是篩選結果'); eq($('.filters input').value, '張俊忠', '搜尋字'); type($('.filters input'), ''); await wait(150); },
  async 必填空白擋下並可跳轉() {
    await reset(); await open(T('張俊忠', 'works')); $('.rec-main').click(); await until(drawer, '面板'); type($('input[type=text]', drawer()), ''); await click('完成', 'button', drawer()); location.hash = T('張俊忠', 'basic'); await wait(80); await click($('[data-k=publish]')); await until(dlg, '錯誤提示'); ok(dlg().textContent.includes('需要修正'), '列出錯誤'); await click($('.names button', dlg())); await until(drawer, '跳到該筆作品'); ok($('.side-body .red'), '導覽標示'); ok($('.error', drawer()), '欄位標示'); eq((await diff()).commits, 0, '沒有寫入');
  },
  async 不同欄位的他人修改自動合併() {
    await reset(); await open(T('張俊忠', 'basic')); const f = field('職稱'), old = f.value; type(f, '我的職稱'); await post('/__other', { path: 'src/content/faculty/張俊忠.md', from: 'name: 張俊忠', to: 'name: 張俊忠\ninstagram: https://instagram.com/other' }); await publish(); eq(E().status, 'conflict', '偵測到衝突'); await until(dlg, '合併視窗'); ok(dlg().textContent.includes('自動合併'), '說明'); await dclick('合併到編輯畫面'); eq([E().data.title, E().data.instagram], ['我的職稱', 'https://instagram.com/other'], '兩邊都保留'); await publish(); eq(E().status, 'saved', '再次發布'); ok(old, ''); const d = await diff(); ok(d.diff.includes('instagram') && d.diff.includes('我的職稱'), '都寫入');
  },
  async 同一欄位衝突可選擇() {
    await reset(); await open(T('張俊忠', 'basic')); const old = E().data.name; type(field('姓名'), '張俊忠甲'); await post('/__other', { path: 'src/content/faculty/張俊忠.md', from: 'name: ' + old, to: 'name: 張俊忠乙' }); await publish(); await until(dlg, '衝突視窗'); ok(dlg().textContent.includes('張俊忠甲') && dlg().textContent.includes('張俊忠乙'), '並列兩版'); $$('input[value=theirs]', dlg())[0].click(); await dclick('合併到編輯畫面'); eq(E().data.name, '張俊忠乙', '採用線上版'); ok(!E().dirty, '與線上相同');
  },
  async 斷線與伺服器錯誤可重試() {
    await reset(); await open(T('張俊忠', 'basic')); type(field('職稱'), '重試測試');
    await post('/__fault', { match: '/git/trees', status: 0 }); await post('/__fault', { match: 'POST /repos', status: 502 }); await publish(); eq(E().status, 'failed', '失敗狀態'); ok($('.status').textContent.includes('失敗'), '狀態列如實顯示'); eq(E().data.title, '重試測試', '內容保留'); eq((await diff()).commits, 0, '沒有寫入一半'); await post('/__fault', { match: 'zzz' });
    for (let i = 0; i < 4 && E().status !== 'saved'; i++) { await click('重試', 'button', $('.toasts')); await until(() => !E().saving, '重試'); await wait(100); } eq(E().status, 'saved', '重試成功'); eq((await diff()).commits, 1, '只有一次寫入');
  },
  async 寫入成功但回應遺失不會重複() { await reset(); await open(T('張俊忠', 'basic')); type(field('職稱'), '回應遺失'); await post('/__fault', { match: 'PATCH', status: 0, after: true }); await publish(); eq(E().status, 'saved', '判斷為已寫入'); eq((await diff()).commits, 1, '沒有重複'); },
  async 連按兩次發布只寫一次() { await reset(); await post('/__delay', { ms: 80 }); await open(T('張俊忠', 'basic')); type(field('職稱'), '連點'); await click($('[data-k=publish]')); const b = byText('發布', 'button', dlg()); b.click(); b.click(); E().publish(() => {}); await until(() => E().status === 'saved', '完成', 15000); await wait(300); eq((await diff()).commits, 1, 'commit 數'); await post('/__delay', { ms: 0 }); },
  async 登入過期保留內容() { await reset(); await open(T('張俊忠', 'basic')); type(field('職稱'), '過期測試'); await post('/__fault', { match: 'GET', status: 401 }); await publish(); await until(() => dlg()?.textContent.includes('重新登入'), '提示登入'); await dclick('稍後'); eq(E().data.title, '過期測試', '內容保留'); },
  async 只讀帳號不能修改() {
    app().canWrite = false; try { await open(T('張俊忠', 'basic')); ok($('.banner'), '提示'); ok(field('職稱').disabled, '欄位停用'); ok($('[data-k=publish]').disabled, '不能發布'); } finally { app().canWrite = true; }
    await reset(); await open(T('張俊忠', 'basic')); await post('/__perm', { push: false }); type(field('職稱'), '無權限'); await publish(); eq(E().status, 'failed', '伺服器端拒絕'); ok($('.toasts').textContent.includes('權限'), '說明原因'); eq((await diff()).commits, 0, '沒有寫入'); await post('/__perm', { push: true });
  },
  async 上傳圖片隨發布一次寫入() {
    await reset(); await open('#/collections/works/entries/' + encodeURIComponent([...window.__studio.gh.files().keys()].find((p) => p.startsWith('src/content/works/')).split('/').pop().replace('.md', ''))); location.hash = $$('.side-body a').at(-1).getAttribute('href'); await wait(100); const c = document.createElement('canvas'); c.width = 900; c.height = 300; c.getContext('2d').fillRect(0, 0, 900, 300); const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
    const orig = HTMLInputElement.prototype.click; HTMLInputElement.prototype.click = function () { if (this.type !== 'file') return orig.call(this); const dt = new DataTransfer(); dt.items.add(new File([blob], 'Test Upload.PNG', { type: 'image/png' })); this.files = dt.files; this.onchange?.(); }; try { await click($$('button').find((b) => /上傳圖片|更換（上傳）/.test(b.textContent))); await wait(100); } finally { HTMLInputElement.prototype.click = orig; }
    ok(JSON.stringify(E().data).includes('/images/uploads/test-upload.png'), '檔名轉換'); await post('/__fault', { match: 'POST /repos', status: 500 }); await publish(); eq(E().status, 'failed', '上傳失敗'); eq((await diff()).commits, 0, '沒寫入'); await click('重試', 'button', $('.toasts')); await until(() => E().status === 'saved', '重試成功', 9000); const d = await diff(); eq(d.commits, 1, '圖片與內容同一次寫入'); ok(d.diff.includes('uploads/test-upload.png'), '圖片已寫入');
  },
  async 取景裁切數值不變與重設() {
    await open(T('張俊忠', 'photo')); await click($$('button').find((x) => x.textContent === '調整取景')); await until(dlg, '取景'); await dclick('套用取景'); ok(!E().dirty, '只開啟取景再套用，不產生變更'); await click($$('button').find((x) => x.textContent === '調整取景')); await until(dlg, '取景'); const m = $('.frame.main', dlg()); m.focus(); for (let i = 0; i < 3; i++) m.dispatchEvent(new KeyboardEvent('keydown', { key: '+', bubbles: true })); await dclick('套用取景'); ok(E().dirty, '鍵盤縮放有效');
  },
  async 新增消息並預覽發布刪除() {
    await reset(); await open('#/collections/news/new'); type(field('標題'), '測試消息'); const s = $$('select', $('.main')).find((x) => x.options.length > 1); if (s && !s.value) type(s, s.options[1].value); const sum = $$('.main label').find((l) => l.textContent.includes('摘要')); type(document.getElementById(sum.htmlFor), '摘要內容');
    const md = $('textarea.md') || (location.hash = '#/collections/news/new?s=' + [...$$('.side-body a')].at(-1).href.split('s=')[1], await wait(100), $('textarea.md')); type(md, '## 小標\n\n**粗體**內容'); await click($('[data-k=preview]')); const f = await until(() => $('.pv iframe'), '預覽', 15000); await until(() => f.contentDocument?.querySelector('article'), '文章', 15000); ok(f.contentDocument.querySelector('h1').textContent.includes('測試消息') && f.contentDocument.querySelector('article strong'), '內文以前台模板顯示'); await click($('[aria-label="關閉預覽"]'));
    await publish(); await until(() => location.hash.includes('/entries/'), '轉到正式網址'); const d = await diff(); ok(d.diff.includes('src/content/news/'), '寫入新檔'); await click($('.top .menu>button')); await click('刪除整筆資料…', 'button', $('.top')); await until(dlg, '確認'); await click('永久刪除', 'button', dlg()); ok(dlg(), '沒輸入名稱不能刪'); type($('input', dlg()), '測試消息'); await dclick('永久刪除'); await until(() => $('h1')?.textContent === '最新消息', '回列表'); eq((await diff()).diff, '', '刪除後與起點相同');
  },
  async 複製課程屆別與重複擋下() {
    await reset(); const y = [...window.__studio.gh.files().keys()].filter((p) => p.startsWith('src/data/curriculum-map/')).map((p) => p.split('/').pop().replace('.json', '')).sort(); await open(`#/collections/curriculum_map/new?from=${y.at(-1)}`); location.hash = $$('.side-body a').find((x) => x.textContent.includes('屆別')).getAttribute('href'); await wait(100); const f = $$('.main input').find((x) => /入學|年度|學年/.test($(`label[for="${x.id}"]`)?.textContent || '')); type(f, y[0]); await click($('[data-k=publish]')); await until(dlg, '擋下'); await click($$('button', dlg()).at(-1)); await until(() => dlg()?.textContent.includes('已經存在') || !dlg(), ''); if (dlg()) await dclick('知道了'); type(f.isConnected ? f : document.getElementById(f.id), '199'); await publish(); eq(E().status, 'saved', '新屆別'); ok((await diff()).diff.includes('curriculum-map/199.json'), '新檔'); eq(E().data.published || false, false, '預設不公開');
  },
  async 歷史版本載入後才發布() { await reset(); await open(T('張俊忠', 'basic')); type(field('職稱'), '第二版'); await publish(); await click($('.top .menu>button')); await click('歷史版本', 'button', $('.top')); await until(() => dlg() && $$('.line', dlg()).length > 1, '版本清單'); await click($$('button', dlg()).find((b) => b.textContent === '載入')); await until(() => E().data.title !== '第二版', '載入舊版'); eq((await diff()).commits, 1, '載入不寫入'); await publish(); eq((await diff()).diff, '', '發布後回到起點'); },
  async 媒體庫使用位置與保護() { await reset(); await open('#/media'); await until(() => $$('.media-item').length >= 11, '11 個檔案'); let used = 0; for (const b of $$('.media-item')) { b.click(); await until(dlg, '檔案內容'); if (dlg().textContent.includes('使用中的位置')) used++; if (used === 1 && dlg().textContent.includes('使用中的位置')) { await dclick('刪除檔案'); await until(() => dlg()?.textContent.includes('正在使用中'), '保護'); await dclick('知道了'); } else await dclick('關閉'); } ok(used > 0, '有引用'); eq((await diff()).commits, 0, '沒有刪除'); return { 使用中: used }; },
  async 每位老師預覽都能產生() { for (const n of ['連嘉宏', '張俊忠', '吳家綿', '吳禹', '江孟謙', '錢俞安', '陳亮廷']) { await open(T(n, 'basic')); await click($('[data-k=preview]')); const f = await until(() => $('.pv iframe'), n, 15000); await until(() => f.contentDocument?.querySelector('main h1'), n, 15000); ok(f.contentDocument.querySelector('main').textContent.includes(n), n + ' 內容'); } },
};
export async function run(only) {
  const out = []; if (window.confirm) window.onbeforeunload = null;
  for (const [n, f] of Object.entries(cases)) { if (only && !n.includes(only)) continue; const t = performance.now(); try { const r = await f(); out.push(`通過 ${n} ${Math.round(performance.now() - t)}ms ${r ? JSON.stringify(r) : ''}`); } catch (e) { out.push(`失敗 ${n}：${e.stack.split('\n').slice(0, 5).map((x) => x.trim().replace(/https?:\S+\?\d+/, '')).join(' ')}`); } }
  await reset(); return out.join('\n');
}
