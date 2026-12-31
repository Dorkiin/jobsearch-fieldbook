import test from 'node:test';
import assert from 'node:assert/strict';
import { lineEdits, previewEdits, localSuggestion } from '../src/web/achievement-editor.mjs';
import { contactDefaults } from '../src/web/rehearsal.mjs';

test('local edits preserve ownership, negation, dates and figures', () => {
  const text = 'Utilised SQL in collaboration with Sam in 2024 to check a total of 42 reports on a daily basis. Did not own delivery.';
  assert.equal(previewEdits(text, lineEdits(text)), 'Used SQL with Sam in 2024 to check 42 reports daily. Did not own delivery.');
  assert.deepEqual(lineEdits('Managed two dashboards.'), []);
});

test('the model can only select existing edits and always releases the session', async t => {
  let reply = '[0]';
  let closed = 0;
  Object.defineProperty(globalThis, 'LanguageModel', { configurable:true, value:{
    availability: async () => 'available',
    create: async () => ({prompt: async () => reply, destroy: () => closed++})
  }});
  t.after(() => Reflect.deleteProperty(globalThis, 'LanguageModel'));
  const input = {bulletId:'1',revision:0,text:'Used SQL on a weekly basis',requirementIds:['Python'],sourceSpans:[]};
  const suggest = () => localSuggestion(input, new AbortController().signal);
  assert.equal(previewEdits(input.text, (await suggest()).edits), 'Used SQL weekly');
  for (reply of ['[0,1]', '["Added Python"]', '[-1]', '[]']) {
    assert.equal((await suggest()).status, 'abstain');
  }
  assert.equal(closed, 5);
});

test('CV defaults respect cleared answers and never derive eligibility from a location', () => {
  const cv = {name:'Robin Example',location:'Berlin, Germany',phone:'+49 123 4567',email:'robin@example.org'};
  const hints = contactDefaults({cv,answers:[{key:'email',url:'',value:'',confirmed:false}]});
  assert.deepEqual(hints, {first_name:'Robin',last_name:'Example',email:'',city:'Berlin',country:'Germany',phone:'1234567',linkedin:''});
  assert.equal(contactDefaults({cv:{location:'Remote'}}).city, undefined);
});
