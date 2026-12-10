// 招生探索頁的金色線稿圖示（沒有照片時的保底圖示）；與照片分開存放，刪除照片不影響
// 專業領域圖示：viewBox 0 0 100 100
export const TRACK_ICONS: Record<string, { label: string; d: string }> = {
  script: { label: '筆與稿紙（編劇）', d: 'M18 82L25 58 65 18 82 35 42 75z M25 58l17 17 M60 23l17 17 M20 85h58' },
  camera: { label: '攝影機（導演攝製）', d: 'M12 30h55v48H12z M67 43l24-14v50L67 65z M25 30l8-12h23l8 12 M26 43h18' },
  edit: { label: '剪輯螢幕（後製）', d: 'M10 16h80v53H10z M20 27h60v30H20z M50 69v12 M30 81h40 M26 42h12l5-9 8 17 7-8h15' },
  sound: { label: '聲波（聲音）', d: 'M10 48h10l6-21 10 42 9-55 10 70 10-51 8 20h17 M10 88h80' },
  acting: { label: '面具（表演）', d: 'M20 20q30-12 60 0v31q-5 29-30 39Q25 80 20 51z M30 40h12 M58 40h12 M38 65q12 12 24 0' },
  art: { label: '立方體（美術造型）', d: 'M50 12L85 30v40L50 89 15 70V30z M15 30l35 20 35-20 M50 50v39 M31 21l35 20' },
  media: { label: '長條圖（媒體產業）', d: 'M15 75h70 M20 75V47h15v28 M43 75V32h15v43 M66 75V18h15v57 M14 35l23-15 17 3 26-13' },
  film: { label: '膠卷（電影紀實）', d: 'M12 23h76v55H12z M12 34h76 M12 67h76 M24 23v11 M40 23v11 M56 23v11 M72 23v11 M24 67v11 M40 67v11 M56 67v11 M72 67v11 M43 42l20 9-20 10z' },
  clapper: { label: '場記板（通用）', d: 'M14 42h72v42H14z M14 42l-2-17 71-10 3 17 M25 23l10 14 M43 20l10 14 M61 18l10 14 M24 56h32 M24 68h46' },
};
export const DEFAULT_ICON = 'clapper';
export const trackIcon = (key?: string) => (TRACK_ICONS[key ?? ''] ?? TRACK_ICONS[DEFAULT_ICON]).d;

// 四年學習歷程圖示：viewBox 0 0 142 132（大一攝影機、大二場記板、大三後製工作站、大四放映畫面）
export const YEAR_ICONS = [
  'M20 50h75v50H20z M95 65l28-16v52L95 84z M37 50l9-14h28l9 14 M47 66a11 11 0 1 0 22 0a11 11 0 1 0 -22 0 M19 113h108',
  'M20 48h100v60H20z M20 48l-3-23 100-14 3 23z M38 23l15 19 M66 19l15 19 M94 15l15 19 M33 65h73 M33 79h45 M33 93h60',
  'M12 22h118v76H12z M24 35h94v43H24z M12 85h118 M30 88h22 M57 88h29 M91 88h18 M70 99v14 M47 113h46 M34 54h18l7-12 13 24 10-15h22',
  'M12 22h118v77H12z M20 30h102v61H20z M59 45l28 15-28 16z M30 111h82 M22 120h98',
];
