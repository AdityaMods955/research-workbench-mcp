import test from 'node:test';
import assert from 'node:assert/strict';
import { ingest, searchSources, getSource, db } from '../dist/vault/store.js';
import { runVaultTool } from '../dist/vault/tools.js';

test('vault deduplicates snapshots and searches with FTS5', async () => {
  const unique = `FTS5 lighthouse research ${Date.now()}`;
  const one = ingest({ title: 'Harbor notes', content: unique });
  const duplicate = ingest({ title: 'Another title', content: unique });
  assert.equal(duplicate.duplicate, true);
  assert.equal(searchSources('lighthouse').some(row => row.id === one.id), true);
  assert.equal(getSource(one.id)?.title, 'Harbor notes');
  const citation = await runVaultTool('research_cite', { id: one.id, style: 'apa', author: 'A. Researcher' }) as string;
  assert.match(citation, /A\. Researcher/);
  const claim = await runVaultTool('research_claim_add', { sourceId: one.id, claim: 'The beacon was restored.' }) as { id: number };
  await runVaultTool('research_claim_verify', { claimId: claim.id, evidence: 'Archive entry', status: 'verified' });
  assert.equal((db.prepare('SELECT status FROM claims WHERE id=?').get(claim.id) as { status: string }).status, 'verified');
});
