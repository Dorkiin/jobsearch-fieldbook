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
    const ui = freeze({ ...createSession(state, {}), view });
    const page = createViews(ui, state, 'demo', false, false);
    assert.match(page.render(), /Example workspace/);
    assert.equal(page.render(), page.render());
  }
});
