import test from 'node:test';
import assert from 'node:assert/strict';
import { compareJobs } from '../src/web/matcher/compare.mjs';
import { pauseReview, reviewSummary, trialRows } from '../src/web/comparison.mjs';

const job = {feedId:'a', role:'Data Engineer', employment:'Full-time',location:'Berlin',
  posting:'Build pipelines.',mustHaves:'Experience with infrastructure as code'};
const rows = compareJobs([job],{roles:['Data Engineer','Data Engineer'],employment:'Full-time'},'SQL');
const compare = (profile={},temporary={},jobs=[job]) => trialRows(jobs,{rows},profile,temporary,[]);

test('one v2 row per posting and no stale matches',()=>{
  assert.equal(rows.length,1);
  assert.equal(compare()[0].recommendation.group,'Shortlist');
  assert.equal(compare({}, {}, [{...job,stale:true}]).length,0);
  assert.equal(compare({}, {}, []).length,0);
});

test('experimental matches respect pay and live answers without mutating the worker output',()=>{
  const question = compare()[0].recommendation.pending[0].key;
  assert.equal(compare({},{[question]:'No'})[0].recommendation.group,'Conflicts');
  assert.equal(compare({qualifications:{[question]:'No'}})[0].recommendation.group,'Conflicts');
  const low = {...job,salaryType:'Employer-posted',salaryMax:100,salaryBasis:'annual'};
  assert.equal(compare({floor:200,basis:'annual'},{},[low])[0].recommendation.group,'Conflicts');
  assert.equal(compare()[0].recommendation.group,'Shortlist');
});

test('review timer counts only running intervals and keeps useful jobs separate',()=>{
  const c={active:'trial',started:100,trial:{elapsed:0,useful:new Set(['a'])},standard:{elapsed:0,useful:new Set()}};
  pauseReview(c,61100);
  pauseReview(c,90000);
  assert.equal(reviewSummary(c,'trial',95000),'1:01 · 1 useful');
  assert.equal(reviewSummary(c,'standard',95000),'0:00 · 0 useful');
});

test('semantic neighbours alone never become shortlist entries',()=>{
  const results = [{id:'a',group:'Review',target:'Design',shared:[]}];
  for (const mode of ['semantic','managed']) {
    const trial = {rows:results,[mode]:true};
    assert.equal(trialRows([job],trial,{}, {},[])[0].recommendation.group,'Adjacent');
    const direct = {...job,recommendation:{group:'Shortlist'}};
    assert.equal(trialRows([job],trial,{}, {},[direct])[0].recommendation.group,'Shortlist');
    assert.equal(trialRows([job],trial,{}, {infrastructureExperience:'No'},[direct])[0].recommendation.group,'Conflicts');
  }
});
