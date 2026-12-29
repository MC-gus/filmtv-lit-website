// 後台預覽：在瀏覽器裡用「正式前台的頁面模板」渲染尚未發布的編輯內容。
// 由 integrations/admin-studio.mjs 打包；資料來源（settings JSON、集合）在打包時換成可注入的版本，前台原始碼不需任何修改。
// @ts-nocheck
import { renderPage, createComponent, unescapeHTML } from 'astro/runtime/server/index.js';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import remarkSmartypants from 'remark-smartypants';
import remarkRehype from 'remark-rehype';
import rehypeRaw from 'rehype-raw';
import rehypeStringify from 'rehype-stringify';
import { Slots } from '../../../node_modules/astro/dist/core/render/slots.js';
import Home from '../../pages/index.astro';
import About from '../../pages/about.astro';
import Faculty from '../../pages/faculty.astro';
import Teacher from '../../pages/faculty/[slug].astro';
import News from '../../pages/news/index.astro';
import NewsItem from '../../pages/news/[slug].astro';
import Works from '../../pages/works.astro';
import Facilities from '../../pages/facilities.astro';
import Admission from '../../pages/admission.astro';
import Curriculum from '../../pages/curriculum.astro';
import CurriculumMap from '../../pages/curriculum/map.astro';
import { setPreviewData } from './store';

// 文章內文：與 Astro 相同的 Markdown 處理鏈
const md = unified().use(remarkParse).use(remarkGfm).use(remarkSmartypants).use(remarkRehype, { allowDangerousHtml: true }).use(rehypeRaw).use(rehypeStringify);
const withRender = (item) => ({ ...item, render: async () => { const html = String(await md.process(item.body || '')); return { Content: createComponent(() => unescapeHTML(html)), headings: [] }; } });

const PAGES = {
  home: Home, about: About, faculty: Faculty, teacher: Teacher, news: News, newsItem: NewsItem,
  works: Works, facilities: Facilities, admission: Admission, curriculum: Curriculum, curriculumMap: CurriculumMap,
};

// 回傳整頁 HTML（<script type="module"> 由呼叫端換成正式網站該頁的版本）
export async function render(page, path, data, props = {}, site = location.origin) {
  setPreviewData(data);
  if (props.item) props = { ...props, item: withRender(props.item) };
  const url = new URL(path, site);
  const request = new Request(url);
  const result = {
    base: '/', cancelled: false, clientDirectives: new Map(), inlinedScripts: new Map(), componentMetadata: new Map(),
    compressHTML: true, links: new Set(), styles: new Set(), scripts: new Set(), params: {}, partial: false,
    pathname: url.pathname, renderers: [], resolve: async () => '/__preview-script__', request,
    response: { status: 200, statusText: 'OK', headers: new Headers({ 'Content-Type': 'text/html' }) },
    serverIslandNameMap: new Map(), trailingSlash: 'ignore', cspDestination: undefined, shouldInjectCspMetaTags: false,
    scriptHashes: [], scriptResources: [], styleHashes: [], styleResources: [], directives: [], isStrictDynamic: false, internalFetchHeaders: {},
    _metadata: { hasHydrationScript: false, rendererSpecificHydrationScripts: new Set(), hasRenderedHead: false, renderedScripts: new Set(), hasDirectives: new Set(), hasRenderedServerIslandRuntime: false, headInTree: false, extraHead: [], extraStyleHashes: [], extraScriptHashes: [], propagators: new Set() },
    createAstro(astroStatic, p, slotValues) {
      const Astro = Object.assign(Object.create({ generator: astroStatic?.generator, glob: astroStatic?.glob, site: new URL(site), url, request, params: {}, response: result.response }), { props: p, self: null });
      const slots = new Slots(result, slotValues, null);
      Object.defineProperty(Astro, 'slots', { get: () => slots });
      return Astro;
    },
  };
  const res = await renderPage(result, PAGES[page], props, {}, false, undefined);
  return res.text();
}
