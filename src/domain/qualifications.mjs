// Keys identify exact, reusable questions. Never use these answers in employer forms.
const preferences = {
  seniorRoles: 'Include roles explicitly advertised as senior, staff or principal?',
  flexibleRoles: 'Include titles with a possible senior option, such as “(Senior)”?',
  managementRoles: 'Include roles that involve managing people?',
};
const questions = {
  ...preferences,
  infrastructure: 'Are you experienced and proficient with infrastructure as code?',
  infrastructureExperience: 'Have you used infrastructure as code?',
  experiments: 'Do you understand A/B testing and how to interpret the results statistically?',
  citizenship: 'Are you a citizen of an EU member state?',
};

export function isPreference(key) {
  return Object.hasOwn(preferences,key);
}

// Use the advertised scope. A senior title alone says nothing about years required.
function rolePreferences(job) {
  const items = [];
  const title = job.role;
  const management = job.mustHaves?.split('\n').find(line =>
    /^(?:[-•*]\s*)?(?:previous |prior )?experience (?:in )?managing (?:and developing )?(?:software |engineering |technical )*teams?\.?$/i.test(line.trim()))
    || job.posting?.split('\n').find(line =>
      /^(?:[-*•]\s*)?(?:you(?: will|’ll|'ll) )?hire,? (?:coach|manage|mentor) and (?:grow|develop|lead) (?:a|the|your) team\b/i.test(line.trim()));
  if (management || /\b(?:engineering manager|people manager|head of|teamleiter\w*|disziplinarische führung)\b/i.test(title)) {
    items.push({key:'managementRoles',quote:management || title});
  }
  if (/\b(?:senior|sr)\b/i.test(title) ||
      /^(?:principal\s|staff\s+(?:[\w-]+\s+){0,3}(?:engineer|scientist|analyst|designer)\b)/i.test(title)) {
    const flexible = /\(\s*(?:senior|sr\.?)\s*\)|\b(?:junior|jr|mid[- ]level|all levels)\b/i.test(title);
    items.push({key:flexible?'flexibleRoles':'seniorRoles',quote:title});
  }
  return items;
}

export function outsidePreferences(job, answers) {
  return rolePreferences(job).some(item=>answers[item.key]==='No');
}

export function applyPreferences(rows, answers) {
  return rows.map(job=>{
    const rec=job.recommendation;
    if (rec.group==='Conflicts') return job;
    const items=rolePreferences(job);
    const excluded=items.filter(item=>answers[item.key]==='No');
    const checks=(excluded.length ? excluded : items.filter(item=>answers[item.key]==='Skip'))
      .map(item=>(answers[item.key]==='No'?'Outside your preferences':'Unverified')+' · '+item.quote);
    return {...job,recommendation:{...rec,group:excluded.length?'Set aside':rec.group,
      checks:[...checks,...rec.checks],pending:excluded.length?[]:[
        ...items.filter(item=>!answers[item.key]),...rec.pending]}};
  });
}

// For each possible No, count distinct top-five jobs that would leave.
// Yes leaves them in place. Recompute after each answer.
export function nextQuestion(rows) {
  const options=new Map();
  for (const job of rows.filter(j=>j.recommendation.group==='Shortlist').slice(0,5)) {
    for (const item of job.recommendation.pending) {
      if (!options.has(item.key)) options.set(item.key,{key:item.key,affected:new Map()});
      options.get(item.key).affected.set(job.feedId,{job,quote:item.quote});
    }
  }
  return [...options.values()].sort((a,b)=>b.affected.size-a.affected.size ||
    Number(isPreference(b.key))-Number(isPreference(a.key)))[0];
}

// A complete requirement is the key. Keep all alternatives together.
const analyticsTenure = /^at least \d{1,2} years of relevant experience in product, web, or e-commerce analytics\.?$/i;
const explicit = /^(?:you must have|you must hold|you must be proficient in|you need at least|du musst) [\p{L}\d /+#()-]{2,130}\.?$/iu;

// Reuse a tenure answer only for the identical, self-contained requirement.
const tenure = /^(?:at least \d{1,2}|\d{1,2}\+) years? of [\p{L} /+#-]{3,110}\.?$/iu;

export function questionFor(key) {
  if (Object.hasOwn(questions, key)) return questions[key];
  if (typeof key !== 'string') return;
  if (analyticsTenure.test(key) || explicit.test(key) && !/\b(?:or|oder|equivalent|optional|not|unless|preferably|alternatively)\b/i.test(key)) {
    return 'Do you meet this requirement?';
  }
  if (tenure.test(key) && !/\b(or|preferred|optional|plus|desirable|we|our|team has)\b/i.test(key)) {
    return 'Do you meet this experience requirement?';
  }
}

export function validQualifications(value) {
  return value && typeof value === 'object' && !Array.isArray(value) &&
    Object.entries(value).every(([key, answer]) => questionFor(key) && ['Yes', 'No'].includes(answer));
}

// Recognize narrowly defined obligations. Do not equate tools with competencies,
// work permits with citizenship, or alternative credentials with mandatory ones.
function requirement(line) {
  if (/\b(or equivalent|alternatively|instead|optional|preferred|desirable|a plus|not required|either|unless)\b/i.test(line)) return;
  const condition = line.replace(/^experience:\s*/i, '');
  if (!Object.hasOwn(questions, condition) && questionFor(condition)) return condition;
  if (/^this role requires you to be a national of an EU member state[.!]?$/i.test(line)) return 'citizenship';
  if (/^experience with infrastructure as code\.?$/i.test(line)) return 'infrastructureExperience';
  if (/^(?:proficient and experienced with|proficiency in) infrastructure as code(?:, ideally [\w -]+)?\.?$/i.test(line)) return 'infrastructure';
  if (/^(?:experimentation:\s*)?solid grasp of A\/B testing methodologies and statistical analysis for reliable experiment interpretation\.?$/i.test(line)) return 'experiments';

}

const qualification = /\b(?:degree|bachelor|master['’]s|ph\.?d|graduat(?:e[ds]?|ion|ing)|(?:studien|hochschul|universitäts|bachelor|master|fachhochschul)?abschluss|abschlussdatum|abgeschlossen\w* (?:\w+ )?studium|statistical[ -]modell?ing|statistische\w* modellierung)\b/i;
const optional = /\b(?:preferred|optional|desirable|a plus|not required|nice to have|ideally|wünschenswert|bevorzugt|von vorteil|nicht erforderlich)\b/i;

function needsReview(line) {
  if (!qualification.test(line)) return false;
  if (!optional.test(line)) return true;
  // Inspect mixed clauses, but always show the original wording for review.
  const mandatory = /\b(?:mandatory|must have|must hold|(?<!not )required|(?<!nicht )erforderlich|zwingend)\b/i;
  return line.split(/;\s*|[.!]\s+|\s+but\s+|,\s+(?=(?:ideally|preferably|preferred|master|MBA|promotion|PhD)\b)/i)
    .some(part => qualification.test(part) && (!optional.test(part) || mandatory.test(part)));
}

export function assess(job, profile, answers, pay, evidence) {
  const checks = [];
  const pending = [];
  const conflicts = [];
  if (profile.floor) {
    if (job.salaryType === 'Employer-posted' && pay.tone === 'red') conflicts.push(pay.text);
    else checks.push(pay.text);
  }
  const required = job.mustHaves || '';
  if (!required.trim()) checks.push('Check requirements in the employer posting.');
  const seen = new Set();
  const heading = /^(?:basic qualifications|minimum qualifications|required qualifications|requirements|Mindestanforderungen|Grundqualifikationen)\s*:?\s*$/i;
  let preferred = false;
  for (const raw of required.split('\n')) {
    const quote = raw.replace(/^[\s•*-]+/, '').trim();
    if (/^(?:nice to have|preferred qualifications|bonus points|optional|desirable|wünschenswert)(?:\s*:|$)/i.test(quote)) {
      preferred = true;
      continue;
    }
    if (heading.test(quote)) {
      preferred = false;
      continue;
    }
    if (preferred) continue;
    // Keep degree alternatives and date windows intact. A missing CV entry
    // cannot establish that a candidate fails either condition.
    if (needsReview(quote)) {
      checks.push('Unverified · ' + quote);
      continue;
    }
    const key = requirement(quote);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    const answer = answers[key];
    if (answer === 'No') conflicts.push('You answered no · ' + quote);
    else if (answer === 'Yes') checks.push('Confirmed · ' + (key === 'infrastructure' ? 'Infrastructure as code' : quote));
    else if (answer === 'Skip') checks.push('Unverified · ' + quote);
    else {
      const match = key === 'citizenship' ? undefined : evidence.find(line =>
        line.toLowerCase() === quote.toLowerCase() ||
        (key === 'infrastructureExperience' && /^(?:I )?(?:implemented|used|built|managed) infrastructure as code\b/i.test(line)));
      if (match) checks.push('CV evidence · ' + match);
      else pending.push({ key, quote });
    }
  }
  return { checks, pending, conflicts };
}
