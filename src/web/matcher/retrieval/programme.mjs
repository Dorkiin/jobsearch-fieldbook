// An education programme can occupy 40 hours a week. Workload alone does
// not establish interest in studying or eligibility for admission.
const course = /^(?:\s*(?:20\d\d|[([][mwfdx/]+[)\]])\s*[-:–]?\s*)?(duales studium|dual[- ]study(?: program(?:me)?)?|duale ausbildung)\b/iu;
const administration = /^\s*(?:programme? )?(?:manager|coordinator|administrator|recruiter|koordinator\w*|betreuer\w*)\b/i;

export function studyProgramme(role) {
  const match = course.exec(role.trimStart());
  if (!match || administration.test(role.trimStart().slice(match[0].length))) return;
  const quote = match[1];
  const start = role.indexOf(quote);
  return { field:'role', start, end:start + quote.length, quote };
}
