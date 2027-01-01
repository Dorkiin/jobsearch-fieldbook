import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { failureCounters, importDiagnostics } from '../src/server/import-diagnostics.mjs';
import { diagnostic, failureCodes } from '../src/domain/diagnostics.mjs';

test('CV diagnostics discard arbitrary values and suppress rare daily categories', () => {
  const logs = [];
  const counts = failureCounters(line => logs.push(line));
  for (const value of ['Ada Example.pdf', 'ada@example.org', 'pdf_read\nmore', '__proto__', 2, null]) {
    assert.equal(diagnostic(value), 'unknown');
    assert.equal(counts.add(value), false);
  }
  for (let i = 0; i < 4; i++) counts.add('password');
  counts.flush();
  assert.deepEqual(logs, []);
  counts.add('password');
  for (let i = 0; i < 5; i++) counts.add('no_text');
  counts.flush();
  counts.flush();
  assert.deepEqual(logs, ['{"cvImportFailures":{"no_text":5}}']);
});

test('failure counter accepts only a single allowlisted byte from the approved app', async t => {
  const origin = 'https://matchmappe.de';
  const server = createServer(importDiagnostics([origin], () => assert.fail('Unexpected log')));
  server.listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const url = 'http://127.0.0.1:' + address.port + '/api/import-failures';
  async function send(body, site = origin, path = url) {
    return (await fetch(path, { method: 'POST', headers: {origin: site, 'content-type':'application/octet-stream'}, body })).status;
  }
  const valid = Uint8Array.of(failureCodes.indexOf('timeout'));
  assert.equal(await send(valid), 204);
  assert.equal(await send(valid, 'https://example.org'), 403);
  assert.equal(await send(valid, origin, url + '?name=Ada'), 403);
  assert.equal(await send('Ada Example.pdf'), 400);
  assert.equal(await send(Uint8Array.of(255)), 400);
  assert.equal(await send(Uint8Array.of(1, 2)), 400);
});
