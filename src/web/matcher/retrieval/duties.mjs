// A near title may be worth looking at if both parties describe the same
// action and object. This explains an Adjacent result. It never grants eligibility.
import { supportingRole, titleText } from '../matching/occupations.mjs';

const generic = new Set('this that their your more every other work role team business company have been different'.split(' '));
const boundary = /^(?:and|or|but|to|on|in|by|at|using|via|for|with|from|into|through|across|after|including|before|while|where|when|who|which|[.,;:!?])$/;
const delegated = /\b(?:not|never|avoid|kein\w*|nicht|recruit|recruiting|hire|hiring|supervise|delegate|teams? (?:who|that|to)|rather than)\b/i;
const tokens = s => titleText(s).match(/\p{L}{2,}|[.,;:!?]/gu) || [];

// Limit morphology to regular past/participle forms. No arbitrary prefix
// matches (e.g. data/database). Evidence retains both literal words.
function actionForm(word) {
  if (word.length < 6) return;
  if (word.endsWith('ied')) return word.slice(0,-3)+'y';
  if (!/(?:ed|ing)$/.test(word)) return;
  return word.replace(/(?:ed|ing)$/,'').replace(/([bdgmnprst])\1$/,'$1');
}

function performs(words, stem) {
  return words.findIndex(word=>word===stem || word===stem+'e' ||
    actionForm(word)===stem);
}

function objectsAfter(words,index) {
  const part = words.slice(index+1,index+6);
  const end = part.findIndex(t=>boundary.test(t));
  return end<0 ? part : part.slice(0,end);
}

export function dutyBridge(row, vacancy, profile) {
  const { match } = row;
  if (row.id !== vacancy.id || row.group !== 'Adjacent' || match.title.length < 2 ||
      ['mixed','different'].includes(match.level) || match.missing.length) return;
  const title = titleText(vacancy.occupation.quote);
  if (supportingRole(titleText(profile.target),title) &&
      !sharedHead(profile.target,title)) return;
  if (!profile.experience) return;
  const intent = new Set(tokens(profile.target));
  for (const sentence of profile.experience.split(/[.!?;\n]/)) {
    if (delegated.test(sentence)) continue;
    const history = tokens(sentence);
    for (const [i,word] of history.entries()) {
      const stem = actionForm(word);
      if (!stem || generic.has(stem) || intent.has(word)) continue;
      const objects = objectsAfter(history,i).filter(t=>t.length >= 4 && !generic.has(t) && !intent.has(t) && !actionForm(t));
      for (const span of vacancy.responsibilities) {
        if (delegated.test(span.quote)) continue;
        const task = tokens(span.quote);
        const j = performs(task,stem);
        if (j < 0 || ['with','for','the','their','our','your'].includes(task[j-1])) continue;
        const object = objectsAfter(task,j).find(t=>objects.includes(t));
        if (object) return { span, verb:task[j], object, cvVerb:word };
      }
    }
  }
}

// An explicit description of the applicant's role can precede the duties.
// Stop before any recognized section. Keep offsets into the original text.
function* introductions(v) {
  const starts = [...v.responsibilities,...v.qualifications]
    .map(s=>s.context).filter(h=>h?.field==='posting').map(h=>h.start);
  const post = v.source.posting;
  const end = Math.min(post.length, ...starts);
  for (const m of post.slice(0,end).matchAll(/(?:^|[.!?\n])\s*((?:As |Als )[^.!?\n]{1,450}(?:[.!?]|$))/gi)) {
    const quote = m[1];
    const start = m.index + m[0].length - quote.length;
    if (v.qualifications.some(q=>q.field==='posting' && q.start<start+quote.length && start<q.end)) continue;
    yield {field:'posting',start,end:start+quote.length,quote};
  }
}

// The employer can explicitly name the position in another language in
// the duties. Require the exact requested phrase and corroborating title
// terms. Mentions of colleagues, previous jobs or future paths don't count.
export function declaredRole(row, vacancy, profile) {
  const { match } = row;
  if (row.id !== vacancy.id || row.group !== 'Adjacent' ||
      !['aligned','open'].includes(match.level) || match.missing.length ||
      match.title.length < 2 || vacancy.mixedScope) return;
  const target = titleText(profile.target);
  const title = titleText(vacancy.occupation.quote);
  if (supportingRole(target,title) || /\b(manager|director|head|lead|assist(?:ant|enz)|leitung|leiter|trainee)\b/.test(title)) return;
  const exact = span => {
    const text = titleText(span.quote);
    const role = /^(?:as (?:an?|the) )([^,;:.]+),? you(?: will|['’]ll) /.exec(text)?.[1]
      ?? /^als (.+?) \p{L}+st du /u.exec(text)?.[1];
    return role === target && !/\b(?:may|might|could|previous|future|former|hypothetical|eventually|not|never|nicht|kein\w*|könntest)\b/.test(text);
  };
  return vacancy.responsibilities.find(exact) ?? [...introductions(vacancy)].find(exact);
}

// Require the same occupational noun plus a shared specialty. Do not
// borrow a job title from the department after a comma.
function sharedHead(target, title) {
  const wanted = tokens(target);
  const primary = tokens(title.split(/[,;|(/]/)[0]);
  const head = wanted.at(-1);
  if (wanted.length<3 || head!==primary.at(-1)) return false;
  const common = wanted.filter(t=>primary.includes(t) && !generic.has(t));
  return common.length>=2 && !supportingRole(common.join(' '),title);
}
