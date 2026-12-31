// Read explicit English and German CEFR references. These observations
// describe the posting. No answer, proficiency or pass is inferred.
const language=/\b(?:german|english|(?:deutsch|englisch)(?:kenntnisse|kenntisse)?)\b/gi;
const level=/\b[ABC][12]\b/g;
// CEFR codes also occur in licences and building names. Accept a closed
// language-only phrase rather than trying to enumerate unrelated uses.
const vocabulary=new Set((
  'proficient proficiency fluent fluently communication both written verbal speak write read spoken conversational '+
  'minimum level skills command highly at least knowledge of very strong in and a the required are good '+
  'fließend fließende fortgeschrittene niveau mindestens jeweils auf und sowie wort schrift in grundkenntnisse '+
  'kenntnisse erforderlich zwingend cefr'
).split(' '));
function standalone(text) {
  const rest=text.replace(language,' ').replace(level,' ')
    .replace(/\bor (?:above|higher)\b/gi,' ')
    .replace(/common european framework of reference|gemeinsamer europäischer referenzrahmen(?: für sprachen)?/gi,' ')
    .replace(/[\s(),.\p{Pd}/]/gu,' ').trim().toLowerCase();
  return !rest || rest.split(/\s+/).every(token=>vocabulary.has(token));
}

function spans(q,re) {
  return [...q.quote.matchAll(re)].map(m=>({
    field:q.field,start:q.start+m.index,end:q.start+m.index+m[0].length,quote:m[0],
  }));
}

function linked(names,grades,q) {
  if (names.length===1 && grades.length===1) return grades;
  if (names.length!==2) return;
  const [a,b]=names;
  const middle=q.quote.slice(a.end-q.start,b.start-q.start).trim();
  if (grades.length===2 && a.end<=grades[0].start && grades[0].end<=b.start && b.end<=grades[1].start &&
      /\b(?:and|und|sowie)\b/i.test(middle)) return grades;
  if (grades.length===1 && grades[0].start>=b.end && /^(?:and|und|- und)$/i.test(middle) &&
      /^(?:at |jeweils |in wort und schrift|\(cefr|, common european)/i.test(q.quote.slice(b.end-q.start).trim())) {
    return [grades[0],grades[0]];
  }
}

export function languageEvidence(q) {
  const names=spans(q,language);
  const levels=spans(q,level);
  if (!names.length || !levels.length) return;
  const codes=names.map(n=>/^(?:deutsch|german)/i.test(n.quote)?'de':'en');
  const unknown={requirement:q,bindings:[],status:'unresolved'};
  if (q.kind==='unresolved' || q.kind==='alternative' || q.choiceContext ||
      q.quote.length>230 || !standalone(q.quote) || /\.\s+\p{Lu}/u.test(q.quote)) return unknown;
  const paired=linked(names,levels,q);
  if (!paired || new Set(codes).size!==codes.length) return unknown;
  const bindings=names.map((name,i)=>({language:codes[i],name,level:paired[i]}));
  return {requirement:q,bindings,status:'review'};
}
