// Remove repeated employment labels only when the separately selected
// schedule confirms their meaning. Never rewrite a contradictory preference.
const forms = new Map([
  ['Internship', '(?:internship|intern|praktikum|praktikant(?:in)?)'],
  ['Working student', '(?:working student|werkstudent(?:in)?|werkstudierende(?:r)?)'],
  ['Full-time', '(?:full[ -]?time|vollzeit)'],
  ['Part-time', '(?:part[ -]?time|teilzeit)'],
]);

export function occupationQuery(profile) {
  const pattern = forms.get(profile.employment);
  if (!pattern) return profile;
  // A parenthesized schedule is independent of the job noun, including
  // titles such as "Programme Manager (Part-time)". Match the whole tag.
  const bracket = new RegExp('\\s+\\(\\s*'+pattern+'\\s*\\)(?=\\s*(?:\\((?:[mwf]/[mwf](?:/[dx])?|all genders)\\))?$)','i');
  const cleaned = profile.target.trim().replace(bracket,'').trim();
  if (cleaned!==profile.target.trim() && /\p{L}{3}/u.test(cleaned)) return {...profile,target:cleaned};
  const query = profile.target.trim().replace(/([a-zäöü])[:*/]in\b/gi,'$1in');
  if (/\b(?:coordinator|manager|administrator|recruiter|betreuer\w*)\b/i.test(query)) return profile;
  const prefix = new RegExp('^'+pattern+'(?:\\s*[-–:|]\\s*|\\s+)(?:(?:im bereich|in|als|für)\\s+)?','i');
  const suffix = new RegExp('(?:\\s*[-–:|]\\s*|\\s+)'+pattern+'$','i');
  const target = query.replace(prefix,'').replace(suffix,'').trim();
  if (target===query || !/\p{L}{3}/u.test(target)) return profile;
  return { ...profile,target };
}

// An internship target can name an activity while the employer names the
// practitioner. Match only a full, scoped title, never a freestanding stem.
const practitioners = new Map([
  ['development','developer'], ['analysis','analyst'], ['design','designer'],
  ['research','researcher'], ['testing','tester'], ['accounting','accountant'],
  ['planning','planner'], ['translation','translator'], ['editing','editor'],
]);

export function placementTitle(target, heading, employment) {
  if (employment !== 'Internship' && employment !== 'Working student') return;
  const activity = target.split(' ').at(-1);
  const practitioner = practitioners.get(activity);
  if (!practitioner || target === activity) return;
  const alternative = target.slice(0,-activity.length) + practitioner;
  const primary = heading.split(/[,;|(/]/)[0].trim()
    .replace(/^(?:intern(?:ship)?|working student) (?:in )?/, '')
    .replace(/ (?:intern(?:ship)?|working student)(?: \d{4}(?: \d+ months?)?)?$/, '');
  if (primary === alternative) return alternative;
}
