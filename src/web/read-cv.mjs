// The build maps these local modules into the standalone HTML as well.
let modules = {};
const reader = name => import(modules['matchmappe-reader-' + name + '.mjs'] || './readers/' + name + '.mjs');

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
    if (doc.numPages > 40) throw new Error('More than 40 pages. Export just the CV pages and retry.', { cause: 'page_limit' });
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
  const source = new TextDecoder().decode(bytes);
  if (/<!DOCTYPE/i.test(source) || source.split('<',30001).length > 30000) throw Error('Complex XML.');
  const xml = new DOMParser().parseFromString(source, 'application/xml');
  if (xml.querySelector('parsererror') || xml.doctype) throw Error('Invalid document XML.');
  const lines = [];
  for (const p of xml.getElementsByTagNameNS('*', '*')) {
    if (p.localName !== 'p' && (word || p.localName !== 'h')) continue;
    let text = '';
    function visit(node, depth = 0) {
      if (depth > 64) throw Error("Deep XML.");
      if (node.nodeType === 3) {
        if (!word || node.parentElement.localName === 't') text += node.textContent;
      } else if (node.localName === 'tab') text += '\t';
      else if (['br', 'cr', 'line-break'].includes(node.localName)) text += '\n';
      else if (node.localName === 's' && !word) text += ' ';
      else if (node.localName !== 'p' && node.localName !== 'del')
        for (const child of node.childNodes) visit(child, depth + 1);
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
  if (ordered.length > 20 || size > 1024 * 1024) throw Error('Too much XML.');
  return { parts:ordered.map(name=>files[name]), word,
    warning: 'Check tables, headers, footers and any text in images against the original file.' };
}

async function prepareFile(file) {
  const ext = file.name.split('.').pop().toLowerCase();
  if (ext === 'doc') throw new Error('Older .doc files need conversion. Save as DOCX or PDF, or paste the text below.', { cause: 'legacy' });
  if (!['docx', 'odt', 'pdf'].includes(ext)) throw new Error('Choose a PDF, DOCX or ODT file, or paste the text below.', { cause: 'unsupported' });
  if (file.size > 10 * 1024 * 1024) throw new Error('Choose a file under 10 MB or paste the text below.', { cause: 'size_limit' });
  // Some WebKit file handles become unreadable when cloned into a worker.
  // Read only the bounded bytes here. Parsing stays in the disposable worker.
  try {
    return { ext, bytes:await file.arrayBuffer() };
  } catch {
    throw new Error('Save a copy on your device, then select that copy.', { cause: 'file_access' });
  }
}

async function readCv({ext,bytes}) {
  let result;
  try {
    const data = new Uint8Array(bytes);
    result = ext === 'pdf' ? await pdfText(data) : await officeText(data, ext === 'docx');
  } catch (error) {
    if (error.cause === 'page_limit') throw error;
    if (error.name === 'PasswordException') throw new Error('This PDF needs a password. Save an unlocked copy first.', { cause: 'password' });
    throw new Error('Could not read this file. Check the format, remove password protection or paste the text below.', { cause: ext === 'pdf' ? 'pdf_read' : 'office_read' });
  }
  return result;
}

function validateText(result) {
  if (!result.text.trim()) throw new Error('No readable text found. For scans, run OCR on your device and paste the result below.', { cause: 'no_text' });
  if (result.text.length > 100000) throw new Error('More than 100,000 characters extracted. Choose a shorter document.', { cause: 'text_limit' });
  return result;
}

// Only bounded Office XML uses the window's DOMParser. Decompression,
// PDF layout and the mapping rules all run in a disposable module worker.
if (typeof document === 'undefined') {
  globalThis.onmessage = async ({data}) => {
    try {
      modules = data.modules;
      const result = data.file ? await readCv(data.file) : data.result;
      if (result.parts) return globalThis.postMessage({office:result});
      validateText(result);
      globalThis.postMessage({text:result.text});
      const {mapCv} = await import(modules['matchmappe-parser'] || '../domain/import-cv.mjs');
      const draft = mapCv(result.text, () => crypto.randomUUID?.() ?? crypto.getRandomValues(new Uint32Array(4)).join('-'), result.wraps);
      globalThis.postMessage({draft, warning:result.warning});
    } catch (e) { globalThis.postMessage({error:e.message, code:e.cause}); }
  };
}

export function parseImport(input, signal, onText) {
  return new Promise((resolve,reject) => {
    let worker;
    try { worker = new Worker(import.meta.url,{type:'module'}); }
    catch { return reject(new Error('Reader unavailable. Paste your CV below.', { cause: 'reader_start' })); }
    const timer = setTimeout(()=>finish(null,'Reading timed out. Paste or edit your text below.', 'timeout'),89000);
    const cancel = () => finish(null,'Cancelled');
    function finish(value,error = '',code = 'unknown') {
      clearTimeout(timer);
      signal.removeEventListener('abort',cancel);
      worker.terminate();
      if (error) reject(new Error(error, {cause:code}));
      else resolve(value);
    }
    signal.addEventListener('abort',cancel,{once:true});
    worker.onerror = () => finish(null,'Reader unavailable. Paste your CV below.', 'reader_crash');
    const imports = document.querySelector('script[type=importmap]');
    const embedded = imports ? JSON.parse(imports.textContent).imports : {};
    const modules = Object.fromEntries(Object.entries(embedded).filter(([k])=>k==='matchmappe-parser'||k.startsWith('matchmappe-reader-')));
    worker.onmessage = ({data}) => {
      if (data.office) {
        try {
          const {parts,word,warning} = data.office;
          const text = parts.map(bytes=>paragraphs(bytes,word)).join('\n\n');
          worker.postMessage({result:{text,warning},modules});
        } catch { finish(null,'Could not read document XML. Paste your text below.', 'office_xml'); }
      } else if (data.text) onText(data.text);
      else if (data.draft || data.error) finish(data,data.error,data.code);
    };
    if (!input.file) worker.postMessage({...input,modules});
    else prepareFile(input.file).then(file => {
      if (!signal.aborted) worker.postMessage({file,modules}, [file.bytes]);
    }).catch(error => finish(null,error.message,error.cause));
  });
}
