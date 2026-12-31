import { recoverLayout } from './layout.mjs';
import { bodySuggestions } from './body.mjs';
import { careerOrder, graduateReview, careerMismatch } from './career.mjs';
import { listingExclusion, differentFunction } from './listing.mjs';
import { occupationQuery } from './query.mjs';
import { rank, relevance } from '../matching/shadow.mjs';
import { titleProposal } from './title.mjs';
import { cautiousEligibility } from './safety.mjs';
import { dutyBridge, declaredRole } from './duties.mjs';

// A duplicated candidate profile may belong to a different position. Never
// combine a job family from one block with a specialty or CV hit in another.
function scopedReview(row,v,profile) {
  const blocks=new Map();
  for (const duty of v.responsibilities) {
    if (!duty.context) continue;
    const start=duty.context.start;
    if (!blocks.has(start)) blocks.set(start,[]);
    blocks.get(start).push(duty);
  }
  const titleOnly=relevance({...v,responsibilities:[]},profile);
  const scopes=[...blocks.values()].map(responsibilities=>
    relevance({...v,responsibilities},profile));
  const corroborated=scopes.length>=2 && scopes.every(s=>s.strong);
  const match=titleOnly.strong || !corroborated ? titleOnly : {
    ...scopes[0],sharedTerms:scopes[0].sharedTerms.filter(t=>scopes.every(s=>s.sharedTerms.includes(t))),
    score:Math.min(...scopes.map(s=>s.score)),
  };
  return {...row,scopes,match,
    group:row.group==='Conflicts' ? 'Conflicts' : match.strong ? 'Review' : 'Adjacent'};
}

// Preserve punctuation and every modifier, including the department.
// This is a literal lookup, never evidence of a candidate qualification.
const literal = s=>s.normalize('NFC').trim().toLowerCase().replace(/\s+/gu,' ');

function requestedTitle(row,v,target) {
  return row.group!=='Conflicts' && !v.mixedScope && row.assessment.schedule==='met' &&
    row.match.title.length>=2 && !row.match.missing.length &&
    ['open','aligned'].includes(row.match.level) && literal(target)===literal(v.occupation.quote);
}

// Merge matched spelling variants with ordinary results on the frozen
// evidence order. An exact typed spelling is not an extra qualification.
function evidenceOrder(a,b) {
  const x=a.match, y=b.match;
  return Number(y.level==='aligned')-Number(x.level==='aligned') ||
    y.titleSignals.length-x.titleSignals.length || y.score-x.score ||
    y.sharedTerms.length-x.sharedTerms.length || a.id.localeCompare(b.id);
}
export function trial(pool, candidate, answers = {}) {
  pool = pool.filter(v=>!listingExclusion(v)).map(recoverLayout);
  const profile = occupationQuery(candidate);
  const index = new Map(pool.map(v=>[v.id,v]));
  const rows = rank(pool,profile,answers);
  const added = new Map();
  const rejected = new Map();
  const strong = new Set(rows.filter(r=>r.match.strong).map(r=>r.id));
  for (const v of pool) {
    if (v.mixedScope || strong.has(v.id)) continue;
    const proposal = titleProposal(v,profile);
    if (!proposal || differentFunction(v,{ ...profile, target:proposal.expanded })) continue;
    const assessment = cautiousEligibility(v,profile,answers);
    if (assessment.status === 'conflicting') rejected.set(v.id,{ ...proposal, assessment, group:'Conflicts' });
    else added.set(v.id,{ ...proposal, assessment });
  }
  const ordinary = rows.filter(r=>!added.has(r.id) && !rejected.has(r.id)).map(row=>{
    const v = index.get(row.id);
    const assessment = cautiousEligibility(v,profile,answers);
    const group = assessment.status === 'conflicting' ? 'Conflicts'
      : !row.match.strong ? 'Adjacent' : assessment.status === 'unknown' ? 'Review' : 'Strong';
    const current = { ...row, assessment, group };
    const mismatch = differentFunction(v,profile);
    if ((mismatch || group==='Adjacent') && requestedTitle(current,v,candidate.target)) {
      return {...current,group:'Review',literalTitle:v.occupation};
    }
    if (mismatch && group!=='Conflicts') return { ...current, mismatch, group:'Adjacent' };
    if (v.mixedScope) return scopedReview(current,v,profile);
    const declaration = declaredRole(current,v,profile);
    if (declaration) return { ...current, declaration, group:'Review' };
    const graduate = graduateReview(current,profile,v.source.role);
    if (graduate!==current) return graduate;
    return { ...current, bridge:dutyBridge(current,v,profile) };
  });
  const suggestions = bodySuggestions([...ordinary,...added.values(),...rejected.values()],pool,profile,answers);
  const promoted = new Set(suggestions.map(r=>r.id));
  const related = ordinary.filter(r=>r.group==='Adjacent' && !promoted.has(r.id));
  const primary=ordinary.filter(r=>!r.declaration && !r.scopes && (r.group==='Strong' || r.group==='Review'));
  if (added.size) primary.push(...added.values());
  const direct = [
    ...careerOrder(added.size ? primary.sort(evidenceOrder) : primary,profile),
    ...ordinary.filter(r=>r.declaration),
    ...ordinary.filter(r=>r.scopes && r.group==='Review'),
    ...suggestions.filter(r=>r.group==='Review'),
  ];
  const aligned=[], deferred=[];
  for (const row of direct) {
    const role=index.get(row.id).occupation;
    const cue=careerMismatch(candidate.target,role.quote,row);
    if (!cue) aligned.push(row);
    else deferred.push({...row,group:'Adjacent',career:{evidence:role,...cue},
      match:{...row.match,level:'different',strong:false}});
  }
  return [
    ...aligned,
    ...related.filter(r=>r.bridge),
    ...deferred,
    ...related.filter(r=>!r.bridge),
    ...ordinary.filter(r=>r.group==='Conflicts'),
    ...rejected.values(),
    ...suggestions.filter(r=>r.group==='Conflicts'),
  ];
}
