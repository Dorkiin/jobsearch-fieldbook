import { failureCodes } from '../domain/diagnostics.mjs';

// One bounded counter per category per process. No request or error objects
// are retained. Even rare failures expire at the end of the daily window.
export function failureCounters(emit) {
  const counts = new Map();
  return {
    add(code) {
      if (!failureCodes.includes(code)) return false;
      counts.set(code, (counts.get(code) ?? 0) + 1);
      return true;
    },
    flush() {
      const totals = Object.fromEntries([...counts].filter(([, count]) => count >= 5));
      counts.clear();
      if (Object.keys(totals).length) emit(JSON.stringify({ cvImportFailures: totals }));
    },
  };
}

export function importDiagnostics(origins, emit) {
  const counters = failureCounters(emit);
  setInterval(counters.flush, 86400000).unref();
  return async (request, response) => {
    const end = status => response.writeHead(status, { 'Cache-Control': 'no-store' }).end();
    const origin = request.headers.origin;
    if (!origins.includes(origin) || request.url !== '/api/import-failures') return end(403);
    response.setHeader('Access-Control-Allow-Origin', origin);
    response.setHeader('Vary', 'Origin');
    if (request.method === 'OPTIONS') {
      response.setHeader('Access-Control-Allow-Methods', 'POST');
      response.setHeader('Access-Control-Allow-Headers', 'Content-Type');
      return end(204);
    }
    if (request.method !== 'POST' || request.headers['content-type'] !== 'application/octet-stream' ||
        request.headers['content-length'] !== '1') return end(400);
    try {
      for await (const chunk of request) {
        if (chunk.length !== 1 || !counters.add(failureCodes[chunk[0]])) return end(400);
      }
      end(204);
    } catch { response.destroy(); }
  };
}
