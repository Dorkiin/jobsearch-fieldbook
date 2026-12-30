import test from 'node:test';
import assert from 'node:assert/strict';
import { collectBoard } from '../src/server/germany.mjs';
import { feeds } from '../src/domain/feeds.mjs';
import { liveCandidates, filterLiveJobs } from '../src/domain/listings.mjs';
import { openStore, snapshots } from '../src/server/store.mjs';
import { refresh } from '../src/server/ingestion.mjs';
import { checkReplay } from '../src/server/scheduler.mjs';

function board(t, key) {
  const db = openStore(':memory:');
  db.exec('UPDATE sources SET spacing=0');
  t.after(() => db.close());
  const feed = feeds.find(f => f.key === key);
  return {
    run: request => refresh(db, feed, { force: true, request }),
    read: () => snapshots(db).find(e => e.key === key),
    replay: id => checkReplay(db, id),
  };
}

test('Germany-wide Amazon pages preserve hours, student status and locations across replay and partial failure', async t => {
  const amazon = board(t, 'amazon-de');
  const jobs = Array.from({length:101}, (_,i) => ({
    id_icims: String(i), title: i === 100 ? 'Werkstudent Entwicklung' : 'Developer',
    city: 'Kiel', country_code:'DEU', job_path:'/en/jobs/' + i + '/developer',
    job_schedule_type: i === 100 ? 'part-time' : 'full-time',
    description: i === 100 ? 'Firmware testen. Deutschkenntnisse.' : 'Web development.',
  }));
  const request = url => {
    const params = new URL(url).searchParams;
    assert.equal(params.get('country'),'DEU');
    const start = Number(params.get('offset'));
    return Response.json({ hits:101, jobs:jobs.slice(start,start+100) });
  };
  const run = await amazon.run(request);
  assert.equal(run.status,'complete',run.error);
  await amazon.replay(run.id);
  const rows = liveCandidates(amazon.read().jobs,false,'electrical engineering');
  assert.equal(rows.length,1);
  assert.equal(rows[0].location,'Kiel');
  assert.equal(rows[0].employment,'Part-time');
  assert.equal(rows[0].contract,'Working student');
  assert.equal(filterLiveJobs(rows,{student:'Internship'}).length,0);
  jobs.pop();
  assert.equal((await amazon.run(request)).status,'failed');
  assert.equal(amazon.read().stale,true);
  assert.equal(amazon.read().jobs.length,101);
});

test('Historical Workday snapshots still replay offline',async ()=>{
  const paths = Array.from({length:21},(_,i)=>({externalPath:'/job/Munich/Example_JR'+i}));
  const request = (url,options) => {
    if (options.method === 'POST') {
      const { offset, appliedFacets } = JSON.parse(options.body);
      assert.equal(appliedFacets.locationHierarchy1.length,1);
      return Response.json({total: offset ? 0 : paths.length,jobPostings:paths.slice(offset,offset+20)});
    }
    const path = url.slice(url.indexOf('/job/'));
    return Response.json({jobPostingInfo:{
      title:'Development Intern',jobReqId:path.split('_')[1],timeType:'Full time',
      jobDescription:'Pursuing a BS or MS in EE or a related field.',posted:true,canApply:true,
      location:'France, Paris',additionalLocations:['Germany, Munich','Germany, Remote'],
      externalUrl:'https://nvidia.wd5.myworkdayjobs.com'+'/NVIDIAExternalCareerSite'+path,
    }});
  };
  const source = feeds.find(f => f.key === 'nvidia-de');
  const records = await collectBoard({...source, legacyWorkday:true},
    (url,options={})=>request(url,{method:options.body?'POST':'GET',...options}).text(), null, '2026-12-30');
  assert.equal(records.length,21);
});

test('NVIDIA careers pages preserve requisitions, student hours and German locations across replay',async t=>{
  const nvidia = board(t,'nvidia-de');
  let bad = false;
  const positions = Array.from({length:21},(_,id)=>({id,displayJobId:'JR'+id}));
  const request = url => {
    const params = new URL(url).searchParams;
    if (params.has('start')) {
      const start = Number(params.get('start'));
      return Response.json({status:200,data:{count:21,positions:positions.slice(start,start+10)}});
    }
    const id = Number(params.get('position_id'));
    return Response.json({status:200,data:{
      ...positions[id],name:'Development Intern',efcustomTextTimeType:['Full time'],
      jobDescription:'Pursuing a BS or MS in EE or a related field.',
      locations:['France, Paris','Germany, Munich','Remote - Germany'],
      publicUrl:'https://jobs.nvidia.com/careers/job/'+id,
      positionUserActions:{applyAction:{applyUrl:'https://nvidia.wd5.myworkdayjobs.com/NVIDIAExternalCareerSite/job/Munich/Role_JR'+(bad?'999':id)+'/apply/apply?source=Eightfold'}},
    }});
  };
  const run = await nvidia.run(request);
  assert.equal(run.status,'complete',run.error);
  await nvidia.replay(run.id);
  const jobs = liveCandidates(nvidia.read().jobs,false,'electrical engineering');
  assert.equal(jobs.length,21);
  assert.equal(jobs[0].applicationRoute,'Unverified');
  assert.equal(jobs[0].location,'Munich / Remote');
  assert.equal(jobs[0].employment,'Full-time');
  assert.equal(jobs[0].contract,'Internship');
  assert.equal(filterLiveJobs([{role:'A',company:'B'},...jobs],{sort:'students'})[0].contract,'Internship');
  bad = true;
  assert.equal((await nvidia.run(request)).status,'failed');
  assert.equal(nvidia.read().stale,true);
  assert.equal(nvidia.read().jobs.length,21);
});
