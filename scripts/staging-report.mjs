import assert from 'node:assert/strict';
const url = new URL(process.argv[2] || process.env.FIELDBOOK_STAGING_URL);
async function get(path) {
  const response = await fetch(new URL(path, url), { cache: 'no-store', signal: AbortSignal.timeout(30000) });
  assert.equal(response.status, 200, path);
  return response.json();
}
const { sources, now, diskBytes } = await get('/api/metrics');
const listings = await get('/api/listings');
assert.equal(sources.length, 9);
assert.equal(listings.length, 9);
const total = field => sources.reduce((sum, row) => sum + (row[field] ?? 0), 0);
const observed = sources.filter(r => r.lastSuccess);
const keys = new Set(listings.flatMap(e => e.jobs.map(j => j.feedId)));
const issues = [];
for (const row of sources) {
  const entry = listings.find(e => e.key === row.key);
  if (!entry || !row.lastSuccess || entry.stale || row.ageMs >= row.targetMs) issues.push(row.key + ' stale or unavailable');
  if (entry && row.lastSuccess && (entry.jobs.filter(j => j.languageEvidence === 'confirmed').length !== row.confirmed ||
    entry.jobs.length !== row.confirmed + row.uncertain)) issues.push(row.key + ' counts differ, check for concurrent refresh');
}
if (keys.size !== listings.flatMap(e => e.jobs).length) issues.push('Duplicate listing keys');
const started = Math.min(...sources.map(r => r.firstAttempt ?? now));
const canonical = total('canonical'), confirmed = total('confirmed'), uncertain = total('uncertain');
const completed = total('completed'), failed = total('failed'), interrupted = total('interrupted');
console.log(JSON.stringify({
  asOf: new Date(now), started: new Date(started), hours: (now - started) / 3600000,
  hoursSinceAllAttempted: observed.length === 9 ? (now - Math.max(...sources.map(r => r.firstAttempt))) / 3600000 : null,
  boardsPublished: observed.length, diskBytes, canonical, confirmed, uncertain,
  yield: canonical ? (confirmed + uncertain) / canonical : null,
  completed, failed, interrupted, running: sources.filter(s => s.running).length,
  successRate: completed + failed + interrupted ? completed / (completed + failed + interrupted) : null,
  requests: total('requests'), bytes: total('bytes'),
  maintenanceMin: sources.some(s => s.maintenanceMin == null) ? null : total('maintenanceMin'),
  issues, sources,
}, null, 2));
if (issues.length) process.exitCode = 1;
