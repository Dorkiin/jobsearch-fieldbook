import { setTimeout as sleep } from 'node:timers/promises';
import { feeds } from '../domain/feeds.mjs';
import { openStore } from './store.mjs';
import { refresh, replay } from './ingestion.mjs';

const [command = 'due', key] = process.argv.slice(2);
const db = openStore();
if (command === 'maintenance') {
  const minutes = Number(process.argv[4]);
  const note = process.argv.slice(5).join(' ');
  if (!feeds.some(f => f.key === key) || !Number.isFinite(minutes) || minutes <= 0 || !note)
    throw Error('Expected maintenance <source> <minutes> <note>');
  db.prepare('INSERT INTO maintenance VALUES(?,?,?,?)').run(key, Date.now(), minutes, note);
} else if (command === 'replay') {
  console.log(JSON.stringify(await replay(db, Number(key))));
} else if (command === 'metrics') {
  console.table(db.prepare(`SELECT key, count(r.id) attempts, round(avg(status='complete'),3) successRate,
    round((unixepoch('now')*1000-s.success)/60000.0,1) ageMin,
    (SELECT confirmed FROM runs WHERE id=s.published) confirmed,
    (SELECT relevant FROM runs WHERE id=s.published) relevant, round(avg(1.0*relevant/nullif(vacancies,0)),4) yield,
    max(delay) queueMs, max(recovery) recoveryMs, sum(requests) requests, sum(bytes) bytes,
    sum(status IN ('failed','interrupted')) incidents, count(distinct version) versions,
    (SELECT sum(minutes) FROM maintenance WHERE source=s.key) maintenanceMin FROM sources s LEFT JOIN runs r ON r.source=s.key AND status!='running' GROUP BY key`).all());
} else {
  const selected = feeds.filter(feed => !key || feed.key === key);
  if (!selected.length || !['due','once','watch'].includes(command)) throw Error('Expected due, once or watch and an optional source key');
  do {
    const queuedAt = Date.now();
    const queue = [...selected];
    async function consume() {
      while (queue.length) {
        const result = await refresh(db, queue.shift(), { force: command === 'once', queuedAt });
        if (!result) continue;
        console.log(JSON.stringify(result));
        if (result.error && command !== 'watch') process.exitCode = 1;
      }
    }
    await Promise.all([consume(), consume(), consume()]);
    if (command === 'watch') await sleep(30000);
  } while (command === 'watch');
}
db.close();
