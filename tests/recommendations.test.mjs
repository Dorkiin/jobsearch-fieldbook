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