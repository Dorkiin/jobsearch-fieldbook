import test from 'node:test';
import assert from 'node:assert/strict';
import { inventoryFamily } from '../src/server/inventory-scope.mjs';
import { combineMarkets, marketBytes, germanBoards, priorityBoards, regionalBoards } from '../src/server/markets.mjs';
import { backfill, detailPatch } from '../src/server/descriptions.mjs';
import { metrics } from '../src/server/scheduler.mjs';
import { openStore, snapshotBoards, snapshots } from '../src/server/store.mjs';
import { refresh, replay } from '../src/server/ingestion.mjs';
import { candidatePool } from '../src/web/comparison.mjs';
import { groupFor } from '../src/server/limits.mjs';
import { entryPoint } from '../src/domain/feeds.mjs';

const date = '2026-12-20T14:00:00Z';
const duties = 'Build reliable pipelines and maintain automated tests for financial reporting. '.repeat(11);
const preferences = { location:'Germany',employment:'Any employment type' };
const ashby = priorityBoards.find(f=>f.ats==='Ashby');
const personio = priorityBoards.find(f=>f.ats==='Personio' && f.officesDE?.size);
const feed = germanBoards.find(f=>f.ats==='SmartRecruiters');
const entry = { id:'123',name:'Data Engineer',releasedDate:date,company:{identifier:feed.board},
  location:{city:'Hamburg',country:'de'},typeOfEmployment:{label:'Full-time'} };
const detail = { ...entry, active:true,visibility:'PUBLIC', postingUrl:'https://jobs.smartrecruiters.com/'+feed.board+'/123-data-engineer',
  jobAd:{sections:{jobDescription:{text:duties},qualifications:{text:'SQL required.'}}} };
function database(t, board) {
  const db = openStore(':memory:',[board]);
  t.after(()=>db.close());
  // Fixture responses are local. Avoid real host delays in these isolated stores.
  db.prepare('UPDATE sources SET spacing=0').run();
  return db;
}
async function load(db, source, value) {
  db.exec('DELETE FROM cooldown');
  return refresh(db, source, { force:true, request:async()=> typeof value==='string' ? new Response(value) : Response.json(value) });
}
async function details(db, response) {
  db.exec('DELETE FROM cooldown');
  return backfill(db,[feed],2,async url=>{
    assert.equal(url,entryPoint(feed).split('?')[0]+'/123');
    return response;
  });
}
const page = (item=entry)=>({content:[item],totalFound:1});

test('Germany boards have non-overlapping keys and share their provider budgets',()=>{
  const keys = [...germanBoards,...priorityBoards,...regionalBoards].map(x=>x.key);
  assert.equal(new Set(keys).size,keys.length);
  assert.equal(priorityBoards.length,96);
  assert.equal(groupFor(entryPoint(personio)), 'jobs.personio.de');
  assert.equal(groupFor(entryPoint(ashby)), 'api.ashbyhq.com');
});

test('Ashby publishes a public posting once, only for explicit German sites, with job text and replay', async t=>{
  const db=database(t,ashby);
  const url = 'https://jobs.ashbyhq.com/'+ashby.board+'/abc-1';
  const site = { location:'Frankfurt',address:{postalAddress:{addressCountry:'DE'}} };
  const ad={title:'Data Engineer',id:'abc-1',location:'London',secondaryLocations:[site,site],
    jobUrl:url,descriptionPlain:duties,employmentType:'FullTime',isListed:true,publishedAt:date};
  const snap=await load(db,ashby,{jobs:[ad,{...ad,id:'hidden',isListed:false},{...ad,id:'foreign',secondaryLocations:[]},
    {...ad,id:'us',location:'Berlin',address:{postalAddress:{addressCountry:'US'}},secondaryLocations:[]}]});
  assert.equal(snap.status,'complete');
  const [record]=await replay(db,snap.id,undefined,[ashby]);
  const jobs=snapshots(db)[0].jobs;
  assert.deepEqual(jobs,[record.job]);
  assert.equal(jobs[0].url,url);
  assert.equal(jobs[0].location,'Frankfurt');
  assert.equal(jobs[0].employment,'Full-time');
  assert.equal(candidatePool(jobs,preferences,{},{}).length,1);
  for (const bad of [{jobs:[ad,ad]}, {}, {jobs:[{...ad,jobUrl:'https://example.org/ad'}]}]) {
    assert.equal((await load(db,ashby,bad)).status,'failed');
    assert.deepEqual(snapshots(db)[0].jobs,jobs);
  }
});

test('Personio scopes German offices to the audited board and keeps the original German vacancy link',async t=>{
  const db=database(t,personio);
  const office=[...personio.officesDE][0];
  const xml='<workzag-jobs><position><id>91</id><name>Data Analyst</name><office>'+office+
    '</office><jobDescriptions><jobDescription><name>Profil</name><value><![CDATA[<p>'+duties+
    '</p>]]></value></jobDescription></jobDescriptions></position></workzag-jobs>';
  assert.equal((await load(db,personio,xml)).status,'complete');
  const [job]=snapshots(db)[0].jobs;
  assert.equal(job.url,'https://'+personio.board+'.jobs.personio.de/job/91?language=de');
  assert.equal(job.posting,duties.trim());
  await load(db,personio,xml.replace(office,'Wien'));
  assert.equal(snapshots(db)[0].jobs.length,0);
});

test('SmartRecruiters enriches only a matching summary, survives refresh and invalidates on change',async t=>{
  const db=database(t,feed);
  const run=await load(db,feed,page());
  assert.equal(run.requests,1);
  const jobs=()=>snapshots(db)[0].jobs;
  assert.equal(candidatePool(jobs(),preferences,{},{}).length,0);
  assert.equal((await details(db,Response.json(detail))).saved,1);
  assert.equal(jobs()[0].url,detail.postingUrl);
  assert.equal(jobs()[0].mustHaves,'SQL required.');
  assert.equal(candidatePool(jobs(),preferences,{},{}).length,1);
  assert.equal((await replay(db,run.id,undefined,[feed]))[0].job.summaryOnly,true);
  await load(db,feed,page());
  assert.equal((await details(db,Response.json(detail))).attempted,0);
  assert.ok(jobs()[0].posting.includes('pipelines'));
  await load(db,feed,page({...entry,name:'BI Developer'}));
  assert.equal(jobs()[0].summaryOnly,true);
  assert.equal((await details(db,Response.json(detail))).saved,0);
  assert.equal(jobs()[0].posting,'');
  await load(db,feed,{content:[],totalFound:0});
  assert.deepEqual(jobs(),[]);
});

test('SmartRecruiters rejects stale details, wrong employers and foreign links, and ignores boilerplate',()=>{
  const job={url:detail.postingUrl,role:entry.name,published:date,location:'Hamburg, Germany'};
  for (const invalid of [{active:false},{id:567},{company:{identifier:'other'}},{releasedDate:'2025-11-02'},
    {visibility:'PRIVATE'},{location:{country:'fr'}},{location:{city:'Munich',country:'de'}},{postingUrl:detail.postingUrl.replace('123','1230')},
    {postingUrl:'https://other.invalid/'+feed.board+'/123'}])
    assert.throws(()=>detailPatch(job,feed.board,{...detail,...invalid}));
  assert.equal(detailPatch(job,feed.board,{...detail,jobAd:{sections:{additionalInformation:{text:duties}}}}),null);
  const partner = {url:'https://jobs.smartrecruiters.com/'+feed.board+'/123'};
  const rows=combineMarkets([{key:'original',jobs:[{url:detail.postingUrl}]},{key:feed.key,jobs:[partner]}],new Map([[feed.key,feed]]));
  assert.equal(rows[1].jobs.length,0);
});

test('Failed details retain the summary, persist Retry-After, and leave the discovery refresh complete',async t=>{
  const db=database(t,feed);
  await load(db,feed,page());
  const result=await details(db,new Response(null,{status:429,headers:{'retry-after':'90'}}));
  assert.equal(result.saved,0);
  assert.ok(Number(db.prepare("SELECT untilMs FROM cooldown WHERE source='api.smartrecruiters.com'").get().untilMs)>Date.now()+80000);
  assert.equal(snapshots(db)[0].jobs[0].summaryOnly,true);
  assert.equal(snapshots(db)[0].stale,false);
  assert.equal(db.prepare('select status from runs where id=1').get().status,'complete');
});
test('SmartRecruiters limits requests, resumes after restart and avoids unrelated jobs',async t=>{
  const db=database(t,feed);
  const items = [entry,{...entry,id:'124',name:'Senior Data Engineer'},{...entry,id:'125',name:'Press Officer'}];
  await load(db,feed,{content:items,totalFound:3});
  const seen=[];
  const request = async url=>{
    const id = url.split('/').at(-1);
    const item = items.find(row=>row.id===id);
    seen.push(id);
    return Response.json({...detail,...item,postingUrl:detail.postingUrl.replace('123',id)});
  };
  for (let pass=0; pass<2; pass++) {
    db.exec('DELETE FROM cooldown');
    assert.equal((await backfill(db,[feed],1,request)).saved,1);
  }
  assert.deepEqual(seen.sort(),['123','124']);
  assert.equal((await backfill(db,[feed],1,request)).attempted,0);
  assert.deepEqual(snapshots(db)[0].jobs.filter(j=>j.summaryOnly).map(j=>j.role),['Press Officer']);
});

test('A transient detail failure retains validated text and an employer withdrawal drops the overlay',async t=>{
  const db=database(t,feed);
  await load(db,feed,page());
  await details(db,Response.json(detail));
  db.exec('UPDATE descriptions SET retry=0');
  await details(db,new Response(null,{status:503}));
  assert.equal(snapshots(db)[0].jobs[0].url,detail.postingUrl);
  db.exec('UPDATE descriptions SET retry=0');
  await details(db,Response.json({...detail,active:false}));
  assert.equal(snapshots(db)[0].jobs[0].summaryOnly,true);
});

test('Personio short text remains a searchable link but cannot enter the CV pool',async t=>{
  const db=database(t,personio);
  const xml='<workzag-jobs><position><id>52</id><name>Data Analyst</name><office>Berlin</office>'+
    '<jobDescriptions><jobDescription><value>Visit our careers page</value></jobDescription></jobDescriptions></position></workzag-jobs>';
  await load(db,personio,xml);
  const rows=snapshots(db)[0].jobs;
  assert.equal(rows[0].summaryOnly,true);
  assert.equal(candidatePool(rows,preferences,{},{}).length,0);
});

test('Personio store assignments use the advertised city without expanding a field region into duplicate vacancies',async t=>{
  const service=priorityBoards.find(b=>b.board==='tmsgmbh');
  const db=database(t,service);
  const position=(id,role,office)=>'<position><id>'+id+'</id><name>'+role+'</name><office>'+office+
    '</office><jobDescriptions><jobDescription><name>Aufgaben</name><value><![CDATA[<p>'+duties+
    '</p>]]></value></jobDescription></jobDescriptions></position>';
  const items=[
    position(101,'Ferrero Warenverräumung (m/w/d) Minijob – Großraum Kassel / Korbach und Umgebung','Hessen (Außendienst)'),
    position(102,'Inditex Abteilungsleiter / Department Manager (m/w/d) Dortmund','NRW (Außendienst)'),
    position(103,'Warenverräumer (m/w/d) Region München','Wien'),
    position(104,'Area Manager (m/w/d) Region Köln','NRW (Außendienst)'),
    position(105,'Servicekraft Aussendienst (m/w/d)','Hessen (Außendienst)'),
    position(106,'Aushilfe im Lager (m/w/d) Region Duisburg','NRW (Außendienst)'),
  ];
  const response=await load(db,service,'<workzag-jobs>'+items.join('')+'</workzag-jobs>');
  assert.equal(response.status,'complete');
  const ads=snapshots(db)[0].jobs;
  assert.equal(ads.length,3);
  assert.ok(ads.some(j=>j.location.includes('Duisburg') && j.role.includes('Lager')));
  assert.ok(!ads.some(j=>j.location.includes('Wien')));
  assert.ok(ads.some(j=>j.location.includes('Kassel / Korbach und Umgebung')));
  assert.ok(ads.some(j=>j.location.includes('Dortmund')));
  assert.equal(candidatePool(ads,{...preferences,location:'Dortmund'}, {}, {}).length,1);
  assert.equal(candidatePool(ads,{...preferences,location:'Hamburg'}, {}, {}).length,0);
});

test('Regional detail discovery keeps real work and excludes speculative ads', () => {
  for (const [role, family] of [
    ['Pflegefachkraft (w/m/d)', 'health'], ['Zahnmedizinische Fachangestellte', 'health'],
    ['Lagerarbeiter im Versand', 'logistics'], ['Disponent im Nahverkehr', 'logistics'],
    ['Mechatroniker Werkstatt', 'technical'], ['Sachbearbeitung Einkauf', 'office'],
    ['Verkäufer in Teilzeit', 'store'], ['Housekeeping', 'hotel'], ['Koch', 'food'],
    ['Initiativbewerbung Pflege', null], ['Professor für Elektrotechnik', null],
    ['Masterarbeit Software Engineering', null], ['Talentpool für Fahrer', null],
  ]) assert.equal(inventoryFamily({role,company:'Example'}), family, role);
});

test('Detail recovery expands only the queue for existing store, care and trades summaries', () => {
  for (const role of ['Shopmitarbeiter', 'Sterilisationsassistent', 'Facharbeiter', 'Hauswirtschaft']) {
    assert.equal(inventoryFamily({role}), null);
    assert.equal(inventoryFamily({role}, true), 'backlog');
  }
  assert.equal(inventoryFamily({role:'Schülerpraktikum Shopmitarbeiter'}, true), null);
});

test('A German branch label cannot admit a foreign or unlocated listing on the same board', async t=>{
  const service=regionalBoards.find(source=>source.board==='drk-kreisverband-guestrow-e-v');
  const db=database(t,service);
  const items = [[1,'Güstrow - Rettungswache'],[2,'Remote'],[3,'Wien'],[4,'Güstrow - Unknown']]
    .map(([id,office])=>'<position><id>'+id+'</id><name>Pflegefachkraft</name><office>'+office+
      '</office><jobDescriptions><jobDescription><value>'+duties+'</value></jobDescription></jobDescriptions></position>');
  const run=await load(db,service,'<workzag-jobs>'+items.join('')+'</workzag-jobs>');
  assert.equal(run.status,'complete');
  assert.deepEqual(snapshots(db)[0].jobs.map(j=>j.location),['Güstrow - Rettungswache']);
});

test('Multi-country providers keep German branches separate from overseas sites and generic remote roles', async t=>{
  const service=regionalBoards.find(source=>source.board==='bauer-elektroanlagen');
  const db=database(t,service);
  const items = ['Buchbach','Remote','Novi Sad','Berlin, CT','Erfurt'].map((office,id)=>
    '<position><id>'+(id+1)+'</id><name>Elektroniker</name><office>'+office+
    '</office><jobDescriptions><jobDescription><value>'+duties+'</value></jobDescription></jobDescriptions></position>');
  const run=await load(db,service,'<workzag-jobs>'+items.join('')+'</workzag-jobs>');
  assert.equal(run.status,'complete');
  assert.deepEqual(snapshots(db)[0].jobs.map(j=>j.location).sort(),['Buchbach','Erfurt']);
});

test('Multi-national office aliases reject foreign branches across all regional employers', () => {
  for (const board of regionalBoards) {
    for (const office of board.officesDE ?? []) {
      assert.doesNotMatch(office, /^(?:remote|hybrid)$|, (?:USA|UK|Canada|Spain)$|^(?:AT|CH|NL|US|JP|NA|CZ|PL|FR|ES|TW)(?: - | \| |-)/i, board.board+' '+office);
    }
  }
});

test('SmartRecruiters remembers validated, short and terminal results until a new revision',async t=>{
  const db=database(t,feed);
  for(const [index,response] of [Response.json(detail),Response.json({...detail,jobAd:{}}),new Response(null,{status:404})].entries()){
    const current={...entry,releasedDate:index===0 ? date : new Date(Date.parse(date)+index*86400000).toISOString()};
    await load(db,feed,page(current));
    const result=await details(db,index===1 ? Response.json({...detail,...current,jobAd:{}}) : response);
    assert.equal(result.attempted,1);
    assert.equal(result.incomplete,Number(index===1));
    db.exec('UPDATE descriptions SET retry=1');
    await load(db,feed,page(current));
    assert.equal((await details(db,response)).attempted,0);
  }
  const row=metrics(db).sources[0];
  assert.deepEqual([row.detailsAttempted,row.detailsSaved,row.detailsIncomplete,row.detailsFailed,row.detailsUnfinished],[3,1,1,1,0]);
  await load(db,feed,{content:[],totalFound:0});
  assert.equal(db.prepare('SELECT count(*) n FROM descriptions').get().n,0);
});

test('Personio language variants share an identity without collapsing distinct requisitions or employers',()=>{
  const base='https://shop.jobs.personio.de/job/42';
  const jobs=[base+'?language=de',base+'?language=en',base+'0',base.replace('shop.','other.')].map(url=>({url}));
  const [board]=combineMarkets([{key:feed.key,jobs}],new Map([[feed.key,feed]]));
  assert.deepEqual(board.jobs.map(j=>j.url),[jobs[0].url,jobs[2].url,jobs[3].url]);
});

test('SmartRecruiters follows row offsets and rejects a different partition without closing vacancies',async t=>{
  const db=database(t,feed);
  const items=Array.from({length:105},(_,i)=>({...entry,id:String(1000+i)}));
  for (const fail of ['none','wrong offset','overlap','changed total','partial']) {
    const offsets=[];
    db.exec('DELETE FROM cooldown');
    const run=await refresh(db,feed,{force:true,request:async url=>{
      const offset=Number(new URL(url).searchParams.get('offset'));
      offsets.push(offset);
      const content=items.slice(offset,offset+100);
      if (offset && fail==='overlap') content[0]=items[0];
      if (offset && fail==='partial') content.length=0;
      return Response.json({content,offset:offset && fail==='wrong offset'?5:offset,
        totalFound:items.length+Number(!!offset&&fail==='changed total')});
    }});
    assert.equal(run.status,fail==='none'?'complete':'failed');
    assert.deepEqual(offsets,[0,100]);
    const [saved]=snapshots(db);
    assert.equal(saved.stale,fail!=='none');
    assert.equal(saved.jobs.length,items.length);
    assert.equal(new Set(saved.jobs.map(j=>j.feedId)).size,items.length);
    assert.equal(db.prepare('SELECT count(*) n FROM vacancies WHERE closed IS NOT NULL').get().n,0);
  }
});

test('The country payload preserves order, empty boards, patches and Berlin precedence across batches', () => {
  const db = openStore(':memory:', []);
  try {
    const sources = new Map(['de-first','de-other','original'].map(key => [key,{company:'Müller',ats:'Personio'}]));
    const source = db.prepare('INSERT INTO sources(key) VALUES(?)');
    for (const key of [...sources.keys(), 'removed']) source.run(key);
    const insert = db.prepare('INSERT INTO vacancies(id,source,data,fingerprint) VALUES(?,?,?,?)');
    const url = 'https://test.jobs.personio.de/job/';
    insert.run('1','de-first',JSON.stringify({job:{url:url+'1',role:'Bund'}}),'a');
    insert.run('2','original',JSON.stringify({job:{url:url+'1?language=de',role:'Berlin'}}),'b');
    insert.run('3','de-other',JSON.stringify({job:{url:url+'2',summaryOnly:true}}),'c');
    db.prepare('INSERT INTO descriptions(id,fingerprint,patch) VALUES(?,?,?)').run('3','c',JSON.stringify({posting:'Grüße aus Köln'}));
    const expected = combineMarkets(snapshots(db).filter(b=>sources.has(b.key)), sources);
    const actual = JSON.parse(marketBytes(snapshotBoards(db,true,true),sources).toString());
    assert.deepEqual(actual, expected);
    assert.deepEqual(actual.map(b=>b.jobs.length), [0,1,1]);
    assert.equal(actual[1].jobs[0].posting, 'Grüße aus Köln');
    assert.equal(actual[2].jobs[0].role, 'Berlin');
    assert.deepEqual(snapshots(db,false).map(b=>b.key), ['original','removed']);
    assert.equal(marketBytes([],sources).toString(),'[]');
  } finally { db.close(); }
});
