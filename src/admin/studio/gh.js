// GitHub 資料層：沿用原本後台的登入服務（/api/auth）與同一個儲存庫；每次儲存＝一個 commit（全部成功或全部不寫入）
const LOCAL = ['localhost', '127.0.0.1'].includes(location.hostname);
// 本機測試時可改連模擬的 GitHub（tests/admin/mock-github.mjs）；正式網域一律連 GitHub
const API = (LOCAL && window.__STUDIO_API__) || 'https://api.github.com';
const USER_KEY = 'decap-cms-user'; // 與舊版後台共用同一份登入

export class ApiError extends Error {
  constructor(msg, status, kind) { super(msg); this.status = status; this.kind = kind; }
}
let cfg = { repo: '', branch: 'main' };
let user = null;
export const setRepo = (b) => { cfg = { repo: b.repo, branch: b.branch || 'main' }; };
export const repoInfo = () => cfg;
export const currentUser = () => user;

function stored() { try { return JSON.parse(localStorage.getItem(USER_KEY) || 'null'); } catch { return null; } }

async function api(path, opt = {}) {
  const token = opt.token || user?.token || stored()?.token;
  let res;
  try {
    res = await fetch(API + path, {
      method: opt.method || 'GET', cache: 'no-store', signal: opt.signal,
      headers: { Accept: 'application/vnd.github+json', ...(token ? { Authorization: 'token ' + token } : {}), ...(opt.body ? { 'Content-Type': 'application/json' } : {}) },
      body: opt.body ? JSON.stringify(opt.body) : undefined,
    });
  } catch (e) {
    if (e.name === 'AbortError') throw e;
    throw new ApiError('網路連線中斷，請確認網路後再試一次。', 0, 'network');
  }
  if (res.ok) return res.status === 204 ? null : res.json();
  const msg = (await res.json().catch(() => ({}))).message || '';
  if (res.status === 401) throw new ApiError('登入已過期，請重新登入。編輯內容會保留。', 401, 'auth');
  if (res.status === 403 && /rate limit/i.test(msg)) throw new ApiError('GitHub 請求次數暫時達到上限，請過幾分鐘再試。', 403, 'rate');
  if (res.status === 403) throw new ApiError('這個帳號沒有執行這項操作的權限。', 403, 'forbidden');
  if (res.status === 404) throw new ApiError('找不到資料，或這個帳號沒有權限讀取。', 404, 'notfound');
  throw new ApiError(`GitHub 回報錯誤（${res.status}）${msg ? '：' + msg : ''}`, res.status, 'server');
}
const R = () => '/repos/' + cfg.repo;

// ── 登入 ──
export async function restore() {
  const s = stored();
  if (!s?.token) return null;
  return finishLogin(s.token);
}
async function finishLogin(token) {
  const [me, repo] = await Promise.all([api('/user', { token }), api(R(), { token })]);
  user = { ...me, token, canWrite: !!(repo.permissions?.push || repo.permissions?.admin || repo.permissions?.maintain) };
  localStorage.setItem(USER_KEY, JSON.stringify({ ...me, token, backendName: 'github' }));
  return user;
}
export function login() {
  return new Promise((resolve, reject) => {
    const w = 640, h = 720;
    const pop = window.open('/api/auth?provider=github&scope=repo', 'studio-auth', `width=${w},height=${h},left=${(screen.width - w) / 2},top=${(screen.height - h) / 2}`);
    if (!pop) return reject(new ApiError('瀏覽器擋住了登入視窗，請允許彈出式視窗後再試。', 0, 'popup'));
    const watch = setInterval(() => { if (pop.closed) { done(); reject(new ApiError('登入視窗已關閉，尚未完成登入。', 0, 'closed')); } }, 700);
    const done = () => { clearInterval(watch); window.removeEventListener('message', on); };
    const on = (e) => {
      if (e.origin !== location.origin || typeof e.data !== 'string') return;
      if (e.data === 'authorizing:github') { pop.postMessage('authorizing:github', location.origin); return; }
      const m = e.data.match(/^authorization:github:(success|error):([\s\S]+)$/);
      if (!m) return;
      done();
      let data = {};
      try { data = JSON.parse(m[2]); } catch { /* 格式不符當成失敗 */ }
      pop.close();
      if (m[1] === 'success' && data.token) finishLogin(data.token).then(resolve, reject);
      else reject(new ApiError(data.message || '登入失敗', 0, 'auth'));
    };
    window.addEventListener('message', on);
  });
}
export function logout() { user = null; localStorage.removeItem(USER_KEY); }

// ── 讀取 ──
const cache = new Map(); // blob sha → 文字（內容不變，可安心快取）
let snapshot = null; // { head, files: Map(path → { sha, size }) }
export const files = () => snapshot?.files ?? new Map();

export async function sync() {
  const ref = await api(`${R()}/git/ref/heads/${cfg.branch}`);
  const head = ref.object.sha;
  if (snapshot?.head === head) return snapshot;
  const tree = await api(`${R()}/git/trees/${head}?recursive=1`);
  if (tree.truncated) throw new ApiError('儲存庫檔案過多，無法完整讀取清單。', 0, 'server');
  snapshot = { head, files: new Map(tree.tree.filter((t) => t.type === 'blob').map((t) => [t.path, { sha: t.sha, size: t.size }])) };
  return snapshot;
}
export async function readMany(paths) {
  const list = paths.map((p) => [p, snapshot.files.get(p)?.sha]).filter(([, s]) => s);
  const miss = [...new Set(list.map(([, s]) => s).filter((s) => !cache.has(s)))];
  for (let i = 0; i < miss.length; i += 60) {
    const part = miss.slice(i, i + 60);
    const [owner, name] = cfg.repo.split('/');
    const q = `query($o:String!,$n:String!){repository(owner:$o,name:$n){${part.map((s, j) => `f${j}:object(oid:"${s}"){...on Blob{text isTruncated}}`).join(' ')}}}`;
    const r = await api('/graphql', { method: 'POST', body: { query: q, variables: { o: owner, n: name } } });
    if (r.errors?.length) throw new ApiError('讀取內容失敗：' + r.errors[0].message, 0, 'server');
    for (let j = 0; j < part.length; j++) {
      const b = r.data.repository['f' + j];
      if (!b || b.text == null || b.isTruncated) cache.set(part[j], await readBlob(part[j]));
      else cache.set(part[j], b.text);
    }
  }
  return new Map(list.map(([p, s]) => [p, { sha: s, text: cache.get(s) }]));
}
async function readBlob(sha) {
  const b = await api(`${R()}/git/blobs/${sha}`);
  return new TextDecoder().decode(Uint8Array.from(atob(b.content.replace(/\s/g, '')), (c) => c.charCodeAt(0)));
}
export async function read(path) { return (await readMany([path])).get(path) ?? null; }

export const history = (path) => api(`${R()}/commits?sha=${cfg.branch}&per_page=30&path=${encodeURIComponent(path)}`);
export async function readAt(path, commit) {
  const f = await api(`${R()}/contents/${path.split('/').map(encodeURIComponent).join('/')}?ref=${commit}`);
  return readBlob(f.sha);
}
export const rawUrl = (path) => `https://raw.githubusercontent.com/${cfg.repo}/${cfg.branch}/${path.split('/').map(encodeURIComponent).join('/')}`;

// ── 寫入 ──
const b64 = (buf) => { const u = new Uint8Array(buf); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };

// changes: [{ path, text } | { path, blob } | { path, remove: true }]，base: { path: 開始編輯時的 sha（新檔為 null）}
// 檔案在編輯期間被別人改過→丟出 kind='conflict'，不寫入任何東西
export async function commit(message, changes, base, onStep = () => {}) {
  for (let attempt = 0; ; attempt++) {
    onStep('檢查最新版本…');
    const snap = await sync();
    const clash = Object.entries(base).filter(([p, s]) => (snap.files.get(p)?.sha ?? null) !== s).map(([p]) => p);
    if (clash.length) { const e = new ApiError('這筆資料在你編輯期間被其他人更新過。', 409, 'conflict'); e.paths = clash; throw e; }
    const tree = [];
    let n = 0;
    for (const c of changes) {
      if (c.remove) tree.push({ path: c.path, mode: '100644', type: 'blob', sha: null });
      else if (c.blob) {
        onStep(`上傳檔案 ${++n}／${changes.filter((x) => x.blob).length}…`);
        c.sha ??= (await api(`${R()}/git/blobs`, { method: 'POST', body: { content: b64(await c.blob.arrayBuffer()), encoding: 'base64' } })).sha; // 重試時不重複上傳
        tree.push({ path: c.path, mode: '100644', type: 'blob', sha: c.sha });
      } else tree.push({ path: c.path, mode: '100644', type: 'blob', content: c.text });
    }
    onStep('寫入…');
    const t = await api(`${R()}/git/trees`, { method: 'POST', body: { base_tree: snap.head, tree } });
    const made = await api(`${R()}/git/commits`, { method: 'POST', body: { message, tree: t.sha, parents: [snap.head] } });
    try {
      await api(`${R()}/git/refs/heads/${cfg.branch}`, { method: 'PATCH', body: { sha: made.sha, force: false } });
    } catch (e) {
      // 剛好有人同時寫入別的檔案：重新讀最新版再試（同一檔案被改會在上面檢查出來）
      if ((e.status === 422 || e.status === 409) && attempt < 3) { snapshot = null; continue; }
      if (e.kind === 'network') {
        // 連線在最後一步中斷：可能其實已寫入，先確認再決定，避免重複送出
        snapshot = null;
        const now = await sync().catch(() => null);
        if (now?.head === made.sha) return made.sha;
      }
      throw e;
    }
    snapshot = null;
    await sync();
    return made.sha;
  }
}

// 網站更新狀態（Cloudflare 建置結果）：pending / success / failure
export async function deployState(sha) {
  const r = await api(`${R()}/commits/${sha}/check-runs`);
  const run = r.check_runs?.[0];
  if (!run || run.status !== 'completed') return 'pending';
  return run.conclusion === 'success' ? 'success' : 'failure';
}
