// 後台自訂元件（教師資料）：分類管理、分類選擇、欄目管理、代表作品封面編輯、自動識別碼
// 前台讀取方式見 src/lib/faculty.ts；兩邊的資料格式與封面計算方式必須一致。
(function () {
  var h = window.h;

  // ── 共用 ──
  function js(v) { return v && typeof v.toJS === 'function' ? v.toJS() : v; }
  function data(entry, path) { return js(entry && entry.getIn(['data'].concat(path))); }
  function uid(p) { return p + Date.now().toString(36) + Math.random().toString(36).slice(2, 5); }
  function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }
  function opt(field, name, d) { var v = field.get(name); return v === undefined || v === null ? d : js(v); }

  var C = { gold: '#a8862f', line: '#d8d8d8', mute: '#666', bad: '#c0392b' };
  function btn(label, onClick, extra) {
    var s = { padding: '6px 12px', minHeight: '36px', border: '1px solid ' + C.line, borderRadius: '4px', background: '#fff', cursor: 'pointer', fontSize: '13px' };
    if (extra && extra.style) for (var k in extra.style) s[k] = extra.style[k];
    return h('button', { type: 'button', onClick: onClick, disabled: extra && extra.disabled, title: extra && extra.title, 'aria-label': extra && extra.aria, style: s }, label);
  }
  function note(text, color) { return h('p', { style: { margin: '6px 0', fontSize: '13px', color: color || C.mute, lineHeight: 1.6 } }, text); }

  // 同一筆「自訂欄目」裡的元件互相找到彼此：以畫面上最接近的共同區塊為準
  var REG = { cat: [], sid: [] };
  function register(list, item) { list.push(item); return function () { var i = list.indexOf(item); if (i >= 0) list.splice(i, 1); }; }
  function nearest(list, node, key) {
    for (var el = node && node.parentElement; el; el = el.parentElement) {
      for (var i = 0; i < list.length; i++) {
        var it = list[i];
        if ((key == null || it.key === key) && it.node && it.node !== node && el.contains(it.node)) return it;
      }
    }
    return null;
  }
  function emit() { window.dispatchEvent(new Event('fac-cat-change')); }

  // 預設分類：與前台 src/lib/faculty.ts 的 DEFAULT_CATS 相同（ID＝原名稱，舊資料直接對得上）
  var DEFAULT_CATS = {
    credits: ['電影與短片', '紀錄片', '影集與電視劇', '網路節目', '廣告與宣傳', '舞台與展演', '音樂', '主持', '其他'],
    papers: ['期刊論文', '研討會論文', '學位論文', '其他'],
  };
  // 還沒調整過分類時：預設分類依資料中第一次出現的順序排（與改版前前台順序相同）
  function catValue(raw, section, always, rows, key) {
    var v = js(raw) || {};
    var defs = (DEFAULT_CATS[section] || []).slice();
    if (rows && rows.length) {
      var seen = [];
      rows.forEach(function (r) { var c = r && typeof r === 'object' ? r[key || 'category'] : ''; if (c && seen.indexOf(c) < 0) seen.push(c); });
      seen.forEach(function (c) { if (defs.indexOf(c) < 0) defs.push(c); }); // 舊資料裡不在預設清單的分類也列進來
      var pos = function (n) { var i = seen.indexOf(n); return i < 0 ? 1000 + defs.indexOf(n) : i; };
      defs.sort(function (a, b) { return pos(a) - pos(b); });
    }
    var items = Array.isArray(v.items) && v.items.length ? v.items : defs.map(function (n) { return { id: n, name: n }; });
    return { enabled: !!always || !!v.enabled, items: items.map(function (c) { return Object.assign({}, c); }) };
  }
  // 已刪除的分類依「移到」轉成新分類；找不到就照原值（舊資料）
  function resolveCat(items, raw) {
    var id = raw || '';
    for (var g = 0; id && g < 20; g++) {
      var c = null;
      for (var i = 0; i < items.length; i++) if (items[i].id === id) c = items[i];
      if (!c) return { id: id, name: id, legacy: true };
      if (!c.deleted) return c;
      id = c.moved_to || '';
    }
    return null;
  }

  // ════════════════════════════════════════
  // 自動識別碼：自訂欄目的穩定 ID（前台錨點、欄目排序都靠它，改標題不會失效）
  // ════════════════════════════════════════
  var AutoId = createClass({
    componentDidMount: function () {
      var self = this;
      if (!this.props.value) this.props.onChange(uid(opt(this.props.field, 'prefix', 's')));
      this.unreg = register(REG.sid, { node: this.node, key: 'sid', get: function () { return self.props.value; } });
    },
    componentWillUnmount: function () { if (this.unreg) this.unreg(); },
    render: function () {
      var self = this;
      return h('div', { className: this.props.classNameWrapper, id: this.props.forID, ref: function (n) { self.node = n; }, style: { padding: '6px 12px' } },
        h('span', { style: { fontSize: '12px', color: C.mute } }, '系統自動產生，不需修改：' + (this.props.value || '產生中…')));
    },
  });

  // ════════════════════════════════════════
  // 分類管理：新增、改名、排序、停用、刪除（刪除前先把資料轉到其他分類）
  // field 選項：section（預設分類）、always（固定啟用）、target（要分類的清單欄位）、key（分類欄位名，預設 category）、nested（放在自訂欄目內）
  // ════════════════════════════════════════
  var CategoryManager = createClass({
    // Decap 預設只在本欄位的值改變時重繪；這些元件要跟著整筆資料（其他欄位、媒體庫選圖）更新
    shouldComponentUpdate: function () { return true; },
    getInitialState: function () { return { drafts: {}, adding: '', addErr: '', del: null, moveTo: '' }; },
    componentDidMount: function () {
      var self = this;
      this.unreg = register(REG.cat, { node: this.node, key: this.props.field.get('name'), get: function () { return self.props.value; } });
    },
    componentDidUpdate: function (prev) { if (prev.value !== this.props.value) emit(); },
    componentWillUnmount: function () { if (this.unreg) this.unreg(); },
    cfg: function () {
      var f = this.props.field;
      return { section: opt(f, 'section', ''), always: !!opt(f, 'always', false), target: opt(f, 'target', ''), key: opt(f, 'key', 'category'), nested: !!opt(f, 'nested', false) };
    },
    value: function () { var c = this.cfg(); return catValue(this.props.value, c.section, c.always, this.targetList(), c.key); },
    commit: function (v) { this.props.onChange({ enabled: v.enabled, items: v.items }); },
    targetList: function () {
      var c = this.cfg();
      if (!c.nested) return data(this.props.entry, [c.target]) || [];
      var sid = nearest(REG.sid, this.node, 'sid');
      var id = sid && sid.get();
      var secs = data(this.props.entry, ['custom_sections']) || [];
      for (var i = 0; i < secs.length; i++) if (secs[i] && secs[i].id === id) return secs[i][c.target] || [];
      return [];
    },
    counts: function (items) {
      var key = this.cfg().key, out = { _none: 0 };
      (this.targetList() || []).forEach(function (row) {
        var raw = row && typeof row === 'object' ? row[key] : '';
        var r = resolveCat(items, raw);
        var id = r ? r.id : '_none';
        out[id] = (out[id] || 0) + 1;
      });
      return out;
    },
    dupName: function (items, name, exceptId) {
      var n = name.trim();
      return items.some(function (c) { return !c.deleted && c.id !== exceptId && (c.name || '').trim() === n; });
    },
    move: function (id, dir) {
      var v = this.value(), list = v.items;
      var live = list.filter(function (c) { return !c.deleted; });
      var i = live.findIndex(function (c) { return c.id === id; }), j = i + dir;
      if (i < 0 || j < 0 || j >= live.length) return;
      var a = list.indexOf(live[i]), b = list.indexOf(live[j]);
      var tmp = list[a]; list[a] = list[b]; list[b] = tmp;
      this.commit(v);
    },
    rename: function (id, name) {
      var drafts = Object.assign({}, this.state.drafts); drafts[id] = name;
      this.setState({ drafts: drafts });
      var v = this.value();
      if (!name.trim() || this.dupName(v.items, name, id)) return; // 不合格先不存，畫面顯示提示
      v.items.forEach(function (c) { if (c.id === id) c.name = name.trim(); });
      this.commit(v);
    },
    toggleHidden: function (id) {
      var v = this.value();
      v.items.forEach(function (c) { if (c.id === id) c.hidden = !c.hidden; });
      this.commit(v);
    },
    add: function () {
      var name = this.state.adding.trim(), v = this.value();
      if (!name) return this.setState({ addErr: '請輸入分類名稱' });
      if (this.dupName(v.items, name)) return this.setState({ addErr: '已經有同名的分類' });
      v.items.push({ id: uid('c'), name: name });
      v.enabled = true;
      this.commit(v);
      this.setState({ adding: '', addErr: '' });
    },
    askDelete: function (id) { this.setState({ del: id, moveTo: '' }); },
    doDelete: function (count) {
      var id = this.state.del, v = this.value(), self = this;
      var cat = v.items.find(function (c) { return c.id === id; });
      if (!cat) return;
      var dest = v.items.find(function (c) { return c.id === self.state.moveTo; });
      var msg = count > 0
        ? '確定刪除分類「' + cat.name + '」？\n其中 ' + count + ' 筆資料會移到「' + (dest ? dest.name : '不分類（只出現在「全部」）') + '」，資料本身不會刪除。'
        : '確定刪除分類「' + cat.name + '」？';
      if (!window.confirm(msg)) return;
      // 保留刪除紀錄（標記＋移到哪裡），舊資料才能正確轉到新分類
      cat.deleted = true;
      cat.moved_to = this.state.moveTo || '';
      delete cat.hidden;
      this.commit(v);
      this.setState({ del: null, moveTo: '' });
    },
    render: function () {
      var self = this, c = this.cfg(), v = this.value();
      var wrap = { className: this.props.classNameWrapper, id: this.props.forID, ref: function (n) { self.node = n; }, style: { padding: '12px' } };
      var head = !c.always && h('label', { style: { display: 'flex', alignItems: 'center', gap: '8px', fontSize: '14px', cursor: 'pointer', minHeight: '36px' } },
        h('input', { type: 'checkbox', checked: v.enabled, onChange: function (e) { v.enabled = e.target.checked; self.commit(v); } }),
        '這個欄目使用分類（前台會出現分類按鈕）');
      if (!v.enabled) return h('div', wrap, head, note('未使用分類時，前台照原本方式依序列出全部資料。'));

      var live = v.items.filter(function (x) { return !x.deleted; });
      var counts = this.counts(v.items);
      var rows = live.map(function (cat, i) {
        var draft = self.state.drafts[cat.id];
        var shown = draft !== undefined ? draft : cat.name;
        var err = !shown.trim() ? '名稱不能空白' : self.dupName(v.items, shown, cat.id) ? '已經有同名的分類' : '';
        var n = counts[cat.id] || 0;
        var deleting = self.state.del === cat.id;
        var others = live.filter(function (x) { return x.id !== cat.id; });
        return h('li', { key: cat.id, style: { borderTop: '1px solid #eee', padding: '8px 0' } },
          h('div', { style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px' } },
            h('input', { type: 'text', value: shown, 'aria-label': '分類名稱', onChange: function (e) { self.rename(cat.id, e.target.value); },
              style: { flex: '1 1 160px', minWidth: 0, padding: '6px 8px', minHeight: '36px', border: '1px solid ' + (err ? C.bad : C.line), borderRadius: '4px', fontSize: '14px', opacity: cat.hidden ? 0.55 : 1 } }),
            h('span', { style: { fontSize: '12px', color: C.mute, minWidth: '44px' } }, n + ' 筆'),
            cat.hidden && h('span', { style: { fontSize: '12px', color: C.bad } }, '已停用'),
            btn('↑', function () { self.move(cat.id, -1); }, { disabled: i === 0, aria: '上移' }),
            btn('↓', function () { self.move(cat.id, 1); }, { disabled: i === live.length - 1, aria: '下移' }),
            btn(cat.hidden ? '啟用' : '停用', function () { self.toggleHidden(cat.id); }, { title: '停用後前台不顯示這個分類按鈕，資料仍出現在「全部」' }),
            btn('刪除', function () { self.askDelete(cat.id); }, { style: { color: C.bad } })),
          err && note(err, C.bad),
          deleting && h('div', { style: { background: '#fdf6ec', border: '1px solid #f0d9b5', borderRadius: '4px', padding: '10px', marginTop: '8px' } },
            n > 0
              ? h('div', null,
                  note('這個分類目前有 ' + n + ' 筆資料。刪除前請選擇要移到哪裡（資料不會被刪除）：', '#8a5a00'),
                  h('select', { value: self.state.moveTo, onChange: function (e) { self.setState({ moveTo: e.target.value }); }, style: { minHeight: '36px', padding: '4px 8px', fontSize: '14px', marginRight: '8px' } },
                    h('option', { value: '' }, '不分類（只出現在「全部」）'),
                    others.map(function (o) { return h('option', { key: o.id, value: o.id }, o.name + (o.hidden ? '（已停用）' : '')); })))
              : note('這個分類沒有資料，可以直接刪除。', '#8a5a00'),
            h('div', { style: { display: 'flex', gap: '8px', marginTop: '8px' } },
              btn('確認刪除', function () { self.doDelete(n); }, { style: { color: '#fff', background: C.bad, borderColor: C.bad } }),
              btn('取消', function () { self.setState({ del: null }); }))));
      });

      return h('div', wrap, head,
        note('分類只影響這位老師。拖曳不方便時用 ↑↓ 排序；「停用」只是前台不顯示按鈕，「刪除」會先請你把資料轉到其他分類。'),
        h('ul', { style: { listStyle: 'none', margin: '6px 0', padding: 0 } }, rows),
        counts._none ? note('另有 ' + counts._none + ' 筆資料沒有分類（只出現在「全部」）。') : null,
        h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '8px' } },
          h('input', { type: 'text', value: this.state.adding, placeholder: '新分類名稱，例如：新聞報導', 'aria-label': '新分類名稱',
            onChange: function (e) { self.setState({ adding: e.target.value, addErr: '' }); },
            onKeyDown: function (e) { if (e.key === 'Enter') { e.preventDefault(); self.add(); } },
            style: { flex: '1 1 200px', minWidth: 0, padding: '6px 8px', minHeight: '36px', border: '1px solid ' + C.line, borderRadius: '4px', fontSize: '14px' } }),
          btn('＋ 新增分類', function () { self.add(); })),
        this.state.addErr && note(this.state.addErr, C.bad));
    },
  });

  // ════════════════════════════════════════
  // 分類選擇：從這位老師的分類清單中挑選（存分類 ID，改名不會失效）
  // field 選項：source（分類管理欄位名）、section、nested
  // ════════════════════════════════════════
  var CategorySelect = createClass({
    // Decap 預設只在本欄位的值改變時重繪；這些元件要跟著整筆資料（其他欄位、媒體庫選圖）更新
    shouldComponentUpdate: function () { return true; },
    componentDidMount: function () {
      var self = this;
      this.onCat = function () { self.forceUpdate(); };
      window.addEventListener('fac-cat-change', this.onCat);
      if (opt(this.props.field, 'nested', false)) setTimeout(this.onCat, 0); // 等同一區塊的分類管理出現
    },
    componentWillUnmount: function () { window.removeEventListener('fac-cat-change', this.onCat); },
    items: function () {
      var f = this.props.field, source = opt(f, 'source', ''), section = opt(f, 'section', '');
      var raw;
      if (opt(f, 'nested', false)) { var m = nearest(REG.cat, this.node, source); raw = m && m.get(); }
      else raw = data(this.props.entry, [source]);
      return catValue(raw, section, true).items;
    },
    render: function () {
      var self = this, items = this.items(), value = this.props.value || '';
      var live = items.filter(function (c) { return !c.deleted; });
      var r = value ? resolveCat(items, value) : null;
      var current = r ? r.id : '';
      var extra = r && r.legacy ? [h('option', { key: '_legacy', value: r.id }, r.name + '（舊分類）')] : [];
      return h('div', { className: this.props.classNameWrapper, id: this.props.forID, ref: function (n) { self.node = n; } },
        h('select', { value: current, onChange: function (e) { self.props.onChange(e.target.value); }, style: { width: '100%', minHeight: '36px', padding: '4px 8px', fontSize: '14px', border: 0, background: 'transparent' } },
          h('option', { value: '' }, '（不分類）'),
          live.map(function (c) { return h('option', { key: c.id, value: c.id }, c.name + (c.hidden ? '（已停用，只出現在「全部」）' : '')); }),
          extra),
        r && value !== r.id && note('原本的分類已刪除，目前歸在「' + r.name + '」。'),
        note('要新增或改名分類，請到這個欄目上方的「分類管理」。'));
    },
  });

  // ════════════════════════════════════════
  // 欄目管理：排序、改名、啟用／停用；列出每個欄目的資料筆數
  // ════════════════════════════════════════
  var DEFAULT_SECTIONS = [
    ['selected', '代表作品'], ['credits', '作品列表'], ['experience', '教學與專業經歷'], ['awards', '獲獎紀錄'],
    ['projects', '產學計畫'], ['papers', '研究論文'], ['teaching', '教學指導'], ['licenses', '專業證照'], ['services', '專業服務'],
  ];
  var SectionManager = createClass({
    // Decap 預設只在本欄位的值改變時重繪；這些元件要跟著整筆資料（其他欄位、媒體庫選圖）更新
    shouldComponentUpdate: function () { return true; },
    defs: function () {
      var e = this.props.entry;
      var works = data(e, ['works']) || [];
      var len = function (k) { return (data(e, [k]) || []).length; };
      var n = {
        selected: works.filter(function (w) { return w && w.featured; }).length, credits: works.length,
        experience: len('experience'), awards: len('awards'), projects: len('projects'), papers: len('papers'),
        teaching: len('teaching'), licenses: len('licenses'), services: len('services'),
      };
      var list = DEFAULT_SECTIONS.map(function (d) { return { id: d[0], title: d[1], count: n[d[0]], kind: '預設' }; });
      (data(e, ['custom_sections']) || []).forEach(function (s, i) {
        if (!s) return;
        var c = (s.entries || []).length + (s.items || []).length + (s.body ? 1 : 0);
        list.push({ id: 'custom:' + (s.id || 'c' + i), title: s.title || '（未命名欄目）', count: c, kind: '自訂', off: !!s.hidden });
      });
      list.push({ id: 'feedback', title: '學生回饋', count: len('feedback'), kind: '預設', note: '顯示在右側欄' });
      return list;
    },
    rows: function () {
      var saved = js(this.props.value) || [];
      var legacy = data(this.props.entry, ['hidden_sections']) || [];
      var defs = this.defs();
      var pos = function (id) { var i = saved.findIndex(function (r) { return r.id === id; }); return i < 0 ? 1000 + defs.findIndex(function (d) { return d.id === id; }) : i; };
      return defs.map(function (d) {
        var r = saved.find(function (x) { return x.id === d.id; });
        return Object.assign({}, d, { custom_title: (r && r.title) || '', hidden: r ? !!r.hidden : legacy.indexOf(d.id) >= 0 });
      }).sort(function (a, b) {
        if (a.id === 'feedback') return 1; if (b.id === 'feedback') return -1;
        return pos(a.id) - pos(b.id);
      });
    },
    commit: function (rows) {
      this.props.onChange(rows.map(function (r) {
        var o = { id: r.id };
        if (r.custom_title && r.custom_title.trim()) o.title = r.custom_title.trim();
        if (r.hidden) o.hidden = true;
        return o;
      }));
    },
    render: function () {
      var self = this, rows = this.rows();
      var main = rows.filter(function (r) { return r.id !== 'feedback'; });
      function swap(i, j) { var a = rows.slice(); var t = a[i]; a[i] = a[j]; a[j] = t; self.commit(a); }
      return h('div', { className: this.props.classNameWrapper, id: this.props.forID, style: { padding: '12px' } },
        note('調整這位老師個人頁下方欄目的順序、名稱與顯示。頁內導覽列會自動跟著變。沒有資料的欄目前台會自動隱藏。'),
        note('個人簡介固定在照片右側，不在這裡排序。要新增欄目，請到下方「其他自訂欄目」按「＋」。'),
        h('ol', { style: { listStyle: 'none', margin: '8px 0 0', padding: 0 } }, rows.map(function (r, i) {
          var isFeedback = r.id === 'feedback';
          return h('li', { key: r.id, style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px', borderTop: '1px solid #eee', padding: '8px 0', opacity: r.hidden ? 0.6 : 1 } },
            h('span', { style: { fontSize: '11px', padding: '2px 6px', borderRadius: '3px', background: r.kind === '自訂' ? '#f5ecd6' : '#eee', color: '#555' } }, r.kind),
            h('input', { type: 'text', value: r.custom_title, placeholder: r.title, 'aria-label': r.title + ' 顯示名稱',
              onChange: function (e) { var a = rows.slice(); a[i] = Object.assign({}, r, { custom_title: e.target.value }); self.commit(a); },
              style: { flex: '1 1 160px', minWidth: 0, padding: '6px 8px', minHeight: '36px', border: '1px solid ' + C.line, borderRadius: '4px', fontSize: '14px' } }),
            h('span', { style: { fontSize: '12px', color: r.count ? C.mute : C.bad, minWidth: '52px' } }, r.count ? r.count + ' 筆' : '無資料'),
            r.hidden && h('span', { style: { fontSize: '12px', color: C.bad } }, '已停用'),
            r.off && h('span', { style: { fontSize: '12px', color: C.bad } }, '欄目內設為隱藏'),
            isFeedback ? h('span', { style: { fontSize: '12px', color: C.mute } }, r.note) : [
              btn('↑', function () { swap(i, i - 1); }, { disabled: i === 0, aria: '上移' }),
              btn('↓', function () { swap(i, i + 1); }, { disabled: i >= main.length - 1, aria: '下移' }),
            ],
            btn(r.hidden ? '啟用' : '停用', function () { var a = rows.slice(); a[i] = Object.assign({}, r, { hidden: !r.hidden }); self.commit(a); }, { title: '停用只影響前台顯示，資料會保留' }));
        })),
        note('名稱欄留空＝使用預設名稱（灰字）。'));
    },
  });

  // ════════════════════════════════════════
  // 代表作品封面：固定直式框（3:4）內自由拖拉、縮放；同圖模糊背景或預設底圖
  // 存成 { src, x, y, zoom, mode, blur, dim }；x、y 是圖片中心在框內的百分比位置，zoom 以「完整顯示」為 1
  // ════════════════════════════════════════
  var FRAME = 220; // 前台模糊程度以 220px 寬的封面為準
  var OK_EXT = /\.(jpe?g|png|webp)$/i;
  var MAX_MB = 15;
  function coverValue(v) {
    v = js(v);
    if (!v) return null;
    if (typeof v === 'string') return { src: v, legacy: true, x: 50, y: 50, zoom: 1, mode: 'blur', blur: 18, dim: 0.55 };
    if (!v.src) return null;
    var num = function (x, d) { x = parseFloat(x); return isFinite(x) ? x : d; };
    return { src: v.src, x: num(v.x, 50), y: num(v.y, 50), zoom: num(v.zoom, 1), mode: v.mode === 'base' ? 'base' : 'blur', blur: num(v.blur, 18), dim: num(v.dim, 0.55) };
  }
  // 新圖片的預設構圖：直式海報自然填滿，橫式圖片完整顯示、由模糊背景補滿
  function defaultsFor(src, w, hgt) {
    var ar = w && hgt ? w / hgt : 1, frame = 3 / 4, zoom = 1;
    if (ar < 1) { var cover = ar < frame ? frame / ar : ar / frame; zoom = cover <= 1.4 ? cover : 1; } // 很細長的圖不強制放大
    return { src: src, x: 50, y: 50, zoom: Math.round(zoom * 100) / 100, mode: 'blur', blur: 18, dim: 0.55 };
  }
  function clean(c) { return { src: c.src, x: Math.round(c.x * 10) / 10, y: Math.round(c.y * 10) / 10, zoom: Math.round(c.zoom * 100) / 100, mode: c.mode, blur: Math.round(c.blur), dim: Math.round(c.dim * 100) / 100 }; }

  function coverFrame(url, c, width, handlers) {
    var bg = 'linear-gradient(to bottom right, rgba(201,168,76,.25), #0a0a0a)';
    var kids = [];
    // 沒有圖片：與前台相同的預設底圖（黑金漸層＋金色場記板圖示）
    if (!url) kids.push(h('img', { key: 'fb', src: '/images/defaults/work-cover-icon.svg', alt: '', draggable: false, style: { position: 'absolute', left: '50%', top: '42%', width: '40%', maxWidth: '104px', transform: 'translate(-50%,-50%)', opacity: 0.7, pointerEvents: 'none' } }));
    if (url && c.legacy) {
      kids.push(h('img', { key: 'l', src: url, alt: '', draggable: false, style: { position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', pointerEvents: 'none' } }));
    } else if (url) {
      if (c.mode === 'blur') kids.push(h('img', { key: 'b', src: url, alt: '', draggable: false, style: { position: 'absolute', left: '-12%', top: '-12%', width: '124%', height: '124%', maxWidth: 'none', objectFit: 'cover', filter: 'blur(' + (c.blur * width / FRAME) + 'px) brightness(' + c.dim + ')', pointerEvents: 'none' } }));
      kids.push(h('img', { key: 'f', src: url, alt: '', draggable: false, style: { position: 'absolute', left: c.x + '%', top: c.y + '%', width: '100%', height: '100%', maxWidth: 'none', objectFit: 'contain', transform: 'translate(-50%,-50%) scale(' + c.zoom + ')', pointerEvents: 'none', userSelect: 'none' } }));
    }
    var props = { style: { position: 'relative', overflow: 'hidden', width: width + 'px', aspectRatio: '3 / 4', background: bg, borderRadius: '3px', flex: 'none', touchAction: handlers ? 'none' : 'auto', cursor: handlers ? 'grab' : 'default' } };
    if (handlers) for (var k in handlers) props[k] = handlers[k];
    return h('div', props, kids);
  }

  var CoverEditor = createClass({
    // Decap 預設只在本欄位的值改變時重繪；這些元件要跟著整筆資料（其他欄位、媒體庫選圖）更新
    shouldComponentUpdate: function () { return true; },
    getInitialState: function () {
      this.controlID = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : uid('cover');
      return { editing: false, draft: null, msg: '', err: '' };
    },
    componentDidUpdate: function () {
      var p = this.props.mediaPaths && this.props.mediaPaths.get(this.controlID);
      if (p && p !== this.handled) {
        this.handled = p;
        this.props.onRemoveInsertedMedia(this.controlID);
        this.useImage(Array.isArray(p) ? p[0] : String(p));
      }
      this.bindWheel();
    },
    componentDidMount: function () { this.bindWheel(); },
    componentWillUnmount: function () {
      if (this.props.onRemoveMediaControl) this.props.onRemoveMediaControl(this.controlID);
      window.removeEventListener('beforeunload', this.guard);
    },
    guard: function (e) { e.preventDefault(); e.returnValue = ''; },
    url: function (path) {
      if (!path) return '';
      try {
        var a = this.props.getAsset(path, this.props.field);
        var u = a && (a.url || String(a));
        if (u && u.indexOf('[object') !== 0) return u;
      } catch (e) { /* 取不到預覽就用原路徑 */ }
      return path;
    },
    useImage: function (path) {
      var self = this;
      if (!OK_EXT.test(path)) { this.setState({ err: '只接受 JPG、PNG、WebP 圖片，請重新選擇。', msg: '' }); return; }
      try {
        var a = this.props.getAsset(path, this.props.field), f = a && a.fileObj;
        if (f && f.size > MAX_MB * 1024 * 1024) { this.setState({ err: '圖片超過 ' + MAX_MB + 'MB，請先縮小再上傳。', msg: '' }); return; }
      } catch (e) { /* 舊圖片沒有檔案資訊 */ }
      var img = new Image();
      var done = function (w, hh) {
        var c = defaultsFor(path, w, hh);
        self.props.onChange(clean(c));
        self.startEdit(c, '已選擇圖片。可以拖拉、縮放調整構圖，完成後按「套用構圖」。');
      };
      img.onload = function () { done(img.naturalWidth, img.naturalHeight); };
      img.onerror = function () { done(0, 0); };
      img.src = this.url(path);
    },
    pick: function () {
      var f = this.props.field;
      this.setState({ err: '' });
      this.props.onOpenMediaLibrary({ controlID: this.controlID, forImage: true, privateUpload: f.get('private'), value: '', allowMultiple: false, config: f.getIn(['media_library', 'config']), field: f });
    },
    remove: function () {
      if (!window.confirm('移除這件作品的封面圖片？（原始圖片檔仍保留在媒體庫，之後可再選回來）')) return;
      this.props.onChange('');
      this.stopEdit();
      this.setState({ msg: '已移除圖片，前台會顯示預設底圖。', err: '' });
    },
    startEdit: function (c, msg) {
      window.addEventListener('beforeunload', this.guard);
      this.setState({ editing: true, draft: Object.assign({}, c, { legacy: false }), msg: msg || '', err: '' });
    },
    stopEdit: function () { window.removeEventListener('beforeunload', this.guard); this.setState({ editing: false, draft: null }); },
    apply: function () { this.props.onChange(clean(this.state.draft)); this.stopEdit(); this.setState({ msg: '構圖已套用。記得按畫面上方的「發布」或「儲存」，才會寫入網站。' }); },
    set: function (patch) { this.setState({ draft: Object.assign({}, this.state.draft, patch) }); },
    reset: function () {
      var self = this, d = this.state.draft, img = new Image();
      img.onload = function () { self.set(defaultsFor(d.src, img.naturalWidth, img.naturalHeight)); };
      img.onerror = function () { self.set(defaultsFor(d.src, 0, 0)); };
      img.src = this.url(d.src);
    },
    bindWheel: function () {
      var el = this.frameEl, self = this;
      if (el === this.wheelEl) return;
      if (this.wheelEl && this.onWheel) this.wheelEl.removeEventListener('wheel', this.onWheel);
      this.wheelEl = el;
      if (!el) return;
      this.onWheel = function (e) {
        e.preventDefault();
        var d = self.state.draft; if (!d) return;
        self.set({ zoom: clamp(d.zoom * Math.exp(-e.deltaY * 0.0015), 0.2, 5) });
      };
      el.addEventListener('wheel', this.onWheel, { passive: false });
    },
    down: function (e) {
      e.preventDefault();
      var self = this, rect = e.currentTarget.getBoundingClientRect();
      var pts = this.pts = this.pts || {};
      pts[e.pointerId] = { x: e.clientX, y: e.clientY };
      var start = Object.assign({}, this.state.draft);
      var ids = Object.keys(pts);
      var startDist = ids.length === 2 ? Math.hypot(pts[ids[0]].x - pts[ids[1]].x, pts[ids[0]].y - pts[ids[1]].y) : 0;
      var sx = e.clientX, sy = e.clientY;
      function move(ev) {
        if (!pts[ev.pointerId]) return;
        pts[ev.pointerId] = { x: ev.clientX, y: ev.clientY };
        var k = Object.keys(pts);
        if (k.length >= 2 && startDist) {
          var dist = Math.hypot(pts[k[0]].x - pts[k[1]].x, pts[k[0]].y - pts[k[1]].y);
          self.set({ zoom: clamp(start.zoom * dist / startDist, 0.2, 5) });
        } else {
          self.set({ x: clamp(start.x + (ev.clientX - sx) / rect.width * 100, -50, 150), y: clamp(start.y + (ev.clientY - sy) / rect.height * 100, -50, 150) });
        }
      }
      function up(ev) {
        delete pts[ev.pointerId];
        if (!Object.keys(pts).length) {
          window.removeEventListener('pointermove', move);
          window.removeEventListener('pointerup', up);
          window.removeEventListener('pointercancel', up);
        }
      }
      if (ids.length === 1) {
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', up);
        window.addEventListener('pointercancel', up);
      } else { start = Object.assign({}, this.state.draft); }
    },
    render: function () {
      var self = this, c = coverValue(this.props.value), d = this.state.draft;
      var wrap = { className: this.props.classNameWrapper, id: this.props.forID, style: { padding: '12px' } };
      var msg = this.state.err ? note(this.state.err, C.bad) : this.state.msg ? note(this.state.msg, '#2e7d32') : null;

      if (!this.state.editing || !d) {
        return h('div', wrap,
          note('代表作品的直式封面。可上傳海報、劇照、截圖（JPG／PNG／WebP）；沒有圖片時前台顯示預設底圖。作品列表的小圖也用這張。'),
          h('div', { style: { display: 'flex', gap: '14px', alignItems: 'flex-start', flexWrap: 'wrap' } },
            coverFrame(c ? this.url(c.src) : '', c || {}, 130),
            h('div', { style: { display: 'flex', flexDirection: 'column', gap: '8px' } },
              btn(c ? '更換圖片' : '上傳／選擇圖片', function () { self.pick(); }),
              c && btn('編輯封面構圖', function () { self.startEdit(c); }),
              c && btn('移除圖片', function () { self.remove(); }, { style: { color: C.bad } }),
              c && c.legacy && note('這張圖片還沒調整過構圖，前台以填滿封面的方式顯示。', C.mute))),
          msg);
      }

      var url = this.url(d.src);
      function slider(label, key, min, max, step, fmt) {
        return h('label', { key: key, style: { display: 'block', margin: '8px 0' } },
          h('span', { style: { display: 'flex', justifyContent: 'space-between', fontSize: '13px', marginBottom: '2px' } }, label, h('b', null, fmt(d[key]))),
          h('input', { type: 'range', min: min, max: max, step: step, value: d[key], 'aria-label': label, style: { width: '100%', minHeight: '28px' },
            onChange: function (ev) { var p = {}; p[key] = parseFloat(ev.target.value); self.set(p); } }));
      }
      var pct = function (n) { return Math.round(n) + '%'; };
      return h('div', wrap,
        note('在大預覽框內按住拖曳移動圖片，滾輪或雙指縮放。圖片可以不填滿封面，露出的部分由背景補上。右邊小圖是手機上的樣子。'),
        h('div', { style: { display: 'flex', gap: '14px', alignItems: 'flex-end', flexWrap: 'wrap' } },
          h('div', { ref: function (n) { self.frameEl = n; } }, coverFrame(url, d, FRAME, { onPointerDown: this.down })),
          coverFrame(url, d, 110)),
        h('div', { style: { maxWidth: '420px', marginTop: '8px' } },
          h('label', { style: { display: 'block', fontSize: '13px', margin: '8px 0' } }, '背景填充：',
            h('select', { value: d.mode, onChange: function (e) { self.set({ mode: e.target.value }); }, style: { minHeight: '34px', marginLeft: '6px', fontSize: '14px' } },
              h('option', { value: 'blur' }, '同圖模糊背景'),
              h('option', { value: 'base' }, '黑金漸層底色'))),
          slider('縮放', 'zoom', 0.2, 5, 0.01, function (n) { return Math.round(n * 100) + '%'; }),
          slider('水平位置', 'x', -50, 150, 0.5, pct),
          slider('垂直位置', 'y', -50, 150, 0.5, pct),
          d.mode === 'blur' && slider('背景模糊', 'blur', 0, 40, 1, function (n) { return Math.round(n); }),
          d.mode === 'blur' && slider('背景亮度', 'dim', 0.2, 1, 0.01, function (n) { return Math.round(n * 100) + '%'; })),
        h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '10px' } },
          btn('套用構圖', function () { self.apply(); }, { style: { background: C.gold, borderColor: C.gold, color: '#fff' } }),
          btn('取消', function () { self.stopEdit(); self.setState({ msg: '已取消，沒有變更。' }); }),
          btn('重設為預設構圖', function () { self.reset(); }),
          btn('更換圖片', function () { self.pick(); })),
        msg);
    },
  });

  CMS.registerWidget('auto-id', AutoId);
  CMS.registerWidget('category-manager', CategoryManager);
  CMS.registerWidget('category-select', CategorySelect);
  CMS.registerWidget('section-manager', SectionManager);
  CMS.registerWidget('cover-editor', CoverEditor);
})();
