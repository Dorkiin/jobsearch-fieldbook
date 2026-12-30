import test from 'node:test';
import assert from 'node:assert/strict';
import { answerFor, greenhouseAnswer, validAnswer, scopedAnswers } from '../src/domain/answers.mjs';

const url = 'https://job-boards.greenhouse.io/planetlabs/jobs/8190766';
const otherJob = url.replace('8190766', '123');
const otherBoard = url.replace('planetlabs', 'example');
const saved = { key: 'previous', url, value: 'No', confirmed: true };

test('only unique, explicitly confirmed answers are reusable', () => {
  const name = {key:'first_name',url:'',value:'Robin',confirmed:true};
  assert.equal(answerFor([name],'first_name'),'Robin');
  assert.equal(answerFor([{...name,confirmed:false}],'first_name'),undefined);
  assert.equal(answerFor([name,name],'first_name'),undefined);
  for (const patch of [{value:1},{value:''},{value:'Maybe'},{confirmed:'true'},{url:otherBoard},{url:url+'?redirect=1'},{key:'consent'}])
    assert.equal(validAnswer({...saved,...patch}),false);
});

test('one-off answers stay with the posting and employer facts stay with the board', () => {
  const source = {...saved,key:'source',value:'Other - Job Site'};
  const rows = [saved,source];
  assert.equal(answerFor(rows,'source',url),source.value);
  assert.equal(answerFor(rows,'source',otherJob),undefined);
  assert.equal(answerFor(rows,'previous',otherJob),'No');
  assert.equal(answerFor(rows,'previous',otherBoard),undefined);
  assert.equal(answerFor(rows,'previous',url.replace('boards.', 'boards.eu.')),undefined);
});

test('changed wording, missing choices and consent questions require review', () => {
  const label = scopedAnswers.find(s=>s.key==='previous').label;
  const fields = [{type:'multi_value_single_select',values:[{label:'No'}]}];
  assert.equal(greenhouseAnswer([saved],url,{label,fields}),'No');
  for(const text of [label+' or a customer?', 'GDPR notice acknowledgement', 'Do you consent to recording?'])
    assert.equal(greenhouseAnswer([saved],url,{label:text,fields}),undefined);
  assert.equal(greenhouseAnswer([saved],url,{label,fields:[{type:'multi_value_single_select',values:[]}]}),undefined);
  assert.equal(greenhouseAnswer([saved],url,{label,fields:[...fields,...fields]}),undefined);
});