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
    assert.match(page.render(), /Fictional example/);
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
  assert.match(table(), /class="stage-label repeated">Saved/);
  ui.trackerSort.key = 'company';
  assert.deepEqual(order(), ['0', '1', '2', '3', '4', '5']);
  assert.doesNotMatch(table(), /class="stage-label repeated">Saved/);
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

test('pasted CV content is unassessed until excluded from the preview', () => {
  const state = structuredClone(examples);
  Object.assign(state.profile, { masterCv: 'Work experience\nBuilt reporting pipelines.', cv: { includePasted: true } });
  const ui = { ...createSession({}), cvSection: 'checks' };
  const page = createViews(ui, state, 'personal', false, false);
  assert.match(page.render(), /Pasted text isn’t checked automatically/);
  assert.doesNotMatch(page.render(), /Include experience|Add your name|passes these basic/);
  Object.assign(state.profile, { cv: { includePasted: false } });
  assert.match(page.render(), /Include experience or projects/);
});

test('discovery shows a multiline requirements block once and keeps the original posting', () => {
  // Isolate the posting from the separate CV keyword comparison.
  const state = structuredClone(examples);
  delete state.profile.cv;
  const page = createViews(createSession({}), state, 'personal', false, false);
  const mustHaves = 'Fluent English.\n\nSQL experience.';
  const posting = mustHaves + '\n\nBuild pipelines.\n\nAdditional information\nPaid leave.';
  const job = { ...examples.jobs[0], mustHaves, posting };
  const html = page.liveList([job]);
  assert.equal(html.split('SQL experience.').length, 2);
  assert.match(html, /Build pipelines\.[\s\S]*Paid leave/);
  assert.equal(job.posting, posting);
  assert.doesNotMatch(page.liveList([{ ...job, posting: mustHaves }]), /<summary>Job description/);
  assert.match(page.liveList([{ ...job, posting: mustHaves + ' preferred.' }]), /SQL experience\. preferred/);
});
