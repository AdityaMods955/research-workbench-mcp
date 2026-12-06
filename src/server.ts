import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { runVaultTool } from './vault/tools.js';
import { dataSql, exportData, loadData, profile } from './data/tools.js';
import { chartSvg, reportDocx, reportPdf, reportPptx } from './report/generate.js';

const obj = z.object({ title: z.string().optional(), content: z.string().optional(), url: z.string().optional(), path: z.string().optional(), kind: z.string().optional(), query: z.string().optional(), id: z.number().optional(), sourceId: z.number().optional(), note: z.string().optional(), tag: z.string().optional(), style: z.string().optional(), author: z.string().optional(), limit: z.number().optional(), name: z.string().optional(), description: z.string().optional(), action: z.string().optional(), claim: z.string().optional(), claimId: z.number().optional(), status: z.string().optional(), evidence: z.string().optional(), table: z.string().optional(), sql: z.string().optional(), cap: z.number().optional(), data: z.string().optional(), chartType: z.enum(['bar','line','pie']).optional(), points: z.array(z.object({ label: z.string(), value: z.number() })).optional(), body: z.string().optional(), format: z.string().optional() });
const vaultNames = ['research_ingest','research_import','research_search','research_get','research_note','research_tag','research_cite','research_refresh','research_export','research_collection','research_claim_add','research_claim_verify'];
function makeServer(): McpServer {
  const server = new McpServer({ name: 'research-workbench-mcp', version: '0.1.0' });
  for (const name of vaultNames) server.tool(name, `Research vault operation: ${name}`, obj.shape, async (args: Record<string, unknown>) => ({ content: [{ type: 'text', text: JSON.stringify(await runVaultTool(name, args), null, 2) }] }));
  const register = (name: string, description: string, fn: (a: Record<string, unknown>) => Promise<unknown> | unknown) => server.tool(name, description, obj.shape, async (args: Record<string, unknown>) => ({ content: [{ type: 'text', text: JSON.stringify(await fn(args), null, 2) }] }));
  register('data_load', 'Load CSV, TSV, JSON, or XLSX into local SQLite.', a => loadData(String(a.path), String(a.table ?? 'data')));
  register('data_sql', 'Run a read-only SELECT or WITH query against the loaded data database.', a => dataSql(String(a.sql), Number(a.cap ?? 500)));
  register('data_profile', 'Summarize nulls, distinct values, and samples for loaded data.', a => profile(dataSql(String(a.sql ?? 'SELECT * FROM data'), Number(a.cap ?? 500))));
  register('data_export', 'Export a query result as JSON.', async a => exportData(String(a.path ?? 'data-export.json'), dataSql(String(a.sql ?? 'SELECT * FROM data'), Number(a.cap ?? 500))));
  register('report_chart_svg', 'Create a self-contained SVG bar, line, or pie chart.', a => chartSvg((a.chartType ?? 'bar') as 'bar'|'line'|'pie', (a.points ?? []) as Array<{ label: string; value: number }>, String(a.title ?? '')));
  register('report_docx', 'Write a DOCX report.', a => reportDocx(String(a.path ?? 'report.docx'), String(a.title ?? 'Research report'), String(a.body ?? '')));
  register('report_pptx', 'Write a one-slide PPTX report.', a => reportPptx(String(a.path ?? 'report.pptx'), String(a.title ?? 'Research report'), String(a.body ?? '')));
  register('report_pdf', 'Write a PDF report.', a => reportPdf(String(a.path ?? 'report.pdf'), String(a.title ?? 'Research report'), String(a.body ?? '')));
  return server;
}
export async function startStdio(): Promise<void> { const server = makeServer(); await server.connect(new StdioServerTransport()); }
export async function startHttp(host = '127.0.0.1', port = 8790): Promise<void> {
  const expected = process.env.RESEARCH_DEVICE_ID;
  const http = createServer(async (req: IncomingMessage, res: ServerResponse) => {
    if (expected && req.headers['x-device-id'] !== expected) { res.writeHead(401).end('Unauthorized'); return; }
    if (req.url !== '/mcp') { res.writeHead(404).end('Not found'); return; }
    let body: unknown;
    if (req.method === 'POST') { let raw = ''; for await (const chunk of req) raw += chunk; try { body = JSON.parse(raw); } catch { res.writeHead(400).end('Invalid JSON'); return; } }
    const mcp = makeServer(); const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    try { await mcp.connect(transport); await transport.handleRequest(req, res, body); } catch (error) { if (!res.headersSent) res.writeHead(500); res.end(String(error)); } finally { res.on('close', () => { void transport.close(); void mcp.close(); }); }
  });
  await new Promise<void>(resolve => http.listen(port, host, resolve));
  console.error(`Research Workbench MCP listening at http://${host}:${port}/mcp`);
}
