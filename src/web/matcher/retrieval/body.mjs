import { titleText, supportingRole } from '../matching/occupations.mjs';
import { relevance } from '../matching/shadow.mjs';
import { cautiousEligibility, needsReview } from './safety.mjs';
import { differentFunction, listingExclusion } from './listing.mjs';
import { occupationQuery } from './query.mjs';

const common = new Set(('engineer engineering developer analyst manager assistant coordinator specialist systems system solutions services products project business customer team work with from their teams staff years technical technology experience '+
  'ingenieur entwicklung entwickler leiter berater fachkraft arbeit jahre erfahrung unternehmen kunden').split(' '));
const words = s=>titleText(s).match(/[\p{L}\d+#]+/gu) || [];
const content = s=>words(s).filter(t=>t.length>=4 && !common.has(t));
const indirect = /\b(?:not|never|no|non|kein\w*|nicht|recruit\w*|hire|hiring|manager|sales pitch|selling|liaise|supervis\w*|coach|mentor|teach\w*|support|assist|delegate|teams?|third party|vendor\w*|partner\w*|colleague\w*|help|outsourc\w*|unterstütz\w*|mitarbeit\w*|betreu\w*)\b/i;
const action = /^(?:(?:you (?:will )?)?(?:design|build|develop|write|create|optimize|perform|conduct|coordinate|produce|deliver|implement|prepare|monitor|inspect|verify|analyse|analyze|test|review|manage|maintain)|(?:du )?(?:entwickel\w*|erstell\w*|prüf\w*|test\w*|analysier\w*|konzipier\w*|plan\w*|implementier\w*))\b/i;

function task(v, terms, except='') {
  return v.responsibilities.find(s=>{
    if (s.quote===except) return false;
    const text = titleText(s.quote);
    if (!action.test(text) || indirect.test(text)) return false;
    return words(text).slice(1,10).some(word=>terms.has(word));
  });
}

// A specialty might only be named in the body. Require the exact phrase
// in a mandatory requirement and distinct work passages corroborating
// both the specialty and a concrete item from the candidate's experience.
function query(candidate) {
  const profile = occupationQuery(candidate);
  const target = titleText(profile.target);
  const all = words(target);
  const phrase = all.join(' ');
  const keywords = new Set(content(target));
  if (!keywords.size || !phrase.includes(' ')) return;
  const history = (profile.experience||'').split(/[.!?;\n]/).filter(t=>!indirect.test(t));
  const signals = new Set(history.flatMap(content).filter(t=>!all.includes(t)));
  if (!signals.size) return;
  return {profile,target,phrase,keywords,signals};
}

// A wrapped item may help retrieval without becoming an eligibility gate.
// Only accept a single list item corroborated by the same two independent
// duties, and recheck all non-layout reasons for deferral after scoping.
function specialtySignal(q) {
  if (!q || q.kind!=='mandatory' || q.choice) return false;
  if (!q.manual) return true;
  return q.field==='mustHaves' && q.quote.includes('\n') &&
    !/\b(?:not|no|never|nicht|kein\w*|optional|preferred|ideally|idealerweise)\b/i.test(q.quote) &&
    !needsReview({...q,manual:false});
}

function bodyEvidence(v, {profile,target,phrase,keywords,signals}) {
  if (v.mixedScope || v.unstructured) return;
  const title = titleText(v.occupation.quote);
  if (listingExclusion(v) || supportingRole(target,title) ||
      /\b(?:manager|director|head|coach|trainer|leadership|leiter\w*)\b/.test(title)) return;
  const required = v.qualifications.find(q=>specialtySignal(q) &&
    (' '+words(q.quote).join(' ')+' ').includes(' '+phrase+' '));
  if (!required || differentFunction(v,profile)) return;
  const work = task(v,keywords);
  if (!work) return;
  const shared = task(v,signals,work.quote);
  if (!shared) return;
  const match = relevance(v,profile);
  if (!['aligned','open'].includes(match.level)) return;
  return {required,work,shared,match};
}

export function bodySuggestions(rows,pool,profile,answers={}) {
  const search = query(profile);
  if (!search) return [];
  const skip = new Set(rows.filter(r=>r.group!=='Adjacent').map(r=>r.id));
  const extra = [];
  for (const v of pool) {
    if (skip.has(v.id)) continue;
    const evidence = bodyEvidence(v,search);
    if (!evidence) continue;
    const assessment = cautiousEligibility(v,profile,answers);
    if (!assessment.checks.some(c=>c.requirement.key===evidence.required.key &&
      (!c.manual || (v.uncertainty.includes('line-breaks') && specialtySignal(c.requirement))))) continue;
    const group = assessment.status==='conflicting' ? 'Conflicts' : 'Review';
    const {match, ...specialty} = evidence;
    extra.push({id:v.id, group, match, assessment, specialty});
  }
  return extra;
}
