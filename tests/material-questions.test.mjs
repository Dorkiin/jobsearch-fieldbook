import test from 'node:test';
import assert from 'node:assert/strict';
import { applyPreferences, nextQuestion, validQualifications } from '../src/domain/qualifications.mjs';

const row=(role,group='Shortlist',pending=[])=>({feedId:role,role,recommendation:{group,pending,checks:[]}});
const roles=[row('Senior Analyst'),row('Sr. Developer'),row('(Senior) Analyst'),
  row('Engineering Manager'),row('Technical Account Manager')];

test('preference exclusions remain reversible and distinct from disqualification',()=>{
  const answers={seniorRoles:'No',flexibleRoles:'Yes',managementRoles:'No'};
  assert.equal(validQualifications(answers),true);
  const rows=applyPreferences([...roles,row('Senior Specialist','Conflicts')],answers);
  assert.deepEqual(rows.map(j=>j.recommendation.group),
    ['Set aside','Set aside','Shortlist','Set aside','Shortlist','Conflicts']);
  assert.equal(nextQuestion(rows),undefined);
  assert.equal(nextQuestion(applyPreferences(roles,{})).affected.size,2);
  assert.equal(validQualifications({seniorRoles:'Skip'}),false);
  assert.equal(nextQuestion(applyPreferences(roles,{...answers,seniorRoles:'Skip'})),undefined);
});

test('ask once for the largest change to the current five and recompute after exclusions',()=>{
  const pending=[{key:'infrastructure',quote:'Infrastructure as code'}];
  const jobs=['Senior Developer','Analyst','Architect'].map(title=>row(title,'Shortlist',pending));
  const rows=[...jobs,row('Developer'),row('Designer'),row('Engineering Manager')];
  const item=nextQuestion(applyPreferences(rows,{}));
  assert.equal(item.key,'infrastructure');
  assert.equal(item.affected.size,3);
  assert.equal(nextQuestion(applyPreferences(rows,{seniorRoles:'No'})).affected.size,2);
  assert.equal(nextQuestion([...rows.slice(3,5),...roles.slice(4),row('A'),row('B'),...jobs]),undefined);
  assert.equal(nextQuestion(applyPreferences([row('Senior Developer','Adjacent'),row('Senior Engineer','Conflicts')],{})),undefined);
});

test('senior IC titles and explicit team ownership are kept out of a non-senior search',()=>{
  const answers={seniorRoles:'No',managementRoles:'No'};
  const jobs=[row('Principal Software Engineer'),row('Staff Data Engineer'),row('Staff Accountant'),
    {...row('Applied Science'),posting:'Hire, coach and grow the team.'},
    {...row('Analyst'),posting:'Your manager will hire, coach and grow the team.'}];
  assert.deepEqual(applyPreferences(jobs,answers).map(j=>j.recommendation.group),
    ['Set aside','Set aside','Shortlist','Set aside','Shortlist']);
});
