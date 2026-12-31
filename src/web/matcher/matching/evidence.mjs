// One worker per search. Evidence keys are ephemeral and never saved or reused.
let sequence = 0;

const version = 'vacancy.v1.lexical.19';
const optional = /\b(?:preferred|nice to have|optional|desirable|a (?:(?:strong|significant|considerable|clear|big) )?(?:plus|bonus|advantage)|highly valued|is ideal|preferably|would be beneficial|is welcome|idealerweise|vorzugsweise|wünschenswert|von Vorteil|ein (?:großes )?plus|ideally)\b/i;
const mandatory = /\b(?:must|required|mandatory|essential|prerequisite|voraussetzung|vorausgesetzt|we require|wir setzen voraus|unerlässlich|this (?:role|position) requires|requires you to|require flexibility|benötigen flexibilität|you need to|du musst|erfordert|erforderlich|zwingend)\b/i;
const alternative = /\b(?:or|either|one of the following|oder|alternativ)\b/i;
const negated = /\b(?:not(?! (?:only|just)\b)|no|nicht(?! nur\b)|kein\w*|unless)\b/i;
const duty = /^(?:(?:you will|you'll|you|du wirst|du)\s+)?(?:welcome|serve|perform|conduct|drive|define|write|code|architect|contribute|program|build|develop|design|create|manage|own|lead|assist|advise|implement|maintain|prepare|analyse|analyze|test|operate|support|bedien\w*|durchführung|präsentieren|analysier\w*|verantwort\w*|programmier\w*|berätst|entwickel\w*|entwicklst|betreu\w*|erstell\w*|leitest)\b/i;

// A work condition can constrain a candidate even in an unheaded ad.
// Keep questions, optional perks and references to other teams out of scope.
function workCondition(text) {
  if (negated.test(text) || optional.test(text) || text.endsWith('?') || /\b(?:offers?|enjoy|benefit|we provide|wir bieten|genieße\w*)\b/i.test(text)) return false;
  return /\b(?:fully|entirely|100 ?%) on[- ]site\b|\b(?:vollständig|ausschließlich|100 ?%) vor ort\b/i.test(text) &&
    /\b(?:this (?:role|job|position)|this internship|all (?:our )?internships?|diese (?:position|stelle)|(?:alle )?(?:unsere )?praktika|dieses praktikum)\b/i.test(text) ||
    /\b(?:flexibility to work|willingness to work|availability for|flexibilität bei|bereitschaft zu\w*)\b.{0,60}\b(?:shifts?|schedules?|schicht\w*|arbeitszeiten)\b/i.test(text);
}

function candidateDescription(text) {
  if (text.endsWith('?')) {
    return /^(?:do you have|have you|are you|hast du|verfügst du|haben sie|du hast|sie haben)\b.{0,90}\b(?:experience|degree|licen[cs]e|certifi\w+|apprenticeship|fluent|proficient|erfahrung|berufserfahrung|teams?|studium|ausbildung|abschluss|führerschein)\b/i.test(text);
  }
  return /^(?:du verfügst über|du bringst .+ mit|you have experience|du hast (?:bereits|erfahrung|eine leidenschaft|kenntnisse|ein abgeschlossenes)|du bist (?:flexibel|offen|kommunikativ|teamfähig)|you (?:are (?:proficient|fluent|experienced|skilled)|have (?:a degree|an understanding|knowledge))|sie (?:verfügen über|haben erfahrung|bringen .+ mit))\b/i.test(text) ||
    /\b(?:we are looking for|we seek|wir suchen)\b.{1,80}\b(?:with experience|mit erfahrung)\b/i.test(text);
}

// Requirements also appear outside labeled sections. Separate explicit
// applicant obligations from clues that warrant reading the original ad.
function obligation(text) {
  if (/\b(?:is essential to (?:our|the company)|(?:if|as|when) required|cover letters? (?:are|is) not required)\b/i.test(text)) return false;
  return /\b(?:(?:you|applicants?|candidates?) (?:must|need to|need a|are required to)|this (?:role|position) requires|requires you to|must have|we require)\b/i.test(text) ||
    /\b(?:(?:is|are) (?:required|essential|necessary|a prerequisite)|(?:mandatory|required)(?=[.!]?$))\b/i.test(text) ||
    /\b(?:du musst|sie müssen|(?:studium|abschluss|ausbildung|arbeitserlaubnis) muss|diese stelle erfordert|wir setzen voraus|voraussetzung (?:ist|sind)|wird vorausgesetzt|zwingend notwendig)\b/i.test(text) ||
    /\b(?:(?:sind|ist) (?:für .{1,40} )?(?:erforderlich|unerlässlich|zwingend)|erforderlich(?=[.!]?$))\b/i.test(text);
}

function possibleConstraint(text) {
  if (/\b(?:visa|visum|visa sponsorship|sponsorship|arbeitserlaubnis)\b/i.test(text) &&
      /\b(?:no|cannot|unable|nicht|kein\w*|without|required)\b/i.test(text)) return true;
  if (/\b(?:apply only if|only (?:currently |applicants?|candidates?|students?)|limited to applicants|nur bewerber\w*)\b/i.test(text)) return true;
  if (/^(?:you hold|du besitzt|sie haben)\b.{0,60}\b(?:degree|diploma|abschluss|studium|ausbildung)\b/i.test(text)) return true;
  if (/\b(?:graduat(?:e|ing|ion)|abschluss|studium)\b.{0,45}\b(?:20\d\d|(?:by|between|before|after|bis|zwischen|vor|nach) (?:dem |the )?(?:start|beginn|ende|end|abschluss|praktikum|internship))\b/i.test(text)) return true;
  if (/^(?:at least|minimum|mindestens|\d+\+?)\b.{0,28}\b(?:years?|jahre[n]?)\b.{0,48}\b(?:experience|berufserfahrung|erfahrung)\b/i.test(text)) return true;
  return /^(?:(?:excellent|good|strong|fluent|professional) (?:command|proficiency|fluency)|(?:du sprichst|sie sprechen) fließend|(?:sehr gute|verhandlungssichere) \w+kenntnisse)\b/i.test(text) ||
    /^[\p{L} -]{2,36}(?:at |level |niveau )?[ABC][12]\b/u.test(text);
}

function describesDuty(text) {
  const action = text.replace(/^[^:]{2,45}:\s+/, '');
  return duty.test(action) && !negated.test(action);
}

// Keep qualifications intact, including alternatives and examples. Split prose
// for duties only, or at explicit section changes inside a flattened posting.
const sentences = new Intl.Segmenter('de', { granularity: 'sentence' });

// Intl.Segmenter can merge sentences when an export lowercases the ad.
// Only restore breaks before a new grammatical subject, avoiding abbreviations.
function* prose(text) {
  for (const {segment,index} of sentences.segment(text)) {
    const boundary = /(?<=\p{Ll}{3}[.!?]\s)(?=(?:you|they|we|it|to be|this (?:role|position)|applicants|du|wir|sie|diese stelle|es)\s)/gu;
    let pos = 0;
    for (const match of segment.matchAll(boundary)) {
      yield { segment: segment.slice(pos,match.index), index: index + pos };
      pos = match.index;
    }
    yield { segment: segment.slice(pos), index: index + pos };
  }
}

function trimmed(field, text, base) {
  const quote = text.replace(/^[\s•*-]+/, '').trim();
  const start = base + text.indexOf(quote);
  return { field, start, end: start + quote.length, quote };
}

// An unpunctuated run of imperatives can survive a stripped list. Only
// partition a passage already identified as work, never a qualification.
function* dutySpans(span) {
  const starts = [...span.quote.matchAll(/(?:^|(?<=\s))(?:Architect|Build|Implement|Design|Own|Develop|Maintain|Manage|Write|Support|Lead|Redesign|Mentor|Drive|Analyze|Partner|Collaborate|Monitor|Define|Contribute|Provide|Research|Work)\s+(?=[a-z&])/g)];
  if (starts.length < 3 || starts[0].index || starts.some((m,i) => i && m.index - starts[i-1].index < 30)) {
    yield span;
    return;
  }
  for (const [i, start] of starts.entries()) {
    yield trimmed(span.field,span.quote.slice(start.index,starts[i+1]?.index),span.start+start.index);
  }
}

function headingPrefix(text) {
  const end = text.indexOf(':');
  if (end < 0 || end > 75 || !heading(text.slice(0,end))) return '';
  return text.slice(0,end+1);
}

// Some exports flatten a whole ad into a single line. Recover explicit
// headings and list separators without treating the rest as a new assertion.
function* blocks(source, field) {
  for (const match of source[field].matchAll(/[^\r\n•]+/g)) {
    const line = trimmed(field,match[0],match.index);
    if (!line.quote) continue;
    if (field !== 'posting') {
      yield line;
      continue;
    }
    const breaks = /(?:^|(?<=[.!?]\s))(?:Key job responsibilities|Your responsibilities|What you will do|Deine Rolle|Deine Aufgaben|Was wir dir bieten|Benefits|Our offer|Your profile|Dein Profil|Basic qualifications|Preferred qualifications):?(?= (?:[-–] |[A-ZÄÖÜ]))|\bKey responsibilities include but are not limited to:|(?<=[.!?] )[-–] (?=[A-ZÄÖÜ])/g;
    let start = 0;
    for (const boundary of line.quote.matchAll(breaks)) {
      if (boundary.index > start) yield trimmed(field,line.quote.slice(start,boundary.index),line.start+start);
      if (boundary[0].length > 2) yield trimmed(field,boundary[0],line.start+boundary.index);
      start = boundary.index + boundary[0].length;
    }
    if (start < line.quote.length) yield trimmed(field,line.quote.slice(start),line.start+start);
  }
}

function* passages(source, field) {
  for (const line of blocks(source, field)) {
    if (!line.quote) continue;
    if (!line.quote.includes(':') || (field === 'mustHaves' && /^nice[- ]to[- ]have:\s+\S/i.test(line.quote))) {
      yield line;
      continue;
    }
    let from = 0;
    for (const {segment,index} of sentences.segment(line.quote)) {
      const prefix = headingPrefix(segment);
      if (!prefix) continue;
      if (index > from) yield trimmed(field,line.quote.slice(from,index),line.start + from);
      yield trimmed(field,prefix,line.start + index);
      from = index + prefix.length;
    }
    if (line.quote.slice(from).trim()) yield trimmed(field,line.quote.slice(from),line.start+from);
  }
}

// A section ends at the next heading. Never carry context across source fields.
function heading(text) {
  const title = text.replace(/:$/, '').trim();
  if (/^(?:bist du interessiert\?|we value diverse perspectives)/i.test(title)) return 'other';
  if (/^\(?(?:bevorzugte qualifikationen sind nicht erforderlich|preferred qualifications are not required)/i.test(title)) return 'preferred';
  if (/^(?:(?:at least |any )?one of the following|(?:mindestens )?eine[rs]? der folgenden)(?: [\p{L} -]{1,45})?$/iu.test(title)) return 'alternative';
  if (/^(?:you (?:check|meet) (?:some|many|most) of|some of the following|du erfüllst (?:einige|viele))\b/i.test(title)) return 'unresolved';
  if (/^(?:you have|the successful candidate will have|what we expect|was wir erwarten)$/i.test(title)) return 'mandatory';
  if (/^(?:(?:basic|minimum|required) qualifications|requirements|qualifications|must[- ]haves?|(?:what )?you bring|your profile|knowledge and skills|dein profil|deine qualifikationen|anforderungen|was du mitbringen solltest|das bringst du mit(?: für .*)?)$/i.test(title)) return 'mandatory';
  if (/^(?:preferred qualifications|bevorzugte qualifikationen|nice[- ]to[- ]haves?|bonus points(?: for)?|what makes you stand out|wünschenswert|von vorteil)$/i.test(title)) return 'preferred';
  if (/^(?:(?:key job |your )?responsibilities|key responsibilities include but are not limited to|what you will do|in this role,? you will|impact you[’']ll own|deine aufgaben(?: als .*)?|deine rolle|was deine nächste stelle beinhaltet)$/i.test(title)) return 'duties';
  if (/\bis an equal opportunit(?:y|ies) employer\b/i.test(title)) return 'footer';
  if (/^(?:hiring process|recruitment process|bewerbungsprozess|.{0,60}hiring .{0,30}what to expect)\b/i.test(title)) return 'other';
  if (/^(?:joining (?:our|the) company|bereit für den nächsten|(?:.+ )?ist ein arbeitgeber der chancengleichheit)/i.test(title)) return 'other';
  if (/^(?:benefits|benefits and perks|your perks|our offer|das bieten wir|was wir dir bieten|unsere benefits)$/i.test(title)) return 'benefits';
  if (/^(?:benefits\b|application deadline|export control requirements|about (?:us|the team|the role)\b|how to apply|our offer|das bieten wir|was wir dir bieten|über uns|bewirb dich|ist das deine|equal opportunity|your perks\b)/i.test(title)) return 'other';
}

// An enrolment window or a list of example fields describes one requirement.
// Keep its entire wording. Do not turn each acceptable option into a prerequisite.
function substituteRoutes(text) {
  if (/\((?:or|oder)\b/i.test(text)) return true;
  const core = text.replace(/\([^()]*\)/g, ' ')
    .replace(/\b(?:or (?:above|higher|more)|oder höher|and\/or|und\/oder)\b/gi, '')
    .replace(/\b(?:final or penultimate|penultimate or final|vorletzten oder letzten|letzten oder vorletzten)\b/gi, '');
  if (!alternative.test(core)) return false;
  if (/\bor (?:recently )?graduated|\bor (?:a )?(?:professional |industry )?(?:qualification|certification|training|experience)|oder (?:eine? )?(?:ausbildung|abschluss|berufserfahrung)\b/i.test(core)) return true;
  if (/\b(?:either|one of the following|entweder|alternativ|or (?:an? )?(?:equivalent|comparable|work experience)|oder (?:gleichwertig\w*|vergleichbar\w*))\b/i.test(core)) return true;
  if (/\b(?:currently enrolled|are enrolled|enrollment|enrolled in|working towards|derzeit im|in (?:your )?(?:final|penultimate) year)\b/i.test(core)) return false;
  if (/\bor (?:an? )?(?:related|similar) (?:fields?|languages?|disciplines?)\b/i.test(core)) return false;
  if (/\b(?:or similar (?:programming |scripting )?languages?|in addition to .+ or .+ projects)\b/i.test(core)) return false;
  const before = core.split(/\b(?:or|oder)\b/i)[0];
  if (/\b(?:such as|e\.g\.|for example|z\. B\.)/i.test(before)) return false;
  if (/\b(?:experience|knowledge|familiarity|background|studies|erfahrung) (?:in|of|using|with|im)\b/i.test(core) &&
      before.includes(',') && !/\bor (?:experience|knowledge|familiarity|background)\b/i.test(core)) return false;
  return true;
}

// A slash between credentials can mean either, both or a combined field.
// Keep it for review unless it is a unit or an unambiguous fixed term.
function choiceIn(text) {
  if (alternative.test(text) || /\bbzw\./i.test(text)) return true;
  const rest = text.replace(/\b(?:CI\/CD|TCP\/IP|A\/B|(?:\d+\s*)?(?:h|hours?|stunden)\s*\/\s*(?:week|day|woche|tag))\b/gi, '');
  return /[\p{L}\d+#.]\s*\/\s*[\p{L}\d]/u.test(rest);
}

function label(text, section) {
  // A conditional minimum is unsafe to put to every applicant as a veto.
  const condition = text.replace(/[.!]\s+(?:when (?:you )?applying|if you apply|wenn du dich .{1,40}bewirbst)\b[^.!]*[.!]?$/i, '');
  if (/\b(?:if|wenn|falls|sofern|unless)\b/i.test(condition) ||
      /\b(?:only for|for .{1,50} only|nur für|ausschließlich für)\b/i.test(text)) return 'unresolved';
  if (/^the ideal .{1,40} should have/i.test(text)) {
    return mandatory.test(text) || negated.test(text) ? 'unresolved' : 'preferred';
  }
  // A waiver plus a bonus is optional only if no other obligation remains.
  const waiver = /\b(?:not (?:required|a (?:must|requirement))|nicht erforderlich|kein muss)\b/i;
  if (waiver.test(text)) {
    const rest = text.replace(waiver, '');
    const clauses = rest.replace(/\b(ideally|idealerweise|preferably), /gi,'$1 ').split(/[.;]\s+|,\s+(?!but |aber )/i);
    if (!mandatory.test(rest) && !negated.test(rest) && clauses.every(c => optional.test(c) || /\ban asset\b/i.test(c))) {
      return 'preferred';
    }
    return 'unresolved';
  }
  if (/\b(?:(?:isn|aren|won)['’]t (?:be )?(?:needed|required|necessary|mandatory|essential|expected|a prerequisite)|(?:don|doesn)['’]t (?:have|need|require|know)|needn['’]t|depending on|where applicable|if applicable|gegebenenfalls|ggf|abhängig von)\b/i.test(text) ||
      /^(?:(?:with or )?without |auch ohne |ohne )/i.test(text)) return 'unresolved';
  if (negated.test(text) || /^for (?:junior|staff|senior|lead)\b/i.test(text)) return 'unresolved';
  if (mandatory.test(text) && (optional.test(text) || section === 'preferred')) return 'unresolved';
  if (section !== 'preferred' && optional.test(text)) {
    if (/(?:;| [–—-]|, with|, (?:experience|knowledge|expertise) (?:with|of|in)| und .{0,30}vorzugsweise)\s+/i.test(text)) return 'unresolved';
    if (text.replace(/\bz\.\s?B\.|\be\.g\./gi, 'example').split(/[.;]\s+(?=\p{L})/u).some(clause => clause.length > 10 && !optional.test(clause))) return 'unresolved';
    const aside = text.match(/\([^()]+\)|(?:[,;.] | with )(?:ideally|idealerweise|preferably|vorzugsweise|with |\p{L}+ (?:is|preferred|optional|desirable))/iu);
    if (aside?.index && optional.test(text.slice(aside.index))) return 'unresolved';
    if (/[,;]\s*(?:preferably|ideally|vorzugsweise|idealerweise)\b/i.test(text)) return 'unresolved';
  }
  if (optional.test(text) || section === 'preferred') return 'preferred';
  if (section === 'unresolved' || section === 'alternative') return section;
  if (substituteRoutes(text)) return 'alternative';
  return mandatory.test(text) || section === 'mandatory' ? 'mandatory' : 'unresolved';
}

// The server serializes description, basic and preferred fields in this order
// for Amazon Jobs. Only recover that boundary for a unique complete block.
function repeatedBlock(source) {
  const { posting, mustHaves } = source;
  if (!mustHaves || mustHaves.length >= 3000) return;
  const start = posting.indexOf(mustHaves);
  const end = start + mustHaves.length;
  if (start < 0 || start !== posting.lastIndexOf(mustHaves)) return;
  if (start && !/\r?\n[ \t]*\r?\n$/.test(posting.slice(0,start))) return;
  if (end < posting.length && !/^\r?\n[ \t]*\r?\n/.test(posting.slice(end))) return;
  return { start, end };
}

function* sections(source, field) {
  const block = field === 'posting' && repeatedBlock(source);
  let section = field === 'mustHaves' ? 'mandatory' : 'other';
  let context;
  const group = [];
  for (const span of passages(source, field)) {
    if (block && span.start >= block.start && span.start < block.end) {
      yield* group;
      group.length = 0;
      section = source.ats === 'Amazon Jobs' ? 'preferred' : 'other';
      context = undefined;
      continue;
    }
    const next = heading(span.quote);
    if (next === 'footer') break;
    if (next) {
      yield* group;
      group.length = 0;
      section = next === 'alternative' && section === 'preferred' ? 'preferred' : next;
      context = span;
    } else if (section === 'mandatory' && /(?:won't|don['’]t need to|do not need to) (?:tick|check|meet) (?:every|all)|nicht alle (?:anforderungen|kriterien) erfüllen/i.test(span.quote)) {
      for (const item of group) {
        if (mandatory.test(item.span.quote)) continue;
        item.section = 'unresolved';
        item.context = span;
      }
    } else {
      const previous = group.at(-1);
      const continues = /^(?:or|oder|alternativ)\b/i.test(span.quote) ||
        (previous && /\b(?:or|oder)\s*$/i.test(previous.span.quote));
      if (previous && continues && (['mandatory','alternative'].includes(section) ||
          (section === 'other' && obligation(previous.span.quote)))) {
        previous.section = 'alternative';
        group.push({ span, section: 'alternative', context: previous.span });
      } else group.push({ span, section, context });
    }
  }
  yield* group;
}

// Compare with ordinary spaces while keeping the original UTF-16 boundaries.
// Newlines carry structure and must never be collapsed into spaces.
function normalizeFields(source) {
  const view = { ...source };
  const maps = new Map();
  for (const field of ['posting','mustHaves']) {
    const raw = source[field];
    const compact = raw.replace(/[^\S\r\n]+/g, ' ');
    if (compact === raw) continue;
    view[field] = compact;
    if (compact.length === raw.length) continue;
    const offsets = new Uint32Array(compact.length + 1);
    let pos = 0;
    for (let i = 0; i < compact.length; i++) {
      offsets[i] = pos++;
      if (compact[i] === ' ') while (pos < raw.length && /[^\S\r\n]/.test(raw[pos])) pos++;
    }
    offsets[compact.length] = raw.length;
    maps.set(field, offsets);
  }
  function restore(span) {
    const { field } = span;
    const offsets = maps.get(field);
    const start = offsets?.[span.start] ?? span.start;
    const end = offsets?.[span.end] ?? span.end;
    return { ...span, start, end, quote: source[field].slice(start,end),
      ...(span.context && { context: restore(span.context) }) };
  }
  return { view, restore };
}

// Preserve the employer's actual phrase. A number of hours alone cannot
// establish the contract type or the candidate's availability.
function weeklyHours(source) {
  const pattern = /(?<![\d.,])\b(?:(?:(?:\d{1,2}(?:[.,]\d)?\s*)?(?:up to|bis zu|at least|mindestens)|\d{1,2}(?:[.,]\d)?\s*(?:to|bis|[-–]))\s*)?\d{1,2}(?:[.,]\d)?\s*(?:h|hours?|stunden)\s*(?:a|per|pro|\/)\s*(?:week|woche)\b/gi;
  const evidence = [];
  for (const field of ['role','mustHaves','posting']) {
    for (const match of source[field].matchAll(pattern)) {
      if (evidence.some(span => span.quote === match[0])) continue;
      evidence.push({ field, start: match.index, end: match.index + match[0].length, quote: match[0] });
    }
  }
  return evidence;
}

export function extract(job) {
  const source = { role: job.role, ats: job.ats || '', posting: job.posting || '', mustHaves: job.mustHaves || '',
    employment: job.employment || '', contract: job.contract || '', location: job.location || '' };
  const hash = String(++sequence);
  const key = [version, job.canonicalId, hash].join(':');
  const { view, restore } = normalizeFields(source);
  const responsibilities = [];
  const qualifications = [];
  const seen = new Map();
  function add(span, context, kind) {
    const old = seen.get(span.quote);
    if (old) {
      if (old.kind !== kind) old.kind = 'unresolved';
      return;
    }
    // A long unsegmented paragraph is unsuitable for a binary answer.
    if (span.quote.length > 500) kind = 'unresolved';
    const choice = kind === 'alternative' || choiceIn(span.quote);
    const record = { ...span, context, kind, choice };
    seen.set(span.quote, record);
    qualifications.push(record);
  }
  for (const { span, section, context } of [...sections(view, 'mustHaves'), ...sections(view, 'posting')]) {
    const text = span.quote;
    if (['mandatory','preferred','alternative','unresolved'].includes(section)) {
      add(span, context, label(text, section));
      continue;
    }
    if (section === 'benefits' || seen.has(text)) continue;
    if (/\b(?:require flexibility|benötigen flexibilität)\b/i.test(text)) {
      add(span, context, label(text,section));
      continue;
    }
    for (const {segment,index} of prose(text)) {
      const part = trimmed(span.field, segment, span.start + index);
      const quote = part.quote;
      if (!quote || seen.has(quote)) continue;
      if (quote.endsWith('?') && candidateDescription(quote)) {
        add(part, context, 'unresolved');
        continue;
      }
      if (workCondition(quote) || obligation(quote)) {
        add(part, context, label(quote, 'mandatory'));
        continue;
      }
      if (/^the ideal .{1,40} should have/i.test(quote) || candidateDescription(quote) || possibleConstraint(quote)) {
        add(part, context, label(quote, section));
        continue;
      }
      if (negated.test(quote) || /^(?:our |we |the team |your colleagues |unsere? |wir |deine kollegen )/i.test(quote)) continue;
      if (section === 'duties' || describesDuty(quote)) {
        for (const item of dutySpans(part)) responsibilities.push({ ...item, context });
      }
    }
  }
  // A second duty block followed by another candidate profile can describe
  // a different position. Retain both passages, but do not assume both apply.
  const scopes = qualifications.filter(q => q.field === 'posting' && q.context && heading(q.context.quote) === 'mandatory');
  const mixedScope = scopes.length > 1 && responsibilities.some(d => d.context &&
    d.start > scopes[0].end && d.start < scopes.at(-1).start && heading(d.context.quote) === 'duties');
  // A single paragraph may combine prerequisites, alternatives and benefits.
  // Never gate a candidate on a reconstructed list with no surviving separators.
  const unstructured = [view.posting,view.mustHaves].some(text => text.length > 500 && !/[\r\n•]/.test(text.trim()));
  const hours = weeklyHours(source);
  const uncertainty = [];
  if (source.employment === 'Full-time' && source.contract === 'Working student' && hours.length) {
    uncertainty.push('verify-student-hours');
  }
  if (mixedScope) uncertainty.push('multiple-profiles');
  if (unstructured) uncertainty.push('missing-separators');
  if (!qualifications.some(q => q.kind === 'mandatory')) uncertainty.push('no-explicit-minimum');
  if (source.posting.length >= 10000 || source.mustHaves.length >= 3000) uncertainty.push('possible-truncation');
  return { version, key, hash, source, hours, mixedScope, unstructured, uncertainty, id: job.canonicalId, url: job.url,
    occupation: { field: 'role', start: 0, end: source.role.length, quote: source.role },
    responsibilities: responsibilities.map(restore),
    qualifications: qualifications.map(restore).map(q => ({
      ...q, manual: mixedScope || unstructured || q.choice || q.kind !== 'mandatory',
      key: key + ':' + q.field + ':' + q.start,
    })),
    incomplete: uncertainty.length > 0 };
}
