import test from 'node:test';
import assert from 'node:assert/strict';
import { rankRecommendations, suggestedRoles } from '../src/domain/recommendations.mjs';

const profile = { cv: { summary: 'Embedded systems and firmware in C++', email: 'python@example.org' } };
const role = { feedId: '1', role: 'Development Intern', location: 'Wuerselen', employment: 'Part-time',
  contract: 'Internship', posting: 'Build embedded software with Python and C++.' };
const prefs = { roles: ['Embedded systems'], employment: 'Internship', location: 'Germany' };

test('match technical embedded work without treating organisational prose as a skill', () => {
  const unrelated = { ...role, role: 'People Partner Intern', posting: 'Our function is deeply embedded in the business.' };
  const rows = rankRecommendations([role, unrelated, { ...role, stale: true }], profile, prefs);
  assert.equal(rows.length, 1);
  assert.match(rows[0].recommendation.reasons[0], /embedded software/);
  assert.match(rows[0].recommendation.reasons[1], /C\+\+/);
  assert.doesNotMatch(rows[0].recommendation.reasons.join(' '), /Python/);
  assert.deepEqual(suggestedRoles({ masterCv: unrelated.posting }), []);
});

test('match German city spelling and explicitly remote jobs, keeping contracts separate from hours', () => {
  const rank = (location, employment, job = role) => rankRecommendations([job], profile, { ...prefs, location, employment });
  assert.equal(rank('Würselen', 'Internship').length, 1);
  assert.equal(rank('Berlin', 'Internship').length, 0);
  assert.equal(rank('Remote', 'Internship').length, 0);
  assert.equal(rank('Remote', 'Internship', { ...role, arrangement: 'Remote from Germany' }).length, 1);
  assert.equal(rank('', 'Part-time').length, 0);
  assert.equal(rank('', 'Working student').length, 0);
  assert.equal(rank('', 'Working student', { ...role, contract: 'Working student' }).length, 1);
});

test('custom targets keep significant punctuation and duplicate labels do not inflate rank', () => {
  const rank = roles => rankRecommendations([role, { ...role, posting: 'C programming' }], profile, { ...prefs, roles });
  const result = rank(['C++']);
  assert.equal(result.length, 1);
  assert.equal(rank(['C++','c++'])[0].recommendation.score, result[0].recommendation.score);
  assert.deepEqual(rank([' ... ']), []);
});
const dataSearch = { roles: ['Data engineering','Data analytics'], employment: 'Full-time', location: 'Berlin' };
const dataJob = { feedId: 'data', role: 'Data Engineer', employment: 'Full-time', location: 'Berlin',
  mustHaves: 'Proficient and experienced with Infrastructure as Code, ideally Terraform' };
const check = (job = {}, qualifications = {}, personal = {}) =>
  rankRecommendations([{ ...dataJob, ...job }], { qualifications, ...personal }, dataSearch)[0]?.recommendation;

test('ask once for the competency, keep optional tools and alternative qualifications out', () => {
  const quote = dataJob.mustHaves;
  assert.deepEqual(check({ mustHaves: quote + '\n' + quote }).pending, [{ key: 'infrastructure', quote }]);
  for (const mustHaves of ['Terraform preferred','Infrastructure as code or equivalent',
    'A degree or equivalent experience is required.', 'You need work authorization for Germany.',
    'Nice to have\n' + quote, 'Experience with infrastructure as code is optional']) {
    assert.deepEqual(check({ mustHaves }).pending, []);
  }
  assert.equal(check({}, { infrastructure: 'No' }).group, 'Conflicts');
  assert.equal(check({}, { infrastructure: 'Yes' }).pending.length, 0);
  assert.equal(check({}, { infrastructure: 'Yes' }).group, 'Shortlist');
});

test('compare like-for-like minimum pay first and suppress irrelevant questions', () => {
  const pay = { salaryMax: 50000, salaryType: 'Employer-posted', salaryBasis: 'Base salary' };
  const person = { floor: 60000, basis: 'Base salary' };
  const conflict = check(pay, {}, person);
  assert.equal(conflict.group, 'Conflicts');
  assert.deepEqual(conflict.pending, []);
  for (const change of [{ salaryType: 'Third-party estimate' }, { salaryBasis: 'Unspecified' }, { salaryMax: null }]) {
    assert.equal(check({ ...pay, ...change }, {}, person).group, 'Shortlist');
  }
});

test('use the exact tenure and preserve unanswered or skipped requirements', () => {
  const key = '3+ years of professional software development experience';
  assert.equal(check({ mustHaves: key }, { [key]: 'No' }).group, 'Conflicts');
  assert.equal(check({ mustHaves: key.replace('3','5') }, { [key]: 'No' }).pending.length, 1);
  const skipped = rankRecommendations([{ ...dataJob, mustHaves: key }], {}, dataSearch, { [key]: 'Skip' })[0];
  assert.equal(skipped.recommendation.group, 'Shortlist');
  assert.deepEqual(skipped.recommendation.pending, []);
  assert.match(skipped.recommendation.checks.join(' '), /Unverified/);
});

test('separate adjacent analyst work from incidental data mentions and avoid splitting suggested titles', () => {
  const job = { role: 'Pricing Analyst', mustHaves: 'SQL\nThis role requires you to be a national of an EU member state.', posting: 'Own billing and reporting' };
  assert.equal(check(job).group, 'Adjacent');
  assert.equal(check(job).pending[0].key, 'citizenship');
  assert.equal(check(job, { citizenship: 'No' }).group, 'Conflicts');
  assert.equal(check({role:'Technician', posting:'Use data analysis'}), undefined);
  assert.ok(suggestedRoles({cv:{target:'Data Engineer, Commerce'}}).every(title=>!title.includes(',')));
});

test('skip explicit CV evidence without assuming skill mentions are proof', () => {
  const role = { mustHaves: 'Experience with infrastructure as code' };
  const yes = check(role, {}, { masterCv: 'Implemented infrastructure as code using CDK.' });
  assert.equal(yes.pending.length, 0);
  assert.match(yes.checks.join(' '), /CV evidence/);
  assert.equal(check(role, {}, { masterCv: 'Reading about infrastructure as code.' }).pending.length, 1);
  assert.equal(check({mustHaves:'You must hold a valid driving licence'}).pending.length, 1);
  assert.equal(check({mustHaves:'You must have a degree or equivalent experience'}).pending.length, 0);
  assert.equal(check({mustHaves:'You must have a degree or industry experience'}).pending.length, 0);
});

test('flag degree and graduation windows for review without inventing eligibility', () => {
  for (const [title, requirement] of [
    ['Robotics Engineer', "Bachelor's degree or above in Mechanical Engineering"],
    ['ML Engineer', 'Expected graduation between October 2026 - September 2027, OR graduated within the last 24 months']
  ]) {
    const [row] = rankRecommendations([{...dataJob,role:title,mustHaves:'- • '+requirement}],{}, {...dataSearch,roles:[title]});
    assert.equal(row.recommendation.group,'Shortlist');
    assert.ok(row.recommendation.checks.some(c=>c.includes('Unverified') && c.includes(requirement)));
  }
});

test('shared skills cannot turn an incidental custom title into a shortlist hit', () => {
  const skills = 'SQL Python Linux C++ AWS FPGA';
  const jobs = [{...dataJob,role:'People Partner',posting:'Work with a Systems Engineer. '+skills},
    {...dataJob,role:'Systems Engineer',feedId:'direct'}];
  const rows = rankRecommendations(jobs,{masterCv:skills},{...dataSearch,roles:['Systems Engineer']});
  assert.deepEqual(rows.filter(j=>j.recommendation.group==='Shortlist').map(j=>j.feedId),['direct']);
  assert.equal(rows[0].feedId,'direct');
});

test('family mentions need a relevant title before shared skills affect shortlist rank', () => {
  const skills = 'SQL Python Linux C++ AWS FPGA';
  const jobs = [
    { ...dataJob, role: 'People Partner', posting: 'Support the embedded systems team. ' + skills },
    { ...dataJob, role: 'Embedded Systems Engineer', feedId: 'direct' },
    { ...role, employment: 'Full-time', location: 'Berlin', contract: '', feedId: 'technical' },
  ];
  const rows = rankRecommendations(jobs, { masterCv: skills }, { ...dataSearch, roles: prefs.roles });
  assert.deepEqual(rows.map(j => [j.feedId, j.recommendation.group]),
    [['direct', 'Shortlist'], ['technical', 'Shortlist'], ['data', 'Adjacent']]);
});

test('statistical modelling stays scoped to the complete requirement and alternatives', () => {
  for (const quote of ['Experience with statistical modeling / machine learning',
    'Experience with machine learning/statistical modeling data analysis tools and techniques, and parameters that affect their performance',
    'Statistical-modelling experience required']) {
    const result = check({ mustHaves: quote }, {}, { masterCv: 'Statistics' });
    assert.ok(result.checks.includes('Unverified · ' + quote));
    assert.equal(result.group, 'Shortlist');
  }
});

test('mixed clauses retain mandatory checks without promoting preferences', () => {
  for (const mustHaves of ['Degree required, MBA preferred', 'Bachelor’s degree required and a master’s degree preferred', 'Abgeschlossenes Studium im Maschinenbau, Promotion wünschenswert',
    'Hochschulabschluss in Informatik', 'Bachelorabschluss erforderlich', 'Master preferred; statistical modelling experience required',
    'Preferred qualifications\nPython\nBasic qualifications\nExperience in statistical modelling']) {
    assert.ok(check({ mustHaves }).checks.some(c => c.startsWith('Unverified')), mustHaves);
  }
  for (const mustHaves of ['Degree preferred', 'SQL required; degree preferred', 'Preferred qualifications: Experience with statistical modeling', 'Statistical modeling experience is not required',
    'Abgeschlossenes Studium wünschenswert', 'Preferred qualifications\nExperience with statistical modeling']) {
    assert.ok(!check({ mustHaves }).checks.some(c => c.startsWith('Unverified')), mustHaves);
  }
});

test('an explicit goal takes precedence over earlier occupations and incidental skills',()=>{
  const cv = {target:'UX Designer',roles:[{title:'Data Engineer'},{title:'Account Manager'}]};
  assert.deepEqual(suggestedRoles({cv}),['UX Designer']);
  assert.deepEqual(suggestedRoles({cv:{target:'UX Designer — Payments team'}}),['UX Designer']);
  assert.deepEqual(suggestedRoles({cv:{...cv,target:''}}),['Data engineering']);
});

test('a conflict leaves the data shortlist empty even with several shared skills elsewhere',()=>{
  const jobs = [{...dataJob,role:'(Senior) Data Engineer'}, ...['Systems Engineer/DevOps','Software Dev Engineer (ML)','Technical Account Manager'].map(role=>({
    ...dataJob,role,feedId:role,mustHaves:'AWS, Python, SQL, Linux. Work alongside data engineers.'
  }))];
  const rows = rankRecommendations(jobs,{masterCv:'AWS, Python, SQL, Linux'},dataSearch,{flexibleRoles:'Yes',infrastructure:'No'});
  assert.deepEqual(rows.map(row=>[row.feedId,row.recommendation.group]),[['data','Conflicts']]);
  assert.match(rows[0].recommendation.checks[0],/You answered no/);
});
