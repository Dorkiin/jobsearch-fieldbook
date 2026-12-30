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
  const match = /^https:\/\/(job-boards(?:\.eu)?\.greenhouse\.io)\/([a-zA-Z0-9_-]+)\/jobs\/(\d+)$/.exec(url);
  return match && { board: match[2], employer: match[1] + '/' + match[2] };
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
    (!spec || (spec.scope === 'job' ? row.url === url : posting(row.url).employer === posting(url)?.employer)));
  if (matches.length === 1 && matches[0].confirmed) return matches[0].value.trim();
}

export function greenhouseAnswer(rows, url, question) {
  if (!posting(url) || question.fields.length !== 1) return;
  const label = question.label.trim();
  const common = new Map([
    ['Please provide your LinkedIn profile', 'linkedin'], ['LinkedIn Profile', 'linkedin'],
    ['What is your availability?', 'availability']
  ]);
  const key = common.get(label) ?? scopedAnswers.find(s => s.label === label)?.key;
  if (!key) return;
  const value = answerFor(rows, key, url);
  const field = question.fields[0];
  if (!value) return;
  if (field.type === 'input_text' && !field.values?.length) return value;
  if (field.type === 'multi_value_single_select' && field.values?.some(option => option.label === value)) return value;
}
