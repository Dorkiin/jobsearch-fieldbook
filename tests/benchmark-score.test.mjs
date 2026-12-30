import test from 'node:test';
import assert from 'node:assert/strict';
import { score } from '../scripts/benchmark/score.mjs';

test('a reversed employer and title is an incorrect association even when no title matches', () => {
  const role = {title:'Curator',organisation:'Woven Archive',dates:'2024',details:[]};
  const source = {roles:[role],education:{}};
  const parsed = {roles:[{title:role.organisation,organisation:role.title,dates:'2024'}],
    raw:'Woven Archive | Curator | 2024',skills:[],education:[]};
  const result = score(source,parsed);
  assert.equal(result.wrongAssociations,1);
  assert.equal(result.roles,0);
  assert.equal(result.unsupported,0);
});