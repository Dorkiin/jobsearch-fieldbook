import { assess, applyPreferences } from '../domain/qualifications.mjs';
import { cvDocument, cvText, payCheck } from '../domain/matchmappe.mjs';
import { languageLabels } from '../domain/listings.mjs';

/** @type {[string, RegExp][]} */
const families = [
  ['Electrical engineering', /\b(?:electrical engineer\w*|electronics engineer\w*|elektrotechnik\w*|circuit design|schaltungsentwicklung)\b/i],
  ['Embedded systems', /\b(?:embedded(?:[\s/-]+(?:systems?|software|hardware|development|engineer\w*|devices?|electronics|platforms?|linux|control|edge|c\+*|produkte?|entwicklung))|firmware|microcontrollers?|mikrocontroller\w*|rtos|bare[ -]metal)\b/i],
  ['Test engineering', /\b(?:test infrastructure|test automation|test engineer\w*|testentwicklung|testautomatisierung|hardware validation|hardware testing|validation engineer\w*)\b/i],
  ['Semiconductor engineering', /\b(?:semiconductors?|halbleiter\w*|chip design|silicon engineer\w*|soc|system.on.chip|fpga|asic)\b/i],
  ['Data engineering', /\b(?:data engineer\w*|data pipelines|etl|data warehouse)\b/i],
  ['Data analytics', /\b(?:data analy\w*|business intelligence|analytics engineer\w*|power bi|tableau)\b/i],
  ['Software engineering', /\b(?:software engineer\w*|software develop\w*|softwareentwickl\w*)\b/i],
];

/** @type {[string, RegExp][]} */
const skills = [
  ['C++', /(?:^|[^\w+])c\+\+(?!\+)/i], ['Python', /\bpython\b/i],
  ['Linux', /\blinux\b/i], ['Microcontrollers', /\b(?:microcontrollers?|mikrocontroller\w*)\b/i],
  ['FPGA', /\bfpga\b/i], ['System-on-chip', /\b(?:soc|system.on.chip)\b/i],
  ['Firmware', /\bfirmware\b/i], ['Test automation', /\b(?:test automation|testautomatisierung)\b/i],
  ['Circuit design', /\b(?:circuit design|schaltungsentwicklung)\b/i],
  ['SQL', /\bsql\b/i], ['AWS', /\baws\b/i],
];

export const employmentOptions = ['Internship', 'Working student', 'Full-time', 'Part-time', 'Any employment type'];

const normalize = value => String(value ?? '').toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe')
  .replace(/ü/g, 'ue').replace(/ß/g, 'ss').normalize('NFD').replace(/\p{M}/gu, '')
  .replace(/[^\p{L}\d+#]+/gu, ' ').trim();

export function evidenceText(document) {
  return cvText({ ...document, name: '', contacts: [] });
}

export function suggestedRoles(profile) {
  const document = cvDocument(profile, undefined);
  const titles = [document.target, ...(document.sections.find(s => s.key === 'roles')?.entries ?? [])
    .map(entry => entry.title?.replace(/^(?:working student|intern(?:ship)?|werkstudent\w*|praktikant\w*)\s*[-–·:]\s*/i, ''))];
  const text = evidenceText(document);
  const names = [...families.filter(([, pattern]) => pattern.test(text)).map(([label]) => label), ...titles];
  return [...new Map(names.filter(Boolean).map(name => name.replaceAll(',', ' ').replace(/\s+/g, ' ').trim()).map(name => [normalize(name), name])).values()].slice(0, 6);
}

export function fitsEmployment(job, employment) {
  if (employment === 'Any employment type') return true;
  if (employment === 'Internship' || employment === 'Working student') return job.contract === employment;
  return job.employment === employment && !['Internship', 'Working student'].includes(job.contract);
}

export function fitsLocation(job, city) {
  return matchesCity(job, normalize(city));
}

function matchesCity(job, city) {
  if (!city || ['germany', 'deutschland'].includes(city)) return true;
  if (city === 'remote' && job.arrangement === 'Remote from Germany') return true;
  return (' ' + normalize(job.location) + ' ').includes(' ' + city + ' ');
}

export function rankRecommendations(jobs, profile, preferences, temporary = {}) {
  const answers = { ...profile.qualifications, ...temporary };
  const evidence = evidenceText(cvDocument(profile, undefined));
  const evidenceLines = evidence.split('\n').map(line => line.replace(/^[\s•*-]+/, '').trim());
  const cvSkills = skills.filter(([, pattern]) => pattern.test(evidence));
  const city = normalize(preferences.location);
  const distinct = new Map(preferences.roles.map(label => [normalize(label), label.trim()]));
  distinct.delete('');
  const roles = [...distinct].map(([phrase, label]) => {
    const key = phrase === 'embedded' ? 'embedded systems' : phrase;
    const family = families.find(([name]) => normalize(name) === key);
    if (family) return { label, pattern: family[1], family: true };
    const words = label.split(/[^\p{L}\d+#]+/u).filter(Boolean).map(word => word.replaceAll('+', '\\+'));
    const boundary = '[^\\p{L}\\d+#]';
    const pattern = new RegExp('(?:^|(?<=' + boundary + '))' + words.join(boundary + '+') + '(?=$|' + boundary + ')', 'iu');
    return { label, pattern, family: false };
  });
  const analytics = roles.some(({ label }) => /^(?:data analytics|business intelligence|business analyst|data analyst|analytics engineer)/i.test(label));
  const matches = jobs.flatMap(job => {
    if (job.stale || !fitsEmployment(job, preferences.employment)) return [];
    if (!matchesCity(job, city)) return [];
    const description = [job.mustHaves, job.posting].join(' ');
    const targetMatches = [], postingMatches = [];
    let broadOnly = true;
    let familyMention = false;
    for (const { label, pattern, family } of roles) {
      const title = job.role.match(pattern)?.[0];
      if (title) targetMatches.push(label + ' · Title contains “' + title + '”');
      else {
        const mention = description.match(pattern)?.[0];
        if (mention) {
          familyMention ||= family;
          if (!/^(?:data engineering|data analytics)$/i.test(label)) broadOnly = false;
          postingMatches.push(label + ' · Posting mentions “' + mention + '”');
        }
      }
    }
    // Analyst roles can describe the work without using the candidate's title.
    const analyst = analytics && /\banalyst\b/i.test(job.role) && /\bSQL\b/i.test(job.mustHaves)
      && /\b(?:reporting|dashboards?|metrics|KPIs?|auditing data)\b/i.test(description);
    if (!targetMatches.length && !postingMatches.length && !analyst) return [];
    const indirect = !targetMatches.length && broadOnly;
    const direct = analytics && /\b(?:product|business|data|marketing|commercial|financial|web) analyst\b/i.test(job.role);
    if (indirect && !analyst && !direct) return [];
    const assessment = assess(job, profile, answers, payCheck(job, profile), evidenceLines);
    // A team name in the description alone does not identify the occupation.
    const technical = familyMention && /\b(?:engineer(?:ing)?|developer|development intern|entwickler\w*|entwicklung|ingenieur\w*)\b/i.test(job.role);
    const incidental = !targetMatches.length && !technical;
    const group = assessment.conflicts.length ? 'Conflicts' : (incidental || indirect) && !direct ? 'Adjacent' : 'Shortlist';
    const pending = assessment.conflicts.length ? [] : assessment.pending;
    const shared = cvSkills.filter(([, pattern]) => pattern.test(job.role + ' ' + description)).map(([label]) => label);
    const sharedReason = shared.length ? 'CV and posting both mention ' + shared.join(', ') : '';
    const reasons = [
      ...targetMatches, ...postingMatches,
      ...(analyst && !targetMatches.length ? ['Analyst role with SQL and reporting responsibilities'] : []),
      ...(sharedReason ? [sharedReason] : []),
    ];
    const checks = [
      ...assessment.conflicts, ...assessment.checks,
      languageLabels[job.languageEvidence] || 'Working language unclear',
      job.contract === 'Internship' || job.contract === 'Working student' ? 'Check enrolment and graduation requirements' : '',
      job.applicationRoute === 'Unverified' ? 'Check that the employer’s Apply link works' : '',
    ].filter(Boolean);
    return [{ ...job, recommendation: { reasons, sharedReason, checks, pending, group, score: (targetMatches.length ? 6 : 1)
      + Math.min(3, targetMatches.length + postingMatches.length) + Math.min(6, shared.length) * 2 } }];
  });
  return applyPreferences(matches,answers).sort((a, b) => Number(b.recommendation.group === 'Shortlist') - Number(a.recommendation.group === 'Shortlist') ||
    b.recommendation.score - a.recommendation.score ||
    (Date.parse(b.published) || 0) - (Date.parse(a.published) || 0) || a.feedId.localeCompare(b.feedId));
}
