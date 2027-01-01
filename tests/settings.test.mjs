import test from 'node:test';
import assert from 'node:assert/strict';
import { inheritSettings } from '../src/server/settings.mjs';

test('worker rebrand preserves the database and schedule and respects explicit overrides', () => {
  const env = {
    MATCHMAPPE_PREVIOUS_ENV:'OLD_', OLD_DB:'/data/listings.sqlite', OLD_SCHEDULE:'1',
    OLD_HOST:'0.0.0.0', MATCHMAPPE_HOST:'127.0.0.1', MATCHMAPPE_TAILOR:'0', OLD_TAILOR:'1', OLD_PILOT_TOKEN:'test',
  };
  inheritSettings(env);
  assert.equal(env.MATCHMAPPE_DB, env.OLD_DB);
  assert.equal(env.MATCHMAPPE_SCHEDULE, '1');
  assert.equal(env.MATCHMAPPE_HOST, '127.0.0.1');
  assert.equal(env.MATCHMAPPE_TAILOR, '0');
  assert.equal(env.MATCHMAPPE_PILOT_TOKEN, env.OLD_PILOT_TOKEN);
});
