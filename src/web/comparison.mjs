import { assess, outsidePreferences } from '../domain/qualifications.mjs';
import { cvDocument, payCheck } from '../domain/matchmappe.mjs';
import { evidenceText, fitsEmployment, fitsLocation } from '../domain/recommendations.mjs';
import { languageLabels } from '../domain/listings.mjs';

// Only send eligible public listings to the ranking worker. No answers travel with them.
export function candidatePool(jobs,preferences,profile,temporary) {
  const answers={...profile.qualifications,...temporary};
  return jobs.filter(job=>!job.stale && !job.summaryOnly && fitsLocation(job,preferences.location)
    && fitsEmployment(job,preferences.employment) && !outsidePreferences(job,answers)
    && !assess(job,profile,answers,payCheck(job,profile),[]).conflicts.length);
}

export function startComparison(jobs,profile,preferences,finish,semantic=false,progress=(message)=>{void message;},managed=false,temporary={},useHistory=true,previous=null) {
  const experience = managed||!useHistory?'':evidenceText(cvDocument(profile,undefined));
  const stats = () => ({elapsed:0,useful:new Set(),first:null});
  const comparison = {active:'standard',standard:previous?.standard ?? stats(),trial:previous?.trial ?? stats(),started:null,rows:null,stop,semantic,managed,
    preferences,useHistory,goal:previous?.goal,excluded:[],
    count:0,goals:[],choose,progress:managed?'Loading public job vectors…':semantic?'Loading the local model…':'Comparing on this device…'};

  const worker = new Worker(managed?'/matcher/managed.mjs':semantic?'/matcher/semantic.mjs':'/matcher/worker.mjs',{type:'module'});
  let timeout = setTimeout(()=>complete(null),semantic?120000:30000);
  function choose(i) {
    if(!managed||!comparison.goals[i]) return;
    comparison.goal=comparison.goals[i];
    worker.postMessage(comparison.goal);
    comparison.goals=[];
    comparison.progress='Comparing on this device…';
    timeout=setTimeout(()=>complete(null),15000);
  }
  function stop() {
    clearTimeout(timeout);
    worker.terminate();
  }
  function complete(rows) {
    stop();
    finish(comparison,rows);
  }
  worker.onerror = worker.onmessageerror = ()=>complete(null);
  worker.onmessage = event=>{
    if(managed) {
      if(event.data?.goals) {
        clearTimeout(timeout);
        comparison.goals=event.data.goals;
        if (comparison.goal) {
          const index=comparison.goals.indexOf(comparison.goal);
          if (index<0) return complete(null);
          return choose(index);
        }
        progress('');
        return;
      }
      comparison.count=event.data?.count??0;
      return complete(event.data?.rows??null);
    }
    if (semantic && typeof event.data==='string') {
      clearTimeout(timeout);
      timeout=setTimeout(()=>complete(null),120000);
      comparison.progress=event.data;
      progress(event.data);
    } else complete(event.data);
  };
  const local = candidatePool(jobs,preferences,profile,temporary);
  if (previous) {
    const allowed = new Set(local.map(job=>job.feedId));
    comparison.excluded = [...(previous.rows ?? []),...previous.excluded].filter(row=>!allowed.has(row.id));
  }
  worker.postMessage({jobs:local,preferences,experience});
  return comparison;
}

// Keep salary, saved answers and pending questions in sync when switching engines.
export function trialRows(jobs,comparison,profile,temporary,standard) {
  const available = new Map(jobs.filter(j=>!j.stale && !j.summaryOnly).map(j=>[j.feedId,j]));
  const baseline = new Map(standard.map(j=>[j.feedId,j.recommendation.group]));
  const answers = {...profile.qualifications,...temporary};
  const lines = evidenceText(cvDocument(profile,undefined)).split('\n').map(line=>line.replace(/^[\s•*-]+/,'').trim());
  const rows = [...comparison.rows,...(comparison.excluded ?? [])].flatMap(row=>{
    const job = available.get(row.id);
    if (!job) return [];
    const {checks,conflicts,pending} = assess(job,profile,answers,payCheck(job,profile),lines);
    if (row.schedule==='conflicting') conflicts.push('Check the employment type against your preference.');
    if (row.schedule==='unknown') checks.push('Check the employment type.');
    checks.push(languageLabels[job.languageEvidence] || 'Working language unclear');
    if (job.applicationRoute==='Unverified') checks.push('Check the employer’s application link.');
    const previous = baseline.get(row.id);
    // Similarity alone cannot establish that the job is in the requested occupation.
    const discoveryOnly = (comparison.semantic || comparison.managed) && previous !== 'Shortlist';
    const group = conflicts.length || row.group==='Conflicts' ? 'Conflicts'
      : discoveryOnly || row.group==='Adjacent' ? 'Adjacent' : 'Shortlist';
    const reasons = ['Compared with “'+row.target+'”'];
    if (!previous) reasons.push(comparison.semantic||comparison.managed?'Only found by semantic discovery.':'Only found by v2 for this search.');
    else if (previous!==group) reasons.push('Standard places this in '+previous+'.');
    if (row.duty) reasons.push('From the posting · '+row.duty);
    if (row.shared.length) reasons.push('Shared terms · '+row.shared.join(', '));
    return [{...job,recommendation:{group,reasons,checks:[...conflicts,...checks],
      pending:group==='Conflicts'?[]:pending,review:row.review}}];
  });
  // Keep the candidate's existing exclusions accessible even when v2
  // doesn't retrieve that occupation. Never promote these as v2 matches.
  const seen = new Set(rows.map(j=>j.feedId));
  for (const job of standard) {
    if (!['Conflicts','Set aside'].includes(job.recommendation.group) || seen.has(job.feedId)) continue;
    rows.push({...job,recommendation:{...job.recommendation,
      reasons:['Carried over from Standard exclusions.',...job.recommendation.reasons]}});
  }
  return rows;
}

export function pauseReview(comparison,now=performance.now()) {
  if (comparison?.started==null) return;
  comparison[comparison.active].elapsed += now-comparison.started;
  comparison.started = null;
}

export function reviewSummary(comparison,engine,now=performance.now()) {
  const {elapsed,useful,first} = comparison[engine];
  const running = engine===comparison.active && comparison.started!=null;
  const seconds = Math.floor((elapsed+(running?now-comparison.started:0))/1000);
  return Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')+' · '+useful.size+' useful'+
    (first==null?'':' · First mark at '+(first/1000).toFixed(1)+'s');
}
