'use strict';
const y=require('./year-keys');
const crypto=require('node:crypto'),{promisify}=require('node:util');
const scrypt=promisify(crypto.scrypt);
const prefix='sfc:schrijflab:v2:';
const users=prefix+'users';
const sha=s=>crypto.createHash('sha256').update(s).digest('hex');
const random=()=>crypto.randomBytes(32).toString('base64url');
// Prefix a letter to preserve the temporary password as text in spreadsheets; retain 120 random bits.
const newTemporaryPassword=()=> 'S'+random().slice(0,20);
class HttpError extends Error{constructor(status,message){super(message);this.status=status;}}
const fail=(status,message)=>{throw new HttpError(status,message)};
async function redis(...cmd){
 const url=process.env.UPSTASH_REDIS_REST_URL,token=process.env.UPSTASH_REDIS_REST_TOKEN;
 if(!url||!token)fail(503,'Database niet ingesteld.');
 const r=await fetch(url.replace(/\/$/,'')+'/',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(cmd),signal:AbortSignal.timeout(9000)});
 if(!r.ok)fail(503,'Database tijdelijk niet bereikbaar.');
 const d=await r.json();if(d.error)fail(503,'Databasebewerking mislukt.');return d.result;
}
const parse=x=>x==null?null:JSON.parse(x);
const user=async name=>parse(await redis('HGET',users,name));
const historyKey=id=>prefix+'history:'+id;
const readHistoryKey=id=>prefix+'read:history:'+id;
const readExerciseKey=id=>prefix+'read:exercise:'+id;
const taalHistoryKey=id=>prefix+'taal:history:'+id;
const taalExerciseKey=id=>prefix+'taal:exercise:'+id;
const wordHistoryKey=id=>prefix+'woord:history:'+id;
const wordExerciseKey=id=>prefix+'woord:exercise:'+id;
function username(v){const s=String(v||'').trim().toLowerCase();if(!/^[a-z0-9][a-z0-9._-]{2,39}$/.test(s)||s==='beheer')fail(400,'Gebruik een unieke leerlingcode van 3–40 letters, cijfers, puntjes, streepjes of underscores.');return s;}
function className(v){const s=String(v||'').trim();if(!s||s.length>30||/[\r\n]/.test(s))fail(400,'Geef een klascode van 1–30 tekens.');return s;}
const params={N:131072,r:8,p:1,maxmem:160*1024*1024};
async function hashPassword(password){if(typeof password!=='string'||password.length<12||password.length>128)fail(400,'Gebruik 12–128 tekens voor je wachtwoord.');const salt=crypto.randomBytes(16);const hash=await scrypt(password,salt,32,params);return 'scrypt$'+salt.toString('hex')+'$'+hash.toString('hex');}
async function verifyPassword(password,encoded){if(typeof password!=='string'||password.length>128)return false;const m=/^scrypt\$([a-f0-9]{32})\$([a-f0-9]{64})$/.exec(encoded||'');if(!m)return false;const h=await scrypt(password,Buffer.from(m[1],'hex'),32,params);return crypto.timingSafeEqual(h,Buffer.from(m[2],'hex'));}
function recordRole(u){return u?.role==='teacher'?'teacher':u&&(u.role===undefined||u.role==='student')?'student':null;}
// Shared account permissions. Missing field means legacy SchrijfLab access only.
const LABS=Object.freeze(['schrijflab','leeslab','luisterlab','taallab','woordlab']);
function labsFor(u){
 if(u?.role==='admin')return {schrijflab:true,leeslab:true,luisterlab:true,taallab:true,woordlab:true};
 if(u&&u.labs===undefined)return {schrijflab:true,leeslab:false,luisterlab:false,taallab:false,woordlab:false};
 return Object.fromEntries(LABS.map(l=>[l,u?.labs?.[l]===true]));
}
function validateLabs(input){
 if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).length!==LABS.length||LABS.some(l=>typeof input[l]!=='boolean'))fail(400,'Kies geldige toegangsrechten voor alle labs.');
 return Object.fromEntries(LABS.map(l=>[l,input[l]]));
}
function requireLab(u,lab='schrijflab'){
 if(lab==='beheerlab'){staffOnly(u);return;}
 if(!LABS.includes(lab)||!labsFor(u)[lab])fail(403,'Je hebt geen toegang tot dit lab. Neem contact op met de beheerder.');
}
// A class update changes the current pupils only, not teachers or future imports.
// Atomic Redis script: prepare all updates before writing any record.
async function setClassLabs(group,input){
 group=className(group);const labs=validateLabs(input);
 const changed=await redis('EVAL',`local records=redis.call("HVALS",KEYS[1]); local pending={}; local labs=cjson.decode(ARGV[2]);
 for _,raw in ipairs(records) do
  local u=cjson.decode(raw);
  if (u.role==nil or u.role=="student") and u.group==ARGV[1] then
   u.labs=labs; u.version=ARGV[3]; table.insert(pending,u);
  end
 end
 for _,u in ipairs(pending) do redis.call("HSET",KEYS[1],u.username,cjson.encode(u)) end
 return #pending`,1,users,group,JSON.stringify(labs),random());
 if(!Number.isInteger(Number(changed)))fail(503,'Klasbewerking mislukt.');
 return Number(changed);
}
function publicUser(u){const role=recordRole(u);if(!role)fail(400,'Ongeldig account.');return {username:u.username,active:u.active,mustChange:u.mustChange,role,labs:labsFor(u),...(role==='teacher'?{groups:Array.isArray(u.groups)?u.groups:[]}:{group:u.group,schoolYear:y.yearOf(u),archivedYears:Object.keys(u.archiveYears||{}).filter(k=>y.validYear(k)&&Number(u.archiveYears[k])>Date.now()/1000).sort().reverse()})};}
function canReadGroup(u,group){return u.role==='admin'||(u.role==='teacher'&&Array.isArray(u.groups)&&u.groups.includes(group));}
function staffOnly(u){if(!['admin','teacher'].includes(u.role))fail(403,'Geen toegang tot deze functie.');}
function adminOnly(u){if(u.role!=='admin')fail(403,'Alleen de beheerder kan accounts beheren.');}
function originCheck(req){const origin=process.env.APP_ORIGIN;if(!origin||!/^https:\/\/[^/]+$/.test(origin))fail(503,'APP_ORIGIN ontbreekt of is ongeldig.');if(req.headers.origin!==origin)fail(403,'Ongeldige herkomst.');}
function body(req){let b=req.body;try{if(typeof b==='string')b=JSON.parse(b);if(!b||typeof b!=='object'||Array.isArray(b)||Buffer.byteLength(JSON.stringify(b))>60000)throw Error();return b;}catch{fail(400,'Ongeldige aanvraag.');}}
const sessionKey=(t,lab='schrijflab')=>prefix+(lab==='schrijflab'?'session:':'session:'+lab+':')+sha(t);
const teacherHash=()=>process.env.SCHRIJFLAB_ADMIN_HASH||'';
function cookieName(lab){if(lab==='beheerlab')return '__Host-beheer';if(!LABS.includes(lab))fail(500,'Ongeldig lab.');return '__Host-'+({schrijflab:'schrijf',leeslab:'lees',luisterlab:'luister',taallab:'taal',woordlab:'woord'}[lab]);}
function token(req,lab='schrijflab'){return new RegExp('(?:^|;\\s*)'+cookieName(lab)+'=([A-Za-z0-9_-]{43})(?:;|$)').exec(req.headers.cookie||'')?.[1];}
function cookie(res,t,max=28800,lab='schrijflab'){res.setHeader('Set-Cookie',cookieName(lab)+'='+t+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age='+max);}
async function session(req,res,u,lab='schrijflab',ttl=28800){const old=token(req,lab);if(old)await redis('DEL',sessionKey(old,lab));const t=random();await redis('SET',sessionKey(t,lab),JSON.stringify(u),'EX',ttl);if(u.ssoRoot)res.setHeader('Set-Cookie',cookieName(lab)+'='+t+'; Path=/; HttpOnly; Secure; SameSite=Strict');else cookie(res,t,ttl,lab);}
async function auth(req,role,allowChange=false,lab='schrijflab'){
 const t=token(req,lab);if(!t)fail(401,'Meld je eerst aan.');
 const s=parse(await redis('GET',sessionKey(t,lab)));if(!s)fail(401,'Je sessie is verlopen.');
 if(s.ssoRoot!==undefined){
  const p=prefix+'sso:root:';
  if(typeof s.ssoRoot!=='string'||!s.ssoRoot.startsWith(p)||!/^[a-f0-9]{64}$/.test(s.ssoRoot.slice(p.length)))fail(401,'Meld je opnieuw aan.');
  const root=parse(await redis('GET',s.ssoRoot));
  if(!root||!Number.isFinite(root.expires)||root.expires<=Date.now()||!['role','version','username','id'].every(k=>root[k]===s[k]))fail(401,'Je centrale sessie is verlopen.');
 }
 let u;
 // Legacy administrator sessions had role teacher without an account ID. New administrator sessions use admin.
 if(s.role==='admin'||(s.role==='teacher'&&!s.username&&!s.id)){
  if(!teacherHash()||s.version!==sha(teacherHash()))fail(401,'Meld je opnieuw aan.');u={role:'admin',username:'beheer'};
 }else{
  const record=await user(s.username),actual=recordRole(record);
  if(!record?.active||!actual||actual!==s.role||record.id!==s.id||record.version!==s.version)fail(401,'Dit account is niet meer bereikbaar.');
  u={...record,role:actual};if(u.mustChange&&!allowChange)fail(403,'Wijzig eerst je tijdelijke wachtwoord.');
 }
 requireLab(u,lab);if(role&&u.role!==role)fail(403,'Geen toegang tot deze functie.');return u;
}
async function limit(key,max,ttl){const n=await redis('EVAL','local n=redis.call("INCR",KEYS[1]); if n==1 then redis.call("EXPIRE",KEYS[1],ARGV[1]) end; return n',1,prefix+'limit:'+key,ttl);if(!Number.isFinite(Number(n))||Number(n)>max)fail(429,'Te veel aanvragen. Probeer later opnieuw.');}
async function login(req,res,b,lab='schrijflab'){
 const name=String(b.username||'').trim().toLowerCase();if(!/^[a-z0-9][a-z0-9._-]{2,39}$/.test(name)||typeof b.password!=='string'||b.password.length>128)fail(401,'Aanmelden mislukt.');
 await limit('login:all',300,900);await limit('login:'+sha(name),10,900);
 const admin=name==='beheer',u=admin?null:await user(name);const hash=admin?teacherHash():u?.password,role=admin?'admin':recordRole(u);
 if(!role||!hash||!(await verifyPassword(b.password,hash))||(!admin&&!u.active))fail(401,'Aanmelden mislukt.');
 requireLab(admin?{role:'admin'}:u,lab);
 await session(req,res,admin?{role:'admin',version:sha(hash)}:{role,username:name,id:u.id,version:u.version},lab);
 return admin?{role:'admin',username:'beheer'}:publicUser(u);
}
async function logout(req,res,lab='schrijflab'){
 const t=token(req,lab);if(t){const key=sessionKey(t,lab),old=parse(await redis('GET',key));const p=prefix+'sso:root:';
 if(typeof old?.ssoRoot==='string'&&old.ssoRoot.startsWith(p)&&/^[a-f0-9]{64}$/.test(old.ssoRoot.slice(p.length)))await redis('DEL',key,old.ssoRoot);
 else await redis('DEL',key);}
 cookie(res,'',0,lab);
}
async function createStudent(name,group,labs){
 name=username(name);group=className(group);const password=newTemporaryPassword();
 const u={username:name,role:'student',group,schoolYear:y.currentCalendarYear(),id:crypto.randomUUID(),version:random(),active:true,mustChange:true,labs:labs===undefined?labsFor({}):validateLabs(labs),password:await hashPassword(password)};
 if(!await redis('HSETNX',users,name,JSON.stringify(u)))fail(409,'Deze gebruikerscode bestaat al.');
 return {...publicUser(u),temporaryPassword:password};
}
async function createTeacher(name,groups,labs){
 name=username(name);const password=newTemporaryPassword();
 const u={username:name,role:'teacher',groups,id:crypto.randomUUID(),version:random(),active:true,mustChange:true,labs:labs===undefined?labsFor({}):validateLabs(labs),password:await hashPassword(password)};
 if(!await redis('HSETNX',users,name,JSON.stringify(u)))fail(409,'Deze gebruikerscode bestaat al.');
 return {...publicUser(u),temporaryPassword:password};
}
async function mutate(name,change){const raw=await redis('HGET',users,name),old=parse(raw);if(!old)fail(404,'Leerling niet gevonden.');const next=await change(old);
 const archiveYears=Object.keys(old.archiveYears||{}).filter(y.validYear);
 const keys=[users,...y.LABS.map(l=>y.activeKey(l,old.id)),...y.draftKeys(old.id),...archiveYears.flatMap(yr=>[...y.LABS.map(l=>y.archiveKey(l,old.id,yr)),y.archiveMeta(old.id,yr)])];
 const ok=await redis('EVAL','if redis.call("HGET",KEYS[1],ARGV[1])~=ARGV[2] then return 0 end; if ARGV[3]=="" then redis.call("HDEL",KEYS[1],ARGV[1]); for i=2,#KEYS do redis.call("DEL",KEYS[i]) end else redis.call("HSET",KEYS[1],ARGV[1],ARGV[3]) end; return 1',keys.length,...keys,name,raw,next?JSON.stringify(next):'');
 if(!ok)fail(409,'Account is intussen gewijzigd. Probeer opnieuw.');return next;
}
async function saveResult(u,result){const raw=JSON.stringify(result);const ok=await redis('EVAL','local v=redis.call("HGET",KEYS[1],ARGV[1]); if not v then return 0 end; local a=cjson.decode(v); if a.id~=ARGV[2] or a.version~=ARGV[3] or not a.active then return 0 end; '+y.appendLua('a','KEYS[2]','ARGV[4]','KEYS[3]')+'return 1',3,users,historyKey(u.id),y.CONFIG,u.username,u.id,u.version,raw);if(!ok)fail(401,'Account is gewijzigd; resultaat niet opgeslagen.');}
async function history(u){return (await redis('LRANGE',historyKey(u.id),0,99)||[]).map(parse);}
async function sendError(res,e){await require('./monitor').error(e);return res.status(e.status||503).json({error:e.status?e.message:'De verwerking is tijdelijk niet beschikbaar.'});}
async function isLinked(req,lab='schrijflab'){const t=token(req,lab);if(!t)return false;return !!parse(await redis('GET',sessionKey(t,lab)))?.ssoRoot;}
module.exports={isLinked,wordHistoryKey,wordExerciseKey,taalHistoryKey,taalExerciseKey,readHistoryKey,readExerciseKey,LABS,labsFor,validateLabs,requireLab,setClassLabs,prefix,users,redis,user,username,className,hashPassword,verifyPassword,publicUser,recordRole,canReadGroup,staffOnly,adminOnly,originCheck,body,auth,login,logout,session,limit,createStudent,createTeacher,mutate,saveResult,history,sendError,fail,random,newTemporaryPassword,sha,historyKey};
