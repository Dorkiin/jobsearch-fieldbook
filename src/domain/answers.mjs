import { canonicalUrl } from '../domain/matchmappe.mjs';

// Only exact questions with a defined scope can consume a confirmed answer.
const yesNo = ['Yes', 'No'];
export const basicAnswers = [
  ['first_name', 'First name'], ['last_name', 'Last name'], ['email', 'Email', 'email'],
  ['country', 'Phone country'], ['phone', 'National phone number', 'tel'],
  ['city', 'City'], ['linkedin', 'LinkedIn profile', 'url'], ['availability', 'Availability']
];

export const scopedAnswers = [
  { key: 'salary', label: 'What is your annual gross salary expectation?', scope: 'job' },
  { key: 'desired', label: 'What is your desired salary?', scope: 'job' },
  { key: 'relocation', label: 'Are you open to relocating or do you live close by already?', scope: 'job', options: yesNo },
  { key: 'office', label: 'Our New Ways of Working require weekly office attendance. Are you open to coming to the office up to 3 times a week?', scope: 'job', options: yesNo },
  { key: 'source', label: 'How did you find this position?', scope: 'job' },
  { key: 'heard', label: 'How did you first hear about Planet before applying for this position?', scope: 'employer', board: 'planetlabs' },
  { key: 'previous', label: 'Have you previously worked for Planet or any Planet subsidiary?', scope: 'employer', board: 'planetlabs', options: yesNo },
  { key: 'rights', label: 'Do you have the right to reside and work in the member states of the European Union, including UK?', scope: 'employer', board: 'planetlabs',
    options: ['Yes, both in the European Union and UK.', 'Only in the European Union.', 'Only in the UK.', 'No, I have no right to reside and work in any of the above mentioned places.'] }
];

export function posting(url) {
  const match = /^(https:\/\/(job-boards(?:\.eu)?\.greenhouse\.io)\/([a-zA-Z0-9_-]+)\/jobs\/(\d+))(?:\?gh_jid=(\d+))?$/.exec(canonicalUrl(url));
  if (!match || (match[5] && match[5] !== match[4])) return null;
  return { url: match[1], board: match[3], employer: match[2] + '/' + match[3], id: match[4] };
}

export function validAnswer(row) {
  if (typeof row?.value !== 'string' || row.value.length > 300 || typeof row.confirmed !== 'boolean'
    || typeof row.url !== 'string' || (row.confirmed && !row.value.trim())) return false;
  const spec = scopedAnswers.find(s => s.key === row.key);
  if (!spec) return !row.url && basicAnswers.some(([key]) => key === row.key);
  const target = posting(row.url);
  return !!target && (!spec.board || spec.board === target.board)
    && (!row.value || !spec.options || spec.options.includes(row.value));
}

export function answerFor(rows, key, url = '') {
  const spec = scopedAnswers.find(s => s.key === key);
  const matches = rows.filter(row => row.key === key && validAnswer(row) &&
    (!spec || (spec.scope === 'job' ? posting(row.url).url === posting(url)?.url : posting(row.url).employer === posting(url)?.employer)));
  if (matches.length === 1 && matches[0].confirmed) return matches[0].value.trim();
}

const common = new Map([
    ['Vorname','first_name'], ['Nachname','last_name'], ['E-Mail','email'], ['Telefon','phone'],
    ['First Name','first_name'], ['Last Name','last_name'], ['Email','email'], ['Phone','phone'],
    ['Please provide your LinkedIn profile', 'linkedin'], ['LinkedIn Profile', 'linkedin'],
    ['What is your availability?', 'availability']
  ]);
export function questionPlan(url, question) {
  const target = posting(url);
  if (!target || question.fields.length !== 1) return;
  const field = question.fields[0];
  const label = question.label.trim();
  const choices = (field.values ?? []).map(option => option.label);
  if (!label || choices.some(v => typeof v !== 'string' || !v.trim()) || new Set(choices).size !== choices.length) return;
  if (field.type === 'multi_value_single_select' ? !choices.length :
    !['input_text','textarea'].includes(field.type) || choices.length) return;
  const spec = scopedAnswers.find(s => s.label === label && (!s.board || s.board === target.board));
  const key = common.get(label) ?? spec?.key;
  const standard = ['first_name','last_name','email','phone'].includes(key);
  if (standard && field.name !== key) return;
  if (field.name && !standard && !/^question_\d+$/.test(field.name) && field.name !== 'preferred_name') return;
  if (key && (spec?.options || ['heard','source'].includes(key) ? !choices.length : field.type !== 'input_text')) return;
  if (spec?.options && choices.some(v => !spec.options.includes(v))) return;
  if (/acknowledg|gdpr|privacy notice|terms and conditions/i.test(label) || (!key && choices.length === 1)) return;
  const scope = spec?.scope ?? (key ? 'profile' : 'session');
  const signature = JSON.stringify([url,field.name,label,field.type,choices]);
  return {label, choices, key, scope, signature, name:field.name, required:question.required,
    type:field.type === 'textarea' ? 'textarea' : basicAnswers.find(([id]) => id === key)?.[2] ?? 'text'};
}

export function greenhouseAnswer(rows, url, question) {
  const plan = questionPlan(url,question);
  if (!plan?.key) return;
  const value = answerFor(rows, plan.key, url);
  if (value && (!plan.choices.length || plan.choices.includes(value))) return value;
}

export function applicationQuestions(url, data) {
  const target = posting(url);
  if (!target || target.url !== posting(data.absolute_url)?.url ||
      (data.id != null && String(data.id) !== target.id) || !data.questions?.length)
    throw Error('Wrong posting');
  url = target.url;
  const plans = [], manual = [], names = new Set();
  for (const q of data.questions) {
    const name = q.fields[0].name;
    if (!name || names.has(name)) throw Error('Ambiguous question');
    names.add(name);
    if (['resume','cover_letter'].includes(name)) continue;
    const plan = questionPlan(url,q);
    if (plan) plans.push(plan);
    else manual.push(q.label);
    if (name === 'phone') plans.push({key:'country',label:'Phone country',name:'country',scope:'profile',
      signature:JSON.stringify([url,'country']),choices:[],type:'text',required:q.required});
  }
  if (data.location_questions?.length) manual.push('Select your city from the employer’s location suggestions.');
  for (const q of data.demographic_questions?.questions ?? []) manual.push(q.label);
  return {plans,manual};
}
