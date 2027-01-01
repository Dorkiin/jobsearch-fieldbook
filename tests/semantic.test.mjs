import test from 'node:test';
import assert from 'node:assert/strict';
import { discover } from '../src/web/matcher/discovery.mjs';
import { candidatePool, startComparison } from '../src/web/comparison.mjs';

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

test('explicit answers remove blockers before either semantic cutoff, preserving flexible titles',async()=>{
  const senior=Array.from({length:12},(_,i)=>({...job,role:'Senior Analyst',feedId:String(i)}));
  const jobs=[...senior,{...job,role:'Engineering Manager'}, {...job,employment:'Unspecified'},
    {...job,mustHaves:'Proficiency in infrastructure as code.'},
    {...job,role:'(Senior) Analyst',feedId:'flex'},job];
  const saved={qualifications:{seniorRoles:'No'}};
  assert.deepEqual(candidatePool([{...job,summaryOnly:true}],preferences,{},{}),[]);
  const pool=candidatePool(jobs,preferences,saved,{managementRoles:'No',infrastructure:'No'});
  const results=await discover({jobs:pool,preferences,experience:''},{
    query:()=>[1],passage:()=>[1]
  },()=>{});
  assert.deepEqual(results.map(r=>r.id),['flex','a']);
  assert.equal(candidatePool(jobs,preferences,{},{}).length,jobs.length-1);
});
