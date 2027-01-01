export const failureCodes = [
  'picker', 'legacy', 'unsupported', 'size_limit', 'page_limit', 'password',
  'file_access', 'pdf_read', 'office_read', 'office_xml', 'no_text', 'text_limit',
  'reader_start', 'reader_crash', 'timeout', 'mapping', 'review', 'save', 'unknown',
];

// Never serialize the error, filename, user agent, CV or a user-supplied value.
export function diagnostic(code) {
  return failureCodes.includes(code) ? code : 'unknown';
}

export async function reportFailure(endpoint, code) {
  const index = failureCodes.indexOf(code);
  if (index < 0 || !endpoint || location.protocol === 'file:') return;
  // Only a fixed one-byte enum may leave the device.
  await fetch(endpoint, {
    method: 'POST', body: new Uint8Array([index]), headers: { 'Content-Type': 'application/octet-stream' },
    credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error', cache: 'no-store',
    signal: AbortSignal.timeout?.(5000),
  });
}
