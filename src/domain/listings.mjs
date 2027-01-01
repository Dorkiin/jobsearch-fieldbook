const partTimeTitle = /\b(?:working students?|werkstudent\w*|werkstudierende|werkstudi|intern(?:ship)?s?|praktik\w*|student assistant|part[ -]time|teilzeit|minijob|ausbildung|duales studium)\b/i;
const englishSignal = /\b(?:work(?:ing)? (?:language |primarily |entirely )?(?:is |in )english|english[- ]speaking (?:team|environment)|(?:fluen\w+|proficien\w+|strong|excellent|good|business[- ]level|professional)\s+(?:written and spoken )?english|english\s+(?:language )?(?:skills|proficiency|fluency|is required|is a must|at (?:least )?[bc][12])|(?:written|spoken) english)\b/i;
const germanSignal = /\b(?:(?:fluen\w+|proficien\w+|strong|excellent|good|business[- ]level|professional|native)\s+(?:written and spoken )?german|german\s+(?:language )?(?:skills|proficiency|fluency|is required|is mandatory|is a must|at (?:least )?[abc][12])|(?:written|spoken) german|deutschkenntnisse|(?:fließend\w*|sehr gut\w*|verhandlungssicher\w*)\s+deutsch)\b/i;
const bilingual = /\b(?:german and english|english and german|german (?:as well as|&|\/) english|english (?:as well as|&|\/) german|deutsch und englisch|englisch und deutsch)\b/i;
const germanLevel = /\b(?:german|deutsch)\s*(?:language\s*)?\(?\s*[abc][12]\s*\)?\s*(?:(?:level|niveau)\s+)?(?:(?:is\s+)?(?:required|mandatory|essential|erforderlich|zwingend)|(?:[,;.!?]|$))/i;
const germanOptional = /\b(?:german|deutsch)(?:\s+language)?(?:\s+(?:skills|proficiency|fluency)|kenntnisse)?\s*(?:\(?[abc][12]\)?)?\s*(?:\(|:|,|[-–])?\s*(?:(?:is|are)\s+)?(?:a (?:strong )?(?:plus|bonus|nice.to.have|advantage)|helpful|preferred|desirable|optional|not (?:required|necessary)|von vorteil|wünschenswert|erwünscht|kein muss)\b|\bno german (?:is )?(?:required|needed)\b/gi;

export function isBerlin(location, country = '') {
  if (country && !/^(?:de|deu|germany|deutschland)$/i.test(country.trim())) return false;
  return /(?:^|[^\p{L}])Berlin(?:$|[^\p{L}])/iu.test(location)
    && !/\bBerlin[, ]+\s*(?:CT|NJ|NY|NH|WI|PA|MA|MD|OH|USA|United States)(?:\b|$)/i.test(location);
}

export function missingSchedule({title,schedule,text}) {
  return !schedule?.trim() && !partTimeTitle.test(title)
    && !/\b(?:part[ -]time|teilzeit|internship|working student)\b/i.test(text);
}

export function isFullTime({ title = '', schedule = '', text = '' }) {
  if (partTimeTitle.test(title)) return false;
  if (/\b(?:part[ -]time|teilzeit|internship|student)\b/i.test(schedule)) return false;
  if (/^(?:full[ -]time|vollzeit)$/i.test(schedule.trim())) return true;
  return /\b(?:this (?:is|will be) (?:a )?(?:permanent,? )?full[ -]time|full[ -]time (?:permanent )?(?:position|role|job|employment)|(?:employment type|work schedule|job type|schedule|anstellungsart)\s*[:\-]\s*(?:full[ -]time|vollzeit)|(?:stelle|position) (?:ist |in )?vollzeit)\b/i.test(text.replace(/\s+/g, ' '));
}

export function workingLanguage(adLanguage, text = '') {
  const ad = String(adLanguage ?? '').toLowerCase().split(/[-_]/)[0];
  const lines = text.split(/\n+|(?<=[.!?])\s+/);
  let english = false;
  let optionalGerman = false;
  for (const line of lines) {
    if (/\b(?:language (?:courses|classes|lessons)|sprachkurse|for learning german)\b/i.test(line)) continue;
    const remaining = line.replace(germanOptional, '');
    optionalGerman ||= remaining !== line;
    if (germanLevel.test(remaining) || germanSignal.test(remaining) || bilingual.test(remaining)) return 'german-required';
    english ||= englishSignal.test(line);
  }
  if (english || (ad === 'en' && optionalGerman)) return 'confirmed';
  if (ad === 'en') return 'english-ad';
  return 'unknown';
}

export function descriptionLanguage(text) {
  const words = text.toLowerCase().match(/\b[a-zäöüß]+\b/g) ?? [];
  const score = (markers) => words.filter(word => markers.has(word)).length;
  const english = score(new Set(['and', 'the', 'with', 'you', 'your', 'for', 'our', 'from', 'have']));
  const german = score(new Set(['und', 'der', 'die', 'das', 'mit', 'wir', 'du', 'deine', 'unser', 'für']));
  return english >= 6 && english > german * 2 ? 'en' : '';
}

export function plainText(value = '') {
  const entities = { auml:'ä', ouml:'ö', uuml:'ü', szlig:'ß', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”' };
  const decode = input => input.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (whole, entity) => {
    if (!entity.startsWith('#')) return entities[entity.toLowerCase()] ?? whole;
    const hex = entity[1].toLowerCase() === 'x';
    const code = Number.parseInt(entity.slice(hex ? 2 : 1), hex ? 16 : 10);
    return code >= 32 && code <= 0x10ffff ? String.fromCodePoint(code) : ' ';
  });
  return decode(decode(String(value ?? ''))
    .replace(/<\/(?:p|li|div|h[1-6]|ul|section|tr)>|<br\s*\/?>/gi, '\n')
    .replace(/<[^>]*>/g, ''))
    .replace(/[\t\u00a0 ]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

export const languageLabels = {
  'german-required': 'German indicated in posting',
  confirmed: 'English indicated in posting',
  'english-ad': 'English posting · working language unclear',
};

export const engineeringQuery = /\b(?:electrical engineering|elektrotechnik)\b/i;
const electrical = /\b(?:electrical engineer(?:ing|s)?|electronics engineer(?:ing|s)?|elektrotechnik\w*|embedded (?:systems?|software|development)|firmware|semiconductors?|halbleiter\w*|microcontrollers?|mikrocontroller|system.on.chip|(?:degree|[bm]s|[bm]sc) in ee)\b/i;

export function liveCandidates(rows, includeUnconfirmed = false, query = '') {
  const engineering = engineeringQuery.test(query);
  const terms = query.replace(engineeringQuery, '').toLowerCase().trim().split(/\s+/).filter(Boolean);
  return rows.filter(job => {
    if (!job.segment && !job.nationwide && job.languageEvidence !== 'confirmed'
      && !(includeUnconfirmed && job.languageEvidence === 'english-ad')) return false;
    if (engineering && !electrical.test([job.role,job.mustHaves,job.posting].join(' '))) return false;
    if (!terms.length) return true;
    const text = [job.role,job.company,job.parent,job.location,job.contract,job.mustHaves,job.posting].join(' ').toLowerCase();
    return terms.every(term => text.includes(term));
  });
}

export function filterLiveJobs(rows, filters, now = Date.now()) {
  const terms = value => String(value ?? '').toLowerCase().split(',').map(term => term.trim()).filter(Boolean);
  const include = terms(filters.include);
  const exclude = terms(filters.exclude);
  const ageLimit = Number(filters.days) * 86400000;
  const minimum = Number(filters.salary);
  const company = String(filters.company ?? '').trim().toLowerCase();
  return rows.filter(job => {
    if (filters.withDescription && !job.posting?.trim()) return false;
    const posted = Date.parse(job.published);
    const maxPay = Number(job.salaryMax) || 0;
    if (ageLimit && (!Number.isFinite(posted) || posted > now || now - posted > ageLimit)) return false;
    if (filters.arrangements?.length && !filters.arrangements.includes(job.arrangement)) return false;
    if ((filters.disclosed && (maxPay <= 0 || job.salaryType === 'Third-party estimate')) || (minimum && maxPay < minimum)) return false;
    if (company && ![job.company,job.parent].some(name=>name?.toLowerCase().includes(company))) return false;
    if (filters.segment && (filters.segment==='retail' ? !job.segment : job.segment!==filters.segment)) return false;
    if (filters.employment && job.employment!==filters.employment) return false;
    if (filters.student && job.contract !== filters.student) return false;
    if (filters.language==='unknown' ? !['unknown','english-ad'].includes(job.languageEvidence)
      : filters.language && job.languageEvidence!==filters.language) return false;
    if (filters.contract && !job.contract?.toLowerCase().includes(filters.contract.trim().toLowerCase())) return false;
    if (filters.ats && job.ats !== filters.ats) return false;
    if (!include.length && !exclude.length) return true;
    const text = `${job.role} ${job.mustHaves ?? ''} ${job.posting ?? ''}`.toLowerCase();
    return include.every(term => text.includes(term)) && exclude.every(term => !text.includes(term));
  }).sort((a, b) => {
    if (filters.sort === 'students') {
      const student = job => ['Working student', 'Internship'].includes(job.contract);
      const order = Number(student(b)) - Number(student(a));
      if (order) return order;
    }
    if (filters.sort === 'highest' || filters.sort === 'lowest') {
      const aPay = Number(a.salaryMax) || 0;
      const bPay = Number(b.salaryMax) || 0;
      const payOrder = Number(!aPay) - Number(!bPay) || (filters.sort === 'highest' ? bPay - aPay : aPay - bPay);
      if (payOrder) return payOrder;
    }
    return (Date.parse(b.published) || 0) - (Date.parse(a.published) || 0) || a.role.localeCompare(b.role) || a.company.localeCompare(b.company);
  });
}
