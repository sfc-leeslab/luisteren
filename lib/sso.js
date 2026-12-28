'use strict';
const s=require('./security');
const PORTAL='https://sfc-leerlab.vercel.app';
const origins=Object.freeze(Object.fromEntries(['schrijflab','leeslab','taallab','woordlab','luisterlab','beheerlab'].map(l=>[l,'https://sfc-'+l+'.vercel.app'])));
const rootPrefix=s.prefix+'sso:root:', ticketPrefix=s.prefix+'sso:ticket:';
const valid=t=>typeof t==='string'&&/^[A-Za-z0-9_-]{43}$/.test(t);
const hex=t=>typeof t==='string'&&/^[a-f0-9]{64}$/.test(t);
const readCookie=(req,name)=>new RegExp('(?:^|;\\s*)'+name+'=([A-Za-z0-9_-]{43})(?:;|$)').exec(req.headers.cookie||'')?.[1];
function setCookie(res,name,value,age){
 const old=res.getHeader('Set-Cookie')||[];res.setHeader('Set-Cookie',[...(Array.isArray(old)?old:[old]),name+'='+value+'; Path=/; Secure; HttpOnly; SameSite=Lax'+(age===null?'':'; Max-Age='+age)]);
}
function redirect(res,url){res.setHeader('Location',url);return res.status(303).end();}
function headers(res){res.setHeader('Cache-Control','no-store');res.setHeader('Referrer-Policy','no-referrer');}
const identity=u=>u.role==='admin'?{role:'admin',version:s.sha(process.env.SCHRIJFLAB_ADMIN_HASH||'')}:{role:s.recordRole(u),username:u.username,id:u.id,version:u.version};
const same=(a,b)=>a&&b&&['role','version','username','id'].every(k=>a[k]===b[k]);
async function current(record){
 if(!record||!Number.isFinite(record.expires)||record.expires<=Date.now())s.fail(401,'Meld je opnieuw aan.');
 if(record.role==='admin'){
  const hash=process.env.SCHRIJFLAB_ADMIN_HASH;
  if(!hash||record.version!==s.sha(hash))s.fail(401,'Meld je opnieuw aan.');
  return {role:'admin',username:'beheer'};
 }
 const u=await s.user(record.username);
 if(!u?.active||!same(identity(u),record))s.fail(401,'Meld je opnieuw aan.');
 return {...u,role:s.recordRole(u)};
}
async function root(req){
 const t=readCookie(req,'__Host-sfc-leer');if(!valid(t))s.fail(401,'Meld je eerst aan.');
 const key=rootPrefix+s.sha(t),r=JSON.parse(await s.redis('GET',key)||'null');
 return {key,record:r,user:await current(r)};
}
async function createRoot(req,res,u,remember){
 const old=readCookie(req,'__Host-sfc-leer');if(old)await s.redis('DEL',rootPrefix+s.sha(old));
 const ttl=u.role==='admin'?7200:u.role==='teacher'?(remember?86400:28800):remember?604800:28800;
 const t=s.random();await s.redis('SET',rootPrefix+s.sha(t),JSON.stringify({...identity(u),expires:Date.now()+ttl*1000}),'EX',ttl);
 setCookie(res,'__Host-sfc-leer',t,remember&&u.role!=='admin'?ttl:null);
}
async function login(req,res,b){
 const name=String(b.username||'').trim().toLowerCase();
 if(!/^[a-z0-9][a-z0-9._-]{2,39}$/.test(name)||typeof b.password!=='string'||b.password.length>128)s.fail(401,'Aanmelden mislukt.');
 await s.limit('login:all',300,900);await s.limit('login:'+s.sha(name),10,900);
 const admin=name==='beheer',r=admin?null:await s.user(name),role=admin?'admin':s.recordRole(r),hash=admin?process.env.SCHRIJFLAB_ADMIN_HASH:r?.password;
 if(!role||!hash||(!admin&&!r.active)||!await s.verifyPassword(b.password,hash))s.fail(401,'Aanmelden mislukt.');
 const u=admin?{role:'admin',username:'beheer'}:{...r,role};await createRoot(req,res,u,b.remember===true);return u;
}
async function logout(req,res){const t=readCookie(req,'__Host-sfc-leer');if(t)await s.redis('DEL',rootPrefix+s.sha(t));setCookie(res,'__Host-sfc-leer','',0);}
function can(u,lab){
 if(!Object.hasOwn(origins,lab))return false;
 if(lab==='beheerlab')return ['teacher','admin'].includes(u.role);
 if(u.role==='admin')return true;
 return u.labs===undefined?lab==='schrijflab':u.labs?.[lab]===true;
}
async function authorize(req,res){
 const {lab,state,challenge}=req.query||{};
 if(!Object.hasOwn(origins,lab)||!valid(state)||!hex(challenge))s.fail(400,'Ongeldige aanmelding.');
 let x;try{x=await root(req);}catch(e){if(e.status===401)return redirect(res,PORTAL+'/');throw e;}
 if(x.user.mustChange||!can(x.user,lab))return redirect(res,PORTAL+'/');
 const code=s.random();await s.redis('SET',ticketPrefix+s.sha(code),JSON.stringify({lab,challenge,root:x.key,...identity(x.user)}),'EX',45);
 return redirect(res,origins[lab]+'/api/sso?action=callback&code='+code+'&state='+state);
}
async function redeem(code,verifier,lab){
 if(!valid(code)||!valid(verifier)||!Object.hasOwn(origins,lab))s.fail(400,'Ongeldige aanmelding.');
 const raw=await s.redis('EVAL',`local v=redis.call('GET',KEYS[1]); if not v then return false end; local t=cjson.decode(v); if t.lab~=ARGV[1] or t.challenge~=ARGV[2] then return false end; redis.call('DEL',KEYS[1]); return v`,1,ticketPrefix+s.sha(code),lab,s.sha(verifier));
 if(!raw)s.fail(401,'Aanmelding verlopen. Ga terug naar LeerLab.');
 const ticket=JSON.parse(raw);
 if(typeof ticket.root!=='string'||!ticket.root.startsWith(rootPrefix)||!hex(ticket.root.slice(rootPrefix.length)))s.fail(401,'Ongeldige sessie.');
 const record=JSON.parse(await s.redis('GET',ticket.root)||'null'),u=await current(record);
 if(!same(record,ticket)||u.mustChange||!can(u,lab))s.fail(403,'Geen toegang tot dit lab.');
 return {...identity(u),ssoRoot:ticket.root,expires:record.expires};
}
async function labRoute(req,res,lab){
 headers(res);try{
 if(req.method!=='GET'||process.env.APP_ORIGIN!==origins[lab])s.fail(403,'Aanmelden via de officiële website.');
 if(req.query?.action==='start'){
  const state=s.random(),verifier=s.random();
  await s.redis('SET',s.prefix+'sso:state:'+lab+':'+s.sha(state),s.sha(verifier),'EX',120);
  setCookie(res,'__Host-sfc-sso-state',state,120);setCookie(res,'__Host-sfc-sso-verifier',verifier,120);
  return redirect(res,PORTAL+'/api/sso?lab='+lab+'&state='+state+'&challenge='+s.sha(verifier));
 }
 if(req.query?.action==='callback'){
  const {code,state}=req.query,expected=readCookie(req,'__Host-sfc-sso-state'),verifier=readCookie(req,'__Host-sfc-sso-verifier');
  if(!valid(state)||state!==expected||!valid(verifier))s.fail(401,'Aanmelding verlopen.');
  const ok=await s.redis('EVAL',`if redis.call('GET',KEYS[1])~=ARGV[1] then return 0 end; redis.call('DEL',KEYS[1]); return 1`,1,s.prefix+'sso:state:'+lab+':'+s.sha(state),s.sha(verifier));
  if(!ok)s.fail(401,'Aanmelding verlopen.');
  const x=await redeem(code,verifier,lab);
  const ttl=Math.min(28800,Math.floor((x.expires-Date.now())/1000));if(ttl<1)s.fail(401,'Aanmelding verlopen.');
  delete x.expires;await s.session(req,res,x,lab,ttl);
  return redirect(res,origins[lab]+'/');
 }
 s.fail(400,'Ongeldige aanvraag.');
 }catch(e){if(e.status&&e.status<500)return redirect(res,PORTAL+'/?sso=retry');return s.sendError(res,e);}
}
module.exports={PORTAL,origins,rootPrefix,root,createRoot,login,logout,can,authorize,redeem,labRoute,identity,current,same,headers};
