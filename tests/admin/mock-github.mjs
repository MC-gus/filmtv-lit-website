// 本機測試伺服器：提供 dist/ 網站＋模擬 GitHub API。資料存在一份「複製出來的」git 儲存庫，絕不連到正式站
// 用法：node tests/admin/mock-github.mjs <暫存資料夾> [port]
// 測試故障：POST /__fault {"match":"字串","times":1,"status":500|0（斷線）,"delay":毫秒}；POST /__reset 還原資料；POST /__other {"path","from","to"} 模擬他人修改；POST /__perm {"push":false}
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
const root = process.cwd(), work = path.resolve(process.argv[2]), port = +(process.argv[3] || 4401), repo = path.join(work, 'mock.git'), dist = path.join(root, 'dist');
const git = (args, input) => execFileSync('git', ['--git-dir', repo, ...args], { input, maxBuffer: 1 << 28, env: { ...process.env, GIT_AUTHOR_NAME: 'tester', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 'tester', GIT_COMMITTER_EMAIL: 't@example.invalid' } });
const s = (...a) => git(a).toString().trim();
if (!fs.existsSync(repo)) execFileSync('git', ['clone', '--bare', '--no-hardlinks', '--single-branch', root, repo]);
s('update-ref', 'refs/heads/main', s('rev-parse', process.env.MOCK_REF || 'HEAD')); s('symbolic-ref', 'HEAD', 'refs/heads/main');
s('config', 'core.quotepath', 'false');
const start = s('rev-parse', 'refs/heads/main');
let faults = [], push = true, delay = 0, log = [];
const ls = (rev, r) => git(['ls-tree', '-z', '-l', '-t', ...(r ? ['-r'] : []), rev]).toString().split('\0').filter(Boolean).map((l) => { const [m, p] = l.split('\t'), [mode, type, sha, size] = m.split(/\s+/); return { path: p, mode, type, sha, size: size === '-' ? undefined : +size }; });
const mktree = (base, items) => { const idx = path.join(work, 'idx' + Math.random()); const env = { ...process.env, GIT_INDEX_FILE: idx }; const g = (a, input) => execFileSync('git', ['--git-dir', repo, ...a], { env, input }).toString().trim(); g(['read-tree', base]); g(['update-index', '-z', '--index-info'], items.map((t) => { const sha = t.sha === undefined ? git(['hash-object', '-w', '--stdin'], t.content).toString().trim() : t.sha; return sha ? `${t.mode} ${sha}\t${t.path}\0` : `0 ${'0'.repeat(40)}\t${t.path}\0`; }).join('')); const r = g(['write-tree']); fs.rmSync(idx, { force: true }); return r; };
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', json: 'application/json', yml: 'text/yaml; charset=utf-8', svg: 'image/svg+xml', webp: 'image/webp', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', xml: 'text/xml', woff2: 'font/woff2' };
const fail = (status, message) => Object.assign(new Error(message), { status });

function api(method, p, q, body) {
  if (p === '/user') return { login: 'tester', name: '測試帳號', id: 1, avatar_url: '' };
  if (p === '/graphql') { const f = {}; for (const [, a, sha] of body.query.matchAll(/(f\d+):object\(oid:"(\w+)"\)/g)) f[a] = { text: git(['cat-file', 'blob', sha]).toString(), isTruncated: false }; return { data: { repository: f } }; }
  const m = p.match(/^\/repos\/[^/]+\/[^/]+(.*)$/); if (!m) throw fail(404, 'Not Found');
  const r = m[1]; let x;
  if (!r) return { default_branch: 'main', owner: { login: p.split('/')[2] }, permissions: { push, pull: true, admin: false } };
  if (r === '/git/ref/heads/main' || r === '/git/refs/heads/main') { if (method === 'PATCH') { const head = s('rev-parse', 'refs/heads/main'); if (s('merge-base', head, body.sha) !== head) throw fail(422, 'Update is not a fast forward'); s('update-ref', 'refs/heads/main', body.sha); } return { ref: 'refs/heads/main', object: { sha: s('rev-parse', 'refs/heads/main') } }; }
  if (method !== 'GET' && !push) throw fail(403, 'Resource not accessible');
  if (r === '/branches/main') { const h = s('rev-parse', 'refs/heads/main'); return { name: 'main', commit: { sha: h, commit: { tree: { sha: s('rev-parse', h + '^{tree}') } } } }; }
  if (r === '/git/trees' && method === 'POST') return { sha: mktree(body.base_tree, body.tree) };
  if (r === '/git/commits' && method === 'POST') return { sha: git(['commit-tree', body.tree, ...body.parents.flatMap((c) => ['-p', c])], body.message).toString().trim() };
  if (r === '/git/blobs' && method === 'POST') return { sha: git(['hash-object', '-w', '--stdin'], Buffer.from(body.content, body.encoding === 'base64' ? 'base64' : 'utf8')).toString().trim() };
  if ((x = r.match(/^\/git\/trees\/(.+)$/))) return { sha: x[1], tree: ls(decodeURIComponent(x[1]), q.has('recursive')), truncated: false };
  if ((x = r.match(/^\/git\/blobs\/(\w+)$/))) { const b = git(['cat-file', 'blob', x[1]]); return { sha: x[1], size: b.length, encoding: 'base64', content: b.toString('base64') }; }
  if ((x = r.match(/^\/contents\/(.+)$/))) return { sha: s('rev-parse', `${q.get('ref')}:${decodeURIComponent(x[1])}`) };
  if ((x = r.match(/^\/commits\/(\w+)\/check-runs$/))) return { check_runs: [{ status: 'completed', conclusion: 'success' }] };
  if (r === '/commits') return s('log', '-30', '--format=%H%x09%aI%x09%an%x09%s', 'refs/heads/main', '--', q.get('path') || '.').split('\n').filter(Boolean).map((l) => { const [sha, date, name, message] = l.split('\t'); return { sha, author: null, commit: { message, author: { name, date }, committer: { name, date } } }; });
  if (r.endsWith('/collaborators/tester/permission')) return { permission: 'write' };
  throw fail(404, 'Not Found ' + r);
}
http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://localhost'), p = decodeURIComponent(u.pathname), chunks = []; for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks).toString(), json = (o, st = 200) => { res.writeHead(st, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
  try {
    if (p.startsWith('/__') && !/^\/__(test|layout|perf)\.js$/.test(p)) {
      const b = raw ? JSON.parse(raw) : {};
      if (p === '/__fault') faults.push({ times: 1, ...b }); if (p === '/__perm') push = b.push; if (p === '/__delay') delay = b.ms;
      if (p === '/__reset') { s('update-ref', 'refs/heads/main', start); faults = []; push = true; delay = 0; log = []; }
      if (p === '/__other') { const t = git(['show', 'main:' + b.path]).toString(); if (!t.includes(b.from)) throw fail(400, 'from not found'); const h = s('rev-parse', 'main'), c = git(['commit-tree', mktree(h, [{ path: b.path, mode: '100644', content: t.replace(b.from, b.to) }]), '-p', h], '其他人的修改').toString().trim(); s('update-ref', 'refs/heads/main', c); }
      if (p === '/__diff') return json({ commits: +s('rev-list', '--count', start + '..main'), diff: git(['diff', '--no-color', '-U0', start, 'main']).toString().slice(0, 20000) });
      if (p === '/__log') return json(log.splice(0));
      return json({ ok: true });
    }
    if (/^\/__(test|layout|perf)\.js$/.test(p)) { res.writeHead(200, { 'Content-Type': 'text/javascript', 'Cache-Control': 'no-store' }); return res.end(fs.readFileSync(path.join(root, 'tests/admin', ({ '/__layout.js': 'layout', '/__perf.js': 'perf' }[p] || 'ui') + '.test.js'))); }
    if (p.startsWith('/gh/')) {
      const a = p.slice(3); log.push(req.method + ' ' + a.slice(0, 120));
      const f = faults.find((z) => (req.method + ' ' + a).includes(z.match)); if (f && !--f.times) faults.splice(faults.indexOf(f), 1);
      if (delay || f?.delay) await new Promise((ok) => setTimeout(ok, f?.delay || delay));
      if (f && f.after) api(req.method, a, u.searchParams, raw ? JSON.parse(raw) : null); // 已寫入但回應遺失
      if (f && f.status === 0) return req.socket.destroy(); if (f?.status) return json({ message: f.message || 'mock fault' }, f.status);
      return json(api(req.method, a, u.searchParams, raw ? JSON.parse(raw) : null));
    }
    let f = path.join(dist, p); if (!f.startsWith(dist)) throw fail(404, 'x'); if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
    if (!fs.existsSync(f)) { res.writeHead(404); return res.end('404'); }
    let out = fs.readFileSync(f);
    if (p === '/admin/config.yml' && u.searchParams.has('mock') | /mock/.test(req.headers.referer || '')) out = out.toString().replace(/(backend:\s*\r?\n)/, `$1  api_root: http://localhost:${port}/gh\n`);
    res.writeHead(200, { 'Content-Type': TYPES[f.split('.').pop()] || 'application/octet-stream', 'Cache-Control': 'no-cache' }); res.end(out);
  } catch (e) { json({ message: String(e.message).slice(0, 300) }, e.status || 500); }
}).listen(port, () => console.log('測試後台 http://localhost:' + port + '/admin/studio/  資料起點', start));
