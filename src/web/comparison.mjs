import { assess } from '../domain/qualifications.mjs';
import { cvDocument, payCheck } from '../domain/fieldbook.mjs';
import { evidenceText, fitsLocation } from '../domain/recommendations.mjs';
import { languageLabels } from '../domain/listings.mjs';

export function startComparison(jobs,profile,preferences,finish,semantic=false,progress=(message)=>{void message;}) {
  const experience = evidenceText(cvDocument(profile,undefined));
  const stats = () => ({elapsed:0,useful:new Set()});
  const comparison = {active:'standard',standard:stats(),trial:stats(),started:null,rows:null,stop,semantic,
    progress:semantic?'Loading the local model…':'Comparing on this device…'};
  const worker = new Worker(semantic?'/matcher/semantic.mjs':'/matcher/worker.mjs',{type:'module'});
  let timeout = setTimeout(()=>complete(null),semantic?120000:30000);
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
    if (semantic && typeof event.data==='string') {
      clearTimeout(timeout);
      timeout=setTimeout(()=>complete(null),120000);
      comparison.progress=event.data;
      progress(event.data);
    } else complete(event.data);
  };
  const local = jobs.filter(j=>!j.stale && fitsLocation(j,preferences.location));
  worker.postMessage({jobs:local,preferences,experience});
  return comparison;
}

// Keep salary, saved answers and pending questions in sync when switching engines.
export function trialRows(jobs,comparison,profile,temporary,standard) {
  const available = new Map(jobs.filter(j=>!j.stale).map(j=>[j.feedId,j]));
  const baseline = new Map(standard.map(j=>[j.feedId,j.recommendation.group]));
  const answers = {...profile.qualifications,...temporary};
  const lines = evidenceText(cvDocument(profile,undefined)).split('\n').map(line=>line.replace(/^[\s•*-]+/,'').trim());
  const rows = comparison.rows.flatMap(row=>{
    const job = available.get(row.id);
    if (!job) return [];
    const {checks,conflicts,pending} = assess(job,profile,answers,payCheck(job,profile),lines);
    if (row.schedule==='conflicting') conflicts.push('Check the employment type against your preference.');
    if (row.schedule==='unknown') checks.push('Check the employment type.');
    checks.push(languageLabels[job.languageEvidence] || 'Working language unclear');
    if (job.applicationRoute==='Unverified') checks.push('Check the employer’s application link.');
    const group = conflicts.length || row.group==='Conflicts' ? 'Conflicts'
      : row.group==='Adjacent' ? 'Adjacent' : 'Shortlist';
    const reasons = ['Compared with “'+row.target+'”'];
    const previous = baseline.get(row.id);
    if (!previous) reasons.push(comparison.semantic?'Only found by semantic discovery.':'Only found by v2 for this search.');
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
    if (job.recommendation.group!=='Conflicts' || seen.has(job.feedId)) continue;
    rows.push({...job,recommendation:{...job.recommendation,
      reasons:['Carried over from Standard conflicts.',...job.recommendation.reasons]}});
  }
  return rows;
}

export function pauseReview(comparison,now=performance.now()) {
  if (comparison?.started==null) return;
  comparison[comparison.active].elapsed += now-comparison.started;
  comparison.started = null;
}

export function reviewSummary(comparison,engine,now=performance.now()) {
  const {elapsed,useful} = comparison[engine];
  const running = engine===comparison.active && comparison.started!=null;
  const seconds = Math.floor((elapsed+(running?now-comparison.started:0))/1000);
  return Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')+' · '+useful.size+' useful';
}
