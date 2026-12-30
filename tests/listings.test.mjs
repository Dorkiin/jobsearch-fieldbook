import assert from 'node:assert/strict';
import test from 'node:test';
import { descriptionLanguage, filterLiveJobs, isBerlin, isFullTime, liveCandidates, plainText, workingLanguage } from '../src/domain/listings.mjs';

test('job filters combine evidence and sort undisclosed salary last', () => {
  const hybrid = { role: 'Analytics Engineer', company: 'A', published: '2026-12-27', arrangement: 'Hybrid', salaryMax: 90000, posting: 'Uses SQL and Power BI' };
  const remote = { role: 'Data Engineer', company: 'B', published: '2026-12-29', arrangement: 'Remote from Germany', posting: 'Uses Python' };
  const older = { ...hybrid, role: 'BI Engineer', published: '2026-11-27', salaryMax: 75000 };
  const rows = [remote, older, hybrid];
  assert.deepEqual(filterLiveJobs(rows, { days: '7', salary: '80000', arrangements: ['Hybrid'], include: 'sql', exclude: 'python' }, Date.parse('2026-12-30')), [hybrid]);
  assert.deepEqual(filterLiveJobs(rows, { sort: 'lowest' }), [older, hybrid, remote]);
});

test('requires a Berlin location and excludes similarly named locations', () => {
  assert.equal(isBerlin('Berlin (Germany)'), true);
  assert.equal(isBerlin('Berlin', 'de'), true);
  assert.equal(isBerlin('Berlin, CT'), false);
  assert.equal(isBerlin('Berlin', 'us'), false);
  assert.equal(isBerlin('Toronto'), false);
});

test('requires evidence of full-time and skips students and internships', () => {
  assert.equal(isFullTime({ title: 'Engineer', schedule: 'Full-time' }), true);
  assert.equal(isFullTime({ title: 'Working Student - Product', schedule: 'Full-time' }), false);
  assert.equal(isFullTime({ title: 'Engineer', schedule: 'Full-time or part-time' }), false);
  assert.equal(isFullTime({ title: 'Engineer', text: 'Health insurance for full-time employees.' }), false);
  assert.equal(isFullTime({ title: 'Engineer', text: 'This is a full-time position in Berlin.' }), true);
});

test('distinguishes English evidence from English ads and language benefits', () => {
  assert.equal(workingLanguage('en', 'Fluent English (German is a plus).'), 'confirmed');
  assert.equal(workingLanguage('en', 'Fluent English. German is a plus.'), 'confirmed');
  assert.equal(workingLanguage('en', 'Excellent English and German skills.'), 'german-required');
  assert.equal(workingLanguage('en', 'Good English skills. Professional German is required.'), 'german-required');
  assert.equal(workingLanguage('en', 'Professional English required. German B2 required.'), 'german-required');
  assert.equal(workingLanguage('en', 'Fluent English. German (B2) is mandatory.'), 'german-required');
  assert.equal(workingLanguage('en', 'Strong English skills required, German proficiency desirable.'), 'confirmed');
  assert.equal(workingLanguage('en', 'Benefits include German and English language courses.'), 'english-ad');
  assert.equal(workingLanguage('en', 'Build a dashboard.'), 'english-ad');
});

test('reads nested HTML entities and recognises an English Personio description', () => {
  const text = plainText('&lt;p&gt;You will work with our team and build the tools for your group.&lt;/p&gt;&lt;p&gt;Fluent English.&lt;/p&gt;');
  assert.match(text, /group\.\nFluent English/);
  assert.equal(descriptionLanguage(text), 'en');
  assert.equal(descriptionLanguage('Du bist für das Team und die Projekte verantwortlich. Wir arbeiten mit dir und deinen Kunden.'), '');
});

test('shows confirmed roles by default and lets users include unknown working language', () => {
  const jobs = [{ role: 'Data Engineer', company: 'A', languageEvidence: 'confirmed' }, { role: 'Product Analyst', company: 'B', languageEvidence: 'english-ad' }];
  assert.deepEqual(liveCandidates(jobs), [jobs[0]]);
  assert.deepEqual(liveCandidates(jobs, true, 'product'), [jobs[1]]);
});
test('optional German levels do not mask separate language requirements', () => {
  assert.equal(workingLanguage('en', 'Excellent English. German B2, optional.'), 'confirmed');
  assert.equal(workingLanguage('en', 'German B2, optional. German A2 required.'), 'german-required');
  assert.equal(workingLanguage('en', 'German B2, optional, but fluent German is required.'), 'german-required');
  assert.equal(workingLanguage('en', 'German B2, optional, German C1, optional.'), 'confirmed');
});

test('salary disclosure excludes invalid amounts', () => {
  assert.deepEqual(filterLiveJobs([{ salaryMax: -1 }], { disclosed: true }), []);
});
