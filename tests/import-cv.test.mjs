import assert from 'node:assert/strict';
import test from 'node:test';
import { mapCv } from '../src/domain/import-cv.mjs';
import { cvContentChecks, cvDocument, cvText } from '../src/domain/fieldbook.mjs';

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
  assert.match(draft.cv.roles[0].details, /3 years/);
  assert.match(draft.cv.roles[0].details, /40%/);
  assert.equal(draft.cv.roles[1].dates, '2022 – 2024');
  assert.equal(draft.cv.skills[0].details, 'German, English');
});
