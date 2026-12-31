import { classification } from './cv-assist.mjs';
import { fragmentsFor, mapCv, groundedRoles, spanLabels } from '../domain/import-cv.mjs';

export const samples = {demo1: 'Robin Example\nrobin@example.invalid\nExperience\nAnalyst / 2020 / Vela AG\nBuilt dashboards.\nEducation\nBA History | Example College | 2019',
  demo2:'Lina Sample\nlina@example.invalid\nExperience\nDesigner / 2021 / Delta GmbH\nDesigned icons.\nEducation\nBA Art | Sample College | 2018'
};
// Each clause is independently true. The model may only change their order.
export const bullets = {
  sql01: {clauses:['Gave four teams weekly reports','Built SQL models for order tracking'],focus:'SQL modelling'},
  art02: {clauses:['Maintained a shared icon library','Designed 24 accessible navigation icons'],focus:'Accessible navigation design'}
};
export function bulletText(id, first=0) {
  const {clauses}=bullets[id];
  return clauses[first]+' and '+clauses[1-first].toLowerCase().replace('sql','SQL')+'.';
}
const model = 'mistral-small-2603';
export async function suggest(key,signal,send=fetch,id='demo1') {
  const bullet = bullets[id];
  if (bullet) {
    const format = {type:'object',additionalProperties:false,required:['first'],properties:{
      first:{type:'string',enum:['0','1','unknown']}
    }};
    const messages = [
      {role:'system',content:'Choose which clause should lead this CV bullet for the given focus. Return its zero-based index as a string. Use unknown if unclear.'},
      {role:'user',content:JSON.stringify({focus:bullet.focus,clauses:bullet.clauses})}
    ];
    const {value:output} = await complete(key,signal,send,messages,format,'bullet_order');
    if(output.first==='unknown'||output.first==='0') return {status:'abstain',edits:[]};
    if(output.first!=='1') throw Error();
    return {status:'suggest',edits:[{start:0,end:bulletText(id).length,replacement:bulletText(id,1),evidenceIds:['original']}]};
  }
  const spans = fragmentsFor(mapCv(samples[id],()=>0).pending);
  const {messages,format} = classification(spans.map(f=>f.text),spans.map(f=>f.index));
  const {value:output,usage}=await complete(key,signal,send,messages,format,'cv_spans');
  if (Object.keys(output).length!==1) throw Error();
  const labels = spanLabels(spans,output.references);
  groundedRoles(spans,labels,()=>0);
  if(labels.join()!=='title,date,employer,achievement') throw Error();
  return {references:output.references.map(({span,label})=>({span,label})),
    inputTokens:usage?.prompt_tokens ?? null,outputTokens:usage?.completion_tokens ?? null};
}

async function complete(key,signal,send,messages,format,name) {
  const body = JSON.stringify({model,temperature:0,max_tokens:256,messages,
    response_format:{type:'json_schema',json_schema:{name,strict:true,schema:format}}});

  // No caller-provided content, model, tools, URLs or credentials enter this payload.
  const result = await send('https://api.eu.mistral.ai/v1/chat/completions',{
    method:'POST',redirect:'error',signal,body,
    headers:{'Content-Type':'application/json',Authorization:'Bearer '+key}
  });
  if (!result.ok) throw Error();
  const data = await result.json();
  if (data.model!==model || data.choices[0].finish_reason!=='stop') throw Error();
  const output = JSON.parse(data.choices[0].message.content);
  if (Object.keys(output).length!==1 || !Object.hasOwn(output,format.required[0])) throw Error();
  return {value:output,usage:data.usage};
}

// One free staging instance. Charge attempts before I/O, including failures.
export function allowance() {
  let attempts = [];
  return now => {
    attempts = attempts.filter(time=>now-time<86400000);
    if (attempts.length >= 4) return 'budget';
    if (now-attempts.at(-1)<15000) return 'wait';
    attempts.push(now);
    return null;
  };
}
const reserve = allowance();
export async function syntheticRoute(req,res,origin) {
  const end = (code,content={})=>{
    console.log('Synthetic assist status',code);
    res.writeHead(code,{'Content-Type':'application/json'}).end(JSON.stringify(content));
  };
  if(req.method!=='POST'||req.headers.origin!==origin||req.headers['content-type']!=='application/json'
    ||req.headers['content-length']!=='34'||req.headers['transfer-encoding']) return end(403);
  let input='';
  for await (const chunk of req) input+=chunk;
  const id = Object.keys(req.url==='/api/bullet-assist'?bullets:samples).find(fixture=>input===JSON.stringify({consent:true,fixture}));
  if(!id) return end(400);
  const key=process.env.MISTRAL_API_KEY;
  if(process.env.FIELDBOOK_SYNTHETIC_AI!=='enabled'||!key) return end(503);
  const reason=reserve(Date.now());
  if(reason) return end(429,{reason});
  const controller=new AbortController();
  res.once('close',()=>controller.abort());
  try {
    end(200,await suggest(key,AbortSignal.any([controller.signal,AbortSignal.timeout(55000)]),fetch,id));
  } catch {end(503);}
}