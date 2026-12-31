import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { applicationQuestions } from '../../src/domain/answers.mjs';

/** @type {Array<[string,string,string,string[]]>} */
const targets = [
  ['thinkcellsoftware','5084230101','Analytics Engineer',['SQL','dbt','Airflow']],
  ['autoscout24','8218278003','Expert Data Analyst',['SQL','Python','experimentation']],
  ['planetlabs','8190766','Software Engineer',['Python','APIs','AWS']],
];
const path = 'dist/snapshots.json';

// Public reads are a separate step, before any candidate session exists.
export async function snapshots(refresh) {
  const data = refresh ? [] : JSON.parse(await readFile(path,'utf8'));
  const references = [];
  for (const [index,[board,id,title,skills]] of targets.entries()) {
    const api = 'https://boards-api.greenhouse.io/v1/boards/'+board+'/jobs/'+id+'?questions=true';
    if (refresh) {
      const response = await fetch(api,{redirect:'error',signal:AbortSignal.timeout(15000)});
      assert.equal(response.status,200);
      data.push(await response.json());
    }
    const vacancy = data[index];
    const url = 'https://job-boards'+(index === 0 ? '.eu' : '')+'.greenhouse.io/'+board+'/jobs/'+id;
    assert.ok(String(vacancy.id) === id && vacancy.title.startsWith(title) && vacancy.location.name.includes('Berlin'));
    assert.ok(skills.every(skill=>vacancy.content.includes(skill)));
    assert.ok(!vacancy.data_compliance.some(c=>c.requires_consent || c.requires_processing_consent || c.requires_retention_consent));
    const {plans,manual} = applicationQuestions(url,vacancy);
    const extra = [];
    if (index === 1) {
      const notice = vacancy.questions.find(q=>q.label==='GDPR notice acknowledgement');
      assert.deepEqual(notice.fields[0].values.map(v=>v.label),['I confirm']);
      extra.push({name:notice.fields[0].name,label:notice.label,choices:['I confirm']});
    }
    if (index === 2) {
      assert.deepEqual(vacancy.location_questions.map(q=>q.label),['Longitude','Latitude','Location']);
      extra.push({name:'city',label:'City (offline, no geocoding)',choices:[]});
      for (const q of vacancy.demographic_questions.questions) {
        assert.equal(q.type,'multi_value_single_select');
        extra.push({name:'demographic_'+q.id,label:q.label,choices:q.answer_options.map(o=>o.label)});
      }
    }
    assert.equal(manual.length,extra.length);
    const controls = [...plans,...extra.map(field=>({...field,required:true,manual:true}))];
    assert.equal(new Set(controls.map(c=>c.name)).size,controls.length);
    assert.ok(controls.every(c=>/^[a-z][a-z_0-9]*$/.test(c.name)));
    assert.equal(controls.filter(c=>c.required).length+1,[9,11,14][index]);
    const job = {id,company:vacancy.company_name,role:vacancy.title,url,location:vacancy.location.name,
      stage:'Saved',open:'Verified open',salaryType:'Unknown',mustHaves:'Selected posting terms · '+skills.join(', ')};
    references.push({job,api,controls,skills,questionnaire:{absolute_url:url,questions:vacancy.questions,
      location_questions:vacancy.location_questions,demographic_questions:vacancy.demographic_questions}});
  }
  if (refresh) await writeFile(path,JSON.stringify(data));
  return references;
}
