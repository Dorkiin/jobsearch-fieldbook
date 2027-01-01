import assert from 'node:assert/strict';
import test from 'node:test';
import { draftImpactRevision, impactQuestion } from '../src/domain/matchmappe.mjs';

test('asks one question about a missing outcome even when the bullet gives implementation scale', () => {
  const prompt = impactQuestion('Built dashboards to track enrolment across millions of shipments.');
  assert.match(prompt, /enrolment/);
  assert.equal(prompt.match(/\?/g).length, 1);
  assert.match(impactQuestion('Added checks for data validation.'), /errors or manual corrections/);
  assert.match(impactQuestion('Automated weekly reporting.'), /time/);
  assert.equal(impactQuestion('Enabled self-service reporting for 120+ users.'), '');
});

test('preserves the original and the candidate’s exact measurement', () => {
  const bullet = 'Built dashboards to track enrolment across millions of shipments.';
  const answer = 'Enrolment rose from 12% to 18% over three months';
  assert.equal(draftImpactRevision(bullet, answer), bullet + ' ' + answer + '.');
  for (const unsupported of ['', 'I did not measure it', 'I did not measure 10%', 'Saved X hours', '18', 'Was it 18%?']) {
    assert.equal(draftImpactRevision(bullet, unsupported), '');
  }
});
