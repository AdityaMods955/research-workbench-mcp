import { createHash } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export type SourceInput = { title: string; content: string; url?: string; sourceType?: string; metadata?: Record<string, unknown> };
export type SourceRow = { id: number; title: string; content: string; url: string | null; source_type: string; hash: string; created_at: string; metadata: string };
const dbPath = resolve(process.env.RESEARCH_VAULT_PATH ?? 'vault.db');
mkdirSync(dirname(dbPath), { recursive: true });
export const db = new DatabaseSync(dbPath);
db.exec(`PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS sources(id INTEGER PRIMARY KEY, title TEXT NOT NULL, content TEXT NOT NULL, url TEXT, source_type TEXT NOT NULL, hash TEXT NOT NULL UNIQUE, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, metadata TEXT NOT NULL DEFAULT '{}');
CREATE VIRTUAL TABLE IF NOT EXISTS sources_fts USING fts5(title, content, content='sources', content_rowid='id');
CREATE TRIGGER IF NOT EXISTS sources_ai AFTER INSERT ON sources BEGIN INSERT INTO sources_fts(rowid,title,content) VALUES(new.id,new.title,new.content); END;
CREATE TABLE IF NOT EXISTS notes(id INTEGER PRIMARY KEY, source_id INTEGER REFERENCES sources(id), note TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS tags(source_id INTEGER REFERENCES sources(id) ON DELETE CASCADE, tag TEXT NOT NULL, PRIMARY KEY(source_id,tag));
CREATE TABLE IF NOT EXISTS collections(id INTEGER PRIMARY KEY, name TEXT UNIQUE NOT NULL, description TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS collection_sources(collection_id INTEGER REFERENCES collections(id), source_id INTEGER REFERENCES sources(id), PRIMARY KEY(collection_id,source_id));
CREATE TABLE IF NOT EXISTS claims(id INTEGER PRIMARY KEY, source_id INTEGER REFERENCES sources(id), claim TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'unverified', evidence TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);`);

export function ingest(input: SourceInput): { id: number; duplicate: boolean; hash: string } {
  const hash = createHash('sha256').update(input.content).digest('hex');
  const existing = db.prepare('SELECT id FROM sources WHERE hash=?').get(hash) as { id: number } | undefined;
  if (existing) return { id: existing.id, duplicate: true, hash };
  const result = db.prepare('INSERT INTO sources(title,content,url,source_type,hash,metadata) VALUES(?,?,?,?,?,?)').run(input.title, input.content, input.url ?? null, input.sourceType ?? 'text', hash, JSON.stringify(input.metadata ?? {}));
  return { id: Number(result.lastInsertRowid), duplicate: false, hash };
}
export function getSource(id: number): SourceRow | undefined { return db.prepare('SELECT * FROM sources WHERE id=?').get(id) as SourceRow | undefined; }
export function searchSources(query: string, limit = 10): SourceRow[] {
  return db.prepare('SELECT s.* FROM sources_fts f JOIN sources s ON s.id=f.rowid WHERE sources_fts MATCH ? ORDER BY rank LIMIT ?').all(query, Math.min(Math.max(limit, 1), 100)) as unknown as SourceRow[];
}
