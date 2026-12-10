// 照片工具：壓縮版網址與構圖樣式（壓縮檔由 integrations/optimize-uploads.mjs 在建置時產生）
const WIDTHS = [480, 960, 1600];
const UPLOADS = '/images/uploads/';
const EXT = /\.(jpe?g|png|webp)$/i;

const canOptimize = (src?: string) => !!src && import.meta.env.PROD && src.startsWith(UPLOADS) && EXT.test(src);

const variant = (src: string, w: number) =>
  `/_img/${encodeURIComponent(src.slice(UPLOADS.length).replace(EXT, ''))}-${w}.webp`;

// 給 <img> 用的 src / srcset / sizes；不在照片庫的圖片維持原樣
export function photoAttrs(src: string | undefined, sizes: string) {
  if (!src) return {};
  if (!canOptimize(src)) return { src };
  return {
    src: variant(src, 960),
    srcset: WIDTHS.map((w) => `${variant(src, w)} ${w}w`).join(', '),
    sizes,
  };
}

// 構圖：後台存成「左右,上下,放大」例如 "50,20,1.3"；沒設定時以上緣為準
export function cropStyle(crop?: string) {
  const parts = crop ? crop.split(',').map((s) => parseFloat(s)) : [];
  const [x, y, z] = [50, 0, 1].map((d, i) => (Number.isFinite(parts[i]) ? parts[i] : d));
  const pos = `${x}% ${y}%`;
  return `object-position:${pos};transform:scale(${z});transform-origin:${pos};`;
}

// ── 全站共用的單張圖片（後台 image-editor）──
// 存成「路徑」或「路徑#crop=左右,上下,縮放[;手機左右,手機上下,手機縮放]」；舊資料（純路徑）照舊顯示
const clampN = (v: number, a: number, b: number, d: number) => (Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : d);
export function splitPic(value: unknown) {
  const v = typeof value === 'string' ? value.trim() : '';
  const i = v.indexOf('#crop=');
  if (i < 0) return { src: v, crop: null as null | number[] };
  const [d, m] = v.slice(i + 6).split(';').map((s) => s.split(',').map(parseFloat));
  const x = clampN(d[0], 0, 100, 50), y = clampN(d[1], 0, 100, 50), z = clampN(d[2], 1, 4, 1);
  const mob = m && m.length === 3 && m.every(Number.isFinite) ? [clampN(m[0], 0, 100, x), clampN(m[1], 0, 100, y), clampN(m[2], 1, 4, z)] : [x, y, z];
  return { src: v.slice(0, i), crop: [x, y, z, ...mob] };
}
// 只要網址（分享預覽圖、影片封面等）
export const picSrc = (value: unknown) => splitPic(value).src || undefined;
// 給 <img> 用：壓縮版網址＋取景樣式（沒有設定取景時不加樣式，維持原本的顯示方式）
export function pic(value: unknown, sizes = '100vw') {
  const { src, crop } = splitPic(value);
  if (!src) return {};
  const attrs: Record<string, string> = photoAttrs(src, sizes) as Record<string, string>;
  attrs['data-pic'] = ''; // 讀不到時由 BaseLayout 的全站處理隱藏，不顯示破圖
  if (crop) {
    const [x, y, z, mx, my, mz] = crop;
    attrs.style = `--px:${x}%;--py:${y}%;--pz:${z};--pmx:${mx}%;--pmy:${my}%;--pmz:${mz}`;
    attrs['data-crop'] = '';
  }
  return attrs;
}
