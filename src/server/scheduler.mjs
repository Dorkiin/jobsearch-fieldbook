import { backfill } from './descriptions.mjs';
import { expanded } from './markets.mjs';
import { statSync, statfsSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as sleep } from 'node:timers/promises';
import { feeds, entryPoint } from '../domain/feeds.mjs';
import { refresh, replay } from './ingestion.mjs';
import { atomic } from './store.mjs';
import { groupFor } from './limits.mjs';

// The supervised deployment is the sole writer. SQLite releases this separate
// lock on process exit even if the next container gets the same PID.
export function ownSchedule(db, path) {
  const lock = new DatabaseSync(path + '.scheduler');
  try {
    lock.exec('BEGIN IMMEDIATE');
    atomic(db, () => {
      db.prepare("UPDATE runs SET status='interrupted',finished=? WHERE status='running'").run(Date.now());
      db.exec(`UPDATE sources SET running=NULL, due=0, error='Interrupted refresh',
        failedSince=coalesce(failedSince,attempt) WHERE running IS NOT NULL`);
    });
    return lock;
  } catch (error) {
    lock.close();
    throw error;
  }
}

export async function checkReplay(db, run, registry = feeds) {
  const records = await replay(db, run, undefined, registry);
  const saved = new Map(db.prepare('SELECT id,data FROM vacancies WHERE run=? AND closed IS NULL').all(run)
    .map(row => [row.id, row.data]));
  if (saved.size !== records.length || records.some(record => saved.get(record.id) !== JSON.stringify(record)))
    throw Error('Replay mismatch for run ' + run);
}

// Leave headroom for the original boards and WAL commits on the shared 1 GB disk.
function roomForExpansion(db) {
  const file = db.prepare('PRAGMA database_list').get().file;
  if (!file) return true;
  const { bsize, bavail } = statfsSync(file);
  return bsize * bavail >= 230 * 1024 * 1024;
}

export async function schedule(db, command, selected = feeds) {
  const verified = new Set();
  const backfillOn = process.env.MATCHMAPPE_DE_BACKFILL ?? (expanded && command === 'watch' ? '1' : '0');
  const enrich = backfillOn === '1' && selected.some(feed => feed.key.startsWith('de-') && feed.ats === 'SmartRecruiters');
  do {
    const queuedAt = Date.now();
    const groups = new Map();
    const lowDisk = command === 'watch' && !roomForExpansion(db);
    if (lowDisk) console.error('Low disk space. Pausing additional Germany boards and keeping their last snapshots.');
    for (const feed of selected) {
      if (lowDisk && feed.key.startsWith('de-')) continue;
      const host = groupFor(entryPoint(feed));
      if (!groups.has(host)) groups.set(host, []);
      groups.get(host).push(feed);
    }
    async function consume(queue) {
      for (const feed of queue) {
        const result = await refresh(db, feed, { force: command === 'once', queuedAt });
        if (!result) continue;
        console.log(JSON.stringify(result));
        if (command === 'watch' && !result.error && !verified.has(result.source)) {
          try {
            await checkReplay(db, result.id, selected);
            console.log(JSON.stringify({ replayVerified: result.source, run: result.id }));
            verified.add(result.source);
          } catch (error) { console.error('Replay failed', result.source, error.message); }
        }
        if (result.error && command !== 'watch') process.exitCode = 1;
      }
    }
    const queues = Array.from(groups.values(), consume);
    if (!lowDisk && enrich) {
      queues.push(backfill(db,selected).then(result => {
        if (result.attempted) console.log(JSON.stringify({ descriptions:result }));
      }));
    }
    await Promise.all(queues);
    if (command === 'watch') await sleep(30000);
  } while (command === 'watch');
}

export function metrics(db) {
  const now = Date.now();
  const sources = db.prepare(`WITH observations AS (
    SELECT *, finished-lag(finished) OVER (PARTITION BY source ORDER BY id) gap
    FROM runs WHERE status='complete'
  )
  SELECT key, min(r.started) firstAttempt, s.success lastSuccess, s.due nextDue,
    ?-s.success ageMs, s.freshness targetMs, s.failedSince, s.running,
    count(r.id) FILTER (WHERE r.status<>'detail') attempts,
    count(r.id) FILTER (WHERE r.status='detail') detailsAttempted,
    count(r.id) FILTER (WHERE r.status='detail' AND r.relevant=1) detailsSaved,
    count(r.id) FILTER (WHERE r.status='detail' AND r.error IS NOT NULL) detailsFailed,
    count(r.id) FILTER (WHERE r.status='detail' AND r.finished IS NOT NULL AND r.relevant=0 AND r.error IS NULL) detailsIncomplete,
    count(r.id) FILTER (WHERE r.status='detail' AND r.finished IS NULL) detailsUnfinished,
    sum(r.status='complete') completed, sum(r.status='failed') failed,
    sum(r.status='interrupted') interrupted, max(o.gap) maxSuccessGapMs,
    p.vacancies canonical, p.confirmed,
    (SELECT count(*) FROM vacancies v WHERE v.source=s.key AND v.closed IS NULL
      AND json_extract(v.data,'$.job.languageEvidence')='english-ad') uncertain,
    (SELECT count(*) FROM vacancies v WHERE v.source=s.key AND v.closed IS NULL
      AND json_extract(v.data,'$.job.segment') IS NOT NULL) retail,
    round(1.0*p.relevant/nullif(p.vacancies,0),5) shortlistYield,
    max(r.delay) maxQueueMs, max(r.recovery) maxRecoveryMs,
    sum(r.requests) requests, sum(r.bytes) bytes,
    (SELECT count(*) FROM raw JOIN runs ON runs.id=raw.run WHERE runs.source=s.key
      AND (raw.status=429 OR raw.error='HTTP 503 Retry-After')) throttled,
    (SELECT reason FROM review WHERE source=s.key) reviewRequired,
    (SELECT sum(minutes) FROM maintenance WHERE source=s.key) maintenanceMin
    FROM sources s LEFT JOIN runs r ON r.source=s.key LEFT JOIN observations o ON o.id=r.id
    LEFT JOIN runs p ON p.id=s.published GROUP BY key ORDER BY key`).all(now);
  const file = db.prepare('PRAGMA database_list').get().file;
  const diskBytes = file ? ['', '-wal', '-shm', '.scheduler'].reduce((sum, ext) =>
    sum + (statSync(file + ext, { throwIfNoEntry: false })?.size ?? 0), 0) : null;
  // Count responses at the instant we persisted them. Do not equate retries
  // with scans, or a polled counter difference with the busiest minute.
  const traffic = db.prepare(`WITH minutes AS (
    SELECT s.adapter provider, CAST(p.fetched/60000 AS INTEGER) slot,
      count(*) n, count(*) FILTER(WHERE r.status='detail') details,
      count(*) FILTER(WHERE p.status IN (401,403,407,451) OR p.error LIKE 'Review required:%') denied,
      count(*) FILTER(WHERE p.status=429) throttles
    FROM raw p JOIN runs r ON r.id=p.run JOIN sources s ON r.source=s.key
    WHERE p.fetched>=? GROUP BY provider, slot)
    SELECT provider, sum(n) requests, sum(details) details, sum(denied) denied,
      sum(throttles) throttles, max(n) peakPerMinute, slot*60000 peakMinuteUtc
    FROM minutes GROUP BY provider ORDER BY provider`).all(now-24*60*60000);
  const bytes = db.prepare('PRAGMA page_size').get().page_size;
  const pages = db.prepare('PRAGMA page_count').get().page_count;
  const reusable = db.prepare('PRAGMA freelist_count').get().freelist_count;
  return { now, diskBytes, sources, traffic, databaseBytes: pages*bytes, reusableBytes: reusable*bytes,
    walBytes:file ? statSync(file+'-wal', {throwIfNoEntry:false})?.size ?? 0 : null };
}
