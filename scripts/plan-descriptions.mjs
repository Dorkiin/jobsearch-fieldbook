// Read an /api/listings?market=de snapshot on stdin. No employer calls or candidate data.
import { readFileSync } from 'node:fs';
import { descriptionPilot, descriptionScope } from '../src/server/description-scope.mjs';

const boards = JSON.parse(readFileSync(0,'utf8').replace(/^\uFEFF/,''));
const pending = boards.filter(board => !board.stale && !board.error && !board.partial)
  .flatMap(board => board.jobs).filter(job => job.summaryOnly && !job.posting?.trim());
const families = {tech:0, store:0, hotel:0, food:0};
const providers = {};
for (const job of pending) {
  const family = descriptionScope(job);
  if (!family) continue;
  families[family]++;
  providers[job.ats] = (providers[job.ats] ?? 0) + 1;
}
const sample = descriptionPilot(pending).map(({family,job})=>({
  family, company:job.company, role:job.role, location:job.location, url:job.url
}));
console.log(JSON.stringify({ summaries:pending.length, families, providers, sample },null,2));
