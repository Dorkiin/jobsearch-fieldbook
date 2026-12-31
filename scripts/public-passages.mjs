import { readFile } from 'node:fs/promises';
import { extract } from '../src/web/matcher/matching/evidence.mjs';
import { postingText, taskText } from '../src/web/matcher/discovery.mjs';

// Input is a snapshot from /api/listings, never a candidate workspace.
const boards=JSON.parse(await readFile(process.argv[2],'utf8'));
const passages=new Set();
for (const board of boards) {
  if (board.stale) continue;
  for (const job of board.jobs) {
    const vacancy=extract(job);
    passages.add(postingText(vacancy));
    const tasks=taskText(vacancy);
    if (tasks) passages.add(tasks);
  }
}
process.stdout.write(JSON.stringify([...passages]));
