import { applicationQuestions } from '../../src/domain/answers.mjs';

export const url = 'https://job-boards.greenhouse.io/autoscout24/jobs/8218278003';
export const keys = ['first_name','last_name','email','phone','linkedin','relocation','office','salary','acknowledgement'];
export function fields(job) {
  const {plans,manual} = applicationQuestions(url,job);
  const notice = job.questions.find(q=>q.label === 'GDPR notice acknowledgement');
  if (job.title !== 'Expert Data Analyst (m/f/d)' || manual.length !== 1 || !notice ||
    notice.fields.length !== 1 || notice.fields[0].type !== 'multi_value_single_select' ||
    notice.fields[0].values?.length !== 1 || notice.fields[0].values[0].label !== 'I confirm' ||
    !/^question_\d+$/.test(notice.fields[0].name) || !notice.required ||
    !notice.description?.includes('https://www.autoscout24.com/company/dataprotection-application/') ||
    job.questions.length !== 11 || !job.questions.some(q=>q.required && q.fields[0].name==='resume' && q.fields[0].type==='input_file') ||
    !job.questions.some(q=>!q.required && q.fields[0].name==='cover_letter') ||
    plans.length !== keys.length || plans.some(p=>!p.required) ||
    keys.slice(0,-1).some(key=>!plans.some(p=>p.key===key))) throw Error('Form changed. Review manually.');
  plans.push({scope:'session',signature:JSON.stringify(notice),required:true,key:'acknowledgement',name:notice.fields[0].name,label:notice.label,choices:['I confirm'],type:'text'});
  return plans;
}

export function mapLabels(plans, labels) {
  const publicFields = plans.filter(p=>p.key !== 'country');
  if (!Array.isArray(labels) || labels.length !== publicFields.length ||
    labels.some((label,i)=>label !== publicFields[i].key)) return;
  return [...publicFields.map((p,i)=>({...p,key:labels[i]})),plans.find(p=>p.key==='country')];
}
