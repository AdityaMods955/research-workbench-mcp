import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { parseHTML } from 'linkedom';
import { Readability } from '@mozilla/readability';
import TurndownService from 'turndown';
import mammoth from 'mammoth';
import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import { ingest, type SourceInput } from './store.js';

const turndown = new TurndownService();
async function extractFile(path: string, kind: string): Promise<string> {
  const bytes = await readFile(path);
  if (kind === 'html') return turndown.turndown(bytes.toString('utf8'));
  if (kind === 'docx') return (await mammoth.extractRawText({ buffer: bytes })).value;
  if (kind === 'xlsx') {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
    return wb.worksheets.map(s => `${s.name}\n${s.getSheetValues().map(r => Array.isArray(r) ? r.join('\t') : '').join('\n')}`).join('\n\n');
  }
  if (kind === 'epub') {
    const zip = await JSZip.loadAsync(bytes); const html: string[] = [];
    for (const name of Object.keys(zip.files).filter(n => /\.xhtml?$/i.test(n)).sort()) html.push(await zip.files[name]!.async('text'));
    return html.map(h => turndown.turndown(h)).join('\n\n');
  }
  if (kind === 'pdf') {
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes) }).promise; const pages: string[] = [];
    for (let p = 1; p <= doc.numPages; p++) { const page = await doc.getPage(p); const content = await page.getTextContent(); pages.push(content.items.map(it => 'str' in it ? it.str : '').join(' ')); }
    return pages.join('\n\n');
  }
  if (kind === 'pptx') {
    const zip = await JSZip.loadAsync(bytes); const slides = Object.keys(zip.files).filter(n => /^ppt\/slides\/slide\d+\.xml$/.test(n)).sort();
    return (await Promise.all(slides.map(async n => (await zip.files[n]!.async('text')).replace(/<a:t>(.*?)<\/a:t>/g, '$1').replace(/<[^>]+>/g, ' ')))).join('\n\n');
  }
  throw new Error(`Unsupported document kind: ${kind}`);
}
export async function ingestUrl(url: string): Promise<unknown> {
  const response = await fetch(url, { signal: AbortSignal.timeout(20_000), headers: { 'user-agent': 'research-workbench-mcp/0.1' } });
  if (!response.ok) throw new Error(`Fetch failed: HTTP ${response.status}`);
  const html = await response.text(); const { document } = parseHTML(html);
  const article = new Readability(document as unknown as Document).parse();
  const content = article?.content ? turndown.turndown(article.content) : turndown.turndown(html);
  return ingest({ title: article?.title || document.title || url, content, url, sourceType: 'url' });
}
export async function ingestDocument(path: string, kind: string, title?: string): Promise<unknown> {
  const resolvedKind = kind || extname(path).slice(1).toLowerCase();
  const content = await extractFile(path, resolvedKind);
  return ingest({ title: title ?? path.split('/').pop() ?? path, content, sourceType: resolvedKind } satisfies SourceInput);
}
