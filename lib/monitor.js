'use strict';
// Fixed allowlisted telemetry; never persist request data, URLs, identifiers or raw error text.
const crypto=require('node:crypto'),s=require('./security');
const LAB='luisterlab',VERSION='3.11.0',KEY=s.prefix+'monitor:events';
const origins=Object.fromEntries(['beheerlab','leerlab','schrijflab','leeslab','taallab','woordlab','luisterlab','spreeklab'].map(l=>[l,'https://sfc-'+l+'.vercel.app']));
const key=()=>{const token=process.env.UPSTASH_REDIS_REST_TOKEN;return token?crypto.createHmac('sha256',token).update('SFC status signing v1').digest():null;};
const mac=(text,k=key())=>k?crypto.createHmac('sha256',k).update(text).digest('hex'):'';
const equal=(a,b)=>typeof a==='string'&&typeof b==='string'&&/^[a-f0-9]{64}$/.test(a)&&/^[a-f0-9]{64}$/.test(b)&&crypto.timingSafeEqual(Buffer.from(a),Buffer.from(b));
const configFingerprint=()=>process.env.SCHRIJFLAB_ADMIN_HASH?mac('admin-config:'+process.env.SCHRIJFLAB_ADMIN_HASH):'';
function sign(lab,probe=false){const stamp=Date.now(),nonce=crypto.randomBytes(16).toString('hex'),fingerprint=configFingerprint();const value=JSON.stringify([lab,stamp,nonce,probe,fingerprint]);return {stamp,nonce,probe,fingerprint,signature:mac(value)};}
function verify(b,now=Date.now()){
 if(!key()||!b||typeof b.probe!=='boolean'||!Number.isSafeInteger(b.stamp)||Math.abs(now-b.stamp)>45000||typeof b.nonce!=='string'||!/^([a-f0-9]{32})$/.test(b.nonce)||typeof b.fingerprint!=='string'||!/^(?:[a-f0-9]{64})?$/.test(b.fingerprint)||typeof b.signature!=='string'||!/^[a-f0-9]{64}$/.test(b.signature))return false;
 return equal(b.signature,mac(JSON.stringify([LAB,b.stamp,b.nonce,b.probe,b.fingerprint])));
}
const descriptions={
 database:['Databasebewerking mislukt','Controleer Upstash en de centrale Redis-variabelen.'],
 ai:['AI-aanvraag mislukt','Controleer modeltoegang, API-sleutel, quota en Vercel-logs.'],
 questions:['Onvolledige luistervragen','Controleer de transcriptie en probeer opnieuw.'],
 recovered:['Luistervragen automatisch hersteld','Geen actie nodig; herstelpoging geslaagd.'],
 timeout:['Aanvraag te traag','Controleer Vercel en de verbinding met de betrokken dienst.'],
 server:['Serververwerking mislukt','Controleer de logs van dit lab in Vercel.']
};
function classify(e){const t=typeof e?.message==='string'?e.message:'';if(e?.name==='TimeoutError'||e?.name==='AbortError')return 'timeout';if(/database|redis/i.test(t))return 'database';if(/brongebonden|luistervragen|bronpassages|vraaggeneratie/i.test(t))return 'questions';if(/\bAI\b|OpenAI|transcriptie mislukt/i.test(t))return 'ai';return 'server';}
async function event(code,status=0){
 if(!Object.hasOwn(descriptions,code)||!process.env.UPSTASH_REDIS_REST_URL||!process.env.UPSTASH_REDIS_REST_TOKEN)return;
 const item=JSON.stringify({lab:LAB,code,status:[500,502,503,504].includes(status)?status:0,at:new Date().toISOString()});
 // Bound storage and network cost; no retries when the database itself fails.
 const lua="redis.call('LPUSH',KEYS[1],ARGV[1]); redis.call('LTRIM',KEYS[1],0,99); redis.call('EXPIRE',KEYS[1],604800); return 1";
 try{await fetch(process.env.UPSTASH_REDIS_REST_URL.replace(/\/$/,'')+'/',{method:'POST',headers:{Authorization:'Bearer '+process.env.UPSTASH_REDIS_REST_TOKEN,'Content-Type':'application/json'},body:JSON.stringify(['EVAL',lua,1,KEY,item]),signal:AbortSignal.timeout(1200)});}catch{}
}
async function error(e){if(!e?.status||e.status>=500)try{await event(classify(e),e?.status||503);}catch{}}
async function logs(){const rows=await s.redis('LRANGE',KEY,0,99)||[];return rows.flatMap(raw=>{try{const x=JSON.parse(raw);if(!Object.hasOwn(origins,x.lab)||!Object.hasOwn(descriptions,x.code)||!Number.isFinite(Date.parse(x.at))||Date.now()-Date.parse(x.at)>7*86400000)return [];return [{lab:x.lab,code:x.code,status:[500,502,503,504].includes(x.status)?x.status:0,at:x.at,label:descriptions[x.code][0],tip:descriptions[x.code][1]}];}catch{return [];}});}
function aiMode(){
 if(!['schrijflab','leeslab','taallab','woordlab','luisterlab','spreeklab','beheerlab'].includes(LAB))return 'not-applicable';
 if(LAB==='taallab'&&process.env.TAAL_AI_ENABLED!=='true')return 'disabled';
 if(LAB==='spreeklab'&&process.env.SPREEK_ADULT_TEST_ENABLED!=='true'&&!(process.env.SPREEK_STUDENT_ENABLED==='true'&&process.env.SPREEK_PRIVACY_APPROVED==='true'&&process.env.SPREEK_ZDR_CONFIRMED==='true'))return 'disabled';
 if(!process.env.OPENAI_API_KEY)return 'missing';
 return 'configured';
}
async function textProbe(mode){
 if(mode!=='configured')return mode;
 const configured=LAB==='woordlab'?process.env.WOORDENLAB_AI_MODEL:process.env.OPENAI_MODEL;
 const model=LAB==='spreeklab'?(configured||'gpt-4.1-mini'):(configured||'gpt-4o-mini');
 const responses=LAB==='taallab';
 try{const r=await fetch('https://api.openai.com/v1/'+(responses?'responses':'chat/completions'),{method:'POST',redirect:'error',headers:{Authorization:'Bearer '+process.env.OPENAI_API_KEY,'Content-Type':'application/json'},body:JSON.stringify(responses?{model,input:'Antwoord uitsluitend OK.',max_output_tokens:16,store:false}:{model,messages:[{role:'user',content:'Antwoord uitsluitend OK.'}],max_tokens:8,store:false}),signal:AbortSignal.timeout(7000)});
 return r.ok?'ok':r.status===401||r.status===403?'permission':r.status===429?'quota':'error';
 }catch{return 'error';}
}
async function local(b){
 const start=Date.now();let database='ok';
 try{const result=await s.redis('SET',s.prefix+'monitor:nonce:'+LAB+':'+b.nonce,'1','NX','EX',90);if(result!=='OK')return {replay:true};}catch{database='error';}
 const ai=aiMode();
 return {lab:LAB,version:VERSION,database,origin:process.env.APP_ORIGIN===origins[LAB]?'ok':'mismatch',login:equal(b.fingerprint,configFingerprint())?'config-match':'config-mismatch',ai,probe:b.probe&&database==='ok'?await textProbe(ai):'not-tested',pilot:LAB==='spreeklab'&&!(process.env.SPREEK_STUDENT_ENABLED==='true'&&process.env.SPREEK_PRIVACY_APPROVED==='true'&&process.env.SPREEK_ZDR_CONFIRMED==='true'),ms:Date.now()-start};
}
async function remote(lab,probe){
 const b=sign(lab,probe),start=Date.now();
 if(lab===LAB)return local(b);
 try{const r=await fetch(origins[lab]+'/api/system-check',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b),redirect:'error',signal:AbortSignal.timeout(17000)});
 if(!r.ok)return {lab,status:r.status===404?'not-installed':r.status===403?'config-mismatch':'unavailable',ms:Date.now()-start};
 const d=await r.json();if(d.lab!==lab||typeof d.version!=='string'||!['ok','error'].includes(d.database))return {lab,status:'unavailable',ms:Date.now()-start};
 // Strict projection from known internal endpoint; never pass arbitrary response fields.
 return {lab,version:/^\d+\.\d+\.\d+$/.test(d.version)?d.version:'onbekend',database:d.database,origin:d.origin==='ok'?'ok':'mismatch',login:d.login==='config-match'?'config-match':'config-mismatch',ai:['configured','disabled','missing','not-applicable'].includes(d.ai)?d.ai:'unknown',probe:['ok','permission','quota','error','not-tested','configured','disabled','missing','not-applicable'].includes(d.probe)?d.probe:'unknown',pilot:d.pilot===true,ms:Date.now()-start};
 }catch{return {lab,status:'unavailable',ms:Date.now()-start};}
}
async function status(probe=false){
 const labs=await Promise.all(Object.keys(origins).map(l=>remote(l,probe))),recent=await logs().catch(()=>[]);
 let memory=null;
 try{const raw=await s.redis('INFO','memory');if(typeof raw==='string'){const n=Number(raw.match(/(?:^|\n)used_memory:(\d+)/)?.[1]);if(Number.isFinite(n)&&n>=0)memory=n;}}catch{}
 return {at:new Date().toISOString(),labs,recent,memory};
}
module.exports={sign,verify,local,status,event,error,logs,classify,origins};
