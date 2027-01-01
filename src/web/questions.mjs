import { contactDefaults, rehearse } from './rehearsal.mjs';
import { confirmDecision } from './decision-dialog.mjs';
import { plainText } from '../domain/listings.mjs';
import { answerFor, applicationQuestions, posting, validAnswer } from '../domain/answers.mjs';

// Session-only answers belong to one in-memory job. Never serialize them into the tracker.
const temporary = new WeakMap();
const reviewed = new WeakMap();
export function confirmedQuestions(panel) {
  return reviewed.get(panel);
}

export async function showQuestions(panel, job, profile, save) {
  const url = job.url;
  const {board, id, url: canonical} = posting(url);
  let result, data;
  try {
    const response = await fetch(`https://boards-api.greenhouse.io/v1/boards/${board}/jobs/${id}?questions=true`, {
      credentials:'omit', referrerPolicy:'no-referrer', redirect:'error', signal:AbortSignal.timeout(12000)
    });
    if (!response.ok) throw Error('Unavailable');
    data = await response.json();
    result = applicationQuestions(url,data);
  } catch {
    panel.textContent = 'Could not verify the questions. Check the employer posting or ';
    const retry = document.createElement('button');
    retry.className = 'button text-button';
    retry.textContent = 'Try again';
    retry.onclick = () => {
      panel.textContent = 'Checking questions…';
      void showQuestions(panel,job,profile,save);
    };
    panel.append(retry);
    return;
  }
  if (!panel.isConnected || job.url !== url) return;
  const previous = temporary.get(job);
  const once = previous?.profile === profile ? previous.answers : new Map();
  temporary.set(job,{profile,answers:once});
  const {plans,manual} = result;
  panel.innerHTML = `<h3>Application questions</h3>
    <p class="muted">Answers stay in this browser. Unremembered answers clear on reload. Nothing is sent to the employer.</p>
    <p role="status"></p>
    <button class="button primary" type="button" data-rehearse disabled>Preview Greenhouse form</button><div data-prompts></div>
    <details data-optional><summary>Optional questions</summary></details>
    <details><summary>Review answers</summary><dl class="answer-summary"></dl>
    <p>Manage remembered answers in My CV → Application answers.</p></details>`;
  const prompts = panel.querySelector('[data-prompts]');
  const optional = panel.querySelector('[data-optional]');
  const summary = panel.querySelector('dl');
  if (manual.length) {
    const heading = document.createElement('h4');
    heading.textContent = 'Check on the employer’s form';
    const list = document.createElement('ul');
    for (const label of manual) {
      const item = document.createElement('li');
      item.textContent = label;
      list.append(item);
    }
    panel.append(heading,list);
  }
  const preview=panel.querySelector('[data-rehearse]');
  const hints=contactDefaults(profile);
  preview.onclick=()=>{
    if (!preview.disabled && panel.isConnected && job.url===url)
      rehearse(panel,job,profile,data,plans,reviewed.get(panel));
  };
  const forms = new Map();
  function refresh() {
    const answers = {};
    summary.replaceChildren();
    let remaining = 0;
    for (const plan of plans) {
      const {key,signature,label,choices,name} = plan;
      const saved = key && answerFor(profile.answers ?? [],key,url);
      const value = once.get(signature) ?? saved;
      if (!value || (choices.length && !choices.includes(value))) {
        if (plan.required) remaining++;
        if (!forms.has(plan)) {
          const form = questionForm(plan);
          forms.set(plan,form);
          (plan.required ? prompts : optional).append(form);
        }
        continue;
      }
      forms.get(plan)?.remove();
      forms.delete(plan);
      answers[name] = value;
      const title = document.createElement('dt');
      title.textContent = label;
      const answer = document.createElement('dd');
      answer.dataset.field = name;
      answer.textContent = value;
      summary.append(title,answer);
      if (once.has(signature)) {
        const change = document.createElement('button');
        change.className = 'button text-button';
        change.textContent = 'Change answer';
        change.onclick = () => {
          once.delete(signature);
          refresh();
          forms.get(plan)?.querySelector('[name=value]').focus();
        };
        summary.append(change);
      }
    }
    optional.hidden = !optional.querySelector('form');
    panel.querySelector('[role=status]').textContent = remaining
      ? remaining + ' required ' + (remaining === 1 ? 'answer' : 'answers') + ' left in Matchmappe.'
      : 'Preview your answers and check any remaining steps.';
    preview.disabled=!!remaining || !data.company_name || !data.title;
    summary.parentElement.hidden = !summary.childElementCount;
    reviewed.set(panel,Object.freeze(answers));
  }
  function questionForm(plan) {
    const {key,label,choices,scope,signature} = plan;
    const form = document.createElement('form');
    form.autocomplete = 'off';
    form.dataset.question = plan.name;
    form.innerHTML = '<label class="field"></label><button class="button secondary">Confirm answer</button>';
    const field = form.querySelector('label');
    field.textContent = label + (plan.required ? '' : ' (optional)');
    const control = choices.length ? document.createElement('select') :
      plan.type === 'textarea' ? document.createElement('textarea') : document.createElement('input');
    if (control instanceof HTMLSelectElement) {
      control.add(new Option('Choose an answer',''));
      for (const option of choices) control.add(new Option(option,option));
    } else if (control instanceof HTMLInputElement) {
      control.type = plan.type;
      control.maxLength = 300;
    }
    const description=data.questions.find(q=>q.fields[0].name===plan.name)?.description;
    if (description) {
      const help=document.createElement('small');
      help.textContent=plainText(description);
      field.append(help);
    }
    const rows = key ? profile.answers?.filter(row => !row.url && row.key === key) : [];
    const stored = rows?.length === 1 && !rows[0].confirmed ? rows[0] : undefined;
    if (key && (stored?.value || hints[key]) && !choices.length) {
      control.value=stored?.value ?? hints[key];
      const hint=document.createElement('small');
      hint.textContent=stored ? 'Prefilled from your answers · Review before confirming' : 'Prefilled from your CV · Review before confirming';
      control.addEventListener('input', () => hint.remove(), { once:true });
      field.append(hint);
    }
    control.name = 'value';
    control.required = true;
    field.append(control);
    const remember = document.createElement('input');
    remember.type = 'checkbox';
    if (key) {
      const option = document.createElement('label');
      const where = scope === 'profile' ? 'across applications' : scope === 'job' ? 'for this vacancy' : 'for ' + board;
      option.append(remember,' Remember ' + where);
      field.after(option);
    }
    form.onsubmit = async event => {
      event.preventDefault();
      event.stopPropagation();
      const value = control.value.trim();
      if (!value || !panel.isConnected || job.url !== url || (choices.length && !choices.includes(value))) return;
      if (key && remember.checked) {
        const row = {key,value,url:scope === 'profile' ? '' : canonical,confirmed:true};
        if (!validAnswer(row)) return;
        const rows = profile.answers ?? [];
        const existing = rows.filter(r => r.key === key && (scope === 'employer'
          ? posting(r.url).employer === posting(url).employer : scope === 'job' ? posting(r.url)?.url === canonical : r.url === row.url));
        if (existing.length && !await confirmDecision('Replace the saved answer?',
          'Matchmappe will use this answer for future applications in the same scope.', 'Replace answer')) return;
        if (!panel.isConnected || job.url !== url || (profile.answers ?? rows) !== rows) return;
        if (!save([...rows.filter(r => !existing.includes(r)),row])) return;
      } else once.set(signature,value);
      refresh();
      panel.querySelector('form:not(details:not([open]) form) [name=value]')?.focus();
    };
    return form;
  }
  refresh();
}
