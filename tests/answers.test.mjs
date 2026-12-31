import test from 'node:test';
import assert from 'node:assert/strict';
import { answerFor, greenhouseAnswer, validAnswer, scopedAnswers, applicationQuestions, questionPlan } from '../src/domain/answers.mjs';

const url = 'https://job-boards.greenhouse.io/planetlabs/jobs/8190766';
const otherJob = url.replace('8190766', '123');
const otherBoard = url.replace('planetlabs', 'example');
const saved = { key: 'previous', url, value: 'No', confirmed: true };

test('one-time answers are bound to exact vacancy, field, wording and options', () => {
  const field = {name:'question_1', type:'multi_value_single_select',values:[{label:'No'},{label:'Yes'}]};
  const q = {label:'Allow recording?',fields:[field]};
  const plan = questionPlan(url,q);
  assert.equal(plan.scope,'session');
  for (const other of [questionPlan(otherJob,q), questionPlan(url,{...q,label:'Allow sharing?'}),
    questionPlan(url,{...q,fields:[{...field,name:'question_2'}]}),
    questionPlan(url,{...q,fields:[{...field,values:[...field.values,{label:'Later'}]}]})])
    assert.notEqual(other.signature,plan.signature);
});

test('ambiguous and mismatched postings fail closed, sensitive handoffs stay manual', () => {
  const q = {label:'GDPR notice acknowledgement',fields:[{name:'question_2',type:'input_text'}]};
  const job = {absolute_url:url,questions:[q],location_questions:[{}],demographic_questions:{questions:[{label:'Gender'}]}};
  assert.throws(()=>applicationQuestions(otherJob,job));
  assert.throws(()=>applicationQuestions(url,{...job,questions:[q,q]}));
  const {plans,manual} = applicationQuestions(url,job);
  assert.equal(plans.length,0);
  assert.equal(manual.length,3);
  assert.equal(questionPlan(url,{label:'Email',fields:q.fields}),undefined);
  assert.equal(questionPlan(url,{label:'What is your desired salary?',fields:[{name:'question_9',type:'textarea'}]}),undefined);
});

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

test('tracked links share only the same Greenhouse vacancy and board', () => {
  const tracked = url + '/?gh_src=QA&utm_medium=share#apply';
  const data = {id:8190766,absolute_url:url,questions:[{label:'First Name', fields:[{name:'first_name',type:'input_text'}]}]};
  assert.equal(applicationQuestions(tracked,data).plans[0].name,'first_name');
  const source = {...saved,key:'source',value:'Other'};
  assert.equal(answerFor([source],'source',tracked),'Other');
  assert.equal(answerFor([source],'source',otherJob+'?gh_src=QA'),undefined);
  for (const absolute_url of [otherJob,otherBoard,url+'?gh_jid=2',url+'?redirect=1']) {
    assert.throws(()=>applicationQuestions(tracked,{...data,absolute_url}));
  }
  assert.throws(()=>applicationQuestions(tracked,{...data,id:5}));
});
