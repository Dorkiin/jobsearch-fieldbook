import { embedVersion, vacancyKey } from '../../domain/pilot.mjs';
import { eligibility } from './matching/shadow.mjs';
import { extract } from './matching/evidence.mjs';

export async function searchCatalog(jobs,preferences,catalog,target) {
  if(catalog.model!==embedVersion||!catalog.goals.includes(target))throw Error();
  const vector=text=>{
    const v=catalog.vectors[text];
    if(!Array.isArray(v)||v.length!==1024||!v.every(Number.isFinite))throw Error();
    const length=Math.hypot(...v);
    if(!length)throw Error();
    return v.map(x=>x/length);
  };
  const query=vector(target);
  const pool=await Promise.all(jobs.map(async job=>{
    const description=catalog.jobs[await vacancyKey(job)];
    if(!description)return null;
    const vacancy=extract(job);
    const {schedule}=eligibility(vacancy,preferences);
    if(schedule==='conflicting')return null;
    const score=vector(description).reduce((sum,x,i)=>sum+x*query[i],0);
    return {score,id:job.feedId,group:'Review',target,schedule,shared:[],
      duty:vacancy.responsibilities[0]?.quote,
      review:vacancy.qualifications.filter(q=>q.kind!=='preferred').map(q=>q.quote)};
  }));
  const rows=pool.filter(Boolean).sort((a,b)=>b.score-a.score);
  return {count:rows.length,rows:rows.slice(0,5)};
}

self.onmessage=async ({data})=>{
  try {
    const response=await fetch('/pilot-index.json',{cache:'no-cache',credentials:'omit',redirect:'error'});
    if(!response.ok)throw Error();
    const catalog=await response.json();
    if(catalog.model!==embedVersion||!catalog.goals.length)throw Error();
    self.postMessage({goals:catalog.goals});
    self.onmessage=async event=>{
      try { self.postMessage(await searchCatalog(data.jobs,data.preferences,catalog,event.data)); }
      catch { self.postMessage(null); }
    };
  } catch { self.postMessage(null); }
};
