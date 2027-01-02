import { plainText } from '../domain/listings.mjs';
import { entryPoint } from '../domain/feeds.mjs';
import { inventoryFamily } from './inventory-scope.mjs';
import { descriptionPilot } from './description-scope.mjs';
import { usableText } from './germany.mjs';
import { loader, version } from './ingestion.mjs';
import { deadline, groupFor } from './limits.mjs';
import { atomic, minute } from './store.mjs';
import { postingKey } from './markets.mjs';

export function detailPatch(job, board, detail) {
  const id = postingKey(job).split('/').at(-1);
  const ad = new URL(detail.postingUrl);
  const city = detail.location?.city?.trim();
  const path = '/' + board + '/' + id;
  if (!/^\d+$/.test(id) || String(detail.id) !== id || detail.active !== true || detail.visibility !== 'PUBLIC'
    || detail.company?.identifier !== board || detail.location?.country?.toLowerCase() !== 'de'
    || (job.requisition && detail.refNumber !== job.requisition)
    || (city && job.location !== city + ', Germany')
    || detail.name?.trim() !== job.role || detail.releasedDate !== job.published
    || ad.origin !== 'https://jobs.smartrecruiters.com' || ad.username || ad.password
    || (ad.pathname !== path && !ad.pathname.startsWith(path + '-'))) throw Error('Mismatched or inactive posting');
  const sections = detail.jobAd?.sections;
  const duties = plainText(sections?.jobDescription?.text);
  const mustHaves = plainText(sections?.qualifications?.text);
  const posting = [duties, mustHaves].filter(Boolean).join('\n\n');
  if (duties.length < 150 || !usableText(posting)) return null;
  return { url: ad.href, posting: posting.slice(0,10000), mustHaves: mustHaves.slice(0,3000) };
}

// Details have their own clock. A failed detail never closes an ad or replaces a board snapshot.
export async function backfill(db, selected, limit = 30, request = fetch) {
  const boards = new Map(selected.filter(f => f.nationwide && f.ats === 'SmartRecruiters').map(f => [f.key,f]));
  const now = Date.now();
  const candidates = db.prepare(`SELECT v.id,v.source,v.fingerprint,json_extract(v.data,'$.job') AS job
    FROM vacancies v JOIN sources s ON v.source=s.key
    LEFT JOIN descriptions d ON d.id=v.id AND d.fingerprint=v.fingerprint
    WHERE v.closed IS NULL AND s.adapter='SmartRecruiters' AND s.key LIKE 'de-%'
    AND s.error IS NULL AND s.success+s.freshness>? AND coalesce(d.retry,0)<=?
    AND NOT EXISTS(SELECT 1 FROM review WHERE source=s.key)
    AND json_extract(v.data,'$.job.summaryOnly')=1 ORDER BY d.retry IS NOT NULL, v.id`).all(now,now)
    .filter(row=>boards.has(row.source) && deadline(db,row.source)<=now)
    .map(row=>({...row,job:JSON.parse(row.job)})).filter(row=>inventoryFamily(row.job));
  const first = new Set(descriptionPilot(candidates.map(x=>x.job)).map(x=>x.job.url));
  candidates.sort((a,b)=>Number(first.has(b.job.url))-Number(first.has(a.job.url)));
  let saved = 0, attempted = 0, incomplete = 0, failed = 0;
  const paused = db.prepare('SELECT 1 FROM review WHERE source=?');
  for (const { id, source, fingerprint, job } of candidates) {
    if (attempted >= limit) break;
    const board = boards.get(source);
    const endpoint = entryPoint(board).split('?')[0];
    if (deadline(db,groupFor(endpoint)) > Date.now()+10000) break;
    if (deadline(db,source)>Date.now() || paused.get(source)) continue;
    const number = postingKey(job).split('/').at(-1);
    if (!/^\d+$/.test(number) || postingKey(job) !== 'https://jobs.smartrecruiters.com/'+board.board+'/'+number) continue;
    const run = db.prepare("INSERT INTO runs(source,version,started,pid,status,delay) VALUES(?,?,?,?,'detail',0)")
      .run(source,version,Date.now(),process.pid).lastInsertRowid;
    const reader = loader(db,{key:source,endpoint,budget:1,spacing:0,published:null},run,request);
    attempted++;
    let patch = null, error = null;
    try {
      const body = await reader.load(endpoint+'/'+number);
      patch = detailPatch(job,board.board,JSON.parse(body));
      if (patch) saved++;
      else incomplete++;
    } catch (e) { error = e.message; failed++; }
    const finished = Date.now();
    const failedRequest = error && !/^(?:HTTP (404|410)|Mismatched or inactive posting)$/.test(error);
    atomic(db,()=>{
      db.prepare('UPDATE runs SET finished=?,error=?,relevant=? WHERE id=?').run(finished,error,Number(!!patch),run);
      // Do not discard a previously validated description on transient network failures.
      const retry = finished + (patch ? 7 * 1440 : failedRequest ? 60 : 1440) * minute;
      db.prepare(`INSERT INTO descriptions(id,fingerprint,run,retry,patch) VALUES(?,?,?,?,?)
        ON CONFLICT(id) DO UPDATE SET fingerprint=excluded.fingerprint,run=excluded.run,retry=excluded.retry,
          patch=CASE WHEN descriptions.fingerprint=excluded.fingerprint AND ? THEN descriptions.patch ELSE excluded.patch END`)
        .run(id,fingerprint,run,retry,patch ? JSON.stringify(patch) : null,Number(!!failedRequest));
    });
    if (failedRequest && !paused.get(source)) break;
  }
  return { attempted, saved, incomplete, failed, pendingAtStart:candidates.length };
}
