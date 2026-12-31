// Review-only workplace sections. A location, shift, physical task or
// permission needs context. It must not be interpreted as a candidate fact.
const section = /^(?:physical requirements|working conditions|work environment|eligibility requirements?|arbeitsbedingungen|körperliche anforderungen|voraussetzungen für die bewerbung)\s*:?$/i;
const offer = /\b(?:we (?:provide|offer)|will (?:provide|offer)|relocation (?:package|support)|wir bieten|umzugsunterstützung|benefits)\b/i;
const bullet = /^(?:[-*•·–]\s+)+/u;

export function conditions(v) {
  const hints = [];
  let context;
  const known = new Set(v.qualifications.map(q=>q.quote));
  for (const match of v.source.posting.matchAll(/[^\r\n]+/g)) {
    const raw = match[0].trim();
    if (!raw) continue;
    const quote = raw.replace(bullet,'');
    if (!quote) continue;
    const start = match.index+match[0].indexOf(quote);
    const line = { field:'posting', quote, start, end:start + quote.length };
    if (section.test(quote)) {
      context = line;
      continue;
    }
    if (!context) continue;
    if (!bullet.test(raw) || quote.endsWith(':') || quote.length > 360) {
      context = undefined;
      continue;
    }
    if (offer.test(quote) || known.has(quote) ||
        v.qualifications.some(q=>q.field==='posting' && q.start<=line.start && line.end<=q.end)) continue;
    known.add(quote);
    hints.push({ ...line, context, manual:true, kind:'unresolved' });
  }
  inlineConditions(v,hints,known);
  return hints;
}

// Work conditions often live in the introduction or a duty paragraph.
// Quote the whole sentence, including "may", "occasionally" and exceptions.
// Mentioning a rotation does not by itself establish an applicant obligation.
const standby = /\b(?:on[ -]call["”']?\s+(?:responsibilit\w+|rotation\w*|dut(?:y|ies)|shifts?)|rufbereitschaft|bereitschaftsdienst)\b/i;
const travel = /\b(?:reisebereitschaft|travel(?:ling)?(?:\s+is)?\s+required|travel(?:ling)?[^.!?\n]{0,40}\d+\s*%|travel\s*\(max\.\s*\d+\s*%)/i;
const rota = /\b(?:rotating shifts?|night shifts?|nachtschicht(?:en)?|schichtarbeit|dreischichtsystem)\b/i;
const assignment = /\b(?:you (?:work|will|may|must)|this (?:role|job|position)|roles? operate|shifts?(?=:)|may include|du arbeitest|sie arbeiten|diese (?:rolle|stelle|position)|rotierenden|flexibilität)\b/i;
// A visa policy is about the route, not evidence about the person.
const permission = /\b(?:visas?|visum|arbeitserlaubnis|arbeitsberechtigung|work permit|right to work|work authori[zs]ation)\b/i;
const restriction = /\b(?:do not apply|cannot obtain|(?:cannot|can['’]t|unable to|not able to|do not|will not) (?:offer|provide|support|sponsor)|(?:no|without) (?:visa|sponsorship)|(?:is|are) not (?:available|provided|supported|offered)|nicht (?:bewerben|möglich|angeboten|unterstützt)|kein(?:e|en)? (?:visum|visa)|vor (?:dem )?arbeitsbeginn)\b/iu;
const unrelated = /\b(?:experience (?:in|with|of)|travel (?:expenses|discounts)|discounts? on travel|travel insurance|reisekosten|zuschlag|bonus|our customers|our colleagues|our employees|unsere kunden|unsere mitarbeitenden)\b/i;
const sentences = new Intl.Segmenter('de',{granularity:'sentence'});

export function permissionLimit(s) {
  return permission.test(s) && restriction.test(s) ||
    /\b(?:work|employment|employed)\b.{0,60}\bwithout (?:employer )?sponsorship\b/i.test(s);
}

function relevant(s) {
  return permissionLimit(s) || standby.test(s) || travel.test(s) || (rota.test(s) && assignment.test(s));
}

function inlineConditions(v,hints,known) {
  for (const line of v.source.posting.matchAll(/[^\r\n•·]+/g)) {
    if (!relevant(line[0])) continue;
    // Do not split an amount from its limit at the abbreviation "max.".
    const view=line[0].replace(/\bmax\.(?=\s*\d)/gi,'max ');
    for (const {segment,index} of sentences.segment(view)) {
      const raw=line[0].slice(index,index+segment.length);
      const quote=raw.trim().replace(bullet,'');
      if (!relevant(quote) || known.has(quote)) continue;
      if ((offer.test(quote) || unrelated.test(quote)) && !permissionLimit(quote)) continue;
      const start=line.index+index+raw.indexOf(quote);
      const end=start+quote.length;
      if ([...v.qualifications,...hints].some(q=>q.field==='posting' &&
          q.start<end && start<q.end && relevant(q.quote))) continue;
      known.add(quote);
      hints.push({field:'posting',start,end,quote,manual:true,kind:'unresolved'});
    }
  }
}
