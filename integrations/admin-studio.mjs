// 建置新版後台（/admin/studio/）：編輯介面＋前台預覽引擎。只輸出到 dist/admin/studio，不影響任何公開頁面
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { getViteConfig } from 'astro/config';

const slash = (p) => p.replace(/\\/g, '/');

// 預覽引擎用：把 settings／data 的 JSON 與 astro:content 換成可注入「編輯中資料」的版本
function previewData(root) {
  const store = JSON.stringify(slash(path.join(root, 'src/admin/preview/store.ts')));
  return {
    name: 'studio-preview-data', enforce: 'pre',
    resolveId(id, from) {
      if (id === 'astro:content') return '\0pv-content';
      if (id === 'sharp') return '\0pv-empty'; // 圖片壓縮只在建置時使用，瀏覽器預覽用不到
      if (/^\.{1,2}\/.*\.json$/.test(id) && from && !from.includes('node_modules')) {
        const rel = slash(path.relative(root, path.resolve(path.dirname(from.split('?')[0]), id)));
        if (/^src\/(content\/settings|data)\//.test(rel)) return '\0pv-json:' + rel.slice(0, -5);
      }
    },
    load(id) {
      if (id === '\0pv-content') return `export { getCollection } from ${store};`;
      if (id === '\0pv-empty') return { code: 'export default {};', syntheticNamedExports: true };
      if (id.startsWith('\0pv-json:')) return `import { live } from ${store}; export default live(${JSON.stringify(id.slice(9) + '.json')});`;
    },
    // 課程地圖用 import.meta.glob 讀全部屆別：改成讀注入的資料，才能預覽新增的屆別
    transform(code, id) {
      if (slash(id).endsWith('src/pages/curriculum/map.astro')) return `import { getFiles as pvFiles } from ${store};\n` + code.replace(/import\.meta\.glob\([^)]*\)/, "pvFiles('src/data/curriculum-map/')");
    },
  };
}

export default function adminStudio() {
  let site, root;
  return {
    name: 'admin-studio',
    hooks: {
      'astro:config:done': ({ config }) => { site = config.site; root = fileURLToPath(config.root); },
      'astro:build:done': async ({ dir, logger }) => {
        try { await run(dir, logger); } catch (e) { logger.error('新版後台建置失敗（不影響公開網站，舊版後台仍可使用）：' + (e.stack || e)); if (process.env.STUDIO_STRICT) throw e; }
      },
    },
  };
  async function run(dir, logger) {
        const out = path.join(fileURLToPath(dir), 'admin', 'studio');
        const common = { emptyOutDir: false, copyPublicDir: false, reportCompressedSize: false, target: 'es2022' };
        await build({ configFile: false, root, logLevel: 'warn', publicDir: false, build: { ...common, outDir: out, cssCodeSplit: false, rollupOptions: { input: path.join(root, 'src/admin/studio/main.js'), output: { format: 'es', entryFileNames: 'app.js', assetFileNames: 'app[extname]', inlineDynamicImports: true } } } });
        const cfg = await getViteConfig(
          { plugins: [previewData(root)], publicDir: false, logLevel: 'error', build: { ...common, ssr: path.join(root, 'src/admin/preview/entry.ts'), outDir: out, minify: true, rollupOptions: { output: { format: 'es', entryFileNames: 'engine.js', inlineDynamicImports: true } } }, ssr: { noExternal: true, target: 'webworker' } },
          { root, configFile: false, site, logLevel: 'error' },
        )({ mode: 'production', command: 'build' });
        await build(cfg);
        const v = Date.now().toString(36);
        await fs.writeFile(path.join(out, 'index.html'), (await fs.readFile(path.join(root, 'src/admin/studio/index.html'), 'utf8')).replaceAll('__V__', v));
        logger.info('新版後台已建置：/admin/studio/');
  }
}
