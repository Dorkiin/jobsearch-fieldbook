import test from 'node:test';
import assert from 'node:assert/strict';
import { retailFeeds,storeRole } from '../src/domain/retail.mjs';
import { applicationQuestions } from '../src/domain/answers.mjs';
import { collect,entryPoint } from '../src/domain/feeds.mjs';
import { filterLiveJobs,liveCandidates } from '../src/domain/listings.mjs';
import { parseXml } from '../src/server/xml.mjs';
import { openStore,snapshots } from '../src/server/store.mjs';
import { refresh,replay } from '../src/server/ingestion.mjs';

const observed='2026-12-30T12:00:00Z';
test('physical store roles cover the shop floor without office and distribution roles',()=>{
  for (const role of ['Sales Assistant','Client Advisor','Cashier','Personal Shopper','Visual Merchandiser',
    'Store Manager','Boutique Manager','Verkäuferin','Kassierer','Filialleiter']) assert.ok(storeRole(role),role);
  for (const role of ['Warehouse assistant','Online Store Manager','Head Office Sales Assistant',
    'E-commerce Visual Merchandiser','Store Planning Analyst','Lagermitarbeiter']) assert.ok(!storeRole(role),role);
});

test('scoped retail searches retain part-time postings, brand and language evidence without inventing pay',async()=>{
  for (const source of retailFeeds.filter(f=>f.ats==='SmartRecruiters')) {
    const base=entryPoint(source);
    const sale={name:'Sales Advisor - 20h - Berlin Mitte',location:{city:'Berlin',country:'de'},id:'12',
      typeOfEmployment:{label:'Part-time'},language:{code:'de'},refNumber:'R1'};
    const list={totalFound:2,content:[sale,{...sale,id:'13',name:'Warehouse Assistant',refNumber:'R2'}]};
    const detail={...sale,postingUrl:'https://jobs.smartrecruiters.com/'+source.board+'/12-sales',
      customField:[{fieldLabel:'Brands',valueLabel:'Example'},{fieldLabel:'Type of contract',valueLabel:'CDD'}],
      jobAd:{sections:{qualifications:{text:'Sehr gute Deutschkenntnisse.'}}}};
    const load=url=>{
      if (url===base+'&limit=100&offset=0') return JSON.stringify(list);
      assert.equal(url,base.split('?')[0]+'/12');
      return JSON.stringify(detail);
    };
    const records=await collect(source,load,parseXml,observed);
    const rows=liveCandidates(records.map(r=>r.job).filter(Boolean));
    assert.equal(rows.length,1);
    const [job]=rows;
    assert.equal(job.brand,'Example');
    assert.equal(job.parent,source.company);
    assert.equal(job.contract,'CDD');
    assert.equal(job.hours,'20h');
    assert.match(job.location,/Berlin Mitte/);
    assert.equal(job.salaryType,'Unknown');
    const filters={company:source.company,segment:'retail',employment:'Part-time',language:'german-required',contract:'cdd'};
    assert.equal(filterLiveJobs(rows,filters).length,1);
    assert.equal(filterLiveJobs(rows,{...filters,employment:'Full-time'}).length,0);
    detail.postingUrl='https://jobs.smartrecruiters.com/'+source.board+'/123';
    await assert.rejects(collect(source,load,parseXml,observed),/Unexpected retail/);
  }
});

test('German Personio and Greenhouse postings preserve links, unknowns and form identity',async()=>{
  const xml='<workzag-jobs><position><id>10</id><office>Store Berlin</office><name>Client Advisor</name><employmentType>permanent</employmentType><schedule>part-time</schedule></position></workzag-jobs>';
  const [closed]=await collect(retailFeeds.find(f=>f.ats==='Personio'),()=>xml,parseXml,observed);
  assert.equal(closed.job.contract,'permanent');
  assert.match(closed.job.url,/language=de$/);
  const url='https://job-boards.eu.greenhouse.io/flaconi/jobs/10';
  const gh=retailFeeds.find(f=>f.ats==='Greenhouse');
  const posting={id:10,title:'Verkaufsberater',location:{name:'Berlin, Germany'},absolute_url:url+'?gh_jid=10'};
  const read=()=>JSON.stringify({jobs:[posting],meta:{total:1}});
  const [record]=await collect(gh,read,parseXml,observed);
  assert.equal(record.job.url,url);
  assert.equal(record.job.employment,'Unspecified');
  assert.equal(record.job.languageEvidence,'unknown');
  const questions=[{label:'Vorname',fields:[{name:'first_name',type:'input_text'}]}];
  assert.equal(applicationQuestions(url,{...posting,questions}).plans[0].key,'first_name');
  assert.throws(()=>applicationQuestions(url,{questions,absolute_url:url+'?gh_jid=11'}));
  posting.absolute_url='https://example.org/flaconi/jobs/10';
  await assert.rejects(collect(gh,read,parseXml,observed),/Unexpected retail/);
});

test('partial luxury group search leaves the previous complete snapshot visible and replayable',async t=>{
  const source=retailFeeds.find(f=>f.ats==='SuccessFactors');
  const db=openStore(':memory:');
  t.after(()=>db.close());
  db.exec('UPDATE sources SET spacing=0');
  let count=1;
  const request=async url=>new Response(url===entryPoint(source)?
    'Page 1 of 1, Results 1 to '+count+' of '+count+'"><a class="jobTitle-link" href="/job/Berlin/123/">':
    '<meta itemprop="streetAddress" content="Berlin, DE"><span itemprop="title">PRADA Client Advisor</span><span class="jobdescription">German and English</span></span><a href="/talentcommunity/apply/123/">');
  const run=await refresh(db,source,{request,force:true});
  assert.equal(run.status,'complete');
  const [record]=await replay(db,run.id);
  assert.equal(record.job.brand,'PRADA');
  count=2;
  assert.equal((await refresh(db,source,{request,force:true})).status,'failed');
  const entry=snapshots(db).find(e=>e.key===source.key);
  assert.ok(entry.stale);
  assert.deepEqual(entry.jobs,[record.job]);
});
