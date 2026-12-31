// 讀取原本後台的 config.yml 當作唯一的欄位定義；這裡只決定「怎麼分區顯示」，不影響資料
// 任何沒被下面分區提到的欄位，會自動列在「其他欄位」，不會消失
import { parse as parseYaml } from 'yaml';

export const strip = (s = '') => s.replace(/^[\p{Extended_Pictographic}\u200d\ufe0f\u{1f3fb}-\u{1f3ff}\s]+/u, '');
let config;
export async function loadConfig() {
  const r = await fetch('/admin/config.yml', { cache: 'no-cache' });
  if (!r.ok) throw new Error('讀不到後台設定檔，請重新整理。');
  config = parseYaml(await r.text());
  for (const c of config.collections) { c.label = strip(c.label); c.files?.forEach((f) => { f.label = strip(f.label).replace(/^\d+\.\s*/, ''); }); }
  return config;
}
export const getConfig = () => config;
export const collections = () => config.collections;
export const collection = (n) => config.collections.find((c) => c.name === n);
export const ext = (c) => c.extension || 'md';

const ICONS = { news: 'news', faculty: 'people', mentors: 'mic', works: 'film', explore: 'compass', curriculum_map: 'map', pages: 'page' };
export const collIcon = (n) => ICONS[n] || 'page';

// 後台選單：與前台導覽列（src/components/Navbar.astro）同名、同順序。前台導覽列改了，這裡要跟著改（tests/admin/mapping.mjs 會檢查）
// items 為「集合」或「集合/檔案」；只決定選單位置，不影響資料與網址
const SITE = [
  { id: 'home', label: '首頁', url: '/', icon: 'home', items: [['pages/home', '首頁內容'], ['news']] },
  { id: 'about', label: '學系簡介', url: '/about/', icon: 'page', items: [['pages/about']] },
  { id: 'faculty', label: '師資陣容', url: '/faculty/', icon: 'people', items: [['faculty'], ['mentors'], ['pages/faculty_page', '頁面標題與介紹文字']] },
  { id: 'curriculum', label: '課程規劃', url: '/curriculum/', icon: 'compass', items: [['explore/explore_hero', '頁面主視覺'], ['explore/explore_years'], ['explore/explore_tracks'], ['curriculum_map', '正式課程地圖']] },
  { id: 'works', label: '作品預告', url: '/works/', icon: 'film', items: [['works']] },
  { id: 'facilities', label: '設備環境', url: '/facilities/', icon: 'image', items: [['pages/facilities']] },
  { id: 'resources', label: '教學資源', url: '/resources/', icon: 'page', items: [], empty: '「教學資源」的內容目前是固定寫在網站裡的，後台還不能編輯。需要修改請通知網站管理者。' },
  { id: 'admission', label: '招生資訊', url: '/admission/', icon: 'news', items: [['pages/admission']] },
  { id: 'shared', label: '全站共用', icon: 'eye', shared: true, items: [['pages/site']] },
];
let pages;
export function sitePages() {
  if (pages) return pages;
  const all = new Map(config.collections.flatMap((c) => (c.files || [null]).map((f) => [f ? `${c.name}/${f.name}` : c.name, { key: f ? `${c.name}/${f.name}` : c.name, coll: c, file: f, label: (f || c).label, href: `#/collections/${c.name}${f ? '/entries/' + encodeURIComponent(f.name) : ''}` }])));
  pages = SITE.map((p) => ({ ...p, items: p.items.map(([k, label]) => { const it = all.get(k); all.delete(k); return it && { ...it, label: label || it.label }; }).filter(Boolean) }));
  if (all.size) pages.push({ id: 'other', label: '其他', icon: 'page', shared: true, items: [...all.values()] }); // 設定檔新增、尚未歸類的內容不會消失
  for (const p of pages) { p.single = p.items.length === 1; if (p.single && !p.shared) p.items[0].label = p.label; p.href = p.single ? p.items[0].href : '#/page/' + p.id; p.items.forEach((i) => { i.page = p; }); }
  return pages;
}
export const itemOf = (coll, file) => sitePages().flatMap((p) => p.items).find((i) => i.coll.name === coll && (i.file?.name || '') === (file || ''));
export const itemName = (i) => (i.page.single || i.page.shared ? i.label : `${i.page.label}：${i.label}`);

// 每個集合的編輯分區。kind：fields（一般欄位）、records（整區是一份清單）
const L = {
  faculty: [
    { id: 'basic', label: '基本資料', fields: ['name', 'name_en', 'title', 'specialty', 'education', 'links', 'order', 'hidden'], adv: ['name_en'] },
    { id: 'photo', label: '照片與簡介', fields: ['photo', 'photo_crop', 'photo_hover', 'bio'] },
    { id: 'works', label: '作品管理', kind: 'records', list: 'works', cats: 'credits_categories', section: 'credits', featured: true },
    { id: 'experience', label: '教學與專業經歷', kind: 'records', list: 'experience', cats: 'experience_categories', section: 'experience', group: '履歷資料' },
    ...[['awards', '獲獎紀錄'], ['projects', '產學計畫'], ['papers', '研究論文'], ['teaching', '教學指導'], ['licenses', '專業證照'], ['services', '專業服務']].map(([k, label]) => ({ id: k, label, kind: 'records', list: k, cats: k + '_categories', section: k, group: '履歷資料' })),
    { id: 'custom', label: '自訂欄目', kind: 'records', list: 'custom_sections', section: 'custom', group: '其他' },
    { id: 'feedback', label: '學生回饋', kind: 'records', list: 'feedback', section: 'feedback', group: '其他' },
    { id: 'layout', label: '頁面設定', fields: ['section_layout'], group: '其他' },
    { id: 'notes', label: '待確認事項', fields: ['review_notes'], group: '其他' },
  ],
  news: [{ id: 'main', label: '文章內容', fields: ['title', 'date', 'category', 'summary', 'body'] }, { id: 'cover', label: '封面圖片', fields: ['cover'] }],
  mentors: [{ id: 'main', label: '講者與講座', fields: ['name', 'title', 'specialty', 'roles', 'semester', 'bio', 'order'] }, { id: 'photo', label: '照片', fields: ['photo', 'photo_crop'] }],
  works: [{ id: 'main', label: '作品資料', fields: ['title', 'year', 'type', 'award', 'description'] }, { id: 'media', label: '影片與封面', fields: ['youtube', 'cover'] }],
  curriculum_map: [
    { id: 'courses', label: '課程', kind: 'records', list: 'courses' },
    { id: 'basic', label: '屆別與公開', fields: ['year', 'published'] },
    { id: 'abilities', label: '專業養成能力', fields: ['abilities'] },
    { id: 'credits', label: '學分與畢業門檻', fields: ['required', 'requirements'] },
  ],
  'pages/home': [
    { id: 'hero', label: '首頁主視覺', fields: ['hero_video', 'hero_image', 'hero_line1', 'hero_line2'] }, { id: 'about', label: '關於系所', fields: ['about_title', 'about_p1', 'about_p2', 'stats'] },
    { id: 'features', label: '學習優勢', fields: ['features_title', 'features'] }, { id: 'cta', label: '底部招生區', fields: ['cta_image', 'cta_title', 'cta_desc'] },
  ],
  'pages/about': [
    { id: 'hero', label: '頁面頂部', fields: ['hero_title', 'hero_subtitle', 'hero_image'] }, { id: 'philosophy', label: '辦學理念', fields: ['philosophy_title', 'philosophy_subtitle', 'philosophy_text', 'philosophy_image', 'philosophy_video'] },
    { id: 'goals', label: '教育目標', fields: ['goals_title', 'goals_subtitle', 'goals'] }, { id: 'history', label: '歷史沿革', fields: ['history_title', 'history_subtitle', 'history'] },
  ],
  'pages/faculty_page': [{ id: 'hero', label: '頁面頂部', fields: ['hero_title', 'hero_subtitle', 'hero_image', 'intro'] }, { id: 'mentors', label: '業師區塊', fields: ['mentors_title', 'mentors_subtitle', 'mentors_p1', 'mentors_p2', 'mentor_roles'] }],
  'pages/facilities': [{ id: 'items', label: '空間與設備', kind: 'records', list: 'facilities' }, { id: 'hero', label: '頁面頂部', fields: ['hero_title', 'hero_subtitle', 'hero_image', 'intro'] }, { id: 'cta', label: '底部區塊', fields: ['cta_title', 'cta_desc'] }],
  'pages/admission': [
    { id: 'channels', label: '入學管道', fields: ['channels', 'channels_note'] }, { id: 'faq', label: '常見問題', fields: ['faq_title', 'faq_subtitle', 'faqs'] },
    { id: 'contact', label: '聯絡資訊', fields: ['contact_title', 'contact_subtitle', 'address', 'phone', 'email'] }, { id: 'hero', label: '頁面頂部', fields: ['hero_title', 'hero_subtitle', 'hero_image', 'intro'] },
  ],
  'pages/site': [{ id: 'share', label: '分享與社群', fields: ['og_image', 'facebook', 'instagram', 'youtube_channel', 'line'] }],
  'explore/explore_hero': [{ id: 'text', label: '標題與介紹', fields: ['eyebrow', 'title1', 'title2', 'lead'] }, { id: 'photos', label: '主視覺照片', fields: ['photos', 'autoplay'] }],
  'explore/explore_years': [{ id: 'years', label: '四個年級', kind: 'records', list: 'years' }],
  'explore/explore_tracks': [{ id: 'tracks', label: '專業領域與課程', kind: 'records', list: 'tracks' }],
};
const ADV = new Set(['raw', 'descriptive', 'featured_order', 'platform', 'code', 'english', 'star', 'alt', 'demo']); // 簡易檢視時收進「進階設定」

export function sectionsOf(coll, file) {
  const fields = (file || coll).fields;
  const plan = (L[file ? `${coll.name}/${file.name}` : coll.name] || [{ id: 'main', label: '內容', fields: fields.map((f) => f.name) }]).map((s) => ({ ...s }));
  const known = new Set(plan.flatMap((s) => [...(s.fields || []), s.list, s.cats]).filter(Boolean));
  const rest = fields.filter((f) => !known.has(f.name) && f.widget !== 'hidden').map((f) => f.name);
  if (rest.length) plan.push({ id: 'more', label: '其他欄位', fields: rest });
  const ok = new Set(fields.map((f) => f.name));
  return plan.filter((s) => (s.kind === 'records' ? ok.has(s.list) : (s.fields = s.fields.filter((n) => ok.has(n))).length));
}
export const isAdvanced = (f, sec) => (sec?.adv ? sec.adv.includes(f.name) : false) || ADV.has(f.name);
export const fieldOf = (fields, name) => fields.find((f) => f.name === name);
export const requiredField = (f) => f.required !== false && !['boolean', 'hidden', 'auto-id'].includes(f.widget);
export const wname = (f) => f.widget || 'string';

// 清單的顯示方式：標題、年份、篩選
export const REC = {
  works: { title: 'title', year: 'year', cat: 'category', image: 'image', sub: ['type', 'role'], unit: '件作品' },
  experience: { title: 'org', sub: ['role', '@period'], cat: 'category', unit: '筆經歷' },
  awards: { title: 'title', year: 'year', cat: 'category', unit: '筆獎項' },
  projects: { title: 'title', year: 'year', cat: 'category', sub: ['funder', 'role'], unit: '筆計畫' },
  papers: { title: 'citation', cat: 'category', unit: '筆論文' },
  teaching: { title: '@teaching', year: 'year', cat: 'category', sub: ['type', 'role'], unit: '筆指導紀錄' },
  licenses: { title: 'text', cat: 'category', unit: '張證照' }, services: { title: 'text', cat: 'category', unit: '筆服務' },
  custom_sections: { title: 'title', sub: ['@custom'], unit: '個欄目' }, entries: { title: 'title', year: 'year', cat: 'category', sub: ['detail'], unit: '筆項目' },
  feedback: { title: 'text', sub: ['name'], unit: '則回饋' }, courses: { title: 'name', sub: ['@course'], image: 'photos', unit: '門課程' },
  tracks: { title: 'name', sub: ['@track'], image: 'photos', unit: '個領域' }, years: { title: 'title', sub: ['en'], image: 'photos', unit: '個年級' }, facilities: { title: 'name', sub: ['desc'], image: 'image', unit: '項設備' },
};
