import { extract } from '../matching/evidence.mjs';

// A hanging continuation is a layout hypothesis. Keep the original text
// and offsets. Never make a binary decision based on a reconstructed list.
const item = /^(?:[-*•·–]|o\s|\d+[.)]\s|[a-z][.)]\s)/i;

// Repeated breaks just before a word would exceed the longest line are
// evidence of hard wrapping. Never infer a width from one short sentence.
function margin(text) {
  const lines=text.split(/\r?\n/).map(s=>s.trimEnd());
  const width=lines.reduce((max,line)=>line.includes(' ') ? Math.max(max,line.length) : max,0);
  if (!width) return 0;
  let fits=0;
  for(let i=1;i<lines.length;i++) {
    if (!lines[i-1] || !lines[i] || item.test(lines[i])) continue;
    const word=lines[i].match(/^\S+/)?.[0];
    if (word && lines[i-1].length+1+word.length>width) fits++;
  }
  return fits>=4 && fits*3>=lines.filter(Boolean).length ? width : 0;
}

function reflow(text,width,starts=new Set()) {
  const lines = text.split(/(\r?\n)/);
  let offset=0;
  for (let i=2;i<lines.length;i+=2) {
    offset+=lines[i-2].length+lines[i-1].length;
    if (starts.has(offset)) continue;
    const before = lines[i-2].trimEnd();
    const next = lines[i].trim();
    const tight = width && before.length<=width && before.length+1+next.split(/\s/,1)[0].length>width;
    if (!before || !next || (!tight && !/^(?: {2,}|\t)/.test(lines[i])) ||
        /[.!?:;]$/.test(before) || item.test(next)) continue;
    lines[i-1] = ' '.repeat(lines[i-1].length);
  }
  return lines.join('');
}

// Trust only a complete, independently delimited item that both parses
// identify with the same scope. An indented sub-list may be an alternative.
function intact(v,q) {
  const text = v.source[q.field];
  const prefix = text.slice(text.lastIndexOf('\n',q.start-1)+1,q.start);
  const rest = text.slice(q.end).split('\n',2);
  if (!item.test(prefix) || rest[0].trim() || (rest[1]?.trim() && !item.test(rest[1]))) return false;
  return v.qualifications.some(old=>!old.manual && old.field===q.field &&
    old.start===q.start && old.end===q.end && old.quote===q.quote &&
    old.kind===q.kind && old.context?.start===q.context?.start &&
    old.context?.quote===q.context?.quote);
}

export function recoverLayout(v) {
  if (v.uncertainty.includes('line-breaks')) return v;
  const source = v.source;
  const width = margin(source.posting) || margin(source.mustHaves);
  // Preserve independently recognized action starts on unindented lines.
  const starts = new Set(v.responsibilities.filter(s=>!s.context && /^[\p{Lu}]/u.test(s.quote)).map(s=>s.start));
  const posting = reflow(source.posting,width,starts), mustHaves = reflow(source.mustHaves,width);
  if (!width && source.posting===posting && source.mustHaves===mustHaves) return v;
  const parsed = extract({ ...source, canonicalId:v.id, posting, mustHaves });
  const version = v.version+'.layout.2';
  const key = [version,v.id,v.hash].join(':');
  function restore(span) {
    const quote = source[span.field].slice(span.start,span.end);
    return { ...span, quote, ...(span.context ? {context:restore(span.context)} : {}) };
  }
  return { ...v, version, key, incomplete:true, mixedScope:v.mixedScope || parsed.mixedScope,
    uncertainty:[...new Set([...v.uncertainty,...parsed.uncertainty,'line-breaks'])],
    responsibilities:parsed.responsibilities.map(restore),
    qualifications:parsed.qualifications.map(q=>({
      ...restore(q), key:key+':'+q.field+':'+q.start, manual:q.manual || !intact(v,q),
    })),
  };
}
