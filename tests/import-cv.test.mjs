import { pdfLines } from '../src/web/read-cv.mjs';
import { dateFirst, grouped } from '../scripts/cv-fixtures.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { mapCv } from '../src/domain/import-cv.mjs';
import { cvContentChecks, cvDocument, cvText } from '../src/domain/matchmappe.mjs';

test('maps fields without rephrasing claims, changing dates or dropping unknown sections', () => {
  const original = [
    'Zoë Example', 'zoe@example.org | +49 123 45454 | https://example.org',
    'Summary', 'I build dashboards.', 'Work experience',
    'BI Engineer | Example GmbH | 04/2022 – Present', '• Built 24 reports in 2023.',
    'Analyst at Test AG', 'Jan 2020 – Mar 2022', 'Saved 12 hours/week.',
    'Education', 'BA | Example University | 2019', 'Skills', 'Data: SQL, R',
    'Projects', 'Dashboard migration', 'Certifications', 'First aid', 'Interests', 'Jazz',
  ].join('\r\n');
  let id = 0;
  const draft = mapCv(original, () => String(++id));
  const { cv } = draft;
  assert.equal(cv.importSource, original);
  assert.equal(cv.email, 'zoe@example.org');
  assert.equal(cv.phone, '+49 123 45454');
  assert.equal(cv.link, 'https://example.org');
  assert.equal(cv.summary, 'I build dashboards.');
  assert.equal(cv.roles.length, 2);
  assert.equal(cv.roles[0].organisation, 'Example GmbH');
  assert.equal(cv.roles[0].dates, '04/2022 – Present');
  assert.equal(cv.roles[0].details, '• Built 24 reports in 2023.');
  assert.equal(cv.roles[1].organisation, 'Test AG');
  assert.equal(cv.roles[1].dates, 'Jan 2020 – Mar 2022');
  assert.equal(cv.education[0].organisation, 'Example University');
  assert.equal(cv.skills[0].details, 'SQL, R');
  assert.equal(cv.projects[0].title, 'Dashboard migration');
  assert.equal(cv.certifications[0].title, 'First aid');
  assert.equal(draft.masterCv, 'Interests\nJazz');
  assert.match(cvText(cvDocument(draft)), /Interests\nJazz/);
  assert.match(draft.notes.join(' '), /Unmapped/);
});

test('recognises structured German experience with no pasted fallback', () => {
  const draft = mapCv('Ada Example\nada@example.org\nBerufserfahrung\nAnalystin\nTest GmbH\n2020 – 2023\n• 3 Projekte', () => 'a');
  assert.equal(draft.masterCv, '');
  assert.equal(draft.cv.roles[0].organisation, 'Test GmbH');
  assert.deepEqual(cvContentChecks(cvDocument(draft)), []);
});

test('unknown layouts retain the complete source and flag missing structure', () => {
  const original = '2021: Example GmbH\n• Built 15 dashboards';
  const draft = mapCv(original, () => 'a');
  assert.equal(draft.cv.importSource, original);
  assert.equal(draft.masterCv, original);
  assert.match(draft.notes.join(' '), /No experience/);
});

test('a tenure summary and wrapped achievements are not additional positions', () => {
  const draft = mapCv([
    'Experience', 'Sample Co — Berlin, Germany', '3 years · Analyst → Manager',
    'Manager', 'Jan 2024 – Present', 'Designed a reporting system', 'for 30 customers.',
    '', 'Built dashboards — reduced lead time by 40%.', 'Analyst', '2022 – 2024',
    'Earlier experience', 'Studio — Assistant, 2021', 'Languages: German, English',
  ].join('\n'), () => 'a');
  assert.deepEqual(draft.cv.roles.map(r => r.title), ['Manager', 'Analyst', 'Assistant']);
  assert.doesNotMatch(draft.cv.roles[0].details, /3 years/);
  assert.match(draft.cv.importSource, /3 years/);
  assert.match(draft.cv.roles[0].details, /40%/);
  assert.equal(draft.cv.roles[1].dates, '2022 – 2024 · Berlin, Germany');
  assert.equal(draft.cv.skills[0].details, 'German, English');
});

test('FB-08 keeps consecutive date-first positions separate', () => {
  const { cv } = mapCv(dateFirst, () => 'id');
  assert.equal(cv.importSource, dateFirst);
  assert.deepEqual(cv.roles.map(r => [r.title, r.organisation, r.dates, r.details]), [
    ['Data Engineer', 'Example GmbH', '2022 – Present', '• Built pipelines'],
    ['Analyst', 'Other AG', '2019 – 2021', '• Migrated 30 tables'],
  ]);
});

test('FB-09 resets employer and tenure across groups', () => {
  const { cv } = mapCv(grouped, () => 'id');
  assert.equal(cv.importSource, grouped);
  assert.deepEqual(cv.roles.map(r => [r.title, r.organisation, r.dates]), [
    ['Senior Data Engineer', 'Example GmbH', 'Jan 2023 – Present · Berlin, Germany'],
    ['Data Engineer', 'Example GmbH', 'Jan 2020 – Dec 2022 · Berlin, Germany'],
    ['Analyst', 'Other AG', 'Jan 2018 – Dec 2019 · London, UK'],
  ]);
  assert.equal(cv.roles[1].details, '• Migrated 30 tables');
  assert.match(cv.roles[2].details, /Built dashboards/);
});

test('FB-10 maps international locations and leaves ambiguous comma lines for review', () => {
  for (const city of ['London, UK', 'São Paulo, Brazil', 'New York, United States', 'Paris, FR', 'München, DE']) {
    const { cv, masterCv } = mapCv('Maya Fischer\n' + city + '\nmaya@example.org\nDesign, Research', () => 'id');
    assert.equal(cv.location, city);
    assert.equal(masterCv, 'Design, Research');
  }
});

test('a missing employer stays blank without consuming the next date-first block', () => {
  const draft = mapCv(dateFirst.replace('Example GmbH\n• Built pipelines\n', ''), () => 'id');
  assert.deepEqual(draft.cv.roles.map(r => [r.title, r.organisation]), [['Data Engineer', ''], ['Analyst', 'Other AG']]);
  assert.match(draft.notes.join(' '), /unclear/);
});

test('a new employer heading ends a group even without a tenure line', () => {
  const { cv } = mapCv(grouped.replace('2 years\n', ''), () => 'id');
  assert.equal(cv.roles.length, 3);
  assert.equal(cv.roles[2].organisation, 'Other AG');
  assert.equal(cv.roles[1].details, '• Migrated 30 tables');
});

test('FB-11 to FB-13 preserve seven independent claims and keep layout metadata out of the draft', () => {
  // A shape-based bullet list has no bullet glyphs in the PDF text stream.
  const items = [];
  let y = 800;
  function row(str, width = 180, gap = 18) {
    y -= gap;
    items.push({ str, width, height: 10, transform: [10, 0, 0, 10, 40, y], hasEOL: true });
  }
  row('Summary');
  row('I built a reporting system with end-', 300);
  row('to-end checks.', 100, 14);
  row('Experience');
  row('Sample Co — London, UK');
  row('4 years · Assistant → Lead');
  const claims = [];
  for (const { title, dates, count } of [
    { title: 'Lead', dates: '2024 – Present', count: 5 },
    { title: 'Analyst', dates: '2023 – 2024', count: 1 },
    { title: 'Assistant', dates: '2022 – 2023', count: 1 },
  ]) {
    row(title);
    row(dates);
    for (let i = 0; i < count; i++) {
      const first = 'Completed project ' + (claims.length + 1) + ' and delivered';
      row(first, 294);
      row('monthly reports.', 100, 14);
      claims.push(first + ' monthly reports.');
    }
  }
  const lines = pdfLines(items);
  const source = lines.map(r => r.text).join('\n');
  const wraps = new Set(lines.flatMap((r, i) => r.wrapped ? [i] : []));
  let id = 0;
  const draft = mapCv(source, () => String(++id), wraps);
  assert.equal(draft.cv.importSource, source);
  assert.equal(draft.cv.summary, 'I built a reporting system with end-to-end checks.');
  const roles = draft.cv.roles;
  assert.deepEqual(roles.map(r => r.details.split('\n').length), [5, 1, 1]);
  assert.ok(roles.every(r => r.organisation === 'Sample Co' && r.dates.endsWith(' · London, UK')));
  const entries = new Set(roles.map(r => r.id));
  const options = roles.flatMap(r => r.details.split('\n').map((_, i) => r.id + ':' + i));
  options.forEach((key, index) => {
    const text = cvText(cvDocument(draft, { entries, lines: new Set([key]) }));
    assert.deepEqual(claims.filter(claim => text.includes(claim)), [claims[index]]);
    assert.doesNotMatch(text, /4 years/);
  });
});

test('explicit bullets and hard line breaks remain separate even near the margin', () => {
  const text = 'Experience\nAnalyst | Sample | 2024\n• Built models\n• Tested models\nReviewed results';
  const draft = mapCv(text, () => 'a', new Set([3]));
  assert.equal(draft.cv.roles[0].details, '• Built models\n• Tested models\nReviewed results');
});
