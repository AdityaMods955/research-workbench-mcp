import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chartSvg, reportDocx, reportPdf, reportPptx } from '../dist/report/generate.js';

test('chart output is SVG and document writers create their formats', async () => {
  const svg = chartSvg('bar', [{ label: 'A', value: 4 }], 'Example'); assert.match(svg, /<svg/); assert.match(svg, /Example/);
  const dir = await mkdtemp(join(tmpdir(), 'research-report-'));
  try {
    const docx = join(dir, 'a.docx'), pptx = join(dir, 'a.pptx'), pdf = join(dir, 'a.pdf');
    await reportDocx(docx, 'A title', 'A paragraph'); await reportPptx(pptx, 'A title', 'A paragraph'); await reportPdf(pdf, 'A title', 'A paragraph');
    assert.ok((await readFile(docx)).length > 100); assert.ok((await readFile(pptx)).length > 100); assert.match((await readFile(pdf)).toString('latin1'), /%PDF/);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
