import { DatabaseSync } from 'node:sqlite';
import { decodeCounts, dimensions } from '../domain/diagnostics.mjs';

export function dailyCounts(db) {
  db.exec(`PRAGMA secure_delete=ON;
    CREATE TABLE IF NOT EXISTS import_counts (
      day TEXT, version TEXT, outcome TEXT, format TEXT, browser TEXT, device TEXT, duration TEXT, total INTEGER,
      PRIMARY KEY(day, version, outcome, format, browser, device, duration)
    ) WITHOUT ROWID`);
  const increment = db.prepare(`INSERT INTO import_counts VALUES(date('now'),?,?,?,?,?,?,1)
    ON CONFLICT DO UPDATE SET total=total+1`);
  const purge = db.prepare("DELETE FROM import_counts WHERE day < date('now','-13 days')");
  const prune = () => purge.run();
  prune();
  return {
    prune,
    add(bytes) {
      const labels = decodeCounts(bytes);
      if (!labels) return false;
      increment.run(...labels);
      return true;
    },
  };
}

export function startDiagnostics(path, origins) {
  try {
    const counts = dailyCounts(new DatabaseSync(path + '.imports.sqlite'));
    setInterval(() => {
      try { counts.prune(); } catch { console.error('Import counter cleanup failed'); }
    }, 60000).unref();
    return importDiagnostics(origins, counts);
  } catch {
    console.error('Import counters unavailable');
    return null;
  }
}

export function importDiagnostics(origins, counts) {
  let remaining = 120;
  setInterval(() => { remaining = 120; }, 60000).unref();
  return async (request, response) => {
    const end = status => response.writeHead(status, { 'Cache-Control': 'no-store' }).end();
    const origin = request.headers.origin;
    if (!origins.includes(origin) || request.url !== '/api/import-counts') return end(403);
    response.setHeader('Access-Control-Allow-Origin', origin);
    response.setHeader('Vary', 'Origin');
    if (request.method === 'OPTIONS') {
      response.setHeader('Access-Control-Allow-Methods', 'POST');
      response.setHeader('Access-Control-Allow-Headers', 'Content-Type');
      return end(204);
    }
    if (request.method !== 'POST' || request.headers['content-type'] !== 'application/octet-stream' ||
        request.headers['content-length'] !== String(dimensions.length) || request.headers['content-encoding'] ||
        request.headers.cookie || request.headers.authorization) return end(400);
    if (!remaining) return end(429);
    remaining--;
    try {
      const chunks = [];
      for await (const chunk of request) chunks.push(chunk);
      end(counts.add(Buffer.concat(chunks)) ? 204 : 400);
    } catch { end(503); }
  };
}
