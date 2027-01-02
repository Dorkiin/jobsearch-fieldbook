import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { collect, disclosure, feeds, normalize, entryPoint } from '../src/domain/feeds.mjs';
import { findDuplicate, salaryLabel } from '../src/domain/matchmappe.mjs';
import { refresh, replay } from '../src/server/ingestion.mjs';
import { openStore, snapshots, nextRefresh } from '../src/server/store.mjs';
import { liveRows, filteredLiveRows } from '../src/web/session.mjs';
import { retainSnapshot } from '../src/web/live.mjs';
import { metrics } from '../src/server/scheduler.mjs';
import { groupFor, retryTime } from '../src/server/limits.mjs';
import { filterLiveJobs } from '../src/domain/listings.mjs';

import { combineMarkets, germanBoards } from '../src/server/markets.mjs';

const gh = feeds[0], smart = feeds[3];
const row = { id: 1, title: 'Analyst', location: { name: 'Berlin' }, absolute_url: 'https://example.org/1',
  content: 'This is a full-time role. Fluent English.' };
const board = (jobs = [row], total = jobs.length) => Response.json({ jobs, meta: { total } }, { headers: { etag: '"a"' } });
const posting = { id: '123', name: row.title, location: { city: 'Berlin', country: 'DE' },
  typeOfEmployment: { label: 'Full-time' }, postingUrl: row.absolute_url, jobAd: { sections: { qualifications: { text: row.content } } } };
const xml = '<workzag-jobs><position><id>1</id><name>Analyst</name><office>Berlin</office><schedule>full-time</schedule><jobDescriptions><jobDescription><value><![CDATA[Fluent English.]]></value></jobDescription></jobDescriptions></position></workzag-jobs>';
const page = (totalFound = 1) => Response.json({ content: [posting], totalFound });
const options = request => ({ force: true, request });

test('Germany pilot indexes German summaries without detail fan-out and rejects incomplete markets', async t => {
  const feed = germanBoards.find(f=>f.ats==='SmartRecruiters');
  const db = openStore(':memory:',[feed]);
  t.after(()=>db.close());
  const item = {id:'123',name:'Verkäufer (m/w/d)',company:{identifier:feed.board},
    location:{city:'Hamburg',country:'de'},typeOfEmployment:{label:'Part-time'},language:{code:'de'}};
  const result = await refresh(db,feed,options(url=>{
    assert.equal(new URL(url).search,'?country=de&limit=100&offset=0');
    return Response.json({totalFound:1,content:[item]});
  }));
  assert.equal(result.requests,1);
  const [job] = snapshots(db)[0].jobs;
  assert.equal(job.location,'Hamburg, Germany');
  assert.equal(job.employment,'Part-time');
  assert.equal(job.posting,'');
  assert.equal(job.summaryOnly,true);
  assert.deepEqual(filterLiveJobs([job],{withDescription:true}),[]);
  assert.deepEqual(filteredLiveRows({liveCache:{feed:{jobs:[job]}},recommendation:{roles:['Verkäufer']}},{}),[]);
  assert.equal(job.applicationRoute,'Unverified');
  assert.equal(job.url,'https://jobs.smartrecruiters.com/'+feed.board+'/123');
  assert.deepEqual((await replay(db,result.id,undefined,[feed]))[0].job,job);
  for (const bad of [{...item,location:{country:'at'}},{...item,company:{identifier:'other'}},{...item,active:false}]) {
    const failed = await refresh(db,feed,options(()=>Response.json({totalFound:1,content:[bad]})));
    assert.equal(failed.status,'failed');
    assert.ok(snapshots(db)[0].stale);
    assert.deepEqual(snapshots(db)[0].jobs,[job]);
  }
});

test('Germany index is isolated and does not infer a German location from global remote ads', async () => {
  assert.equal(new Set(germanBoards.map(f=>f.key)).size,germanBoards.length);
  assert.ok(germanBoards.every(f=>!feeds.some(existing=>f.key===existing.key)));
  const board = germanBoards.find(f=>f.ats==='Greenhouse');
  const rows = ['Munich','Remote, Germany','Berlin, CT','Remote EMEA','Hamburg, NY'].map((name,i)=>({
    ...row,location:{name},id:i+1,absolute_url:'https://example.org/'+i,
  }));
  const records = await collect(board,async()=>JSON.stringify({jobs:rows,meta:{total:rows.length}}),null,new Date().toISOString());
  assert.deepEqual(records.map(r=>r.job.location),['Munich','Remote, Germany']);
});

test('Germany pilot retains the Personio locale and keeps distinct jobs with identical titles', async () => {
  const feed = germanBoards.find(f => f.ats === 'Personio' && f.locale === 'de');
  assert.equal(new URL(entryPoint(feed)).searchParams.get('language'), 'de');
  const role = { name:'Verkäufer', offices:['Store Berlin Mitte'], sections:[{name:'Dein Profil',value:'Freude am Verkauf'}] };
  const roles = [role,role,{...role,name:'Initiativbewerbung'},{...role,offices:['Berlin, CT']},{...role,offices:['Remote EMEA']}];
  const rows = await collect(feed,async()=>xml,()=>roles.map((item,id)=>({...item,id:id+1})),new Date().toISOString());
  const jobs = rows.map(r=>r.job).filter(Boolean);
  assert.equal(jobs.length,2);
  assert.notEqual(jobs[0].feedId,jobs[1].feedId);
  assert.equal(jobs[0].mustHaves,'Freude am Verkauf');
  assert.ok(jobs.every(job=>job.url.endsWith('?language=de')));
  assert.deepEqual(filterLiveJobs(jobs,{withDescription:true}),jobs);
});

test('shared API serializes slow bodies while an unrelated provider progresses', async t => {
  const db = database(t);
  const starts = [];
  let release = () => {};
  const body = new Promise(done => { release = () => done(undefined); });
  const first = refresh(db, gh, options(() => {
    starts.push(Date.now());
    const response = board();
    const read = response.arrayBuffer.bind(response);
    response.arrayBuffer = async () => { await body; return read(); };
    return response;
  }));
  const second = refresh(db, feeds[1], options(() => {
    starts.push(Date.now());
    return board();
  }));
  const other = await refresh(db, feeds[7], options(() => new Response(xml)));
  assert.equal(other.status, 'complete');
  await new Promise(done => setTimeout(done, 1050));
  assert.equal(starts.length, 1);
  release();
  assert.equal((await first).status, 'complete');
  assert.equal((await second).status, 'complete');
  assert.ok(starts[1] - starts[0] >= 1000);
  assert.equal(groupFor(entryPoint(feeds[7])), groupFor(entryPoint(feeds[8])));
});

test('provider Retry-After survives reopen and applies to siblings, including forced runs', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'shared-'));
  const path = join(dir,'test.sqlite');
  const db = openStore(path);
  const until = Math.ceil(Date.now()/1000)*1000 + 60000;
  try {
    await refresh(db, gh, options(() => new Response('', {status:503,headers:{'Retry-After':new Date(until).toUTCString()}})));
    assert.equal(metrics(db).sources.find(r => r.key===gh.key).throttled,1);
  } finally { db.close(); }
  const reopened = database(t,path);
  t.after(() => rmSync(dir, {recursive:true,force:true}));
  assert.equal(await refresh(reopened, feeds[1], options(() => board())), undefined);
  assert.equal(reopened.prepare('SELECT untilMs FROM cooldown WHERE source=?').get(groupFor(entryPoint(gh))).untilMs,until);
  assert.equal((await refresh(reopened, feeds[7], options(() => new Response(xml)))).status,'complete');
  for (const attempt of [1,2,3]) {
    const delay = retryTime(null,0,attempt);
    assert.ok(delay >= 1000 * 2 ** (attempt-1) && delay < 1500 * 2 ** (attempt-1));
  }
});

test('denial and challenge pause only the affected board and partial responses preserve snapshots', async t => {
  const db = database(t);
  await refresh(db,gh,options(() => board()));
  const initial = snapshots(db).find(s=>s.key===gh.key);
  for (const request of [
    () => new Response('{}',{status:206}),
    () => Response.json({jobs:[],meta:{total:0}},{headers:{'Content-Range':'bytes 0-3/50'}}),
    () => new Response('<html><title>Verify you are human</title></html>'),
    () => new Response('',{status:403}),
  ]) {
    const run = await refresh(db,gh,options(request));
    assert.equal(run.status,'failed');
    assert.equal(run.requests,1);
    const stale = snapshots(db).find(s=>s.key===gh.key);
    assert.ok(stale.stale);
    assert.deepEqual(stale.jobs,initial.jobs);
    assert.equal(db.prepare('SELECT closed FROM vacancies').get().closed,null);
    if (run.error.startsWith('Review required')) {
      assert.equal(await refresh(db,gh,options(() => board())),undefined);
      assert.ok(metrics(db).sources.find(s=>s.key===gh.key).reviewRequired);
      db.exec('DELETE FROM review');
    }
  }
  assert.equal((await refresh(db,feeds[1],options(() => board()))).status,'complete');
});
function database(t, path = ':memory:') {
  const db = openStore(path);
  db.exec('UPDATE sources SET spacing=0');
  t.after(() => db.close());
  return db;
}

test('each original board independently publishes the Matchmappe contract', async t => {
  const db = database(t);
  for (const feed of feeds.filter(f=>!('segment' in f) && !('nationwide' in f))) {
    const run = await refresh(db, feed, options(url => {
      if (feed.ats === 'Personio') return new Response(xml);
      if (feed.ats === 'Greenhouse') return board();
      return url.includes('?') ? page() : Response.json(posting);
    }));
    assert.equal(run.status, 'complete', feed.key);
    const [job] = snapshots(db).find(entry => entry.key === feed.key).jobs;
    assert.equal(job.role, row.title);
    assert.equal(job.company, feed.company);
    assert.equal(job.languageEvidence, 'confirmed');
    assert.equal(await refresh(db, feed), undefined);
  }
  assert.equal(snapshots(db).flatMap(entry => entry.jobs).length, 11);
});

test('same employer and requisition coalesce across URLs, preserving location and requisition differences', () => {
  const raw = { id: 1, req: 'A', title: 'Analyst', url: row.absolute_url, location: 'Berlin', berlin: true, description: row.content };
  const records = normalize(gh, [raw, { ...raw, url: 'https://example.org/2' }, { ...raw, location: 'Berlin Mitte' },
    { ...raw, req: 'B' }, { ...raw, req: '' }, { ...raw, req: '', url: raw.url + '?utm_source=ref' }], new Date().toISOString());
  assert.equal(records.length, 4);
  assert.equal(records[0].postings.length, 2);
  assert.equal(findDuplicate([records[0].job], { ...records[1].job, id: 'different' }), undefined);
});

test('conditional refresh, failed validation, recovery, closure and offline corrected replay', async t => {
  const db = database(t);
  const first = await refresh(db, gh, options(() => board()));
  const second = await refresh(db, gh, options((url, init) => {
    assert.equal(init.headers['If-None-Match'], '"a"');
    return new Response(null, { status: 304 });
  }));
  assert.equal(second.changes, 0);
  const [before] = snapshots(db).filter(entry => entry.key === gh.key);
  await refresh(db, gh, options(() => board([], 1)));
  const stale = snapshots(db).find(entry => entry.key === gh.key);
  assert.equal(stale.checkedAt, before.checkedAt);
  assert.equal(stale.stale, true);
  assert.deepEqual(stale.jobs, before.jobs);
  assert.equal(liveRows({ liveCache: { stale } })[0].open, 'Unchecked');
  assert.deepEqual(retainSnapshot(before, { partial: true, jobs: [] }).jobs, before.jobs);
  const closed = await refresh(db, gh, options(() => board([])));
  assert.equal(closed.status, 'complete');
  assert.ok(db.prepare('SELECT closed FROM vacancies').get().closed);
  assert.equal(db.prepare('SELECT count(*) n FROM history').get().n, 3);
  assert.equal(snapshots(db).flatMap(entry => entry.jobs).length, 0);
  const [fixed] = await replay(db, first.id, (source, load, parse, observed) =>
    collect(source, url => load(url).replace('Analyst', 'Corrected'), parse, observed));
  assert.equal(fixed.title, 'Corrected');
  assert.equal(fixed.evidence.fields.salary, 'unknown');
  assert.equal(fixed.evidence.fields.title, 'employer');
  assert.equal(fixed.evidence.observed, new Date(first.started).toISOString());
  assert.equal(snapshots(db).flatMap(entry => entry.jobs).length, 0);
});

test('retry only the failed detail, never publish a partial page or broken XML', async t => {
  const db = database(t);
  let calls = 0;
  const run = await refresh(db, smart, options(() => {
    calls++;
    if (calls === 1) return page();
    if (calls === 2) return new Response('', { status: 503 });
    return Response.json(posting);
  }));
  assert.equal(run.requests, 3);
  assert.equal(run.relevant, 1);
  for (const request of [() => page(2), url => url.includes('?') ? page() : new Response('', { status: 404 })]) {
    const failed = await refresh(db, smart, options(request));
    assert.equal(failed.status, 'failed');
    assert.equal(snapshots(db).flatMap(entry => entry.jobs).length, 1);
  }
  assert.equal((await refresh(db, feeds[7], options(() => new Response(xml.slice(0, -2))))).status, 'failed');
});

test('a crashed process leaves its staged page invisible and the next scheduled run recovers once', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'matchmappe-'));
  const path = join(dir, 'test.sqlite');
  const db = database(t, path);
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const request = async url => url.includes('?') ? page() : Response.json(posting);
  await refresh(db, smart, options(request));
  db.exec('UPDATE sources SET due=0');
  const child = spawnSync(process.execPath, ['--input-type=module', '-e', `
    import { openStore } from './src/server/store.mjs';
    import { refresh } from './src/server/ingestion.mjs';
    import { feeds } from './src/domain/feeds.mjs';
    await refresh(openStore(process.argv[1]), feeds[3], { request(url) {
      if (!url.includes('?')) process.exit(42);
      return Response.json({ content: [${JSON.stringify(posting)}], totalFound: 1 });
    }});
  `, path]);
  assert.equal(child.status, 42, String(child.stderr));
  assert.equal(db.prepare('SELECT count(*) n FROM raw WHERE run=2').get().n, 1);
  assert.equal(snapshots(db).flatMap(s => s.jobs).length, 1);
  const runs = await Promise.all([refresh(db, smart, { request }), refresh(db, smart, { request })]);
  assert.equal(runs.filter(Boolean).length, 1);
  assert.equal(db.prepare('SELECT status FROM runs WHERE id=2').get().status, 'interrupted');
  assert.equal(db.prepare('SELECT count(*) n FROM vacancies WHERE closed IS NULL').get().n, 1);
  assert.equal(db.prepare('SELECT count(*) n FROM history').get().n, 2);
});

test('pay provenance and schedule cost remain explicit', () => {
  const pay = { currency: 'EUR', min: 60000, max: 80000, period: 'YEARLY', method: 'survey' };
  const posted = disclosure(pay, null, row.absolute_url, '2026-01-01');
  assert.equal(posted.type, 'Employer-posted');
  const estimate = disclosure(null, pay, row.absolute_url, '2026-01-01');
  assert.equal(estimate.source, 'survey');
  assert.match(salaryLabel({ salaryType: estimate.type, salaryMax: 80000, salaryMin: 60000 }), /Estimate/);
  assert.equal(disclosure(null, null, '', '').type, 'Unknown');

});

test('a late publication failure rolls back closure and throttling survives manual retries', async t => {
  const db = database(t);
  await refresh(db, gh, options(() => board()));
  db.exec("CREATE TRIGGER reject_update BEFORE UPDATE OF published ON sources BEGIN SELECT RAISE(ABORT,'write failure'); END");
  const failed = await refresh(db, gh, options(() => board([])));
  assert.equal(failed.status, 'failed');
  assert.equal(db.prepare('SELECT closed FROM vacancies').get().closed, null);
  assert.equal(db.prepare('SELECT count(*) n FROM history').get().n, 1);
  assert.equal(snapshots(db).find(r => r.key === gh.key).stale, true);
  await refresh(db, gh, options(() => new Response('', { status: 429, headers: { 'Retry-After': '60' } })));
  assert.equal(await refresh(db, gh, options(() => board())), undefined);
});

test('missing locations and ambiguous pay do not acquire a location or pay basis', () => {
  const [record] = normalize(gh, [{ id: 1, title: 'Engineer', url: row.absolute_url, compensation: { min: 20, max: 30 } }], '2026-01-01');
  assert.equal(record.evidence.fields.location, 'unknown');
  assert.equal(record.salary.basis, null);
  assert.equal(record.salary.currency, null);
  assert.equal(record.job, null);
});

test('Greenhouse vacancies with missing schedules remain discoverable without asserting full-time',async()=>{
  const data=await collect(gh,async()=>JSON.stringify({jobs:[{...row,content:'Fluent English.'}],meta:{total:1}}),null,new Date().toISOString());
  assert.equal(data[0].job.employment,'Unspecified');
  assert.equal(data[0].evidence.fields.employment,'unknown');
});

test('nationwide publication keeps the original detail and removes overlapping board URLs', () => {
  const local = { url: 'https://example.org/1', posting: 'Retail duties' };
  const duplicate = { ...local, posting: '', summaryOnly: true };
  const second = { ...duplicate, url: 'https://example.org/2' };
  const feed = germanBoards[0];
  const entries = [{ key: feed.key, jobs: [duplicate,second] },{ key: 'original', jobs: [local] }];
  const merged = combineMarkets(entries, new Map([[feed.key, feed]]));
  assert.equal(merged[0].company, feed.company);
  assert.deepEqual(merged[0].jobs, [second]);
  assert.deepEqual(merged[1].jobs, [local]);
});

test('rolled-back inventory is hidden while the database retains the nationwide snapshot', t => {
  const db = openStore(':memory:',[gh,...germanBoards]);
  t.after(()=>db.close());
  assert.equal(snapshots(db).length, germanBoards.length + 1);
  assert.deepEqual(snapshots(db,false).map(entry => entry.key), [gh.key]);
  assert.equal(new Set(germanBoards.map(feed => feed.key)).size, germanBoards.length);
});

test('Sources stay spread inside the Berlin observation window through both clock changes',()=>{
  const keys=[...germanBoards,...feeds].map(feed=>feed.key);
  const local=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Berlin',hour:'2-digit'});
  for(const date of ['2027-03-28','2027-10-31']){
    const start=Date.parse(date+'T00:00:00Z');
    const slots=keys.map(k=>nextRefresh(k,start));
    assert.ok(new Set(slots).size>=40);
    for(const [i,t] of slots.entries()){
      assert.ok(['04','05'].includes(local.format(t)));
      assert.equal(nextRefresh(keys[i],t),t+12*3600000);
      assert.equal(nextRefresh(keys[i],t+45000),t+12*3600000);
      assert.equal(nextRefresh(keys[i],t-500),t);
    }
  }
});

test('recorded checks survive a restart and an incomplete advertised location cannot close earlier jobs',async t=>{
  const db=database(t);
  await refresh(db,gh,options(()=>board()));
  const saved=snapshots(db).find(q=>q.key===gh.key);
  assert.equal(Date.parse(saved.expiresAt)-Date.parse(saved.checkedAt),13*3600000);
  assert.equal((await refresh(db,gh,options(()=>board([{...row,location:null}])))).status,'failed');
  const held=snapshots(db).find(q=>q.key===gh.key);
  assert.deepEqual(held.jobs,saved.jobs);
  assert.equal(held.stale,true);
});
