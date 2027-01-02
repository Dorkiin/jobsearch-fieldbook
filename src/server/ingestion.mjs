import { setTimeout as sleep } from 'node:timers/promises';
import { feeds } from '../domain/feeds.mjs';
import { collectBoard } from './germany.mjs';
import { atomic, minute, payload, publish, stage } from './store.mjs';
import { parseXml } from './xml.mjs';
import { acquire, deadline, defer, groupFor, retryTime } from './limits.mjs';

export const version = 'feeds-10';
function alive(pid) {
  try { process.kill(pid, 0); return true; }
  catch (error) { return error.code !== 'ESRCH'; }
}

function claim(db, key, force, queuedAt) {
  return atomic(db, () => {
    const source = db.prepare('SELECT * FROM sources WHERE key=?').get(key);
    const now = Date.now();
    if (db.prepare('SELECT 1 FROM review WHERE source=?').get(key)) return;
    if (deadline(db,key) > now || deadline(db,groupFor(source.endpoint)) > now + 10000) return;
    if (source.running) {
      const prior = db.prepare('SELECT * FROM runs WHERE id=?').get(source.running);
      if (alive(prior.pid)) return;
      db.prepare("UPDATE runs SET status='interrupted',finished=? WHERE id=?").run(now, prior.id);
      source.failedSince ??= prior.started;
    } else if (!force && source.due > now) return;
    const run = db.prepare("INSERT INTO runs(source,version,started,pid,status,delay) VALUES(?,?,?,?,'running',?)")
      .run(key, version, now, process.pid, Math.max(0, now - (!force && source.due ? source.due : queuedAt))).lastInsertRowid;
    db.prepare('UPDATE sources SET running=?,attempt=?,failedSince=? WHERE key=?').run(run, now, source.failedSince, key);
    return { source, run, observed: new Date(now).toISOString() };
  });
}

export function loader(db, source, run, request) {
  let remaining = source.budget;
  let next = 0;
  const group = groupFor(source.endpoint);
  async function load(url, post) {
    const target = post?.url ?? url;
    if (groupFor(target) !== group) throw Error('Unexpected API host');
    // Revalidate every partition. After a 304 the next run fetches it unconditionally.
    const last = !post && source.published &&
      db.prepare(`SELECT hash,etag FROM raw WHERE run=? AND url=? AND error IS NULL AND etag IS NOT NULL
        AND fetched >= ? AND status=200`).get(source.published, url, Date.now() - 1440 * minute);
    for (let attempt = 1; attempt <= 3; attempt++) {
      if (--remaining < 0) throw Error('Request budget exhausted');
      await sleep(Math.max(0, next - Date.now()));
      const release = await acquire(db, group);
      let status = 0, bytes = null, etag = null;
      let retryAfter = 0;
      let denial = '';
      try {
        const response = await request(target, { redirect: 'manual', signal: AbortSignal.timeout(20000),
          ...(post ? { method: 'POST', body: post.body, headers: { 'Content-Type': 'application/json' } }
            : { headers: last ? { 'If-None-Match': last.etag } : {} }) });
        status = response.status;
        if ([401,403,407,451].includes(status)) denial = 'Access denied HTTP ' + status;
        if (response.headers.get('cf-mitigated') === 'challenge' ||
          /captcha|challenge|access[-_]denied/i.test(response.headers.get('location') ?? '')) denial = 'Challenge page';
        const wait = response.headers.get('retry-after');
        if (status === 429 || status === 503) {
          retryAfter = retryTime(wait, Date.now(), attempt);
          defer(db, group, retryAfter);
        }
        etag = response.headers.get('etag');
        if (status === 304 && last && !denial) {
          const text = payload(db, source.published, url);
          stage(db, run, url, attempt, status, null, last.etag, null, last.hash);
          next = Date.now() + source.spacing;
          return text;
        }
        bytes = Buffer.from(await response.arrayBuffer());
        const page = bytes.toString('utf8',0,65536);
        if (/^\s*(?:<!--[\s\S]*?-->\s*)*<(?:!doctype html|html|head|body|title|form|script|div)\b/i.test(page) &&
          /captcha|verify (?:that )?you are (?:a )?human|access denied|just a moment|challenge-platform/i.test(page))
          denial = 'Challenge or access denial';
        if (denial) throw Error(denial);
        if (status !== 200) throw Error('HTTP ' + status + (status === 503 && wait ? ' Retry-After' : ''));
        if (response.headers.has('content-range')) throw Error('Partial response');
      } catch (error) {
        const message = denial ? 'Review required: ' + denial : error.cause?.code || error.message;
        if (denial) db.prepare('INSERT OR REPLACE INTO review VALUES(?,?,?)').run(source.key, message, Date.now());
        const transient = !denial && (!status || status === 408 || status === 429 || status >= 500 || status === 200 && !bytes);
        if (transient && !retryAfter) {
          retryAfter = retryTime(null, Date.now(), attempt);
          defer(db, source.key, retryAfter);
        }
        stage(db, run, url, attempt, status, bytes, etag, message, null);
        if (!transient || !remaining || attempt === 3
          || retryAfter > Date.now() + 10000) throw Error(message);
        next = Math.max(Date.now() + source.spacing, retryAfter);
        continue;
      } finally {
        release();
      }
      stage(db, run, url, attempt, status, bytes, etag, null, null);
      next = Date.now() + source.spacing;
      return bytes.toString('utf8');
    }
    throw Error('Partition failed');
  }
  return { load, nextAllowed: () => deadline(db, group) };
}

export async function refresh(db, feed, { force = false, request = fetch, queuedAt = Date.now() } = {}) {
  const task = claim(db, feed.key, force, queuedAt);
  if (!task) return;
  const { run, source, observed } = task;
  const reader = loader(db, source, run, request);
  try {
    const records = await collectBoard(feed, reader.load, parseXml, observed);
    atomic(db, () => publish(db, source, run, records));
  } catch (error) {
    atomic(db, () => {
      const now = Date.now();
      db.prepare("UPDATE runs SET status='failed',finished=?,error=? WHERE id=?").run(now, error.message, run);
      // Five-minute probing after every persistent parse failure can exceed
      // the healthy schedule many times over. Keep the first fast retry.
      const delay = source.failedSince ? Math.min(180 * minute, Math.max(10 * minute, (now-source.failedSince)*2)) : 5 * minute;
      db.prepare('UPDATE sources SET running=NULL,error=?,failedSince=coalesce(failedSince,?),due=? WHERE key=?')
        .run(error.message, now, Math.max(reader.nextAllowed(), now + delay), feed.key);
    });
  }
  return db.prepare('SELECT * FROM runs WHERE id=?').get(run);
}

export async function replay(db, run, extract = collectBoard, registry = feeds) {
  const info = db.prepare('SELECT * FROM runs WHERE id=?').get(run);
  if (!info) throw Error('Unknown run');
  const feed = registry.find(f => f.key === info.source);
  const source = info.version === 'feeds-9' ? { ...feed, legacyScope: true }
    : info.version === 'feeds-6' && info.source === 'nvidia-de' ? { ...feed, legacyWorkday: true } : feed;
  return extract(source, url => payload(db, run, url), parseXml, new Date(info.started).toISOString());
}
