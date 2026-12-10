// 招生探索頁相簿：後台「相簿編輯器」（public/admin/gallery-widget.js）存的照片格式
// 每張照片：{ src, alt, caption, x, y, zoom, mx, my, mzoom }
//   x、y＝取景中心（0–100%），zoom＝放大倍率（1＝剛好填滿展示框）
//   mx、my、mzoom＝手機版另外設定的取景（沒有就沿用電腦版）
export type Photo = { src: string; alt: string; caption: string; style: string };

const num = (v: unknown, d: number, min: number, max: number) => {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? ''));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d;
};

export function photos(list: unknown): Photo[] {
  if (!Array.isArray(list)) return [];
  return list
    .filter((p: any) => p && typeof p.src === 'string' && p.src.trim() && !p.hidden)
    .map((p: any) => {
      const x = num(p.x, 50, 0, 100), y = num(p.y, 50, 0, 100), z = num(p.zoom, 1, 1, 4);
      const hasM = p.mx !== undefined && p.mx !== null && p.mx !== '';
      const mx = hasM ? num(p.mx, x, 0, 100) : x, my = hasM ? num(p.my, y, 0, 100) : y, mz = hasM ? num(p.mzoom, z, 1, 4) : z;
      return {
        src: p.src.trim(),
        alt: String(p.alt ?? '').trim(),
        caption: String(p.caption ?? '').trim(),
        style: `--x:${x}%;--y:${y}%;--z:${z};--mx:${mx}%;--my:${my}%;--mz:${mz}`,
      };
    });
}
