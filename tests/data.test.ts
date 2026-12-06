import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { dataSql, profile } from '../dist/data/tools.js';

const setup = new DatabaseSync(process.env.RESEARCH_DATA_PATH ?? 'research-data.db');
setup.exec('CREATE TABLE IF NOT EXISTS data (n INTEGER); INSERT INTO data(n) VALUES (7)');
setup.close();

test('data SQL allows reads and blocks mutation and multiple statements', () => {
  assert.throws(() => dataSql('DELETE FROM data'), /Only a single read-only/);
  assert.throws(() => dataSql('SELECT 1; DROP TABLE data'), /Only a single read-only/);
  assert.deepEqual(dataSql('WITH sample AS (SELECT 7 AS n) SELECT n FROM sample'), [{ n: 7 }]);
});
test('profile reports null and distinct counts', () => {
  const result = profile([{ city: 'Pune', score: 2 }, { city: 'Pune', score: null }]) as { rows: number; columns: Array<{ name: string; nulls: number; distinct: number }> };
  assert.equal(result.rows, 2); assert.equal(result.columns.find(c => c.name === 'score')?.nulls, 1); assert.equal(result.columns.find(c => c.name === 'city')?.distinct, 1);
});
