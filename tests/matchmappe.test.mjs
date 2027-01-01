import assert from 'node:assert/strict';
import test from 'node:test';
import { coverLetter, letterNotes, tailorCv, achievementMatch, canonicalUrl, compareCvSkills, companyReportMatches, cvDocument, cvText, defaultProfile, draftFromEvidence, findDuplicate, interviewBrief, jobsCsv, payCheck, screeningChecks, searchSources, sourceUrl } from '../src/domain/matchmappe.mjs';

test('achievement selection uses original offsets and tolerates bullet and spacing changes', () => {
  const draft = 'Experience\n- Built  C++ tools\nfor 25 users.\nNext';
  const match = achievementMatch(draft, '\u2022 built C++ tools for 25 users');
  assert.equal(match?.index, draft.indexOf('Built'));
  assert.equal(match?.[0], 'Built  C++ tools\nfor 25 users.');
  assert.equal(achievementMatch(draft, 'Built C++ tools for 2'), null);
  assert.equal(achievementMatch(draft, 'Built C++ tools for 50 users'), null);
});

test('interview brief prefers the sent CV text and falls back to the role draft for a filename', () => {
  const job = {
    role: 'Analytics Engineer', company: 'Example', round: 'Technical',
    posting: 'Build dbt models.', requirement: 'Reconcile existing reports.',
    application: 'Built SQL reports.', submitted: 'Migrated SQL models.',
    interview: 'Private rehearsal notes.',
  };
  const sent = interviewBrief(job).markdown;
  assert.match(sent, /Interview round: Technical/);
  assert.match(sent, /## CV version sent\n\nMigrated SQL models/);
  assert.match(sent, /Build dbt models/);
  assert.match(sent, /Reconcile existing reports/);
  assert.doesNotMatch(sent, /Built SQL reports|Private rehearsal notes/);
  const draft = interviewBrief({ ...job, submitted: 'candidate-cv.pdf' }).markdown;
  assert.match(draft, /## Tailored CV draft\n\nBuilt SQL reports/);
  assert.doesNotMatch(draft, /candidate-cv.pdf/);
  assert.match(interviewBrief({ role: 'Analyst' }).markdown, /Add the CV text/);
});

test('interview brief distinguishes company reports from the job description', () => {
  const job = { role: 'Analyst', posting: 'Build reporting.' };
  assert.doesNotMatch(interviewBrief(job).markdown, /Company research/);
  const reports = 'Former employee, engineering, 2025: reported different office schedules by team. https://example.com/review';
  const brief = interviewBrief({ ...job, companyReports: reports }).markdown;
  assert.ok(brief.includes(reports));
  assert.match(brief, /anecdotal context/);
  assert.match(brief, /## Job description\n\nBuild reporting\.\n\n## Additional company research/);
});

test('AutoScout24 reviews include candidate and employee context without mixing Scout brands', () => {
  const job = { company: 'AutoScout24 GmbH', role: 'Expert Data Analyst' };
  const reports = companyReportMatches(job);
  assert.ok(reports.some(r => r.kind === 'Candidate'));
  assert.ok(reports.some(r => r.background.includes('at time of review')));
  assert.ok(reports.some(r => r.background.startsWith('Former')));
  assert.ok(reports.every(r => interviewBrief(job).markdown.includes(r.source)));
  assert.deepEqual(companyReportMatches({...job,company:'ImmoScout24'}),[]);
});

test('company report matching uses the employer and role and keeps source types distinct', () => {
  const job = { company: 'think-cell Software GmbH', role: 'Analytics Engineer', posting: 'Build dbt models.', round: 'Technical' };
  assert.deepEqual(companyReportMatches(job).map(report => [report.kind, report.date]),
    [['Employee', '2026-01'], ['Candidate', '2026-09']]);
  assert.match(interviewBrief(job).markdown, /saved public report summaries/);
  assert.match(interviewBrief(job).markdown, /glassdoor\.com/);
  assert.deepEqual(companyReportMatches({ ...job, company: 'Different Employer' }), []);
  assert.deepEqual(companyReportMatches({ ...job, role: 'Designer', posting: '', round: '' }), []);
});

test('CV selection keeps the original pasted text and can omit unselected experience from a job draft', () => {
  const profile = { masterCv: 'Existing CV', cv: { name: 'Candidate', roles: [
    { id: 'one', title: 'Engineer', details: 'Built reports.\nModelled data.' },
    { id: 'two', title: 'Designer', details: 'Designed interfaces.' },
  ] } };
  assert.match(cvText(cvDocument(profile)), /Existing CV/);
  const selected = cvText(cvDocument(profile, { entries: new Set(['one']), lines: new Set(['one:0']) }));
  assert.match(selected, /Candidate[\s\S]+Built reports/);
  assert.doesNotMatch(selected, /Designed interfaces|Existing CV|Modelled data/);
  assert.equal(profile.cv.roles.length, 2);
  assert.equal(cvText(cvDocument({ masterCv: 'Existing CV' })), 'Existing CV');
});

test('CV comparison includes posting evidence and uses aliases without substring matches', () => {
  const matches = compareCvSkills('Required: SQL, Python, data modelling and PostgreSQL. Azure optional.', 'Built reporting in SQL and used Postgres for data modeling. Studied Micropython.');
  assert.deepEqual(matches.map(({ label, cv }) => [label, Boolean(cv)]), [
    ['SQL', true], ['Python', false], ['Data modelling', true], ['PostgreSQL', true], ['Azure', false],
  ]);
  assert.match(matches[0].listing, /Required: SQL/);
  assert.deepEqual(compareCvSkills('Deliver great products.', 'SQL, Python'), []);
});

test('only comparable employer-posted pay can pass or fail the salary floor', () => {
  const job = { salaryType: 'Employer-posted', salaryBasis: 'Base salary', salaryMin: 60000, salaryMax: 70000 };
  assert.equal(payCheck(job, defaultProfile).text, 'Below your floor');
  assert.equal(payCheck({ ...job, salaryMax: 90000 }, defaultProfile).text, 'Could meet your floor');
  assert.equal(payCheck({ ...job, salaryMin: 90000, salaryMax: 100000 }, defaultProfile).text, 'Meets your floor');
  assert.equal(payCheck({ ...job, salaryType: 'Third-party estimate' }, defaultProfile).text, 'Estimate only');
  assert.equal(payCheck({ ...job, salaryBasis: 'Total compensation' }, defaultProfile).text, 'Confirm pay basis');
  assert.equal(payCheck({ salaryType: 'Unknown' }, defaultProfile).text, 'Ask for pay range');
});

test('deduplication strips attribution but retains requisition parameters', () => {
  const url = 'https://example.com/job?id=7&utm_source=test#details';
  assert.equal(canonicalUrl(url), 'https://example.com/job?id=7');
  assert.equal(sourceUrl('javascript:alert(1)'), '');
  assert.equal(sourceUrl('https://user:password@example.com/'), '');
  const first = { id: 'one', url };
  assert.equal(findDuplicate([first], { id: 'two', url: 'https://example.com/job?id=7&ref=test' }), first);
  assert.equal(findDuplicate([first], { id: 'two', url: 'https://example.com/job?id=8' }), undefined);
  assert.equal(findDuplicate([first], first), undefined);
});

test('location screening flags outside roles and allows explicitly Germany-remote work', () => {
  const job = { location: 'Hamburg', arrangement: 'Hybrid', language: 'English' };
  assert.ok(screeningChecks(job, defaultProfile).some(check => check.text === 'Check location fit'));
  assert.ok(!screeningChecks({ ...job, arrangement: 'Remote from Germany' }, defaultProfile).some(check => check.text === 'Check location fit'));
});

test('search links keep role and location intact on the relevant boards', () => {
  const [linkedIn, stepstone] = searchSources('Data & BI', 'Berlin, Germany');
  const linkedInUrl = new URL(linkedIn.url);
  assert.equal(linkedInUrl.searchParams.get('keywords'), 'Data & BI');
  assert.equal(linkedInUrl.searchParams.get('location'), 'Berlin, Germany');
  assert.match(new URL(stepstone.url).pathname, /data-%26-bi/);
});

test('drafts contain only selected candidate evidence', () => {
  const draft = draftFromEvidence({ company: 'Example', role: 'Data Engineer' }, {
    achievements: [{ id: '1', text: 'Built reporting in SQL.' }, { id: '2', text: 'Built a website.' }],
  }, ['1']);
  assert.equal(draft, 'Data Engineer | Example\n\n• Built reporting in SQL.');
});

test('export quotes cells and neutralises formulas interpreted by Excel', () => {
  const csv = jobsCsv([{ role: '=2+2', company: 'A "quoted", name', note: 'one\ntwo' }]);
  assert.match(csv, /"'=2\+2","A ""quoted"", name"/);
  assert.match(csv, /"one\ntwo"/);
  assert.equal(csv[0], '\uFEFF');
});

test('job drafts promote matching lines only within their own roles and preserve the master', () => {
  const profile = { cv: { roles: [
    { id: 'one', title: 'Engineer', organisation: 'First', details: 'Kept project records.\nBuilt SQL reports using Python.\nUsed SQL to audit errors.' },
    { id: 'two', title: 'Analyst', organisation: 'Second', details: 'Led a SQL migration.' },
  ] } };
  const master = cvDocument(profile);
  const original = cvText(master);
  const plan = tailorCv(master, { role: 'SQL engineer', posting: 'Python, AWS and SQL' });
  assert.equal(plan.reordered, true);
  assert.deepEqual(plan.missing, ['AWS']);
  assert.match(plan.draft, /First\nBuilt SQL reports using Python.\nUsed SQL to audit errors.\nKept project records.\nAnalyst/);
  assert.doesNotMatch(plan.draft, /AWS/);
  assert.equal(cvText(master), original);
  assert.equal(tailorCv(master, { role: 'Designer' }).draft, original);
  const pasted = cvDocument({ masterCv: 'Pasted CV: Built Python tools.' });
  assert.equal(tailorCv(pasted, { role: 'Python developer' }).draft, cvText(pasted));
});

test('tailoring links related work to the posting and offers a reversible shorter draft',()=>{
  const details=['Scheduled meetings.', 'Created AWS dashboards.', 'Trained new colleagues.',
    'Reported fee adjustments.', 'Maintained supplier records.'].join('\n');
  const master=cvDocument({cv:{roles:[
    {title:'Analyst',organisation:'One',dates:'2024',details},
    {title:'Assistant',organisation:'Two',dates:'2023',details:'Worked with suppliers.'}
  ]}});
  const job={role:'Pricing analyst',posting:'Review billing adjustments. Use AWS.',mustHaves:'SQL'};
  const plan=tailorCv(master,job);
  assert.match(plan.draft,/2024\nReported fee adjustments\./);
  assert.ok(plan.evidence[0].reasons[0].quote.includes('billing'));
  assert.equal(plan.omitted.length,2);
  assert.ok(plan.focused.includes('Assistant · Two\n2023\nWorked with suppliers.'));
  for (const item of plan.omitted) {
    assert.ok(plan.draft.includes(item.text));
    assert.ok(!plan.focused.includes(item.text));
  }
  assert.ok(plan.focused.split('\n').every(line=>cvText(master).split('\n').includes(line)));
  assert.equal(master.sections[0].entries[0].details,details);
  assert.equal(tailorCv(master,{role:'Designer'}).focused,cvText(master));
  const distinct=cvDocument({cv:{roles:[{title:'Analyst',details:
    'Worked on pricing.\nTracked fees.\nReviewed invoices.\nBuilt reports.\nBuilt dashboards.'}]}});
  const short=tailorCv(distinct,{role:'Pricing analyst',posting:'Reporting'}).focused;
  assert.ok(short.includes('Built reports.'));
  assert.ok(!short.includes('Built dashboards.'));

});

test('letter suggestions match the posting to candidate evidence and respect explicit choices', () => {
  const relevant = 'Built SQL dashboards for four teams.';
  const profile = { ...defaultProfile, achievements: [{id:'saved', text:relevant}] };
  const job = {role:'Analyst', company:'Example', mustHaves:'SQL and Python'};
  const notes = letterNotes(job, profile);
  assert.equal(notes.example, 'I built SQL dashboards for four teams.');
  assert.match(notes.focus, /SQL/);
  assert.equal(notes.opening, '');
  const letter = coverLetter({...job, letterProof:notes.example, letterWhy:notes.opening}, 'Robin');
  assert.match(letter, /Analyst role at Example/);
  assert.match(letter, /I built SQL dashboards for four teams/);
  assert.doesNotMatch(letter, /Python|undefined/);
  assert.match(letter, /Robin$/);
  assert.doesNotMatch(coverLetter({...job, letterProof:relevant}), /Kind regards/);
  assert.equal(letterNotes({...job, letterProof:''},profile).example,'');
  assert.equal(letterNotes({...job, letterProof:relevant},profile).example,relevant);
  assert.equal(letterNotes({...job, letterWhy:'My reason.'},profile).opening,'My reason.');
  assert.equal(letterNotes({...job, application:'No matching experience here.'}, profile).example,'');
  assert.equal(letterNotes({...job, application:'Contact me about SQL at robin@example.com.'}, profile).example,'');
  assert.equal(letterNotes({...job, application:'Used Python to automate weekly reports.'},profile).example, 'Used Python to automate weekly reports.');
  assert.equal(letterNotes({...job, mustHaves:'', posting:'No listed tools'},profile).example,'');
});
