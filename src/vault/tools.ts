import { readFile, writeFile } from 'node:fs/promises';
import { db, getSource, ingest, searchSources } from './store.js';
import { ingestDocument, ingestUrl } from './ingest.js';

export async function runVaultTool(name: string, a: Record<string, unknown>): Promise<unknown> {
  const text = (k: string, fallback = '') => String(a[k] ?? fallback);
  const id = Number(a.id ?? a.sourceId);
  switch (name) {
    case 'research_ingest': return a.url ? ingestUrl(text('url')) : a.path ? ingestDocument(text('path'), text('kind'), a.title ? text('title') : undefined) : ingest({ title: text('title', 'Untitled'), content: text('content'), sourceType: text('kind', 'text'), ...(a.url ? { url: text('url') } : {}) });
    case 'research_import': { const raw = JSON.parse(await readFile(text('path'), 'utf8')) as Array<Record<string, unknown>>; return raw.map(r => ingest({ title: String(r.title ?? 'Imported'), content: String(r.content ?? ''), ...(r.url ? { url: String(r.url) } : {}), sourceType: 'import' })); }
    case 'research_search': return searchSources(text('query'), Number(a.limit ?? 10));
    case 'research_get': return getSource(id) ?? { error: 'Source not found' };
    case 'research_note': db.prepare('INSERT INTO notes(source_id,note) VALUES(?,?)').run(id || null, text('note')); return { saved: true };
    case 'research_tag': db.prepare('INSERT OR IGNORE INTO tags(source_id,tag) VALUES(?,?)').run(id, text('tag')); return { tagged: true };
    case 'research_cite': { const s = getSource(id); if (!s) throw new Error('Source not found'); const author = text('author', 'Unknown'); const year = new Date(s.created_at).getFullYear(); const style = text('style', 'markdown'); if (style === 'bibtex') return `@misc{source${id}, author={${author}}, title={${s.title}}, year={${year}}, url={${s.url ?? ''}}}`; if (style === 'apa') return `${author} (${year}). ${s.title}.${s.url ? ` ${s.url}` : ''}`; if (style === 'chicago') return `${author}. “${s.title}.” ${year}.${s.url ? ` ${s.url}` : ''}`; return `[${s.title}](${s.url ?? `source:${id}`})`; }
    case 'research_refresh': { if (!a.url) throw new Error('url is required'); return ingestUrl(text('url')); }
    case 'research_export': { const result = a.id ? getSource(id) : db.prepare('SELECT * FROM sources ORDER BY id').all(); const path = text('path', 'research-export.json'); await writeFile(path, JSON.stringify(result, null, 2)); return { path, count: Array.isArray(result) ? result.length : result ? 1 : 0 }; }
    case 'research_collection': { const action = text('action', 'list'); if (action === 'create') { db.prepare('INSERT OR IGNORE INTO collections(name,description) VALUES(?,?)').run(text('name'), text('description')); return { created: true }; } if (action === 'add') { const c = db.prepare('SELECT id FROM collections WHERE name=?').get(text('name')) as { id: number } | undefined; if (!c) throw new Error('Collection not found'); db.prepare('INSERT OR IGNORE INTO collection_sources(collection_id,source_id) VALUES(?,?)').run(c.id, id); return { added: true }; } return db.prepare('SELECT c.name,c.description,count(cs.source_id) AS sources FROM collections c LEFT JOIN collection_sources cs ON cs.collection_id=c.id GROUP BY c.id').all(); }
    case 'research_claim_add': { const r = db.prepare('INSERT INTO claims(source_id,claim) VALUES(?,?)').run(id || null, text('claim')); return { id: Number(r.lastInsertRowid), status: 'unverified' }; }
    case 'research_claim_verify': db.prepare('UPDATE claims SET status=?,evidence=? WHERE id=?').run(text('status', 'verified'), text('evidence'), Number(a.claimId ?? id)); return { updated: true };
    default: throw new Error(`Unknown vault tool ${name}`);
  }
}
