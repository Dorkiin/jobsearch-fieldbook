import './settings.mjs';
import { metrics, schedule, ownSchedule } from './scheduler.mjs';
import { registry as feeds } from './markets.mjs';
import { openStore } from './store.mjs';
import { replay } from './ingestion.mjs';

const [command = 'due', key] = process.argv.slice(2);
const db = openStore(undefined, feeds);
if (command === 'resume') {
  const lock = ownSchedule(db, process.env.MATCHMAPPE_DB || 'matchmappe.sqlite');
  try {
    if (!db.prepare('DELETE FROM review WHERE source=?').run(key).changes) throw Error('Expected a paused source');
    db.prepare('UPDATE sources SET due=0 WHERE key=?').run(key);
  } finally { lock.close(); }
} else if (command === 'maintenance') {
  const minutes = Number(process.argv[4]);
  const note = process.argv.slice(5).join(' ');
  if (!feeds.some(f => f.key === key) || !Number.isFinite(minutes) || minutes <= 0 || !note)
    throw Error('Expected maintenance <source> <minutes> <note>');
  db.prepare('INSERT INTO maintenance VALUES(?,?,?,?)').run(key, Date.now(), minutes, note);
} else if (command === 'replay') {
  console.log(JSON.stringify(await replay(db, Number(key), undefined, feeds)));
} else if (command === 'metrics') {
  console.table(metrics(db).sources);
} else {
  const selected = feeds.filter(feed => !key || feed.key === key);
  if (!selected.length || !['due','once','watch'].includes(command)) throw Error('Expected due, once or watch and an optional source key');
  const lock = ownSchedule(db, process.env.MATCHMAPPE_DB || 'matchmappe.sqlite');
  try { await schedule(db, command, selected); }
  finally { lock.close(); }
}
db.close();
