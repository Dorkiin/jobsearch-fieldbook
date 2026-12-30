import test from 'node:test';
import assert from 'node:assert/strict';
import { createViews } from '../src/web/views.mjs';
import { createSession } from '../src/web/session.mjs';
import { examples } from '../src/web/demo.mjs';

function freeze(value) {
  if (value && typeof value === 'object') Object.values(Object.freeze(value)).forEach(freeze);
  return value;
}

test('renders all three workspaces without a DOM or input mutations', () => {
  const state = freeze(structuredClone(examples));
  for (const view of ['profile', 'jobs', 'discover']) {
    const ui = freeze({ ...createSession({}), view });
    const page = createViews(ui, state, 'demo', false, false);
    assert.match(page.render(), /Example workspace/);
    assert.equal(page.render(), page.render());
  }
});

test('stage groups run from interview to passed with newest first and dissolve on company sort', () => {
  const ui = createSession({});
  const jobs = ['Passed', 'Saved', 'Saved', 'Applied', 'Shortlisted', 'Interview'].map((stage, i) =>
    ({ stage, role: 'Role', id: String(i), company: String(i), savedDate: '2026-01-0' + (i + 1) }));
  const table = createViews(ui, { jobs }, 'personal', false, false).trackerTable;
  const order = () => [...table().matchAll(/data-job="(\d)"/g)].map(match => match[1]);
  assert.deepEqual(order(), ['5', '3', '4', '2', '1', '0']);
  assert.match(table(), /class="sr-only">Saved/);
  ui.trackerSort.key = 'company';
  assert.deepEqual(order(), ['0', '1', '2', '3', '4', '5']);
  assert.doesNotMatch(table(), /class="sr-only">Saved/);
});

test('review compares the bottom of the posted range with the floor only when met', () => {
  const state = structuredClone(examples);
  const job = state.jobs[0];
  const ui = { ...createSession({}), selected: job.id };
  const page = createViews(ui, state, 'demo', false, false);
  for (const [low, high, expected] of [
    [88000, 102000, '€3,000 above your floor of €85,000'],
    [85000, 95000, 'Meets your floor of €85,000'],
    [81000, 85000, 'Could meet your floor of €85,000'],
    [62000, 74000, 'Below your floor of €85,000'],
    [null, null, 'Pay not posted'],
  ]) {
    Object.assign(job, { salaryMin: low, salaryMax: high });
    assert.ok(page.detailView().includes(String(expected)), String(expected));
  }
});
