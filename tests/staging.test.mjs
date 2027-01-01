import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { openStore, snapshots } from '../src/server/store.mjs';
import { metrics, ownSchedule, checkReplay } from '../src/server/scheduler.mjs';
import { feeds } from '../src/domain/feeds.mjs';
import { refresh } from '../src/server/ingestion.mjs';

test('restart fences concurrent workers and retains Retry-After and published data even with PID reuse', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'matchmappe-stage-'));
  const path = join(dir, 'pilot.sqlite');
  let db = openStore(path);
  let lock = ownSchedule(db, path);
  t.after(() => {
    lock.close();
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const feed = feeds[0];
  const options = request => ({ request, force: true });
  const jobs = ['Fluent English.', 'Build dashboards.', 'Fluent German.'].map((text, i) => ({
    id: i + 1, title: 'Analyst', location: { name: 'Berlin' }, absolute_url: 'https://example.org/' + i,
    language: 'en', content: 'This is a full-time role. ' + text,
  }));
  const posted = () => Response.json({ jobs, meta: { total: jobs.length } });
  const first = await refresh(db, feed, options(posted));
  await checkReplay(db, first.id);
  assert.ok(metrics(db).diskBytes > 0);
  await refresh(db, feed, options(() => new Response('', { status: 429, headers: { 'Retry-After': '120' } })));
  const before = snapshots(db);
  const started = db.prepare("INSERT INTO runs(source,pid,status,started) VALUES(?,?,'running',?)")
    .run(feed.key, process.pid, Date.now());
  db.prepare('UPDATE sources SET running=? WHERE key=?').run(started.lastInsertRowid, feed.key);
  assert.throws(() => ownSchedule(db, path), /locked/);
  lock.close();
  db.close();
  db = openStore(path);
  lock = ownSchedule(db, path);
  assert.equal(await refresh(db, feed, options(posted)), undefined);
  const stats = () => metrics(db).sources.find(r => r.key === feed.key);
  const row = stats();
  assert.deepEqual([row.canonical, row.confirmed, row.uncertain], [3, 1, 1]);
  assert.deepEqual([row.completed, row.failed, row.interrupted, row.maintenanceMin], [1, 1, 1, null]);
  const current = entries => entries.find(r => r.key === feed.key);
  assert.deepEqual(current(snapshots(db)).jobs, current(before).jobs);
  assert.equal(current(snapshots(db)).stale, true);
  db.exec('UPDATE cooldown SET untilMs=0');
  await refresh(db, feed, options(posted));
  assert.equal(stats().completed, 2);
  assert.ok(Number.isFinite(stats().maxRecoveryMs));
});

test('a complete change of eligibility differs from an empty authoritative board', async t => {
  const db = openStore(':memory:');
  t.after(() => db.close());
  const feed = feeds[0];
  const posting = { id: 1, title: 'Analyst', location: { name: 'Berlin' }, absolute_url: 'https://example.org/a',
    content: 'This is a full-time role. Fluent English.' };
  const scan = jobs => refresh(db, feed, { force: true, request: async () => Response.json({ jobs, meta: { total: jobs.length } }) });
  await scan([posting]);
  const changed = await scan([{ ...posting, title: 'Part-time Analyst' }]);
  assert.deepEqual([changed.vacancies, changed.relevant], [1, 0]);
  assert.equal(db.prepare('SELECT closed FROM vacancies').get().closed, null);
  assert.equal(snapshots(db).flatMap(entry => entry.jobs).length, 0);
  await scan([]);
  assert.ok(db.prepare('SELECT closed FROM vacancies').get().closed);
  assert.deepEqual(db.prepare('SELECT state FROM history ORDER BY run').all().map(row => row.state), ['active', 'active', 'closed']);
});
