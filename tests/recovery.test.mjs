import test from 'node:test';
import assert from 'node:assert/strict';
import { cvSections, cvDocument } from '../src/domain/fieldbook.mjs';
import { createSession } from '../src/web/session.mjs';
import { createViews } from '../src/web/views.mjs';
import { loadWorkspace, damaged } from '../src/web/workspace.mjs';

function restore(t, data) {
  const raw = JSON.stringify(data);
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: () => raw } });
  t.after(() => Reflect.deleteProperty(globalThis, 'localStorage'));
  const state = loadWorkspace();
  const ui = createSession(state, {});
  for (const view of ['profile', 'jobs', 'discover']) createViews({ ...ui, view }, state, 'personal', true, false).render();
  return state;
}

test('invalid fields in every CV section preserve valid siblings', t => {
  const cv = { name: {}, includePasted: 'yes', summary: 'Keep' };
  const entry = { id: 'good', title: 'Title' };
  for (const { key } of cvSections) cv[key] = [null, {}, { id: 2 }, { id: 'bad', details: [] }, entry];
  const { profile } = restore(t, { jobs: [], profile: { cv, cvStyle: { type: {} } } });
  assert.equal(cvDocument(profile).sections.length, cvSections.length);
  for (const { key } of cvSections) assert.deepEqual(profile.cv[key], [entry]);
  assert.equal(profile.cv.summary, 'Keep');
  assert.equal(profile.cv.name, undefined);
  assert.equal(profile.cv.includePasted, undefined);
  assert.equal(profile.cvStyle, undefined);
  assert.ok(damaged.has('personal'));
});

test('bad searches and malformed arrays never hide a usable search', t => {
  const good = { id: 'ok', name: 'Berlin', query: '', filters: { arrangements: ['Hybrid'], disclosed: 'on', days: '7' } };
  const bad = [null, [], { arrangements: 'Hybrid' }, { arrangements: [false] }, { include: {} }, { company: [] }];
  const savedSearches = [null, ...bad.map(filters => ({ ...good, filters })), { ...good, includeUnconfirmed: {} }, good];
  const data = restore(t, { profile: { cv: { roles: {} }, achievements: 'x' }, jobs: [], savedSearches });
  assert.deepEqual(data.savedSearches, [good]);
  assert.deepEqual(data.profile.cv.roles, []);
  assert.deepEqual(data.profile.achievements, []);
  assert.ok(damaged.has('personal'));
});

test('old workspaces without optional fields remain writable', t => {
  const data = restore(t, { profile: { achievements: [] }, jobs: [{ id: '1', company: 'A', role: 'B' }] });
  assert.equal(data.jobs.length, 1);
  assert.equal(damaged.has('personal'), false);
});
