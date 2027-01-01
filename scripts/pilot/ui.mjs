import { changes, qualify } from './model.mjs';

function add(parent, tag, text = '', className = '') {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  parent.append(node);
  return node;
}

function button(parent, text, action) {
  const node = add(parent, 'button', text, 'button secondary');
  node.type = 'button';
  node.onclick = action;
  return node;
}

function modal(title) {
  const dialog = document.createElement('dialog');
  document.body.append(dialog);
  dialog.style.cssText = 'padding:24px;max-height:88vh;overflow:auto;width:min(640px,95vw)';
  dialog.onclose = () => dialog.remove();
  add(dialog, 'h2', title);
  button(dialog, 'Cancel', () => dialog.close());
  dialog.showModal();
  return dialog;
}

function evidence(parent, title, text) {
  const details = add(parent, 'details');
  add(details, 'summary', title);
  add(details, 'p', text, 'paragraph').style.whiteSpace = 'pre-wrap';
}

function reviewPacket(store, job, master, execute, render, answerFor, route, confirmedQuestions) {
  const dialog = modal('Review & submit · Fictional sandbox');
  const profile = store.state.profile;
  const answers = () => confirmedQuestions(document.querySelector('#application-questions'));
  const snapshot = () => JSON.stringify([answers(),store.state.profile, store.state.jobs.find(j => j.id === job.id)]);
  const initial = snapshot();
  if (route) {
    add(dialog,'h3', job.company+' · '+job.role+' · #'+job.id);
    add(dialog,'p',job.location+' · Salary unknown');
    add(dialog,'p','Source · '+job.url);
    add(dialog,'p','Offline destination · https://greenhouse.invalid/replay/jobs/'+job.id);
    add(dialog,'p','Selected evidence only. Check full eligibility separately.');
    const matches = new Map();
    for (const term of route.skills) {
      const line = job.application.split('\n').find(text=>text.includes(term)) || 'Unknown';
      matches.set(line,[...(matches.get(line) ?? []),term]);
    }
    for (const [line,terms] of matches) add(dialog,'p',terms.join(', ')+' · '+line.replace(/^- /,''));
  } else {
    add(dialog, 'h3', job.company + ' · ' + job.role + ' · #101');
    add(dialog, 'p', 'Offline test destination · https://greenhouse.invalid/linden/jobs/101');
    add(dialog, 'p', job.location + ' · Hybrid · €88,000 to €102,000 base');
    add(dialog, 'p', job.mustHaves);
    add(dialog, 'p', qualify(profile, job, job.application)).style.whiteSpace = 'pre-wrap';
  }
  evidence(dialog, 'CV changes (+ added, - removed)', changes(master, job.application));
  evidence(dialog, 'Source evidence', profile.cv?.importSource || master);
  for (const [name, content] of [['resume.txt', job.application], ['cover_letter.txt', job.coverLetter]]) {
    if (!content) continue;
    add(dialog, 'h3', name);
    add(dialog, 'p', content).style.whiteSpace = 'pre-wrap';
  }
  const fields = {};
  if (route) {
    add(dialog,'h3','Confirmed answers');
    for (const control of route.controls.filter(c=>!c.manual)) {
      add(dialog,'p',control.label+' · '+(answers()?.[control.name] || 'Unanswered'));
    }
    if (route.controls.some(c=>c.manual)) {
      add(dialog,'h3','Manual step · simulation only');
      add(dialog,'p','No real notice is acknowledged. City and demographic choices are simulated locally.');
    }
    for (const control of route.controls.filter(c=>c.manual)) {
      const label = add(dialog,'label',control.label,'field');
      const input = add(label,control.choices.length ? 'select' : 'input');
      if (control.choices.length) for (const value of ['',...control.choices]) add(input,'option',value);
      input.name = control.name;
      input.required = true;
      fields[control.name] = input;
    }
  } else {
    for (const [key, label] of [['first_name', 'First name'], ['last_name', 'Last name'], ['email', 'Email']]) {
      const input = add(add(dialog, 'label', label, 'field'), 'input');
      input.type = key === 'email' ? 'email' : 'text';
      input.value = answerFor(profile.answers ?? [], key) ?? (key === 'email' ? profile.cv?.email || '' : '');
      input.required = true;
      fields[key] = input;
    }
    const hybrid = add(add(dialog, 'label', 'Can you work hybrid in Berlin?', 'field'), 'select');
    for (const option of ['', 'Yes', 'No']) add(hybrid, 'option', option);
    fields.hybrid = hybrid;
  }
  const check = add(add(dialog, 'label', 'I approve this exact application for the sandbox. ', 'practice-check'), 'input');
  check.type = 'checkbox';
  const status = add(dialog, 'p');
  status.setAttribute('role', 'status');
  const packet = () => JSON.stringify(route ? {id:job.id,company:job.company,role:job.role,url:job.url,
    resume:job.application,cover_letter:job.coverLetter || '',answers:{...answers(),...Object.fromEntries(Object.entries(fields).map(([k,v])=>[k,v.value]))}} : { id: job.id, company: job.company, role: job.role,
    resume: job.application, cover_letter: job.coverLetter || '', first_name: fields.first_name.value,
    last_name: fields.last_name.value, email: fields.email.value, hybrid: fields.hybrid.value });
  let approved = '';
  const send = button(dialog, 'Submit to sandbox', async () => {
    if (!approved || approved !== packet() || initial !== snapshot() || store.waiting) {
      status.textContent = 'Application changed. Close and review again.';
      send.disabled = true;
      return;
    }
    const payload = JSON.parse(approved);
    approved = '';
    for (const field of dialog.querySelectorAll('input,select,button')) {
      if (field instanceof HTMLInputElement || field instanceof HTMLSelectElement || field instanceof HTMLButtonElement) field.disabled = true;
    }
    dialog.oncancel = event => event.preventDefault();
    try {
      status.textContent = await execute(payload);
      if (status.textContent.startsWith('Confirmed ') && initial === snapshot()) {
        job.submitted = payload.resume;
        job.stage = 'Applied';
        job.sandboxReceipt = status.textContent;
        if (!store.persist()) status.textContent += ' · Tracker save failed.';
        render();
      }
    } catch { status.textContent = 'Status uncertain. Check the receipt. Do not retry.'; }
    dialog.oncancel = null;
    button(dialog, 'Close', () => dialog.close());
  });
  send.disabled = true;
  dialog.oninput = event => {
    const ready = (route ? route.controls.every(c=>c.manual || !c.required || answers()?.[c.name]) : fields.hybrid.value === 'Yes') && Object.values(fields).every(field => field.value.trim() && field.checkValidity());
    if (event.target !== check || !ready) check.checked = false;
    approved = check.checked ? packet() : '';
    send.disabled = !approved;
    status.textContent = fields.hybrid?.value === 'No' ? 'Hybrid requirement unmet. Continue manually.' :
      ready ? '' : 'Complete all answers before approval.';
  };
}

export function mount(store, render, master, execute, reference, answerFor, confirmedQuestions) {
  const banner = add(document.body, 'div', 'Fictional sandbox · No employer connection');
  banner.style.cssText = 'position:fixed;bottom:0;right:0;background:#ffe48b;color:#222;padding:4px 12px;z-index:10;pointer-events:none';
  const root = document.querySelector('#app');
  new MutationObserver(() => {
    const form = root.querySelector('#submitted-form');
    if (!(form instanceof HTMLFormElement) || form.querySelector('[data-pilot]')) return;
    const job = store.state.jobs.find(j => j.id === form.dataset.vacancy);
    if (Array.isArray(reference) && !job?.sandboxReceipt && !confirmedQuestions(root.querySelector('#application-questions'))) return;
    const section = document.createElement('section');
    section.dataset.pilot = '1';
    form.prepend(section);
    const route = Array.isArray(reference) ? reference.find(r=>r.job.id===job?.id) : null;
    const target = route?.job ?? reference;
    if (store.mode !== 'personal' || !job || ['company','role','id','location','arrangement','mustHaves','salaryMin','salaryMax','salaryType','salaryBasis','url','open'].some(k => job[k] !== target[k])) {
      add(section, 'p', 'Unsupported route. Continue manually.');
    } else if (job.sandboxReceipt) add(section, 'p', job.sandboxReceipt);
    else if (!job.application?.trim() || job.claimChecked !== true || !['Saved','Shortlisted'].includes(job.stage)) {
      add(section, 'p', 'A reviewed draft is required for sandbox submission.');
    } else button(section, 'Review & submit in sandbox', () => reviewPacket(store, job, master(store.state.profile), execute, render, answerFor, route, confirmedQuestions));
  }).observe(root, { childList: true, subtree: true });
}

export function privacy(store, endSession) {
  function controls() {
    const dialog = modal('Local test session');
    add(dialog,'p','Use fictional details only. Do not enter real names, contact details or sensitive information.');
    add(dialog,'p','Your CV, edits, tracker and recovery copies stay in this temporary browser. The fictional employer runs on this computer. No live jobs, cloud AI or employer submissions.');
    add(dialog,'p','Review and correct fields in My CV. Closing the session clears the workspace and mock receipts. Exported files, source documents and clipboard copies remain under your control.');
    button(dialog,'Continue',()=>dialog.close());
    button(dialog,'Export active workspace',()=>{
      if (!store.state || !store.flushChanges()) {
        add(dialog,'p','Save failed. Copy your edits before closing.');
        return;
      }
      const file = new Blob([JSON.stringify(store.state,null,2)],{type:'application/json'});
      const link = document.createElement('a');
      link.href = URL.createObjectURL(file);
      link.download = 'matchmappe-workspace.json';
      link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),1000);
    });
    button(dialog,'Erase and close',()=>{
      if (confirm('Erase this entire session including drafts, backups and mock receipts?')) endSession();
    });
  }
  const root = document.querySelector('#app');
  new MutationObserver(()=>{
    const nav = root.querySelector('nav');
    if (!nav || nav.querySelector('[data-privacy]')) return;
    nav.querySelector('[data-view=discover]')?.remove();
    button(nav,'Privacy',controls).dataset.privacy = '';
  }).observe(root,{childList:true});
  document.addEventListener('click',event=>{
    if (event.target instanceof Element && event.target.closest('a:not([download]):not([href^="#"]),[data-view=discover]')) {
      event.preventDefault();
      event.stopImmediatePropagation();
      controls();
    }
  },true);
  if (!sessionStorage.getItem('noticeShown')) {
    controls();
    sessionStorage.setItem('noticeShown','yes');
  }
}
