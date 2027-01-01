import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { DatabaseSync } from 'node:sqlite';
import { dailyCounts, importDiagnostics } from '../src/server/import-diagnostics.mjs';
import { diagnostic, dimensions } from '../src/domain/diagnostics.mjs';

const valid = Uint8Array.of(0, dimensions[1].indexOf('timeout'), 1, 0, 0, 3);

test('daily import totals retain single failures, merge repeats and expire after 14 UTC days', () => {
  const db = new DatabaseSync(':memory:');
  const counts = dailyCounts(db);
  assert.equal(diagnostic('private.pdf'), 'unknown');
  const totals = () => db.prepare('SELECT total FROM import_counts ORDER BY outcome').all().map(row=>row.total);
  counts.add(valid);
  assert.deepEqual(totals(), [1]);
  dailyCounts(db).add(valid);
  assert.deepEqual(totals(), [2]);
  db.exec("UPDATE import_counts SET day=date('now','-13 days')");
  counts.prune();
  assert.deepEqual(totals(), [2]);
  db.exec("UPDATE import_counts SET day=date('now','-14 days')");
  counts.prune();
  assert.deepEqual(totals(), []);
  db.close();
});

test('only approved dimensions and origins can increment import totals', async t => {
  const db = new DatabaseSync(':memory:');
  const counts = dailyCounts(db);
  t.after(() => db.close());
  const origin = 'https://matchmappe.de';
  const server = createServer(importDiagnostics([origin], counts));
  server.listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const url = 'http://127.0.0.1:' + address.port + '/api/import-counts';
  async function send(body, site = origin, path = url) {
    return (await fetch(path, { method: 'POST', headers: {origin: site, 'content-type':'application/octet-stream'}, body })).status;
  }
  assert.equal(await send(Uint8Array.of(0,0,1,0,0,0)), 204);
  assert.equal(await send(Uint8Array.of(0,1,1,0,0,1)), 204);
  assert.equal(await send(Uint8Array.of(0,0,1,0,0,1)), 400);
  assert.equal(await send(Uint8Array.of(...valid,1)), 400);
  for (const i of valid.keys()) {
    const bad = valid.slice();
    bad[i] = 255;
    assert.equal(await send(bad), 400);
  }
  assert.equal(await send(valid), 204);
  assert.equal(await send(valid, 'https://example.org'), 403);
  assert.equal(await send(valid, origin, url + '?name=Ada'), 403);
  assert.equal(await send('Ada Example.pdf'), 400);
  assert.equal(await send(Uint8Array.of(255)), 400);
  assert.deepEqual(db.prepare('SELECT outcome FROM import_counts ORDER BY outcome').all().map(row=>row.outcome),
    ['attempt','success','timeout']);
});
