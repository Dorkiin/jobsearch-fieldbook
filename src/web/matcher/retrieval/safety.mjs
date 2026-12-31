import { languageEvidence } from './language.mjs';
import { conditions, permissionLimit } from './conditions.mjs';
import { protectAlternatives } from './alternatives.mjs';
import { studyProgramme } from './programme.mjs';
import { evidenceGaps } from './gaps.mjs';
import { eligibility } from '../matching/shadow.mjs';

// Restrict automatic vetoes to claims with positive applicant evidence.
// A heading or explanatory sentence copied into a requirements field is
// still source text, but an answer to it is not an eligibility decision.
const evidence = /\b(?:must|mandatory|required|prerequisite|fluently|fluent|proficiency|proficient|degree|diploma|bachelor|master|phd|licen[cs]e|certifi\w+|experience|experienced|expertise|knowledge|command of|enrolled|enrollment|eligib\w+ to work|availability|willingness|on.site|able to|willing to|years?|skills?|[acb][12]|understanding)\b/i;
const german = /\b(?:erforderlich|verpflichtend|vorausgesetzt|zwingend|erwartet|[a-zäöüß]*(?:erfahrung|abschluss|kenntnisse|studium|ausbildung|kompetenz|führerschein)|jahre[n]?|fließend\w*|verhandlungssicher\w*|immatrikuliert\w*|sicherer umgang|bereitschaft|vor ort|arbeitserlaubnis)\b/i;
const applied = /^(?:demonstrated |proven |strong |prior )?(?:ability to|competence in|familiarity with|confidence with|proficiency in|practical understanding|hands.on|an understanding|solid grasp|sound grasp|knowledge of|fähigkeit zu\w*|vertrautheit mit|sicherer umgang mit)\b/i;
const tentative = /[?]|(?:^|\s)(?:may|might|could|sometimes|potentially|possibly|typically|usually|should|would|if|when necessary|subject to|sollte\w*|könnte\w*|kann|möglicherweise|eventuell|gegebenenfalls|bei bedarf)\b/i;

const processOrBenefit = /\b(?:interview\w*|hiring process|recruitment process|selection process|we (?:offer|provide)|(?:gain|acquire) experience|wir bieten|sammel\w* erfahrung\w*|vorstellungsgespräch\w*|auswahlverfahren)\b/i;

// Never turn sensitive personal attributes or accommodation needs into
// reusable Yes/No filters. Keep the employer's statement available locally.
const sensitive = /\b(?:citizen(?:s|ship)?|nationalit(?:y|ies)|(?:a|be|eu|us|german) nationals?|staatsangehör\w*|staatsbürger\w*|nationalität|einbürgerung|familienstand|marital status|residency status|passport|reisepass|disabilit(?:y|ies)|behinderung\w*|medical history|health status|date of birth|geburtsdatum|gender identity|religion|ethnic origin)\b/iu;

// An employer may insist on a trait without describing a verifiable
// threshold. Keep the claim visible without asking for a binary veto.
const subjective = /\b(?:passion(?:ate)?|motivat(?:ion|ed)|mindset|intuition|curiosity|eagerness|openness|enthusias\w*|resilien\w*|customer focus|interpersonal skills|(?:excellent|good|strong|clear|exceptional) (?:\w+ ){0,2}(?:communication|negotiation|analytical) skills|deal with ambiguity|serviceorientierung|eigeninitiative|teamfähigkeit|kommunikationsfähigkeit\w*|begeisterung|leidenschaft|neugier\w*|persönlichkeit)\b/iu;

export function needsReview(q) {
  if (q.manual || q.kind !== 'mandatory') return true;
  const text = q.quote.replace(/\s+/g,' ');
  // Inline list markers can join a condition to a benefit or another
  // question. One answer cannot safely settle the whole passage.
  if (languageEvidence(q)?.status==='unresolved') return true;
  if (permissionLimit(text) || /\s[*•·]\s/u.test(text)) return true;
  if (subjective.test(text) || sensitive.test(text) || processOrBenefit.test(text) || tentative.test(text) || /[:;,]$/.test(text)) return true;
  return !evidence.test(text) && !german.test(text) && !applied.test(text);
}

export function cautiousEligibility(v, profile, answers = {}) {
  const notes = conditions(v);
  const known = new Set(notes.map(h=>h.quote));
  const gaps = evidenceGaps(v).filter(h=>!known.has(h.quote));
  // A work condition may already appear within a longer applicant statement.
  const hints = notes.filter(h=>!gaps.some(g=>g.field===h.field && g.start<=h.start && g.end>=h.end));
  hints.push(...gaps);
  const qualifications = protectAlternatives(v).map(q=>needsReview(q) ? { ...q, manual:true } : q);
  const view = { ...v, qualifications };
  if (hints.length) {
    view.incomplete = true;
    view.uncertainty = [...v.uncertainty,'unmapped-qualifications'];
  }
  const programme = studyProgramme(v.source.role);
  const assessment = eligibility(view,profile,answers);
  if (!programme) return { ...assessment, hints };
  const schedule = assessment.schedule === 'conflicting' ? 'conflicting' : 'unknown';
  return {
    ...assessment, hints, programme, schedule, incomplete:true,
    uncertainty:[...assessment.uncertainty,'verify-programme'],
    status:assessment.status === 'conflicting' ? 'conflicting' : 'unknown',
  };
}
