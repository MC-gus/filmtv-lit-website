// 後台自訂元件（招生課程探索頁）：相簿編輯器 gallery-editor
// 每張照片存成 { src, alt, caption, x, y, zoom, mx, my, mzoom }，原圖不裁切；
// 前台讀法見 src/lib/gallery.ts，顯示方式（object-fit:cover＋object-position＋scale）兩邊必須一致。
// 另外：全後台清單的 × 刪除鈕加上確認視窗。
(function () {
  var h = window.h;
  function js(v) { return v && typeof v.toJS === 'function' ? v.toJS() : v; }
  function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }
  function opt(field, name, d) { var v = field.get(name); return v === undefined || v === null ? d : js(v); }
  function uid(p) { return p + Date.now().toString(36) + Math.random().toString(36).slice(2, 5); }
  function ratioNum(r) { var m = String(r || '16/9').split('/'); var a = parseFloat(m[0]), b = parseFloat(m[1]); return a > 0 && b > 0 ? a / b : 16 / 9; }

  var OK_EXT = /\.(jpe?g|png|webp)$/i, MAX_MB = 15;
  var C = { gold: '#a8862f', line: '#d8d8d8', mute: '#666', bad: '#c0392b', ok: '#2e7d32' };
  function btn(label, onClick, extra) {
    extra = extra || {};
    var s = { padding: '6px 11px', minHeight: '34px', border: '1px solid ' + C.line, borderRadius: '4px', background: '#fff', cursor: 'pointer', fontSize: '13px' };
    if (extra.style) for (var k in extra.style) s[k] = extra.style[k];
    return h('button', { type: 'button', onClick: onClick, disabled: extra.disabled, title: extra.title, 'aria-label': extra.aria, style: s }, label);
  }
  function note(text, color) { return h('p', { style: { margin: '6px 0', fontSize: '13px', color: color || C.mute, lineHeight: 1.6 } }, text); }

  function norm(p) {
    p = p || {};
    var o = { src: String(p.src || ''), alt: String(p.alt || ''), caption: String(p.caption || ''), x: clamp(+p.x || (p.x === 0 ? 0 : 50), 0, 100), y: clamp(+p.y || (p.y === 0 ? 0 : 50), 0, 100), zoom: clamp(+p.zoom || 1, 1, 4) };
    if (p.mx !== undefined && p.mx !== null && p.mx !== '') { o.mx = clamp(+p.mx, 0, 100); o.my = clamp(+p.my, 0, 100); o.mzoom = clamp(+p.mzoom || 1, 1, 4); }
    return o;
  }
  function round(o) {
    var r = { src: o.src, alt: o.alt, caption: o.caption, x: Math.round(o.x * 10) / 10, y: Math.round(o.y * 10) / 10, zoom: Math.round(o.zoom * 100) / 100 };
    if (o.mx !== undefined) { r.mx = Math.round(o.mx * 10) / 10; r.my = Math.round(o.my * 10) / 10; r.mzoom = Math.round(o.mzoom * 100) / 100; }
    return r;
  }

  // 單張圖片（image-editor）存成文字：「路徑」或「路徑#crop=左右,上下,縮放[;手機左右,手機上下,手機縮放]」
  // 舊資料（純路徑）不用轉換；前台讀法見 src/lib/photo.ts 的 pic()
  function fromStr(v) {
    v = js(v);
    if (!v || typeof v !== 'string') return [];
    var i = v.indexOf('#crop='), o = { src: i >= 0 ? v.slice(0, i) : v };
    if (i >= 0) {
      var parts = v.slice(i + 6).split(';'), a = parts[0].split(',').map(parseFloat), b = (parts[1] || '').split(',').map(parseFloat);
      o.x = a[0]; o.y = a[1]; o.zoom = a[2];
      if (b.length === 3 && b.every(isFinite)) { o.mx = b[0]; o.my = b[1]; o.mzoom = b[2]; }
    }
    return [norm(o)];
  }
  function toStr(arr) {
    var o = arr[0] && round(arr[0]);
    if (!o || !o.src) return '';
    var plain = o.x === 50 && o.y === 50 && o.zoom === 1 && o.mx === undefined;
    return plain ? o.src : o.src + '#crop=' + [o.x, o.y, o.zoom].join(',') + (o.mx !== undefined ? ';' + [o.mx, o.my, o.mzoom].join(',') : '');
  }

  // 取景預覽：與前台 .cg-img 完全相同的 CSS
  function frame(url, x, y, z, width, ratio, handlers, label) {
    var kids = [];
    if (url) kids.push(h('img', { key: 'i', src: url, alt: '', draggable: false, style: { position: 'absolute', inset: 0, width: '100%', height: '100%', maxWidth: 'none', objectFit: 'cover', objectPosition: x + '% ' + y + '%', transform: 'scale(' + z + ')', transformOrigin: x + '% ' + y + '%', pointerEvents: 'none', userSelect: 'none' } }));
    if (label) kids.push(h('span', { key: 'l', style: { position: 'absolute', left: '6px', top: '5px', fontSize: '11px', padding: '1px 6px', background: 'rgba(0,0,0,.6)', color: '#f0d9aa', borderRadius: '3px' } }, label));
    var props = { style: { position: 'relative', overflow: 'hidden', width: width + 'px', height: Math.round(width / ratio) + 'px', background: 'radial-gradient(ellipse at center,#584124,#1b1815 75%)', borderRadius: '3px', flex: 'none', touchAction: handlers ? 'none' : 'auto', cursor: handlers ? 'grab' : 'default' } };
    if (handlers) for (var k in handlers) props[k] = handlers[k];
    return h('div', props, kids);
  }

  var Gallery = createClass({
    shouldComponentUpdate: function () { return true; },
    getInitialState: function () {
      this.controlID = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : uid('gal');
      this.sizes = {};
      return { edit: -1, draft: null, tab: 'd', msg: '', err: '', busy: '', replace: -1, dragFrom: -1 };
    },
    single: function () { return this.props.field.get('widget') === 'image-editor'; },
    list: function () { if (this.single()) return fromStr(this.props.value); var v = js(this.props.value); return Array.isArray(v) ? v.map(norm) : []; },
    commit: function (arr) { this.props.onChange(this.single() ? toStr(arr) : arr.map(round)); },
    ratio: function () { return ratioNum(opt(this.props.field, 'ratio', '16/9')); },
    mratio: function () { return ratioNum(opt(this.props.field, 'mratio', opt(this.props.field, 'ratio', '16/9'))); },
    url: function (path) {
      if (!path) return '';
      try { var a = this.props.getAsset(path, this.props.field); var u = a && (a.url || String(a)); if (u && u.indexOf('[object') !== 0) return u; } catch (e) { /* 用原路徑 */ }
      return path;
    },
    componentDidMount: function () { this.bindWheel(); },
    componentDidUpdate: function () {
      var p = this.props.mediaPaths && this.props.mediaPaths.get(this.controlID);
      if (p && p !== this.handled) {
        this.handled = p;
        this.props.onRemoveInsertedMedia(this.controlID);
        this.addPaths([].concat(js(p)).map(String));
      }
      this.bindWheel();
    },
    componentWillUnmount: function () {
      if (this.props.onRemoveMediaControl) this.props.onRemoveMediaControl(this.controlID);
      window.removeEventListener('beforeunload', this.guard);
    },
    guard: function (e) { e.preventDefault(); e.returnValue = ''; },
    say: function (msg, err) { this.setState({ msg: err ? '' : msg, err: err ? msg : '' }); },

    // 新增／更換照片
    addPaths: function (paths) {
      var good = paths.filter(function (p) { return OK_EXT.test(p); });
      if (!good.length) { this.say('只接受 JPG、PNG、WebP 圖片。', true); return; }
      var arr = this.list(), r = this.state.replace;
      if (this.single()) {
        this.commit([norm({ src: good[0] })]);
        this.setState({ replace: -1 });
        this.say((arr.length ? '已更換圖片，取景已重設。' : '已加入圖片。') + '記得按上方「發布」才會寫入網站。');
        return;
      }
      if (r >= 0 && arr[r]) {
        arr[r] = norm({ src: good[0], alt: arr[r].alt, caption: arr[r].caption });
        this.commit(arr);
        this.setState({ replace: -1 });
        this.say('已更換第 ' + (r + 1) + ' 張照片，取景已重設。');
        return;
      }
      good.forEach(function (p) { arr.push(norm({ src: p })); });
      this.commit(arr);
      this.say('已加入 ' + good.length + ' 張照片' + (good.length < paths.length ? '（' + (paths.length - good.length) + ' 個檔案格式不符，已略過）' : '') + '。記得按上方「發布」才會寫入網站。');
    },
    library: function (replaceIndex) {
      var f = this.props.field;
      this.setState({ replace: replaceIndex == null ? -1 : replaceIndex, err: '' });
      this.props.onOpenMediaLibrary({ controlID: this.controlID, forImage: true, privateUpload: f.get('private'), value: '', allowMultiple: replaceIndex == null && !this.single(), config: f.getIn(['media_library', 'config']), field: f });
    },
    upload: function (files, replaceIndex) {
      var self = this, list = Array.prototype.slice.call(files || []);
      if (!list.length) return;
      var bad = [], ok = [];
      list.forEach(function (f) {
        if (!OK_EXT.test(f.name)) bad.push(f.name + '（格式不符）');
        else if (f.size > MAX_MB * 1048576) bad.push(f.name + '（超過 ' + MAX_MB + 'MB）');
        else ok.push(f);
      });
      if (!ok.length) { this.say('沒有可上傳的圖片：' + bad.join('、'), true); return; }
      var done = [], i = 0;
      this.setState({ replace: replaceIndex == null ? -1 : replaceIndex });
      function next() {
        if (i >= ok.length) {
          self.setState({ busy: '' });
          if (done.length) self.addPaths(done);
          if (bad.length) self.say('部分檔案未上傳：' + bad.join('、') + (done.length ? '；其餘 ' + done.length + ' 張已加入。' : ''), true);
          return;
        }
        var f = ok[i];
        self.setState({ busy: '處理中 ' + (i + 1) + ' / ' + ok.length + '：' + f.name });
        Promise.resolve(self.props.onPersistMedia(f, { field: self.props.field })).then(function (res) {
          var p = res && res.payload && (res.payload.path || (res.payload.file && res.payload.file.path));
          if (p) done.push('/images/uploads/' + String(p).split('/').pop());
          else bad.push(f.name + '（上傳失敗）');
        }).catch(function () { bad.push(f.name + '（上傳失敗）'); }).then(function () { i++; next(); });
      }
      next();
    },
    pickFiles: function (replaceIndex) {
      var self = this, inp = document.createElement('input');
      inp.type = 'file'; inp.accept = '.jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp'; inp.multiple = replaceIndex == null && !this.single();
      inp.onchange = function () { self.upload(inp.files, replaceIndex); };
      inp.click();
    },

    // 清單操作
    move: function (from, to) {
      var arr = this.list();
      if (to < 0 || to >= arr.length || from === to) return;
      var it = arr.splice(from, 1)[0]; arr.splice(to, 0, it);
      this.commit(arr);
      if (this.state.edit >= 0) this.stopEdit();
    },
    remove: function (i) {
      var arr = this.list();
      if (this.single() ? !window.confirm('移除這張圖片？\n（原始圖片檔仍保留在媒體庫，之後可以從媒體庫再選回來）') : !window.confirm('刪除第 ' + (i + 1) + ' 張照片？\n（原始圖片檔仍保留在媒體庫；刪光照片時前台會自動顯示預設圖示）')) return;
      arr.splice(i, 1);
      this.commit(arr);
      if (this.state.edit >= 0) this.stopEdit();
      this.say(this.single() ? '已移除圖片。' + opt(this.props.field, 'empty_note', '') : arr.length ? '已刪除。' : '已刪除全部照片，前台會顯示預設圖示。');
    },
    setField: function (i, key, val) { var arr = this.list(); arr[i][key] = val; this.commit(arr); },

    // 取景編輯
    startEdit: function (i) {
      var p = this.list()[i], self = this;
      if (!p) return;
      window.addEventListener('beforeunload', this.guard);
      this.setState({ edit: i, tab: 'd', draft: Object.assign({ split: p.mx !== undefined }, p, p.mx === undefined ? { mx: p.x, my: p.y, mzoom: p.zoom } : {}), msg: '', err: '' });
      if (!this.sizes[p.src]) {
        var img = new Image();
        img.onload = function () { self.sizes[p.src] = [img.naturalWidth, img.naturalHeight]; self.forceUpdate(); };
        img.src = this.url(p.src);
      }
    },
    stopEdit: function () { window.removeEventListener('beforeunload', this.guard); this.setState({ edit: -1, draft: null }); },
    apply: function () {
      var d = this.state.draft, arr = this.list(), i = this.state.edit;
      var o = { src: d.src, alt: arr[i].alt, caption: arr[i].caption, x: d.x, y: d.y, zoom: d.zoom };
      if (d.split) { o.mx = d.mx; o.my = d.my; o.mzoom = d.mzoom; }
      arr[i] = o;
      this.commit(arr);
      this.stopEdit();
      this.say('取景已套用。記得按上方「發布」才會寫入網站。');
    },
    keys: function () { return this.state.tab === 'm' ? ['mx', 'my', 'mzoom'] : ['x', 'y', 'zoom']; },
    set: function (patch) {
      var d = Object.assign({}, this.state.draft, patch);
      if (!d.split) { d.mx = d.x; d.my = d.y; d.mzoom = d.zoom; }
      this.setState({ draft: d });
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
        var k = self.keys(), p = {};
        p[k[2]] = clamp(d[k[2]] * Math.exp(-e.deltaY * 0.0015), 1, 4);
        self.set(p);
      };
      el.addEventListener('wheel', this.onWheel, { passive: false });
    },
    down: function (e) {
      e.preventDefault();
      var self = this, rect = e.currentTarget.getBoundingClientRect(), k = this.keys();
      var pts = this.pts = this.pts || {};
      pts[e.pointerId] = { x: e.clientX, y: e.clientY };
      var start = Object.assign({}, this.state.draft), ids = Object.keys(pts);
      var startDist = ids.length === 2 ? Math.hypot(pts[ids[0]].x - pts[ids[1]].x, pts[ids[0]].y - pts[ids[1]].y) : 0;
      var sx = e.clientX, sy = e.clientY, size = this.sizes[start.src];
      function overflow() {
        var W = rect.width, H = rect.height, z = self.state.draft[k[2]];
        if (!size) return [W * (z - 1) || W, H * (z - 1) || H];
        var s = Math.max(W / size[0], H / size[1]);
        return [size[0] * s * z - W, size[1] * s * z - H];
      }
      function move(ev) {
        if (!pts[ev.pointerId]) return;
        pts[ev.pointerId] = { x: ev.clientX, y: ev.clientY };
        var ks = Object.keys(pts), p = {};
        if (ks.length >= 2 && startDist) {
          var dist = Math.hypot(pts[ks[0]].x - pts[ks[1]].x, pts[ks[0]].y - pts[ks[1]].y);
          p[k[2]] = clamp(start[k[2]] * dist / startDist, 1, 4);
        } else {
          var o = overflow();
          p[k[0]] = o[0] > 1 ? clamp(start[k[0]] - (ev.clientX - sx) / o[0] * 100, 0, 100) : start[k[0]];
          p[k[1]] = o[1] > 1 ? clamp(start[k[1]] - (ev.clientY - sy) / o[1] * 100, 0, 100) : start[k[1]];
        }
        self.set(p);
      }
      function up(ev) {
        delete pts[ev.pointerId];
        if (!Object.keys(pts).length) { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); }
      }
      if (ids.length === 1) { window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up); }
    },

    renderEditor: function (p) {
      var self = this, d = this.state.draft, url = this.url(d.src), m = this.state.tab === 'm', k = this.keys();
      var R = this.ratio(), MR = this.mratio(), big = m ? MR : R;
      var W = Math.min(440, Math.round((big >= 1 ? 440 : 300 * big)));
      function slider(label, key, min, max, step, fmt) {
        return h('label', { key: key, style: { display: 'block', margin: '6px 0' } },
          h('span', { style: { display: 'flex', justifyContent: 'space-between', fontSize: '13px' } }, label, h('b', null, fmt(d[key]))),
          h('input', { type: 'range', min: min, max: max, step: step, value: d[key], 'aria-label': label, style: { width: '100%', minHeight: '28px' }, onChange: function (ev) { var o = {}; o[key] = parseFloat(ev.target.value); self.set(o); } }));
      }
      var pct = function (n) { return Math.round(n) + '%'; };
      var tabBtn = function (id, label) { return btn(label, function () { self.setState({ tab: id }); }, { style: self.state.tab === id ? { background: '#222', color: '#fff', borderColor: '#222' } : {} }); };
      return h('div', { style: { border: '1px solid ' + C.gold, borderRadius: '6px', padding: '12px', margin: '6px 0 12px', background: '#fffdf7' } },
        h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' } },
          tabBtn('d', '電腦版取景'), tabBtn('m', '手機版取景'),
          h('label', { style: { fontSize: '13px', marginLeft: '8px' } },
            h('input', { type: 'checkbox', checked: !!d.split, onChange: function (e) { var on = e.target.checked; var nd = Object.assign({}, d, { split: on }); if (!on) { nd.mx = d.x; nd.my = d.y; nd.mzoom = d.zoom; } self.setState({ draft: nd, tab: on ? 'm' : 'd' }); } }),
            ' 手機版另外設定取景')),
        note(m && !d.split ? '目前手機版沿用電腦版的取景。勾選「手機版另外設定取景」才能單獨調整。' : '在預覽框內按住拖曳選擇要顯示的範圍，滾輪或雙指縮放。照片一定會填滿展示框，不會露出空白。'),
        h('div', { style: { display: 'flex', gap: '14px', alignItems: 'flex-end', flexWrap: 'wrap' } },
          h('div', { ref: function (n) { self.frameEl = (m && !d.split) ? null : n; } },
            frame(url, d[k[0]], d[k[1]], d[k[2]], W, big, (m && !d.split) ? null : { onPointerDown: this.down }, m ? '手機版' : '電腦版')),
          frame(url, m ? d.x : d.mx, m ? d.y : d.my, m ? d.zoom : d.mzoom, m ? Math.min(160, Math.round(110 * R)) : Math.max(70, Math.round(110 * MR)), m ? R : MR, null, m ? '電腦版' : '手機版')),
        (!m || d.split) && h('div', { style: { maxWidth: '440px', marginTop: '6px' } },
          slider('縮放', k[2], 1, 4, 0.01, function (n) { return Math.round(n * 100) + '%'; }),
          slider('水平位置（左 ↔ 右）', k[0], 0, 100, 0.5, pct),
          slider('垂直位置（上 ↕ 下）', k[1], 0, 100, 0.5, pct)),
        h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '8px' } },
          btn('套用取景', function () { self.apply(); }, { style: { background: C.gold, borderColor: C.gold, color: '#fff' } }),
          btn('取消', function () { self.stopEdit(); self.say('已取消，沒有變更。'); }),
          btn('重設取景', function () { var o = {}; o[k[0]] = 50; o[k[1]] = 50; o[k[2]] = 1; self.set(o); })));
    },

    renderSingle: function () {
      var self = this, arr = this.list(), p = arr[0], R = this.ratio(), editing = this.state.edit === 0;
      var wrap = { className: this.props.classNameWrapper, id: this.props.forID, style: { padding: '12px' } };
      var msg = this.state.err ? note(this.state.err, C.bad) : this.state.msg ? note(this.state.msg, C.ok) : null;
      var empty = opt(this.props.field, 'empty_note', '');
      return h('div', wrap,
        p ? h('div', null,
          h('div', { style: { display: 'flex', gap: '12px', alignItems: 'flex-start', flexWrap: 'wrap' } },
            frame(self.url(p.src), p.x, p.y, p.zoom, R >= 1 ? 200 : Math.round(150 * R), R),
            h('div', { style: { flex: '1 1 200px', display: 'grid', gap: '6px', alignContent: 'start' } },
              note(p.src.split('/').pop() + (p.mx !== undefined ? '（手機版另外設定取景）' : '')),
              h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '6px' } },
                btn('調整取景', function () { editing ? self.stopEdit() : self.startEdit(0); }, { style: editing ? { borderColor: C.gold } : {} }),
                btn('更換（上傳）', function () { self.pickFiles(0); }, { disabled: !!self.state.busy }),
                btn('從媒體庫選擇', function () { self.library(0); }),
                btn('移除', function () { self.remove(0); }, { style: { color: C.bad } })))),
          editing && self.renderEditor(p))
        : h('div', null,
          note('目前沒有圖片。' + empty),
          h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '8px' } },
            btn('＋ 上傳圖片', function () { self.pickFiles(); }, { style: { borderColor: C.gold }, disabled: !!this.state.busy }),
            btn('從媒體庫選擇', function () { self.library(); }))),
        this.state.busy && note(this.state.busy, C.gold),
        note('接受 JPG、PNG、WebP，' + MAX_MB + 'MB 以內，網站會自動壓縮。原圖完整保留，取景只記錄位置與縮放，隨時可重新調整；預覽框比例與前台相同。'),
        msg);
    },

    render: function () {
      if (this.single()) return this.renderSingle();
      var self = this, arr = this.list(), R = this.ratio();
      var fallback = opt(this.props.field, 'fallback', '預設圖示');
      var wrap = { className: this.props.classNameWrapper, id: this.props.forID, style: { padding: '12px' } };
      var msg = this.state.err ? note(this.state.err, C.bad) : this.state.msg ? note(this.state.msg, C.ok) : null;
      var rows = arr.map(function (p, i) {
        var editing = self.state.edit === i;
        var input = function (key, ph) {
          return h('input', { type: 'text', value: p[key], placeholder: ph, 'aria-label': ph, maxLength: 200, onChange: function (e) { self.setField(i, key, e.target.value); }, style: { width: '100%', minHeight: '32px', padding: '4px 8px', border: '1px solid ' + C.line, borderRadius: '4px', fontSize: '13px', boxSizing: 'border-box' } });
        };
        return h('div', { key: p.src + i },
          h('div', {
            draggable: !editing,
            onDragStart: function (e) { self.setState({ dragFrom: i }); e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', String(i)); } catch (x) { /* IE */ } },
            onDragOver: function (e) { if (self.state.dragFrom >= 0) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; } },
            onDrop: function (e) { e.preventDefault(); var f = self.state.dragFrom; self.setState({ dragFrom: -1 }); if (f >= 0) self.move(f, i); },
            onDragEnd: function () { self.setState({ dragFrom: -1 }); },
            style: { display: 'flex', gap: '10px', alignItems: 'flex-start', padding: '8px', border: '1px solid ' + (self.state.dragFrom === i ? C.gold : C.line), borderRadius: '6px', marginBottom: '6px', background: '#fff', flexWrap: 'wrap' },
          },
            h('span', { title: '按住拖曳可調整順序', style: { cursor: 'grab', color: '#999', fontSize: '18px', padding: '4px 2px', userSelect: 'none' } }, '⋮⋮'),
            h('div', { style: { position: 'relative' } },
              frame(self.url(p.src), p.x, p.y, p.zoom, 120, R),
              h('span', { style: { position: 'absolute', left: '4px', top: '4px', fontSize: '11px', padding: '0 5px', background: i === 0 ? C.gold : 'rgba(0,0,0,.6)', color: '#fff', borderRadius: '3px' } }, i === 0 ? '首張' : String(i + 1))),
            h('div', { style: { flex: '1 1 220px', display: 'grid', gap: '6px' } },
              input('caption', '照片說明（可留空，會顯示在前台）'),
              input('alt', '替代文字（給視障讀屏與搜尋引擎，描述照片內容）'),
              h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '6px' } },
                btn('調整取景', function () { editing ? self.stopEdit() : self.startEdit(i); }, { style: editing ? { borderColor: C.gold } : {} }),
                btn('↑', function () { self.move(i, i - 1); }, { disabled: i === 0, aria: '往前移' }),
                btn('↓', function () { self.move(i, i + 1); }, { disabled: i === arr.length - 1, aria: '往後移' }),
                i > 0 && btn('設為首張', function () { self.move(i, 0); self.say('已設為首張照片。'); }),
                btn('更換', function () { self.pickFiles(i); }, { title: '從電腦選一張新照片取代這張' }),
                btn('刪除', function () { self.remove(i); }, { style: { color: C.bad } })),
              p.mx !== undefined && note('手機版有另外設定取景。'))),
          editing && self.renderEditor(p));
      });
      return h('div', wrap,
        note(arr.length === 0 ? '目前沒有照片，前台顯示「' + fallback + '」。' : arr.length === 1 ? '目前 1 張照片，前台直接顯示（不會出現切換按鈕）。' : '目前 ' + arr.length + ' 張照片，前台可左右切換；第一張為首張展示照片。可按住 ⋮⋮ 拖曳排序。'),
        rows,
        h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '6px' } },
          btn('＋ 上傳照片（可一次選多張）', function () { self.pickFiles(); }, { style: { borderColor: C.gold }, disabled: !!this.state.busy }),
          btn('從媒體庫選擇', function () { self.library(); })),
        this.state.busy && note(this.state.busy, C.gold),
        note('接受 JPG、PNG、WebP，單張 ' + MAX_MB + 'MB 以內。原圖完整保留，取景只記錄位置與縮放，之後隨時可以重新調整。'),
        msg);
    },
  });
  CMS.registerWidget('gallery-editor', Gallery);
  CMS.registerWidget('image-editor', Gallery); // 全站共用的單張圖片編輯（上傳、更換、移除、取景）

  // ── 全後台：清單項目的 × 刪除鈕先確認 ──
  document.addEventListener('click', function (e) {
    var b = e.target && e.target.closest && e.target.closest('button');
    if (!b || b.dataset.okDelete) return;
    var bar = b.parentElement && b.parentElement.closest('[class*="ListItemTopBar"]');
    if (!bar) return;
    var last = bar.querySelectorAll('button');
    if (b !== last[last.length - 1] || !b.querySelector('svg')) return; // 只攔最右邊的 ×（不攔收合鈕）
    var item = bar.parentElement.closest('[class*="SortableListItem"]') || bar.parentElement, title = '';
    var lab = item && item.querySelector('[class*="NestedObjectLabel"]');
    if (lab) title = lab.textContent.trim().slice(0, 40);
    if (!title && item) { var inp = item.querySelector('input[type="text"],input:not([type])'); if (inp && inp.value) title = inp.value.trim().slice(0, 40); }
    if (!window.confirm('確定要刪除' + (title ? '「' + title + '」' : '這一筆') + '嗎？\n裡面的內容（包含子項目與照片設定）會一起移除。\n按「發布」之前都還沒寫入網站，可重新整理放棄變更。')) {
      e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
    }
  }, true);
})();
