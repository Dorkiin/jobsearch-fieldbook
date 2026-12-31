import test from 'node:test';
import assert from 'node:assert/strict';
import { discover } from '../src/web/matcher/discovery.mjs';
import { startComparison } from '../src/web/comparison.mjs';

const preferences = {roles:['Data analytics'],employment:'Full-time',location:'Berlin'};
const job = {role:'Analyst',employment:'Full-time',feedId:'a',location:'Berlin',
  posting:'Your responsibilities\nBuild dashboards and evaluate the results.'};

test('Only public job text goes through the reusable encoder',async ()=>{
  const queries=[],passages=[];
  const result=await discover({jobs:[job,{...job,feedId:'b',stale:true},{...job,feedId:'c',contract:'Internship'}],
    preferences,experience:'Private evidence'},{
    query:text=>{queries.push(text);return [1,0];},
    passage:text=>{passages.push(text);return [1,0];},
  },()=>{});
  assert.deepEqual(result.map(r=>r.id),['a']);
  assert.ok(queries.some(text=>text.includes('Private evidence')));
  assert.ok(passages.length);
  assert.ok(passages.every(text=>!text.includes('Private evidence')&&!text.includes('Data analytics')));
  assert.ok(!JSON.stringify(result).includes('Private evidence'));
});

test('Cancelling semantic discovery terminates its worker and clears the timeout',t=>{
  const original=globalThis.Worker;
  let terminated=false;
  const paths=[];
  class Stub {
    constructor(url){ paths.push(url); }
    postMessage(){}
    terminate(){terminated=true;}
  }
  Object.defineProperty(globalThis,'Worker',{value:Stub,configurable:true});
  t.after(()=>{if(original) Object.defineProperty(globalThis,'Worker',{value:original});
    else Reflect.deleteProperty(globalThis,'Worker');});
  const comparison=startComparison([job],{masterCv:''},preferences,()=>assert.fail(),true);
  assert.deepEqual(paths,['/matcher/semantic.mjs']);
  assert.equal(comparison.active,'standard');
  comparison.stop();
  assert.ok(terminated);
});
