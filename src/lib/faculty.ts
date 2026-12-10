// 教師個人頁：分類、欄目、封面的資料解析（後台自訂元件 public/admin/faculty-widgets.js 寫入的格式）
// 所有欄位都是選填；舊資料沒有這些設定時，自動使用預設值，呈現與改版前相同。

export type Cat = { id: string; name: string; hidden?: boolean; deleted?: boolean; moved_to?: string };
export type CatConfig = { enabled?: boolean; items?: Cat[] } | undefined;

// 各欄目的預設分類（作品列表、研究論文沿用改版前的固定選項；分類 ID＝原名稱，舊資料直接對得上）
export const DEFAULT_CATS: Record<string, string[]> = {
  credits: ['電影與短片', '紀錄片', '影集與電視劇', '網路節目', '廣告與宣傳', '舞台與展演', '音樂', '主持', '其他'],
  papers: ['期刊論文', '研討會論文', '學位論文', '其他'],
};

// 一律啟用分類的欄目（改版前就有分類）
const ALWAYS = ['credits', 'papers'];

export function catState(key: string, cfg: CatConfig) {
  const items: Cat[] = cfg?.items?.length ? cfg.items : (DEFAULT_CATS[key] ?? []).map((n) => ({ id: n, name: n }));
  const enabled = ALWAYS.includes(key) || !!cfg?.enabled;
  const byId = new Map(items.map((c) => [c.id, c]));

  // 依分類 ID 找到目前的分類；已刪除的分類會依「移到」設定轉到新分類
  const resolve = (raw?: string): Cat | null => {
    let id = raw ?? '';
    for (let guard = 0; id && guard < 20; guard++) {
      const c = byId.get(id);
      if (!c) return { id, name: id }; // 舊資料的分類不在清單中：照原名稱顯示
      if (!c.deleted) return c;
      id = c.moved_to ?? '';
    }
    return null;
  };

  // 後台還沒調整過分類時，沿用改版前的順序（依資料中第一次出現的順序）
  const custom = !!cfg?.items?.length;
  const order = (c: Cat) => {
    const i = items.findIndex((x) => x.id === c.id);
    return i < 0 ? 999 : i;
  };

  // 前台要顯示的分類按鈕：依後台順序、未停用、且至少有一筆資料
  const chips = <T>(list: T[], get: (x: T) => string | undefined) => {
    if (!enabled) return [] as Cat[];
    const used = new Map<string, Cat>();
    list.forEach((x) => {
      const c = resolve(get(x));
      if (c && !c.hidden && !used.has(c.id)) used.set(c.id, c);
    });
    const out = [...used.values()];
    return custom ? out.sort((a, b) => order(a) - order(b)) : out;
  };

  // 某筆資料的分類 ID（停用分類或未分類→空字串，只出現在「全部」）
  const catOf = (raw?: string) => {
    const c = enabled ? resolve(raw) : null;
    return c && !c.hidden ? c.id : '';
  };

  return { enabled, items, custom, resolve, chips, catOf, order };
}

// ── 欄目 ──
export type SectionDef = { id: string; title: string; nav: string };

export const DEFAULT_SECTIONS: SectionDef[] = [
  { id: 'selected', title: '代表作品', nav: '代表作品' },
  { id: 'credits', title: '作品列表', nav: '作品列表' },
  { id: 'experience', title: '教學與專業經歷', nav: '經歷' },
  { id: 'awards', title: '獲獎紀錄', nav: '獲獎' },
  { id: 'projects', title: '產學計畫', nav: '產學計畫' },
  { id: 'papers', title: '研究論文', nav: '研究論文' },
  { id: 'teaching', title: '教學指導', nav: '教學指導' },
  { id: 'licenses', title: '專業證照', nav: '證照' },
  { id: 'services', title: '專業服務', nav: '專業服務' },
  { id: 'feedback', title: '學生回饋', nav: '學生回饋' },
];

type LayoutRow = { id: string; title?: string; hidden?: boolean };

// 依後台「欄目管理」決定順序、名稱與是否顯示；沒設定時沿用舊的「暫時關閉的欄目」
export function sectionPlan(t: any) {
  const layout: LayoutRow[] = Array.isArray(t.section_layout) ? t.section_layout : [];
  const legacyOff: string[] = t.hidden_sections ?? [];
  const custom = (t.custom_sections ?? []).map((s: any, i: number) => ({ ...s, _id: s.id || `c${i}` }));

  const defs: SectionDef[] = [
    ...DEFAULT_SECTIONS.filter((d) => d.id !== 'feedback'),
    ...custom.map((s: any) => ({ id: `custom:${s._id}`, title: s.title, nav: s.title })),
    DEFAULT_SECTIONS.find((d) => d.id === 'feedback')!,
  ];
  const pos = (id: string) => {
    const i = layout.findIndex((r) => r.id === id);
    return i < 0 ? 1000 + defs.findIndex((d) => d.id === id) : i;
  };

  const sections = defs
    .map((d) => {
      const row = layout.find((r) => r.id === d.id);
      const hidden = row ? !!row.hidden : legacyOff.includes(d.id);
      const title = row?.title?.trim() || d.title;
      return { ...d, title, nav: row?.title?.trim() || d.nav, hidden };
    })
    .sort((a, b) => pos(a.id) - pos(b.id));

  return { sections, custom, isOff: (id: string) => sections.find((s) => s.id === id)?.hidden ?? legacyOff.includes(id) };
}

// ── 代表作品封面 ──
// 後台存成 { src, x, y, zoom, mode, blur, dim }；舊資料是單純的圖片路徑字串
export type Cover = {
  src: string;
  custom: boolean; // false＝舊資料或未調整：照改版前的方式（填滿封面）
  x: number; y: number; zoom: number;
  mode: 'blur' | 'base';
  blur: number; dim: number;
};

const num = (v: any, d: number) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Number(v) : d);

export function coverOf(image: any): Cover | null {
  if (!image) return null;
  if (typeof image === 'string') return { src: image, custom: false, x: 50, y: 50, zoom: 1, mode: 'blur', blur: 18, dim: 0.55 };
  if (typeof image !== 'object' || typeof image.src !== 'string' || !image.src) return null;
  return {
    src: image.src,
    custom: true,
    x: num(image.x, 50),
    y: num(image.y, 50),
    zoom: Math.min(6, Math.max(0.1, num(image.zoom, 1))),
    mode: image.mode === 'base' ? 'base' : 'blur',
    blur: Math.min(60, Math.max(0, num(image.blur, 18))),
    dim: Math.min(1, Math.max(0.1, num(image.dim, 0.55))),
  };
}

export const imageSrc = (image: any): string | undefined => coverOf(image)?.src;
