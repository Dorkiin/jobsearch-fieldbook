export function qualify(profile, job, text) {
  const result = [];
  const requirements = job.id === 'linden' ? [
    ['SQL modelling', /\bSQL (?:data )?models?\b/i],
    ['Data quality', /\bdata quality checks\b/i],
    ['Business collaboration', /\bwith business teams\b/i],
  ] : [];
  if (!requirements.length) result.push('Requirements · Unknown');
  for (const [label, pattern] of requirements) {
    const evidence = text.split('\n').find(line => pattern instanceof RegExp && pattern.test(line));
    result.push(label + (evidence ? ' · Review evidence · ' + evidence : ' · Unknown'));
  }
  const comparable = profile.floor && profile.basis === job.salaryBasis && job.salaryType === 'Employer-posted' && job.salaryMax;
  result.push('Pay · ' + (!comparable ? 'Unknown' : job.salaryMax < profile.floor ? 'Below floor' :
    job.salaryMin >= profile.floor ? 'Meets floor' : 'Confirm range'));
  result.push('Location · ' + (profile.location && profile.location === job.location ? job.location : 'Confirm location'));
  return result.join('\n');
}

export function changes(master, draft) {
  const lines = value => value.split('\n').filter(line => line.trim());
  const remaining = lines(master);
  const additions = [];
  for (const line of lines(draft)) {
    const index = remaining.indexOf(line);
    if (index < 0) additions.push('+ ' + line);
    else remaining.splice(index, 1);
  }
  return [...additions, ...remaining.map(line => '- ' + line)].join('\n') ||
    (master === draft ? 'No changes' : 'Order or spacing changed');
}
