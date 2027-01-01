import './settings.mjs';
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { gzipSync, gunzipSync } from 'node:zlib';
import { feeds, entryPoint } from '../domain/feeds.mjs';

export const hash = data => createHash('sha256').update(data).digest('hex');
export const minute = 60000;

export function openStore(path = process.env.MATCHMAPPE_DB || 'matchmappe.sqlite', selected = feeds) {
  const db = new DatabaseSync(path);
  db.exec(`PRAGMA busy_timeout=5000;
    PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS sources(
      key TEXT PRIMARY KEY, employer TEXT, adapter TEXT, endpoint TEXT, budget INTEGER, spacing INTEGER,
      freshness INTEGER, attempt INTEGER, success INTEGER, due INTEGER DEFAULT 0, error TEXT,
      published INTEGER, running INTEGER, failedSince INTEGER);
    CREATE TABLE IF NOT EXISTS maintenance(source TEXT, recorded INTEGER, minutes REAL, note TEXT);
    CREATE TABLE IF NOT EXISTS cooldown(source TEXT PRIMARY KEY, untilMs INTEGER);
    CREATE TABLE IF NOT EXISTS review(source TEXT PRIMARY KEY, reason TEXT, paused INTEGER);
    CREATE TABLE IF NOT EXISTS runs(
      id INTEGER PRIMARY KEY, source TEXT, version TEXT, started INTEGER, finished INTEGER, pid INTEGER,
      status TEXT, error TEXT, requests INTEGER DEFAULT 0, bytes INTEGER DEFAULT 0, delay INTEGER,
      vacancies INTEGER, relevant INTEGER, confirmed INTEGER, changes INTEGER, recovery INTEGER);
    CREATE TABLE IF NOT EXISTS blobs(hash TEXT PRIMARY KEY, body BLOB);
    CREATE TABLE IF NOT EXISTS raw(
      run INTEGER, url TEXT, attempt INTEGER, fetched INTEGER, status INTEGER, hash TEXT, etag TEXT,
      error TEXT, PRIMARY KEY(run,url,attempt));
    CREATE INDEX IF NOT EXISTS throttled ON raw(run) WHERE status=429 OR error='HTTP 503 Retry-After';
    CREATE TABLE IF NOT EXISTS vacancies(
      id TEXT PRIMARY KEY, source TEXT, firstSeen INTEGER, lastSeen INTEGER, closed INTEGER,
      run INTEGER, fingerprint TEXT, data TEXT);
    CREATE INDEX IF NOT EXISTS active ON vacancies(source,closed);
    CREATE TABLE IF NOT EXISTS descriptions(
      id TEXT PRIMARY KEY, fingerprint TEXT NOT NULL, run INTEGER, retry INTEGER, patch TEXT);
    CREATE TABLE IF NOT EXISTS history(
      run INTEGER, id TEXT, state TEXT, data TEXT, PRIMARY KEY(run,id));`);
  for (const feed of selected) db.prepare(`INSERT INTO sources(key,employer,adapter,endpoint,budget,spacing,freshness)
    VALUES(?,?,?,?,?,?,?) ON CONFLICT(key) DO UPDATE SET endpoint=excluded.endpoint
    WHERE sources.endpoint<>excluded.endpoint`)
    .run(feed.key, feed.company, feed.ats, entryPoint(feed), 'budget' in feed ? feed.budget : (feed.ats === 'SmartRecruiters' ? 160 : feed.ats === 'SuccessFactors' ? 32 : 3), 300, 60 * minute);
  return db;
}

export function atomic(db, work) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = work();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function payload(db, run, url) {
  const row = db.prepare(`SELECT hash,body,etag FROM raw JOIN blobs USING(hash)
    WHERE run=? AND url=? AND error IS NULL ORDER BY attempt DESC LIMIT 1`).get(run, url);
  if (!row) throw Error('Missing partition ' + url);
  const bytes = gunzipSync(row.body);
  if (hash(bytes) !== row.hash) throw Error('Corrupt partition ' + url);
  return bytes.toString('utf8');
}

export function stage(db, run, url, attempt, status, bytes, etag, error, previous) {
  const digest = previous || (bytes && hash(bytes));
  if (bytes && !db.prepare('SELECT 1 FROM blobs WHERE hash=?').get(digest))
    db.prepare('INSERT OR IGNORE INTO blobs VALUES(?,?)').run(digest, gzipSync(bytes));
  db.prepare('INSERT INTO raw VALUES(?,?,?,?,?,?,?,?)').run(run, url, attempt, Date.now(), status, digest, etag, error);
  db.prepare('UPDATE runs SET requests=requests+1,bytes=bytes+? WHERE id=?').run(bytes?.length ?? 0, run);
}

export function cadence(source, count, changed, requests) {
  const activity = Math.min(1, changed / Math.max(1, count) * 5 + count / 500);
  const cost = Math.min(1, requests / source.budget);
  const interval = minute * (55 - 40 * activity + 15 * cost);
  const minimum = source.key?.startsWith('de-') ? 40 * minute : 0;
  return Math.round(Math.min(source.freshness, Math.max(minimum, interval)));
}

export function publish(db, source, run, records) {
  const now = Date.now();
  const old = new Map(db.prepare('SELECT id,fingerprint FROM vacancies WHERE source=? AND closed IS NULL').all(source.key).map(r => [r.id, r.fingerprint]));
  const upsert = db.prepare(`INSERT INTO vacancies VALUES(?,?,?,?,NULL,?,?,?)
    ON CONFLICT(id) DO UPDATE SET lastSeen=excluded.lastSeen,closed=NULL,run=excluded.run,
      fingerprint=excluded.fingerprint,data=excluded.data`);
  const log = db.prepare('INSERT INTO history VALUES(?,?,?,?)');
  let changed = 0;
  for (const record of records) {
    const data = JSON.stringify(record);
    const fingerprint = hash(JSON.stringify(record, (key, value) =>
      ['checked','observed','partition'].includes(key) ? undefined : value));
    const modified = old.get(record.id) !== fingerprint;
    if (modified) changed++;
    old.delete(record.id);
    upsert.run(record.id, source.key, now, now, run, fingerprint, data);
    // An unchanged observation refers to the latest non-null version for this ID.
    log.run(run, record.id, 'active', modified ? data : null);
  }
  for (const id of old.keys()) {
    db.prepare('UPDATE vacancies SET closed=? WHERE id=?').run(now, id);
    log.run(run, id, 'closed', null);
  }
  changed += old.size;
  const jobs = records.filter(r => r.job);
  const { requests } = db.prepare('SELECT requests FROM runs WHERE id=?').get(run);
  const due = now + cadence(source, records.length, changed, requests);
  db.prepare(`UPDATE runs SET status='complete',finished=?,vacancies=?,relevant=?,confirmed=?,changes=?,recovery=? WHERE id=?`)
    .run(now, records.length, jobs.length, jobs.filter(r => r.job.languageEvidence === 'confirmed').length,
      changed, source.failedSince ? now - source.failedSince : null, run);
  db.prepare('UPDATE sources SET published=?,success=?,error=NULL,failedSince=NULL,running=NULL,due=? WHERE key=?')
    .run(run, now, due, source.key);
}

const iso = time => time ? new Date(time).toISOString() : null;
export function snapshots(db, includeGermany = true) {
  // One statement gives all readers the same committed view, even across a publication.
  const entries = new Map();
  for (const row of db.prepare(`SELECT s.*, json_extract(v.data,'$.job') AS job, d.patch FROM sources s
    LEFT JOIN vacancies v ON v.source=s.key AND v.closed IS NULL AND json_extract(v.data,'$.job') IS NOT NULL
    LEFT JOIN descriptions d ON d.id=v.id AND d.fingerprint=v.fingerprint
    WHERE ? OR s.key NOT LIKE 'de-%' ORDER BY s.key,v.id`).iterate(Number(includeGermany))) {
    if (!entries.has(row.key)) entries.set(row.key, {
      key: row.key, checkedAt: iso(row.success), attemptedAt: iso(row.attempt), error: row.error,
      stale: !!row.error || !row.success || Date.now() - row.success >= row.freshness, jobs: [],
    });
    if (row.job) {
      const job = JSON.parse(row.job);
      if (row.patch && job.summaryOnly) {
        Object.assign(job, JSON.parse(row.patch));
        delete job.summaryOnly;
      }
      entries.get(row.key).jobs.push(job);
    }
  }
  return [...entries.values()];
}
