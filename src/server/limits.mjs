import { setTimeout as sleep } from 'node:timers/promises';

// Tenant subdomains share a provider budget. Other adapters use the actual API host.
export function groupFor(url) {
  const host = new URL(url).hostname;
  return host.endsWith('.jobs.personio.de') ? 'jobs.personio.de' : host;
}

const queues = new WeakMap();

export function deadline(db, key) {
  return db.prepare('SELECT untilMs FROM cooldown WHERE source=?').get(key)?.untilMs ?? 0;
}

export function defer(db, key, until) {
  db.prepare(`INSERT INTO cooldown VALUES(?,?) ON CONFLICT(source)
    DO UPDATE SET untilMs=max(untilMs,excluded.untilMs)`).run(key, until);
}

export function retryTime(value, now, attempt) {
  const backoff = 1000 * 2 ** (attempt - 1);
  const jittered = now + backoff + Math.floor(Math.random() * backoff / 2);
  if (!value) return jittered;
  const requested = /^\d+$/.test(value) ? now + Number(value) * 1000 : Date.parse(value);
  return Number.isFinite(requested) ? Math.max(jittered, requested) : jittered;
}

// The scheduler owns one connection. Hold the slot through body consumption
// and error handling so the next caller sees any newly issued cooldown.
export async function acquire(db, group) {
  const queuesByHost = queues.get(db) ?? new Map();
  queues.set(db, queuesByHost);
  const previous = queuesByHost.get(group);
  let resolve = () => {};
  const promise = new Promise(done => { resolve = () => done(undefined); });
  queuesByHost.set(group, promise);
  await previous;
  try {
    const interval = Number(process.env['MATCHMAPPE_INTERVAL_' + group.replaceAll('.', '_').toUpperCase()] ?? 1000);
    if (!Number.isSafeInteger(interval) || interval < 1 || interval > 60000) throw Error('Invalid host interval');
    let delay = deadline(db, group) - Date.now();
    while (delay > 0) {
      if (delay > 10000) throw Error('Provider cooling down');
      await sleep(delay);
      delay = deadline(db, group) - Date.now();
    }
    defer(db, group, Date.now() + interval);
    return resolve;
  } catch (error) {
    resolve();
    throw error;
  }
}
