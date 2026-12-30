// The build maps these local modules into the standalone HTML as well.
const reader = name => import('./readers/' + name + '.mjs');

// PDF bullets may be drawn shapes. Keep physical lines for comparison and
// suggest continuations only where a full line flows into a nearby baseline.
export function pdfLines(items) {
  const rows = [];
  let row;
  let right = 0;
  for (const item of items) {
    if (typeof item.str !== 'string') continue;
    const [, , , , x, y] = item.transform;
    if (row && Math.abs(y - row.y) > 4) row = undefined;
    if (!row && item.str.trim()) {
      row = { text: '', x, y, height: item.height, end: x };
      rows.push(row);
    }
    if (row) {
      const gap = x - row.end;
      row.text += (gap > 12 ? '\t' : gap > 1 ? ' ' : '') + item.str;
      row.end = x + item.width;
      right = Math.max(right, row.end);
    }
    if (item.hasEOL) row = undefined;
  }
  return rows.map(({ text, x, y, height }, index) => {
    const prev = rows[index - 1];
    const wrapped = !!prev && !/[.!?]\s*$/.test(prev.text) && Math.abs(prev.x - x) <= 2
      && prev.y > y && prev.y - y <= 1.5 * height && Math.abs(prev.height - height) < 1
      && prev.end - prev.x >= 20 * height && right - prev.end <= 5 * height;
    return { text: text.trim(), wrapped };
  });
}

async function pdfText(data) {
  const pdf = await reader('pdf');
  // Preload PDF.js's worker module locally, including when opened from file://.
  globalThis.pdfjsWorker = await reader('pdf.worker');
  const task = pdf.getDocument({ data, isEvalSupported: false, useWorkerFetch: false,
    disableFontFace: true, isOffscreenCanvasSupported: false, stopAtErrors: true });
  const lines = [];
  const wraps = new Set();
  const empty = [];
  try {
    const doc = await task.promise;
    if (doc.numPages > 40) throw Error('More than 40 pages. Export just the CV pages and retry.');
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const { items } = await page.getTextContent();
      const rows = pdfLines(items);
      if (!rows.length) empty.push(i);
      for (const row of rows) {
        if (row.wrapped) wraps.add(lines.length);
        lines.push(row.text);
      }
      page.cleanup();
    }
    return { text: lines.join('\n'), wraps, warning: empty.length
      ? 'No readable text on pages ' + empty.join(', ') + '. Use OCR or add those pages manually before saving.'
      : 'Check reading order, columns and any text in images against the PDF.' };
  } finally {
    await task.destroy();
  }
}

function paragraphs(bytes, word) {
  const xml = new DOMParser().parseFromString(new TextDecoder().decode(bytes), 'application/xml');
  if (xml.querySelector('parsererror') || xml.doctype) throw Error('Invalid document XML.');
  const lines = [];
  for (const p of xml.getElementsByTagNameNS('*', '*')) {
    if (p.localName !== 'p' && (word || p.localName !== 'h')) continue;
    let text = '';
    function visit(node) {
      if (node.nodeType === 3) {
        if (!word || node.parentElement.localName === 't') text += node.textContent;
      } else if (node.localName === 'tab') text += '\t';
      else if (['br', 'cr', 'line-break'].includes(node.localName)) text += '\n';
      else if (node.localName === 's' && !word) text += ' ';
      else if (node.localName !== 'p' && node.localName !== 'del')
        for (const child of node.childNodes) visit(child);
    }
    for (const child of p.childNodes) visit(child);
    lines.push(text);
  }
  return lines.join('\n');
}

async function officeText(data, word) {
  const { unzipSync } = await reader('zip');
  const main = word ? 'word/document.xml' : 'content.xml';
  let size = 0;
  const files = unzipSync(data, { filter(file) {
    if (file.name !== main && !(word && /^word\/(header\d+|footer\d+|footnotes|endnotes)\.xml$/.test(file.name))) return false;
    size += file.originalSize;
    if (size > 8 * 1024 * 1024) throw Error('The document is too large to unpack.');
    return true;
  } });
  if (!files[main]) throw Error('Missing document text.');
  const names = Object.keys(files);
  const ordered = [...names.filter(n => n.startsWith('word/header')), main,
    ...names.filter(n => n !== main && !n.startsWith('word/header'))];
  return { wraps: new Set(), text: ordered.map(name => paragraphs(files[name], word)).join('\n\n'),
    warning: 'Check tables, headers, footers and any text in images against the original file.' };
}

export async function readCv(file) {
  const ext = file.name.split('.').pop().toLowerCase();
  if (ext === 'doc') throw Error('Older .doc files need conversion. Save as DOCX or PDF, or paste the text below.');
  if (!['docx', 'odt', 'pdf'].includes(ext)) throw Error('Choose a PDF, DOCX or ODT file, or paste the text below.');
  if (file.size > 10 * 1024 * 1024) throw Error('Choose a file under 10 MB or paste the text below.');
  let result;
  try {
    const data = new Uint8Array(await file.arrayBuffer());
    result = ext === 'pdf' ? await pdfText(data) : await officeText(data, ext === 'docx');
  } catch (error) {
    if (error.message?.startsWith('More than 40 pages')) throw error;
    if (error.name === 'PasswordException') throw Error('This PDF needs a password. Save an unlocked copy first.');
    throw Error('Could not read this file. Check the format, remove password protection or paste the text below.');
  }
  if (!result.text.trim()) throw Error('No readable text found. For scans, run OCR on your device and paste the result below.');
  if (result.text.length > 100000) throw Error('More than 100,000 characters extracted. Choose a shorter document.');
  return result;
}
