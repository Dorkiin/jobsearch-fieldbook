import { score } from './score.mjs';
import assert from 'node:assert/strict';
import { readFile,writeFile } from 'node:fs/promises';

const paired = [];
for (const panel of ['benchmark','reserve']) {
  const load = async model => JSON.parse(await readFile('dist/'+panel+'/'+model+'.json','utf8')).rows;
  const [base,local,nano] = await Promise.all(['deterministic','local-qwen','gpt-5.4-nano'].map(load));
  assert.equal(base.length,panel==='benchmark'?50:10);
  assert.equal(base.length,local.length);
  assert.equal(base.length,nano.length);
  for (const [i,row] of base.entries()) {
    for (const test of [local[i],nano[i]]) {
      assert.equal(test.id,row.id);
      assert.deepEqual(test.truth,row.truth);
      assert.equal(test.actual.raw,row.actual.raw);
      assert.equal(test.calls,Number(row.eligible));
      if (!row.eligible) assert.deepEqual(test.actual.roles,row.actual.roles);
    }
    assert.equal(local[i].inputHash,nano[i].inputHash);
    if (row.eligible) assert.ok(local[i].inputHash);
    for (const result of [row,local[i],nano[i]]) Object.assign(result,score(result.truth,result.actual));
    paired.push({panel,base:row,local:local[i],nano:nano[i]});
  }
}
function summarize(rows) {
  const sum = key => rows.reduce((total,row)=>total+row[key],0);
  const ms = rows.map(r=>r.ms).sort((a,b)=>a-b);
  return {n:rows.length,exact:rows.filter(r=>!r.fixes).length,roles:sum('roles'),claims:sum('claims'),
    correct:sum('correct'),expected:sum('expected'),wrongLinks:sum('wrongAssociations'),unsupported:sum('unsupported'),
    fixes:sum('fixes'),calls:sum('calls'),rejected:sum('rejected'),acceptedWrong:rows.filter(r=>r.calls&&!r.rejected&&r.fixes).length,
    usd:Number(sum('apiCostUsd').toFixed(8)),p50:ms[Math.ceil(ms.length/2)-1],p95:ms[Math.ceil(ms.length*.95)-1],max:ms.at(-1)};
}
const report = {};
for (const group of ['all','benchmark','reserve','calls',...new Set(paired.map(p=>p.base.layout))]) {
  const rows = paired.filter(p=>group==='all'||group===p.panel||group===p.base.layout||(group==='calls'&&p.base.eligible));
  report[group] = Object.fromEntries(['base','local','nano'].map(k=>[k,summarize(rows.map(p=>p[k]))]));
}
if (process.argv.includes('--repeat')) {
  report.repeat = {};
  for (const [k,file] of [['nano','gpt-5.4-nano'],['local','local-qwen']]) {
    const rows = JSON.parse(await readFile('dist/repeat/'+file+'.json','utf8')).rows;
    const original = paired.filter(p=>p.panel==='reserve');
    assert.equal(rows.length,original.length);
    for (const [i,row] of rows.entries()) {
      assert.equal(row.actual.raw,original[i].base.actual.raw);
      assert.equal(row.inputHash,original[i][k].inputHash);
      Object.assign(row,score(row.truth,row.actual));
    }
    report.repeat[k] = summarize(rows.filter(r=>r.calls));
  }
}
console.table(report.all);
console.table(report.calls);
await writeFile('dist/comparison.json',JSON.stringify(report,null,2));
