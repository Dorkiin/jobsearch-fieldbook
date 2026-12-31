// A stated graduation window signals early-career recruitment. It cannot
// establish the candidate's graduation date or satisfaction of either path.
const entry = /\b(?:junior|jr|entry[- ]level|graduate|trainee|berufseinstieg|berufseinsteiger\w*)\b/i;
const opening = /\b(?:expected graduation (?:date )?(?:between|in|by)|graduated (?:in|within) the (?:past|last)|(?:new|recent) graduates?|graduating (?:in|by) 20\d\d|berufseinsteiger\w* willkommen|studienabschluss (?:zwischen|innerhalb der letzten)|voraussichtlicher (?:studien)?abschluss (?:im|zwischen|bis))\b/i;
const indirect = /\b(?:mentor\w*|coaching|coach|recruit\w*|manage\w*|hire|train|supervis\w*|teach\w*|assist|support|interview|anleit\w*|betreu\w*|einstell\w*)\b/i;
const caveat = /\b(?:no|never|not|except|excluding|without|prior to|before|after|nicht|kein\w*|ausgenommen|vor dem|nach dem)\b/i;

function earlyCareer(profile) {
  return entry.test(profile.target) && !/\b(?:senior|principal|staff|director|lead)\b/i.test(profile.target);
}

// An explicit prior-work signal is a reason to compare an early-career
// vacancy later, not proof the candidate lacks experience.
const priorWork = /\b(?:non[- ]internship|(?:several|multiple|three|four|five|[3-9]|\d\d)\+? (?:years?|jahre[n]?) (?:of )?(?:(?:relevant|professional|work|practical|industry|military|or|leadership|management) ){0,4}(?:experience|(?:berufs|führungs)?erfahrung)|(?:mehrjährige\w*|langjährige\w*) (?:\p{L}+ ){0,2}\p{L}*erfahrung)\b/iu;
const exception = /\b(?:up to|last|past|within|bis zu|letzten|höchstens|not required|optional|preferred|kein\w*|idealerweise)\b/i;
function priorFor(row) {
  return row.assessment.checks.find(c=>c.requirement.kind==='mandatory' &&
    !c.requirement.choice && c.state==='unknown' &&
    priorWork.test(c.requirement.quote) && !exception.test(c.requirement.quote))?.requirement;
}

function windowFor(row) {
  if (row.match.level !== 'unclear' || row.assessment.uncertainty.some(x=>x==='multiple-profiles' || x==='missing-separators')) return;
  const checks = row.assessment.checks;
  const prior = checks.some(({requirement:q})=>['mandatory','alternative'].includes(q.kind) &&
    priorWork.test(q.quote) && !exception.test(q.quote));
  if (prior) return;
  return checks.map(c=>c.requirement).find(q=>['mandatory','alternative'].includes(q.kind) &&
    opening.test(q.quote) && !caveat.test(q.quote) && !indirect.test(q.quote));
}

// Occupational duties can cross languages even if a literal title does not.
// Require a second source passage indicating entry hiring before promotion.
export function graduateReview(row,profile,title) {
  if (earlyCareer(profile) && row.group!=='Conflicts' && row.match.level==='aligned' &&
      !entry.test(title) && row.assessment.checks.some(({requirement:q})=>
        /\b(?:new graduates?|entry[- ]level)\b/i.test(q.quote) &&
        (indirect.test(q.quote) || caveat.test(q.quote)))) {
    return {...row,group:'Adjacent',match:{...row.match,level:'unclear',strong:false}};
  }
  if (row.group!=='Adjacent' || !earlyCareer(profile) || row.mismatch ||
      row.match.missing.length || !row.match.occupation?.evidence ||
      row.assessment.uncertainty.some(x=>x!=='unmapped-qualifications') ||
      row.assessment.schedule!=='met') return row;
  // A work-condition notice still needs review. It does not erase the
  // employer's graduate intake. Defer if a gap may alter the level.
  if (row.assessment.hints.some(h=>/\b(?:years?|graduat\w*|senior|junior|experience|degree|jahre[n]?|\w*erfahrung|\w*abschluss)\b/i.test(h.quote))) return row;
  const graduationEvidence = windowFor(row);
  return graduationEvidence ? {...row,group:'Review',graduationEvidence} : row;
}

export function careerOrder(rows,profile) {
  if (!earlyCareer(profile)) return rows;
  const scored = rows.map(r=>{
    const experienceEvidence = priorFor(r);
    if (experienceEvidence) return {...r,experienceEvidence};
    const window = windowFor(r);
    return window ? {...r, graduationEvidence:window} : r;
  });
  const priority = r=>r.experienceEvidence ? -1 : r.match.level==='aligned'?2:r.graduationEvidence?1:0;
  return scored.sort((a,b)=>Number(b.group==='Strong')-Number(a.group==='Strong') || priority(b)-priority(a));
}

// A level mismatch changes relevance, not eligibility. Restrict ambiguous
// words to the job itself, not a team, audience or recruiting programme.
const advanced = /^(?:(?:technical|global|regional|group) )?(?:chief(?! of staff)|lead(?! (?:generation|qualification|management|acquisition|nurturing|scoring|development representative))|leitende[rns]?|experienced|staff(?= (?:\p{L}+ ){0,2}(?:engineer|developer|scientist|designer|architect|\p{L}*(?:ingenieur|entwickler)(?:in)?)\b))\b/iu;
const graduate = /^(?:absolvent(?:in|en)?|nachwuchskraft|berufsstarter(?:in)?|new grad|recent graduate|early career|career starter)\b/i;
const senior = /\b(?:senior|sr|principal|head of|director)\b/i;
function levelCue(title) {
  const subject=title.normalize('NFKC').toLowerCase().replace(/[\s\p{Pd}]+/gu,' ').trim()
    .split(/[,;|:]|\s+(?:for the|reporting to|für das)\s+/)[0];
  if (/\b(?:graduate|absolventen) (?:recruitment|recruiter|school|programme? (?:manager|coordinator))\b/.test(subject)) return;
  const junior=entry.test(subject) || graduate.test(subject);
  const leadership=senior.test(subject) || advanced.test(subject);
  if (junior===leadership) return;
  return junior ? 'entry' : 'advanced';
}

export function careerMismatch(target,role,row) {
  const wanted=levelCue(target);
  const offered=levelCue(role);
  if (wanted && offered && wanted!==offered) return {wanted,offered};
  if (wanted!=='advanced' || offered || !row) return;
  const evidence=windowFor(row);
  if (!evidence || !/\b(?:20\d\d|last \d+ months|letzten \d+ monaten)\b/i.test(evidence.quote)) return;
  // A graduation date can be one of several independent routes.
  // Defer only if every listed alternative describes recent graduation.
  const routes=evidence.quote.split(/\b(?:or|oder)\b|[;|/]/i);
  if (routes.every(route=>opening.exec(route.trim())?.index===0)) return {wanted,offered:'entry',evidence};
}
