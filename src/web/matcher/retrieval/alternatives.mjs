// Feed text can flatten nested alternatives into a sequence of apparent
// requirements. Only a visibly nested list gives us a reliable end boundary.
const oneOf = /\b(?:must meet (?:at least )?one|(?:any |at least )?one of (?:these|the following)|(?:mindestens )?ein(?:e|en|em|er|es)? (?:der folgenden|davon))\b[^:]{0,40}:\s*$/i;

function prefix(source, q) {
  const text = source[q.field];
  return text.slice(text.lastIndexOf('\n',q.start-1)+1,q.start).trim().replace(/\s+/g,' ');
}

export function protectAlternatives(v) {
  let list;
  return v.qualifications.map(q=>{
    const header = q.kind !== 'preferred' && oneOf.test(q.quote.replace(/\s+/g,' '));
    if (!list && !header) return q;
    const lead = q.quote.match(/^o\s+/)?.[0] || '';
    const marker = lead || prefix(v.source,q);
    if (list && (q.field !== list.header.field || q.context?.start !== list.header.context?.start ||
        q.kind === 'preferred' || (list.child && list.child !== marker))) list = undefined;
    if (header) {
      list = { header:q, marker, child:undefined, initial:true };
      return { ...q, manual:true, kind:'unresolved', choice:true, choiceHeader:true };
    }
    if (!list) return q;
    if (list.initial) {
      list.initial = false;
      if (lead || (marker.startsWith(list.marker) && marker.length>list.marker.length)) list.child = marker;
    }
    return { ...q, manual:true, choice:true, choiceContext:list.header,
      kind:list.child ? 'alternative' : 'unresolved' };
  });
}
