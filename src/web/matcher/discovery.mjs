import { extract } from './matching/evidence.mjs';
import { eligibility } from './matching/shadow.mjs';

function similarity(left, right) {
  return left.reduce((score,x,i)=>score+x*right[i],0);
}

export function postingText({source:{role,posting,mustHaves}}) {
  return [role,posting,mustHaves].join('\n');
}

export function taskText(vacancy) {
  return vacancy.responsibilities.map(s=>s.quote).join('\n');
}

// Only public vacancy text goes through the reusable passage encoder.
export async function discover({jobs,preferences,experience}, {query,passage}, progress) {
  const target=preferences.roles.join(', ');
  const pool=[];
  for (const job of jobs) {
    if (job.stale) continue;
    const vacancy=extract({...job,canonicalId:job.feedId});
    const {schedule}=eligibility(vacancy,preferences);
    if (schedule!=='conflicting') pool.push({vacancy,schedule,score:0,experienceScore:0});
  }
  if (!pool.length) return [];
  const intent=await query(target);
  const history=experience ? await query(target+'. '+experience) : intent;
  for (const [i,row] of pool.entries()) {
    const vector=await passage(postingText(row.vacancy));
    row.score=similarity(intent,vector);
    row.experienceScore=similarity(history,vector);
    if (i%5===0) progress('Comparing jobs on this device · '+(i+1)+' of '+pool.length);
  }
  const finalists=pool.sort((a,b)=>b.score-a.score).slice(0,10);
  progress('Checking job responsibilities…');
  for (const row of finalists) {
    const tasks=taskText(row.vacancy);
    if (tasks) row.score=.3*row.score+.7*similarity(intent,await passage(tasks));
    // Keep occupational intent in control even when a CV spans several careers.
    if (experience) row.score=.8*row.score+.2*row.experienceScore;
  }
  return finalists.sort((a,b)=>b.score-a.score).slice(0,5).map(({vacancy,schedule})=>({
    id:vacancy.id,schedule,target,group:'Review',shared:[],
    duty:vacancy.responsibilities[0]?.quote,
    review:vacancy.qualifications.filter(q=>q.kind!=='preferred').map(q=>q.quote),
  }));
}
