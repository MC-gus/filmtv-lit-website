// 預覽資料：{ files: { 'src/content/settings/home.json': {...} }, collections: { faculty: [{ slug, data, body }] } }
type Data = { files: Record<string, any>; collections: Record<string, any[]> };
let current: Data = { files: {}, collections: {} };
export const setPreviewData = (d: Data) => { current = d; };
export const getFile = (p: string) => current.files[p] ?? {};
export const getFiles = (dir: string) => Object.fromEntries(Object.entries(current.files).filter(([k]) => k.startsWith(dir)));

// 讓「import data from '…json'」拿到的物件，每次讀取都對應目前的預覽資料
export function live(path: string) {
  return new Proxy({}, {
    get: (_t, k) => { const f = getFile(path); const v = f[k as any]; return typeof v === 'function' ? v.bind(f) : v; },
    has: (_t, k) => k in getFile(path),
    ownKeys: () => Reflect.ownKeys(getFile(path)),
    getOwnPropertyDescriptor: (_t, k) => { const v = getFile(path)[k as any]; return v === undefined ? undefined : { value: v, enumerable: true, configurable: true, writable: true }; },
  }) as any;
}
export async function getCollection(name: string, filter?: (x: any) => boolean) {
  const list = (current.collections[name] ?? []).slice();
  return filter ? list.filter(filter) : list;
}
