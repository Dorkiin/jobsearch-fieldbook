import { titleText } from '../matching/occupations.mjs';
import { cautiousEligibility } from './safety.mjs';
import { placementTitle } from './query.mjs';
import { relevance } from '../matching/shadow.mjs';

// An explicit suffix separator is evidence for both forms. Avoid stripping
// "in" from arbitrary words such as admin, domain or Berlin.
function markedForms(text) {
  const forms = new Set();
  for (const [,stem] of text.normalize('NFKC').toLowerCase().matchAll(/([\p{L}]{4,})[:*/]in\b/gu)) {
    if (/(?:er|ist|ent|ant|or|eur|at)$/.test(stem)) forms.add(stem);
  }
  return forms;
}
const words = /[\p{L}\d+#]+/gu;
const spell = s => s.replaceAll('ä','ae').replaceAll('ö','oe').replaceAll('ü','ue').replaceAll('ß','ss');

// Compare two attested spellings. Never form a stem by stripping 's' from
// all tokens (e.g. business, analysis, operations, C++ identifiers).
function alternate(a,b,compound) {
  if (spell(a) === spell(b)) return true;
  if (!compound) return false;
  const [short,long] = a.length < b.length ? [a,b] : [b,a];
  return /^[a-z]{4,}$/.test(short) && !/(?:s|is|us)$/.test(short) && long === short + 's';
}

// German job nouns may be presented as one word, a hyphenated pair or
// a feminine form. Require the exact same domain and occupational ending.
// Compare only adjacent title words. Never interpret a trailing "in" alone.
const ending = /^(.*?)(ingenieur|entwickler|techniker|manager|leiter|koordinator|berater|mitarbeiter|analyst|assistent|spezialist|buchhalter)(?:in)?$/u;
function noun(text) {
  const match=ending.exec(text);
  if (!match || !/^\p{L}{4,}$/u.test(match[1])) return;
  return match[1]+match[2];
}

function pairedNoun(target,title) {
  const prefix=target.match(/^(?:(?:junior|senior|graduate|trainee|principal|staff|lead|berufseinsteiger) )?/)?.[0] || '';
  const wanted=target.slice(prefix.length);
  if (!/^\p{L}+(?: \p{L}+)?$/u.test(wanted)) return;
  if (wanted.includes(' ') && ending.exec(wanted.split(' ')[1])?.[1]!=='') return;
  const key=noun(wanted.replace(' ',''));
  if (!key) return;
  const forms=new Set();
  for (const part of title.split(/[,;|/()]/)) {
    const tokens=part.trim().split(' ');
    for (const [i,word] of tokens.entries()) {
      if (noun(word)===key) forms.add(word);
      if (tokens[i+1] && ending.exec(tokens[i+1])?.[1]==='' && noun(word+tokens[i+1])===key) {
        forms.add(word+' '+tokens[i+1]);
      }
    }
  }
  if (forms.size===1) return prefix+[...forms][0];
}

// Compare complete specialties, never a partial word from the department.
// The same software job can name its technology before or after the role.
const softwareHead=/(?:^| )(?:software ?)?(?:engineer|developer|entwickler(?:in)?|ingenieur(?:in)?)(?=$| )/;
const levelPrefix=/^(?:junior|senior|jr|sr|graduate|principal|staff) /;
function specialty(title) {
  const role=title.replace(levelPrefix,'');
  const head=softwareHead.exec(role);
  if (!head) return;
  const before=role.slice(0,head.index);
  const after=role.slice(head.index+head[0].length).trim();
  const field=before || after.replace(/^mobile \((ios|android)\)$/,'$1');
  if (before && after || !/^(?:front ?end|back ?end|full ?stack|ios|android)$/.test(field)) return;
  return {role,field:field.replace(' ','')};
}

function specialtyTitle(target,source) {
  const request=specialty(target);
  if (!request || /\b(?:support|manager|management|relations|coach|recruit\w*|trainer|advocate|evangelist)\b/i.test(source)) return;
  const primary=titleText(source.split(/[,;|]|\s+[\p{Pd}]\s+(?!mobile \((?:ios|android)\))/iu)[0])
    .replace(/^\(senior\) /,'senior ').replace(/ (?:i{1,3}|iv|v)$/,'')
    .replace(/ \((?:m\/[fw]\/[dx]|all genders)\)$/,'');
  const offered=specialty(primary);
  if (offered?.field===request.field) return (levelPrefix.exec(target)?.[0]||'')+offered.role;
}

// Occupation-first and specialty-first titles are common in both languages.
// Preserve the complete domain. A second profession makes the order
// consequential, for example Manager Assistant versus Assistant Manager.
const headWord=/^(manager|specialist|analyst|architect|engineer|supervisor|coordinator|fachkraft|leiter|bereichsleiter|spezialist|ingenieur|entwickler|techniker|koordinator|berater)(?:in)?$/;
function occupationParts(text) {
  const role=text.replace(levelPrefix,'');
  const words=role.split(' ');
  if (words.length===1) {
    const compound=ending.exec(role);
    if (!compound || compound[1].length<4) return;
    return {role,head:compound[2],domain:compound[1]};
  }
  const left=headWord.exec(words[0]),right=headWord.exec(words.at(-1));
  if (!!left===!!right) return;
  const terms=left ? words.slice(1) : words.slice(0,-1);
  if (left && /^(?:for|of|in|für|im|des|der)$/.test(terms[0])) terms.shift();
  if (terms.length<1 || terms.length>3 || terms.some(t=>!/^\p{L}{3,}$/u.test(t) ||
      headWord.test(t) || /^(?:assistant|assistenz|recruiter|director|lead|coach|trainer|intern|junior|senior|staff|team)$/.test(t))) return;
  return {role,head:(left||right)[1],domain:terms.join(' ')};
}

function reorderedTitle(target,source) {
  const requested=occupationParts(target);
  if (!requested) return;
  const primary=titleText(source.split(/[,;|]|\s+\p{Pd}\s+/u)[0]).replace(/ \((?:m\/[fw]\/[dx]|all genders)\)$/,'');
  const offered=occupationParts(primary);
  if (!offered || offered.head!==requested.head || requested.domain!==offered.domain) return;
  return (levelPrefix.exec(target)?.[0]||'')+offered.role;
}

// Re-evaluate the *whole* target through the locked matcher, retaining its
// specialty and seniority guards. Neither a duty nor a credential can supply
// an alternative title. Return proposals separately, with original evidence.
export function titleProposal(v, profile, answers = {}) {
  const title = titleText(v.occupation.quote).match(words) || [];
  const target = titleText(profile.target);
  const compound = (target.match(words) || []).length > 1;
  const sourceForms = markedForms(v.occupation.quote);
  const targetForms = markedForms(profile.target);
  const expanded = placementTitle(target,titleText(v.occupation.quote),profile.employment) ??
    specialtyTitle(target,v.occupation.quote) ??
    reorderedTitle(target,v.occupation.quote) ??
    pairedNoun(target,titleText(v.occupation.quote)) ?? target.replace(words, token => {
    if (title.includes(token)) return token;
    if (sourceForms.has(token) && title.includes(token+'in')) return token+'in';
    if (token.endsWith('in') && targetForms.has(token.slice(0,-2)) && title.includes(token.slice(0,-2))) {
      return token.slice(0,-2);
    }
    const substitutions = new Set(title.filter(t => alternate(token,t,compound)));
    return substitutions.size === 1 ? [...substitutions][0] : token;
  });
  if (expanded === target || relevance(v,profile).strong) return;
  const match = relevance(v, { ...profile, target:expanded });
  if (!match.strong) return;
  const assessment = cautiousEligibility(v,profile,answers);
  if (assessment.status === 'conflicting') return;
  return { id:v.id, evidence:v.occupation, expanded, match, assessment, group:'Review' };
}
