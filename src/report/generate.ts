import { createWriteStream } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { Document, Packer, Paragraph, HeadingLevel } from 'docx';
import pptxgen from 'pptxgenjs';
import PDFDocument from 'pdfkit';

type Point = { label: string; value: number };
export function chartSvg(kind: 'bar' | 'line' | 'pie', points: Point[], title = ''): string {
  const w = 720, h = 420, pad = 55, max = Math.max(1, ...points.map(p => p.value));
  const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]!);
  let marks = `<text x="${w / 2}" y="28" text-anchor="middle" font-size="20">${esc(title)}</text>`;
  if (kind === 'pie') {
    const total = points.reduce((n, p) => n + Math.max(0, p.value), 0) || 1; let angle = -Math.PI / 2;
    points.forEach((p, i) => { const next = angle + Math.max(0, p.value) / total * Math.PI * 2; const x1 = 360 + 130 * Math.cos(angle), y1 = 220 + 130 * Math.sin(angle), x2 = 360 + 130 * Math.cos(next), y2 = 220 + 130 * Math.sin(next); marks += `<path d="M360 220 L${x1} ${y1} A130 130 0 ${next-angle > Math.PI ? 1 : 0} 1 ${x2} ${y2} Z" fill="hsl(${i * 67 % 360} 65% 55%)"/>`; angle = next; });
  } else {
    marks += `<path d="M${pad} ${h-pad} H${w-pad} M${pad} ${pad} V${h-pad}" stroke="#555" fill="none"/>`;
    const coords = points.map((p, i) => ({ x: pad + (i + 0.5) * (w - 2 * pad) / Math.max(points.length, 1), y: h - pad - Math.max(0, p.value) / max * (h - 2 * pad), p }));
    if (kind === 'bar') coords.forEach(({ x, y, p }) => { const bw = (w - 2 * pad) / Math.max(points.length, 1) * .65; marks += `<rect x="${x-bw/2}" y="${y}" width="${bw}" height="${h-pad-y}" fill="#3978c5"/><text x="${x}" y="${h-25}" text-anchor="middle">${esc(p.label)}</text>`; });
    else { marks += `<polyline points="${coords.map(c => `${c.x},${c.y}`).join(' ')}" fill="none" stroke="#3978c5" stroke-width="3"/>`; coords.forEach(c => { marks += `<circle cx="${c.x}" cy="${c.y}" r="4" fill="#3978c5"/>`; }); }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${marks}</svg>`;
}
export async function reportDocx(path: string, title: string, body: string): Promise<string> {
  const doc = new Document({ sections: [{ children: [new Paragraph({ text: title, heading: HeadingLevel.TITLE }), ...body.split('\n').map(text => new Paragraph(text))] }] });
  await writeFile(path, await Packer.toBuffer(doc)); return path;
}
type PptxConstructor = new () => {
  layout: string;
  addSlide: () => { addText: (text: string, options: Record<string, unknown>) => unknown };
  writeFile: (props: { fileName: string }) => Promise<string>;
};
export async function reportPptx(path: string, title: string, body: string): Promise<string> {
  const PptxCtor = ((pptxgen as unknown as { default?: PptxConstructor }).default ?? pptxgen) as unknown as PptxConstructor;
  const pptx = new PptxCtor(); pptx.layout = 'LAYOUT_WIDE'; const slide = pptx.addSlide(); slide.addText(title, { x: .5, y: .4, w: 12, h: .7, fontSize: 28, bold: true }); slide.addText(body, { x: .7, y: 1.5, w: 11.5, h: 5, fontSize: 18, breakLine: false }); await pptx.writeFile({ fileName: path }); return path;
}
export async function reportPdf(path: string, title: string, body: string): Promise<string> {
  await new Promise<void>((resolve, reject) => { const pdf = new PDFDocument(); const stream = pdf.pipe(createWriteStream(path)); stream.on('finish', resolve); stream.on('error', reject); pdf.fontSize(24).text(title).moveDown().fontSize(12).text(body); pdf.end(); }); return path;
}
