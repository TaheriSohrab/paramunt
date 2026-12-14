import ExcelJS from 'exceljs';
import fs from 'fs/promises';
import path from 'path';

export type Product = { id: string; code: string; description: string; title: string; details: string[]; size: string; image: string; price: number; category: string };

const SZ = '(?:2XL|3XL|4XL|XL|L|M|S)';
const SIZE_RE = new RegExp(`(?<![A-Za-z0-9])(${SZ}(?:\\s*/\\s*${SZ})*)\\s*$`, 'i');

export const excelDir = path.resolve(process.env.EXCEL_DIR || path.join(process.cwd(), 'paramunt_excel'));

function cellText(v: ExcelJS.CellValue): string {
  if (v == null) return '';
  if (typeof v === 'object') {
    if ('result' in v) return cellText(v.result as ExcelJS.CellValue);
    if ('richText' in v) return v.richText.map(r => r.text).join('');
    if ('text' in v) return String(v.text);
    if (v instanceof Date) return '';
  }
  return String(v).trim();
}
const toDigits = (s: string) => s.replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));

export function parseDescription(raw: string) {
  const desc = raw.replace(/\s+/g, ' ').trim();
  const m = desc.match(SIZE_RE);
  const size = m ? m[1].replace(/\s+/g, '').toUpperCase() : '';
  const rest = (m ? desc.slice(0, m.index) : desc).replace(/[\s/-]+$/, '');
  const parts = rest.split('-').map(x => x.trim().replace(/^\/+|\/+$/g, '').trim()).filter(Boolean);
  const [title = desc, ...details] = parts;
  return { description: desc, title, details, size };
}

let cache: { key: string; products: Product[] } | null = null;

/** Reads the newest .xlsx in paramunt_excel/. Re-parses automatically when the file changes. */
export async function loadProducts(): Promise<Product[]> {
  let names: string[] = [];
  try { names = await fs.readdir(excelDir); } catch { throw new Error(`پوشه ${excelDir} پیدا نشد.`); }
  const files = await Promise.all(names.filter(n => /\.xlsx$/i.test(n) && !n.startsWith('~$')).map(async n => ({ n, t: (await fs.stat(path.join(excelDir, n))).mtimeMs })));
  if (!files.length) throw new Error('هیچ فایل اکسلی در پوشه paramunt_excel وجود ندارد.');
  const newest = files.sort((a, b) => b.t - a.t)[0];
  const key = `${newest.n}:${newest.t}`;
  if (cache?.key === key) return cache.products;

  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(path.join(excelDir, newest.n));
  const ws = wb.worksheets[0];
  const products: Product[] = [];
  const seen = new Set<string>();
  ws.eachRow((row, i) => {
    if (i === 1) return; // header
    const lastCol = Math.max(row.cellCount, row.actualCellCount, 4);
    const code = toDigits(cellText(row.getCell(1).value)).replace(/\.0+$/, '');
    const raw = cellText(row.getCell(2).value);
    const price = Number(toDigits(cellText(row.getCell(lastCol).value)).replace(/[,٬\s]/g, ''));
    if (!code || !raw || !Number.isFinite(price) || price <= 0 || seen.has(code)) return;
    seen.add(code);
    const p = parseDescription(raw);
    products.push({ id: code, code, ...p, image: `${code}.jpg`, price, category: p.title });
  });
  cache = { key, products };
  return products;
}
