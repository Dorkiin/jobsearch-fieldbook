import { DatabaseSync } from 'node:sqlite';
import { timingSafeEqual } from 'node:crypto';
import { isAbsolute } from 'node:path';
import { classification } from './cv-assist.mjs';
import { spanLabels } from '../domain/import-cv.mjs';
import { validMask } from '../domain/pilot.mjs';

import { rewriteRequest, validateRewrite } from '../domain/rewrite.mjs';

// Reserve half-cent units before dispatch. Flash includes reasoning tokens.
const tailoringModel={model:'zai-glm-5-3-flash',reasoning_effort:'low',max_tokens:4096};
const structureModel={model:'mistral-small-2603',max_tokens:1024};

// Only aggregate spend reservations survive restarts. No prompt, response or identity.
export function budget(file) {
  const db=new DatabaseSync(file);
  db.exec('CREATE TABLE IF NOT EXISTS pilot (slot INTEGER PRIMARY KEY, month TEXT, attempts INTEGER, last INTEGER)');
  const charge=db.prepare(`INSERT INTO pilot VALUES(1,?,?,?)
    ON CONFLICT(slot) DO UPDATE SET month=excluded.month,
    attempts=CASE WHEN month=excluded.month THEN attempts+excluded.attempts ELSE excluded.attempts END,last=excluded.last
    WHERE excluded.last-last>=15000 AND (month!=excluded.month OR attempts+excluded.attempts<=500)`);
  return (now,rewrite=false)=>charge.run(new Date(now).toISOString().slice(0,7),rewrite?2:1,now).changes===1;
}

export function gateway(env,send=fetch) {
  const {MATCHMAPPE_AI_ORIGIN:origin,MATCHMAPPE_PILOT_TOKEN:token,MISTRAL_API_KEY:key,MATCHMAPPE_AI_LEDGER:file}=env;
  if (env.MATCHMAPPE_AI_REVIEW!=='approved' || !key || !origin || !token || token.length<32 ||
    !file || !isAbsolute(file) || !/^(?:https:\/\/[^/]+|http:\/\/127\.0\.0\.1:\d+)$/.test(origin)) return null;
  const hosted=origin==='https://matchmappe.de';
  const tailoring=env.MATCHMAPPE_TAILOR==='1' && (hosted || origin.startsWith('http://127.0.0.1:'));
  let reserve;
  try { reserve=budget(file); }
  catch { return null; }
  const expected=Buffer.from('Bearer '+token);
  return async (req,res)=>{
    const end=(code,value={})=>res.writeHead(code,{'Cache-Control':'no-store','Content-Type':'application/json'}).end(JSON.stringify(value));
    const rewrite=req.url==='/api/pilot/tailor' && tailoring;
    const structure=req.url==='/api/pilot/structure' && (!hosted || tailoring);
    if (req.headers.origin!==origin || (!rewrite && !structure)) return end(403);
    if (hosted) {
      res.setHeader('Access-Control-Allow-Origin',origin);
      res.setHeader('Vary','Origin');
      if (req.method==='OPTIONS') {
        res.setHeader('Access-Control-Allow-Methods','POST');
        res.setHeader('Access-Control-Allow-Headers','Authorization, Content-Type');
        return res.writeHead(204).end();
      }
    }
    const supplied=Buffer.from(req.headers.authorization??'');
    if (req.method!=='POST'||
      req.headers['content-type']!=='application/json'||supplied.length!==expected.length||
      !timingSafeEqual(supplied,expected)) return end(403);
    const length=Number(req.headers['content-length']);
    if (!(length>0&&length<=(rewrite?6000:4096))||req.headers['transfer-encoding']) return end(413);
    try {
      let raw='';
      req.setEncoding('utf8');
      for await(const chunk of req) raw+=chunk;
      const body=JSON.parse(raw);
      let spec;
      if (rewrite) {
        try { spec=rewriteRequest(body); } catch { return end(400); }
      } else {
        const {consent,fragments,lines}=body;
        if (Object.keys(body).length!==3||consent!==true||!Array.isArray(fragments)||fragments.length<3||
          fragments.length>32||!fragments.every(validMask)||!Array.isArray(lines)||lines.length!==fragments.length||
          lines.some((n,i)=>!Number.isInteger(n)||(i===0?n!==0:n<lines[i-1]||n>lines[i-1]+1))) return end(400);
        spec=classification(fragments,lines);
        spec.messages[0].content+=' [hidden] stands for withheld text. [date] marks a date. [bullet] starts an achievement. Abstain with unknown for ambiguous headers or line breaks.';
      }
      const {messages,format}=spec;
      const settings=rewrite?tailoringModel:structureModel;
      const payload=JSON.stringify({...settings,temperature:0,messages,
        response_format:{type:'json_schema',json_schema:{name:rewrite?'cv_edits':'cv_spans',strict:true,schema:format}}});
      if (Buffer.byteLength(payload)>12288) return end(413);
      if (res.destroyed || !reserve(Date.now(),rewrite)) return end(429);
      const controller=new AbortController();
      res.once('close',()=>controller.abort());
      const response=await send('https://api.eu.mistral.ai/v1/chat/completions',{
        method:'POST',redirect:'error',signal:AbortSignal.any([controller.signal,AbortSignal.timeout(rewrite?60000:20000)]),
        headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},
        body:payload
      });
      if(!response.ok) return end(503);
      const result=await response.json();
      if(result.model!==settings.model||result.choices[0].finish_reason!=='stop')return end(422);
      if (rewrite) {
        try {
          const {content}=result.choices[0].message;
          const text=Array.isArray(content)?content.filter(part=>part.type==='text').map(part=>part.text).join(''):content;
          const edits=JSON.parse(text);
          const {bullets}=validateRewrite(body,edits);
          for (const bullet of bullets) edits['edit'+bullet.id]=bullet.text;
          return end(200,{edits});
        } catch { return end(422); }
      }
      const {fragments}=body;
      const {references}=JSON.parse(result.choices[0].message.content);
      const labels=spanLabels(fragments,references);
      if(labels.some(label=>!['title','employer','date','achievement','continuation'].includes(label)))return end(422);
      const usage=result.usage;
      const count=n=>Number.isSafeInteger(n)&&n>=0?n:null;
      end(200,{references:labels.map((label,span)=>({span,label})),
        inputTokens:count(usage?.prompt_tokens),outputTokens:count(usage?.completion_tokens)});
    } catch {end(503);}
  };
}
