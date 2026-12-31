import assert from 'node:assert/strict';
import {check} from './check-synthetic.mjs';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';

const password=randomUUID();
const server=spawn(process.execPath,['dist/server/main.mjs'],{env:{...process.env,PORT:'0',STAGE_PASSWORD:password,FIELDBOOK_STAGE:'synthetic',FIELDBOOK_SYNTHETIC_AI:'disabled',MISTRAL_API_KEY:''}});
try {
  const [line]=await once(server.stdout,'data');
  const origin=String(line).trim().split(' ').pop();
  for(const body of ['{"consent":true,"fixture":"demo9"}', '{"consent":false,"fixture":"demo1"}', '{"consent":true,"text":"fiction"}']){
    const response=await fetch(origin+'/api/cv-assist',{method:'POST',body,headers:{
      Origin:origin,Authorization:'Basic '+Buffer.from('tester:'+password).toString('base64'),'Content-Type':'application/json'
    }});
    assert.ok([400,403].includes(response.status));
  }
  const invalid=await fetch(origin+'/api/bullet-assist',{method:'POST',body:'{"consent":true,"fixture":"demo1"}',headers:{
    Origin:origin,Authorization:'Basic '+Buffer.from('tester:'+password).toString('base64'),'Content-Type':'application/json'
  }});
  assert.equal(invalid.status,400);
  await check(origin,password,false);
} finally {server.kill();}