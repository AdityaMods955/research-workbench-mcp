import { readFile, writeFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import Papa from 'papaparse';
import ExcelJS from 'exceljs';
import { extname } from 'node:path';

export async function loadData(path: string, table = 'data'): Promise<{ table: string; rows: number; columns: string[] }> {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(table)) throw new Error('Invalid table name');
  const ext = extname(path).toLowerCase(); let records: Record<string, unknown>[];
  if (ext === '.json') { const data: unknown = JSON.parse(await readFile(path, 'utf8')); records = Array.isArray(data) ? data as Record<string, unknown>[] : []; }
  else if (ext === '.xlsx') {
    const wb = new ExcelJS.Workbook(); await wb.xlsx.readFile(path); const sheet = wb.worksheets[0]; if (!sheet) throw new Error('Workbook has no sheets');
    const headers = (sheet.getRow(1).values as unknown[]).slice(1).map(String); records = [];
    sheet.eachRow((row, n) => { if (n > 1) { const vals = row.values as unknown[]; records.push(Object.fromEntries(headers.map((h, i) => [h, vals[i + 1] ?? null]))); } });
  } else {
    const text = await readFile(path, 'utf8'); const parsed = Papa.parse<Record<string, unknown>>(text, { header: true, delimiter: ext === '.tsv' ? '\t' : '', skipEmptyLines: true, dynamicTyping: true });
    if (parsed.errors.length) throw new Error(parsed.errors[0]?.message ?? 'CSV parse failed'); records = parsed.data;
  }
  const columns = [...new Set(records.flatMap(r => Object.keys(r)))]; if (!columns.length) throw new Error('No columns found');
  const db = new DatabaseSync(process.env.RESEARCH_DATA_PATH ?? 'research-data.db');
  const q = (s: string) => `"${s.replaceAll('"', '""')}"`;
  db.exec(`DROP TABLE IF EXISTS ${q(table)}; CREATE TABLE ${q(table)} (${columns.map(c => `${q(c)} TEXT`).join(',')})`);
  const insert = db.prepare(`INSERT INTO ${q(table)} VALUES (${columns.map(() => '?').join(',')})`);
  for (const row of records) insert.run(...columns.map(c => row[c] == null ? null : String(row[c])));
  db.close(); return { table, rows: records.length, columns };
}
export function dataSql(sql: string, cap = 500): unknown[] {
  if (!/^\s*(SELECT|WITH)\b/i.test(sql) || /;|--|\/\*|\b(INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|ATTACH|DETACH|PRAGMA|REPLACE)\b/i.test(sql)) throw new Error('Only a single read-only SELECT or WITH query is allowed');
  const db = new DatabaseSync(process.env.RESEARCH_DATA_PATH ?? 'research-data.db', { readOnly: true });
  try { db.enableLoadExtension(false); const rows = db.prepare(sql).all() as Array<Record<string, unknown>>; return rows.slice(0, Math.min(Math.max(cap, 1), 5000)).map(r => ({ ...r })); } finally { db.close(); }
}
export function profile(rows: unknown[]): unknown {
  const records = rows as Record<string, unknown>[]; const keys = [...new Set(records.flatMap(r => Object.keys(r)))];
  return { rows: records.length, columns: keys.map(key => { const vals = records.map(r => r[key]).filter(v => v !== null && v !== undefined); return { name: key, nonNull: vals.length, nulls: records.length - vals.length, distinct: new Set(vals.map(String)).size, sample: vals.slice(0, 5) }; }) };
}
export async function exportData(path: string, data: unknown): Promise<string> { await writeFile(path, JSON.stringify(data, null, 2)); return path; }
