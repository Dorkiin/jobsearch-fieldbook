import { test } from 'node:test';
import assert from 'node:assert/strict';
import { suggest, allowance } from '../src/server/synthetic.mjs';

test('only fixed, contact-free excerpts go to Mistral EU', async ()=>{
  const signal=AbortSignal.timeout(1000);
  const references=['title','date','employer','achievement'].map((label,span)=>({span,label}));
  const answer=refs=>Response.json({model:'mistral-small-2603',choices:[{finish_reason:'stop',
    message:{content:JSON.stringify({references:refs})}}]});
  const result=await suggest('test',signal,async(url,options)=>{
    assert.equal(url,'https://api.eu.mistral.ai/v1/chat/completions');
    assert.equal(options.redirect,'error');
    assert.equal(options.signal,signal);
    const body=JSON.parse(options.body);
    assert.equal(body.model,'mistral-small-2603');
    assert.equal(body.response_format.type,'json_schema');
    assert.deepEqual(JSON.parse(body.messages[1].content).flat().map(x=>x.text),
      ['Analyst','2020','Vela AG','Built dashboards.']);
    assert.doesNotMatch(options.body,/Robin|@|College/);
    return answer(references);
  });
  assert.deepEqual(result.references,references);
  await assert.rejects(suggest('test',signal,async()=>answer([])));
  await assert.rejects(suggest('test',signal,async()=>new Response('',{status:503})));
});
test('paid attempts are reserved before provider calls and expire after 24 hours',()=>{
  const take=allowance();
  assert.equal(take(0),null);
  assert.equal(take(1),'wait');
  for(const time of [15000,30000,45000]) assert.equal(take(time),null);
  assert.equal(take(60000),'budget');
  assert.equal(take(86400000),null);
});