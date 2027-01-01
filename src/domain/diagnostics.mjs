export const failureCodes = [
  'picker', 'legacy', 'unsupported', 'size_limit', 'page_limit', 'password',
  'file_access', 'pdf_read', 'office_read', 'office_xml', 'no_text', 'text_limit',
  'reader_start', 'reader_crash', 'timeout', 'mapping', 'review', 'save', 'unknown',
];

// Never serialize the error, filename, user agent, CV or a user-supplied value.
export function diagnostic(code) {
  return failureCodes.includes(code) ? code : 'unknown';
}

// Wire order is fixed for import reader v2. Never serialize free-form fields.
export const dimensions = [
  ['reader-v2'], ['attempt', 'success', ...failureCodes],
  ['pdf','docx','odt','doc','text','other'],
  ['chrome','safari','firefox','edge','other'], ['mobile','desktop'],
  ['pending','under_1s','1_to_10s','10s_plus'],
];

export function decodeCounts(bytes) {
  if (bytes.length !== dimensions.length) return;
  const labels = dimensions.map((values,i) => values[bytes[i]]);
  if (labels.includes(undefined) || (labels[1] === 'attempt') !== (labels[5] === 'pending')) return;
  return labels;
}

export async function reportImport(outcome, format, elapsed) {
  const ua = navigator.userAgent;
  const browser = /Edg/.test(ua) ? 3 : /Firefox|FxiOS/.test(ua) ? 2 :
    /Chrome|CriOS/.test(ua) ? 0 : /Safari/.test(ua) ? 1 : 4;
  const device = /Mobile|Android|iPad/.test(ua) ? 0 : 1;
  const duration = outcome === 'attempt' ? 0 : elapsed < 1000 ? 1 : elapsed < 10000 ? 2 : 3;
  const body = Uint8Array.of(0, dimensions[1].indexOf(outcome), dimensions[2].indexOf(format), browser, device, duration);
  if (!decodeCounts(body)) return;
  const api = document.querySelector('meta[name="api-origin"]')?.getAttribute('content');
  if (!api) return;
  await fetch(api + '/api/import-counts', {
    method: 'POST', body, headers: { 'Content-Type': 'application/octet-stream' },
    credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error', cache: 'no-store',
    signal: AbortSignal.timeout?.(5000),
  });
}
