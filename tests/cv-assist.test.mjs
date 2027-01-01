import { createServer } from 'node:http';
import { once } from 'node:events';
import { assist } from '../src/server/cv-assist.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { spanLabels, fragmentsFor, groundedRoles, mapCv } from '../src/domain/import-cv.mjs';
import { cvDocument, cvText } from '../src/domain/matchmappe.mjs';

const makeId = () => 'role';
const sample = 'Max Example\nmax@example.org\nExperience\nEditor / 2021 / Studio\n• Reviewed\nmanuscripts.\nEducation\nBA | Example University | 2019';
const { pending } = mapCv(sample, makeId);
const fragments = fragmentsFor(pending);

test('local suggestions use only evidence in the unresolved block', () => {
  assert.deepEqual(fragments.map(f=>f.text), ['Editor','2021','Studio','• Reviewed','manuscripts.']);
  assert.deepEqual(fragmentsFor([{line:'private@example.org',index:0}]),[]);
  const [role] = groundedRoles(fragments,['title','date','employer','achievement','continuation'],makeId);
  assert.equal(role.details,'• Reviewed manuscripts.');
  assert.equal(role.dates,'2021');
  assert.deepEqual(role.evidence,{header:3,claims:[[4,5]]});
});

test('rejects invented fields, misplaced dates, duplicate labels, omitted text and merged bullets', () => {
  const valid = ['title','date','employer','achievement','continuation'];
  for (const labels of [null,valid.slice(1),[...valid,'date'],['title','employer','date','achievement','continuation'],
    ['title','date','title','achievement','continuation'],['title','date','employer','new text','continuation']]) {
    assert.throws(()=>groundedRoles(fragments,labels,makeId));
  }
  assert.throws(()=>groundedRoles(fragmentsFor([...pending.slice(0,2),{index:5,line:'• Another claim'}]),valid,makeId));
});

test('draft edits are scoped to selected evidence and never change the master', () => {
  const profile = {cv:{roles:[{id:'a',title:'Designer',details:'Original\nSecond'}]}};
  const draft = cvDocument(profile,{entries:new Set(['a']),lines:new Set(['a:0']),edits:new Map([['a:0','Revised']])});
  assert.equal(draft.sections[0].entries[0].details,'Revised');
  assert.match(cvText(cvDocument(profile)),/Original\nSecond/);
});
test('local adapter checks consent, sends only fragments and validates the model response', async t => {
  const client = globalThis.fetch;
  const server = createServer((req,res)=>assist(req,res,'fictional'));
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>server.close());
  const origin = 'http://127.0.0.1:' + server.address()['port'];
  const send = (consent, pieces = ['Editor','2021','Studio']) => client(origin + '/api/cv-assist',{
    method:'POST', headers:{origin,'Content-Type':'application/json'},
    body:JSON.stringify({consent,fragments:pieces,lines:pieces.map(()=>0),private:'omit me'}),
  });
  let labels = ['title','date','employer'];
  const stub = t.mock.method(globalThis,'fetch',async (url,options)=>{
    assert.equal(url,'http://127.0.0.1:11434/api/chat');
    const body = JSON.parse(options.body);
    assert.deepEqual(JSON.parse(body.messages[1].content)[0].map(f=>f.text),['Editor','2021','Studio']);
    assert.equal(body.format.properties.references.maxItems,3);
    return Response.json({message:{content:JSON.stringify({references:labels.map((label,span)=>({span,label}))})},prompt_eval_count:21,eval_count:7});
  });
  assert.equal((await send(false)).status,400);
  assert.equal((await send(true,['max@example.org'])).status,400);
  assert.equal(stub.mock.callCount(),0);
  assert.deepEqual(await (await send(true)).json(),{references:labels.map((label,span)=>({span,label})),inputTokens:21,outputTokens:7});
  labels = ['title','date','fabricated'];
  assert.equal((await send(true)).status,422);
});

test('ordered source spans are mandatory and isolated parts cannot cross a gap', () => {
  const refs = fragments.map((_,span)=>({span,label:'title'}));
  assert.throws(()=>spanLabels(fragments,refs.slice(1)));
  assert.throws(()=>spanLabels(fragments,refs.toReversed()));
  assert.throws(()=>spanLabels(fragments,[refs[1],...refs.slice(1)]));
  assert.throws(()=>spanLabels(fragments,[{...refs[0],value:'new fact'},...refs.slice(1)]));
  assert.deepEqual(fragmentsFor([pending[0],pending[2]]),[]);
});

test('date-first headers with explicit employer markers need no model', () => {
  const {cv,pending} = mapCv('Experience\n2023 – Present\nDesigner @ Acorn Labs\n• Led research.\n2019\nWriter at Elm Press', makeId);
  assert.deepEqual(cv.roles.map(r=>[r.title,r.organisation,r.dates]),[
    ['Designer','Acorn Labs','2023 – Present'],['Writer','Elm Press','2019']]);
  assert.equal(pending.length,0);
});

test('rejects reversed header order, corporate suffix titles and split bullet continuations', () => {
  const headers = fragmentsFor(['Orchid Studio / Designer / 2022','Atlas / Writer / 2019'].map((line,index)=>({line,index})));
  assert.throws(()=>groundedRoles(headers,['title','employer','date','employer','title','date'],makeId));
  assert.throws(()=>groundedRoles(fragmentsFor([{line:'Acorn GmbH / Writer / 2022',index:0}]),['title','employer','date'],makeId));
  assert.throws(()=>groundedRoles(fragments,['title','date','employer','achievement','achievement'],makeId));
});
