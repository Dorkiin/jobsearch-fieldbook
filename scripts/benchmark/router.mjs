// Benchmark only. Never expose a paid route to the app or the browser.
import { readFile, readdir, mkdir, writeFile } from 'node:fs/promises';
import { classification } from '../../src/server/cv-assist.mjs';
import { spanLabels } from '../../src/domain/import-cv.mjs';

export async function compareRouter(output) {
  const panel = JSON.parse(await readFile(output+'/local-qwen.json','utf8'));
  const allowed = new Set(panel.rows.filter(r=>r.calls===1).map(r=>r.inputHash));
  const path = process.env.MATCHMAPPE_CREDENTIAL_FILE;
  if (!path) throw Error('Set MATCHMAPPE_CREDENTIAL_FILE for the benchmark.');
  let key;
  try { key = JSON.parse(await readFile(path,'utf8')).secrets.OpenRouter.credentials[process.env.MATCHMAPPE_ROUTER_PROFILE || 'matchmappe']; }
  catch { throw Error('Cannot read Matchmappe credentials'); }
  if (!key || !key.startsWith('sk-or-')) throw Error('Matchmappe key unavailable');
  const ledger = 'dist/router-budget';
  await mkdir(ledger,{recursive:true});
  return async (input, hash) => {
    if (!input.consent || !hash || !allowed.delete(hash)) throw Error('Not a paired synthetic request');
    const {messages,format} = classification(input.fragments,input.lines);
    const body = JSON.stringify({
      model:'openai/gpt-5.4-nano', messages, max_tokens:1024,
      reasoning:{effort:'none'},
      provider:{require_parameters:true,allow_fallbacks:false,max_price:{prompt:0.20,completion:1.25,request:0}},
      response_format:{type:'json_schema',json_schema:{name:'cv_spans',strict:true,schema:format}},
    });
    // Reserve five mills before each call. Unsettled requests retain their
    // full reservation. Race for the same next slot fails closed.
    if (Buffer.byteLength(body)>4000) throw Error('Synthetic prompt exceeds cap');
    const slots = (await readdir(ledger)).filter(name=>name.endsWith('.lock'));
    let micros = 0;
    for (const name of slots) {
      try {
        const {apiCostUsd} = JSON.parse(await readFile(ledger+'/'+name.replace('.lock','.json'),'utf8'));
        if (!Number.isFinite(apiCostUsd) || apiCostUsd<0) throw Error('Unknown charge');
        micros += Math.ceil(apiCostUsd*1e6);
      } catch { micros += 5000; }
    }
    if (micros+5000>100000) throw Error('Benchmark spend limit reached');
    const slot = slots.length+1;
    await writeFile(ledger+'/'+slot+'.lock', hash,{flag:'wx'});
    const response = await fetch('https://openrouter.ai/api/v1/chat/completions',{
      method:'POST',redirect:'error',signal:AbortSignal.timeout(58000),body,
      headers:{'Content-Type':'application/json',Authorization:'Bearer '+key},
    });
    if (!response.ok) throw Error('OpenRouter HTTP '+response.status);
    const data = await response.json();
    const usage = {inputTokens:data.usage?.prompt_tokens,outputTokens:data.usage?.completion_tokens,
      apiCostUsd:data.usage?.cost, provider:data.provider, model:data.model};
    await writeFile(ledger+'/'+slot+'.json',JSON.stringify(usage));
    if (!Number.isFinite(usage.apiCostUsd) || usage.apiCostUsd>0.005) throw Error('Unexpected price');
    try {
      const prediction = JSON.parse(data.choices[0].message.content);
      if (Object.keys(prediction).length !== 1 || spanLabels(input.fragments,prediction.references).includes('unknown')) return {status:422,json:usage};
      return {status:200,json:{...usage,references:prediction.references}};
    } catch { return {status:422,json:usage}; }
  };
}
