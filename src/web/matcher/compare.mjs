import { extract } from './matching/evidence.mjs';
import { trial } from './retrieval/trial.mjs';

const priority = { Strong:0, Review:1, Adjacent:2, Conflicts:3 };

// Interleave target lists by rank. A weaker match must not demote a
// direct recommendation for another target.
export function compareJobs(jobs,preferences,experience) {
  const pool = jobs.map(job=>extract({...job,canonicalId:job.feedId}));
  const winners = new Map();
  for (const target of preferences.roles) {
    const rows = trial(pool,{target,experience,employment:preferences.employment});
    rows.forEach((row,index)=>{
      const previous = winners.get(row.id);
      if (previous && (priority[previous.group]<priority[row.group] ||
          (previous.group===row.group && previous.index<=index))) return;
      const {assessment,match,group,id} = row;
      const passages = [...assessment.checks.map(c=>c.requirement),...assessment.hints];
      winners.set(id,{
        id,index,group,target,
        duty:row.specialty?.work.quote || match.duties.find(d=>d.intent.length)?.span.quote,
        shared:match.sharedTerms.slice(0,4),
        schedule:assessment.schedule,
        review:[...new Set(passages.map(q=>q.quote))],
      });
    });
  }
  return [...winners.values()].sort((a,b)=>priority[a.group]-priority[b.group] || a.index-b.index);
}
