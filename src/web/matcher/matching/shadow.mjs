import { occupationFit, supportingRole, titleText } from './occupations.mjs';

// Vocabulary is shared across candidates. Count distinct concepts per passage.
const vocabulary = [
  'sales verkauf verkäufer verkäuferin', 'store filiale filial', 'manager leiter', 'customer customers kunden',
  'finance financial finanzwesen finanz', 'accounting buchhaltung', 'accountant buchhalter', 'payroll lohnabrechnung',
  'logistics logistik', 'development entwicklung', 'engineer engineering ingenieur',
  'developer entwickler', 'project projekt', 'product produkt', 'data daten',
  'electrical elektro elektrotechnik', 'mechanical maschinenbau', 'chemical chemie', 'process prozess',
  'quality qualität qualitäts', 'service kundendienst', 'production produktions fertigung fertigungs',
  'research forschung forschungs', 'purchasing einkauf einkaufs', 'warehouse lager', 'tax steuer',
  'assistant assistent', 'advisor adviser berater', 'worker mitarbeiter', 'specialist spezialist',
  'cashier kassierer', 'recruiter personalvermittler',
  'analysis analyse analytics', 'forecast forecasts prognosen', 'reports reporting berichte',
  'retail einzelhandel', 'test testing testen', 'junior einsteiger', 'lead leitung',
];
const lexicon = new Map();
for (const row of vocabulary) for (const word of row.split(' ')) lexicon.set(word, row.split(' ')[0]);
const stop = new Set([
  'the for and or with to from through at by on in into as of an is are be have has you we your our this that',
  'und oder mit von im aus durch bei als das der die den dem ein eine einen zur zum für auf am an zu du wir',
  'after years year jahre jahren seven five ten working student internship senior junior',
].join(' ').split(' '));
// German occupational compounds split only at known heads, and only when
// the domain is recognized. Keep ambiguous and unknown words intact.
const head = /^(.*?)(ingenieur|entwickler|manager|leiter|analyst|berater|mitarbeiter|assistent|spezialist|buchhalter|kassierer|personalvermittler)(?:in)?$/u;
function concepts(word) {
  const match = head.exec(word);
  if (!match) return [word];
  const [, domain, occupation] = match;
  if (!domain) return [occupation];
  if (lexicon.has(domain) || /^(?:software|firmware|hardware|backend|frontend|web)$/.test(domain)) return [domain, occupation];
  return [word];
}

function tokens(text) {
  const words = (text || '').toLowerCase().normalize('NFC').match(/[\p{L}\d+#]+/gu) || [];
  return words.flatMap(concepts).filter(w => w.length > 1 && !stop.has(w)).map(w => lexicon.get(w) || w);
}
const terms = text => new Set(tokens(text));

// A department and an unrelated profession can occur in the same title.
// Compare a complete phrase before counting custom occupations as direct.
function namedOccupation(intent, title) {
  const phrase = [...intent];
  if (phrase.length < 2) return true;
  return title.split(/[,;|/]/).some(part => {
    const words = tokens(part);
    if (/^\s*(manager of|leiter(?:in)? (?:der|für))\b/.test(part) && phrase.at(-1) === words[0]) {
      return phrase.slice(0,-1).every((word, i) => words[i+1] === word);
    }
    return words.some((_, i) => phrase.every((word, j) => words[i+j] === word));
  });
}
// Cache only source vocabulary for the lifetime of a vacancy. Candidate
// terms are local to each ranking request and never added to this map.
const sourceTerms = new WeakMap();
function wordsFor(span) {
  const cached = sourceTerms.get(span);
  if (cached?.quote === span.quote) return cached.words;
  const words = [...terms(span.field === 'role' ? titleText(span.quote) : span.quote)];
  sourceTerms.set(span, { quote: span.quote, words });
  return words;
}
const overlap = (query, span) => wordsFor(span).filter(term => query.has(term));

// Compare stated level preferences, never infer candidate ability from tenure.
function levels(title) {
  const entry = /\b(?:junior|jr|entry[- ]level|graduate|trainee|berufseinsteiger\w*|berufseinstieg)\b/i.test(title);
  const advanced = /\b(?:senior|sr|principal|staff engineer|staff developer|lead engineer|team ?lead|teamleiter\w*|head of|director)\b/i.test(title);
  const flexible = /\(\s*(?:senior|sr\.?)\s*\)|\ball levels\b/i.test(title);
  if (flexible || (entry && advanced)) return 'mixed';
  return entry ? 'entry' : advanced ? 'advanced' : 'unspecified';
}

// An explicit minimum of five years is weak evidence against entry-level
// intent. Never turn it into a hard candidate constraint or infer years from a CV.
function experiencedMinimum(q) {
  if (q.kind !== 'mandatory' || q.choice) return false;
  const text = titleText(q.quote);
  if (/\b(?:up to|last|past|within|bis zu|letzten|höchstens)\b/.test(text)) return false;
  return /(?:^|\b(?:at least|minimum(?: of)?|mindestens|min\.|mind\.)\s+)(?:[5-9]|[1-9]\d|five|fünf)\+?\s*(?:years?|jahre[n]?)\b.{0,45}\b(?:experience|erfahrung|berufserfahrung)\b/.test(text);
}

function levelFit(target, vacancy) {
  const desired = levels(target), offered = levels(titleText(vacancy.occupation.quote));
  if (desired === 'unspecified' || desired === 'mixed') return 'open';
  if (desired === 'entry' && !vacancy.mixedScope && vacancy.qualifications.some(experiencedMinimum)) {
    return offered === 'entry' ? 'mixed' : 'different';
  }
  if (offered === desired) return 'aligned';
  if (offered === 'mixed') return 'mixed';
  if (offered === 'unspecified') {
    const entry = vacancy.qualifications.some(q => ['mandatory','alternative'].includes(q.kind) &&
      /\b(?:initial experience|erste (?:praktische )?(?:berufs)?erfahrung|new graduates?|entry[- ]level)\b/i.test(titleText(q.quote)));
    if (entry && desired === 'entry') return 'aligned';
    return 'unclear';
  }
  return 'different';
}

function prepare(profile) {
  const target = titleText(profile.target);
  const role = target.replace(/\b(?:jr|sr|entry[- ]level|(?:new )?graduate|trainee|berufseinsteiger\w*|berufseinstieg|all genders)\b/gi, '');
  return { role, target, intent: terms(role), experience: terms(profile.experience) };
}

export function relevance(vacancy, profile) {
  return compare(vacancy, prepare(profile));
}

function compare(vacancy, { role, target, intent, experience }) {
  const title = overlap(intent, vacancy.occupation);
  const duties = vacancy.responsibilities.map(span => ({
    span, intent: overlap(intent, span), experience: overlap(experience, span),
  })).filter(d => d.intent.length || d.experience.length);
  // Count distinct corroborating terms, never repetitions or an echo of the query.
  // This is a relative ordering signal only. It cannot satisfy a qualification.
  const titleSignals = overlap(experience, vacancy.occupation).filter(t => !intent.has(t));
  const signals = new Set([...titleSignals, ...duties.flatMap(d => d.experience)].filter(t => !intent.has(t)));
  const supported = duties.some(d => d.intent.length && d.experience.some(t => signals.has(t)));
  const direct = intent.size > 0 && title.length === intent.size;
  const level = levelFit(target, vacancy);
  const occupation = occupationFit(role, vacancy);
  const missing = [...terms(occupation?.modifiers)].filter(t => !title.includes(t) &&
    !duties.some(d => d.intent.includes(t)));
  const relevanceScore = title.length / Math.max(1, intent.size) + Number(supported) + Number(!!occupation?.evidence);
  const score = relevanceScore && relevanceScore + (level === 'aligned' ? 1 : 0);
  // Partial custom titles and related duties belong in Adjacent until the
  // requested occupation and its specialisation are both supported.
  const heading = titleText(vacancy.occupation.quote);
  const occupational = occupation ? !!occupation.evidence && !missing.length
    : direct && !supportingRole(role, heading) && namedOccupation(intent, heading);
  // A partial title and shared duty cannot by themselves establish the requested level.
  const strong = occupational && (level === 'aligned' || level === 'open' || (level === 'unclear' && direct));
  return { title, duties, level, occupation, missing, score, strong, titleSignals, sharedTerms: [...signals] };
}

const schedules = new Set(['Full-time','Part-time','Internship','Working student']);
function scheduleFit(source, wanted) {
  if (!schedules.has(wanted)) return 'unknown';
  const student = ['Internship','Working student'];
  const { contract, employment } = source;
  const title = titleText(source.role);
  // A programme coordinator administers student employment. The title alone
  // is not evidence that the coordinator must be a student.
  const offer = title.replace(/\b(?:intern(?:ship)?|working student) (?:program(?:me)? )?(?:manager|coordinator|director|recruiter)\b/g, '')
    .replace(/\b(?:nur intern|intern und extern|intern ausgeschrieben|intern zu besetzen)\b/g, '');
  const internship = /\b(?:intern|internship|praktikum|praktikant(?:in)?)\b/.test(offer);
  if (/^(?:ausbildung|azubi|apprenticeship|apprentice)\b/.test(title)) return 'conflicting';
  const working = /\b(?:working student|werkstudent(?:in)?)\b/.test(offer);
  if (internship && working) return student.includes(wanted) ? 'met' : wanted === 'Part-time' ? 'unknown' : 'conflicting';
  const named = internship ? 'Internship' : working ? 'Working student' : null;
  if (named && student.includes(contract) && named !== contract) return 'unknown';
  const type = named || (student.includes(contract) ? contract : employment);
  // Student work can satisfy a part-time preference. Enrolment still needs
  // separate confirmation, so it is neither an automatic pass nor a veto.
  if (type === 'Working student' && wanted === 'Part-time') return 'unknown';
  if (student.includes(type)) return type === wanted ? 'met' : 'conflicting';
  const either = /\b(?:(?:full(?:[ -]?time)?|voll(?:zeit)?)[ -]*(?:\/|or|and|und|oder)[ -]*(?:part[ -]?time|teilzeit)|(?:part(?:[ -]?time)?|teil(?:zeit)?)[ -]*(?:\/|or|and|und|oder)[ -]*(?:full[ -]?time|vollzeit))\b/i;
  if (/\b(?:not|no|kein\w*|nicht)\b/.test(title) && either.test(title)) return 'unknown';
  if (either.test(title)) return student.includes(wanted) ? 'conflicting' : 'met';
  if (!schedules.has(type) || either.test(source.posting)) return 'unknown';
  if ((type === 'Full-time' && /\b(?:part time|teilzeit)\b/.test(title)) ||
      (type === 'Part-time' && /\b(?:full time|vollzeit)\b/.test(title))) return 'unknown';
  return type === wanted ? 'met' : 'conflicting';
}

export function eligibility(vacancy, profile, answers = {}) {
  const schedule = vacancy.uncertainty.includes('verify-student-hours') && profile.employment === 'Working student'
    ? 'unknown' : scheduleFit(vacancy.source, profile.employment);
  const checks = vacancy.qualifications.filter(q => q.kind !== 'preferred').map(q => {
    const answer = answers[q.key];
    const manual = q.manual !== false;
    const state = manual ? 'unknown'
      : answer === 'Yes' ? 'met' : answer === 'No' ? 'conflicting' : 'unknown';
    return { requirement: q, state, manual };
  });
  const states = [schedule, ...checks.map(c => c.state)];
  const status = states.includes('conflicting') ? 'conflicting'
    : vacancy.incomplete || states.includes('unknown') ? 'unknown' : 'met';
  return { schedule, hours: vacancy.hours, checks, status, incomplete: vacancy.incomplete, uncertainty: vacancy.uncertainty };
}

export function rank(pool, profile, answers = {}) {
  const query = prepare(profile);
  return pool.flatMap(v => {
    const match = compare(v, query);
    if (!match.score) return [];
    const assessment = eligibility(v, profile, answers);
    const group = assessment.status === 'conflicting' ? 'Conflicts' : !match.strong ? 'Adjacent'
      : assessment.status === 'unknown' ? 'Review' : 'Strong';
    return [{ id: v.id, group, match, assessment }];
  }).sort((a,b) => {
    const x = a.match, y = b.match;
    return Number(y.strong) - Number(x.strong) ||
      Number(y.level === 'aligned') - Number(x.level === 'aligned') ||
      y.titleSignals.length - x.titleSignals.length ||
      y.score - x.score || y.sharedTerms.length - x.sharedTerms.length || a.id.localeCompare(b.id);
  });
}
