import { classification } from './cv-assist.mjs';
import { fragmentsFor, mapCv, groundedRoles, spanLabels } from '../domain/import-cv.mjs';

export const fixture = 'Robin Example\nrobin@example.invalid\nExperience\nAnalyst / 2020 / Vela AG\nBuilt dashboards.\nEducation\nBA History | Example College | 2019';
const spans = fragmentsFor(mapCv(fixture,()=>0).pending);
const model = 'mistral-small-2603';
const {messages,format} = classification(spans.map(f=>f.text),spans.map(f=>f.index));
const body = JSON.stringify({model,temperature:0,max_tokens:256,messages,
  response_format:{type:'json_schema',json_schema:{name:'cv_spans',strict:true,schema:format}}});

// No caller-provided content, model, tools, URLs or credentials enter this payload.
export async function suggest(key,signal,send=fetch) {
  const result = await send('https://api.eu.mistral.ai/v1/chat/completions',{
    method:'POST',redirect:'error',signal,body,
    headers:{'Content-Type':'application/json',Authorization:'Bearer '+key}
  });
  if (!result.ok) throw Error();
  const data = await result.json();
  if (data.model!==model || data.choices[0].finish_reason!=='stop') throw Error();
  const output = JSON.parse(data.choices[0].message.content);
  if (Object.keys(output).length!==1) throw Error();
  const labels = spanLabels(spans,output.references);
  groundedRoles(spans,labels,()=>0);
  if(labels.join()!=='title,date,employer,achievement') throw Error();
  return {references:output.references};
}

let nextAllowed=0;
export async function syntheticRoute(req,res,origin) {
  const end = (code,content={})=>{
    console.log('Synthetic assist status',code);
    res.writeHead(code,{'Content-Type':'application/json'}).end(JSON.stringify(content));
  };
  if(req.method!=='POST'||req.headers.origin!==origin||req.headers['content-type']!=='application/json'
    ||req.headers['content-length']!=='34'||req.headers['transfer-encoding']) return end(403);
  let input='';
  for await (const chunk of req) input+=chunk;
  if(input!=='{"consent":true,"fixture":"demo1"}') return end(400);
  const key=process.env.MISTRAL_API_KEY;
  if(process.env.FIELDBOOK_SYNTHETIC_AI!=='enabled'||!key) return end(503);
  if(Date.now()<nextAllowed) return end(429);
  nextAllowed=Date.now()+15000;
  const controller=new AbortController();
  res.once('close',()=>controller.abort());
  try {
    end(200,await suggest(key,AbortSignal.any([controller.signal,AbortSignal.timeout(55000)])));
  } catch {end(503);}
}
