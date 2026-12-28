'use strict';
const s=require('../lib/security'),r=require('../lib/listen-results');
const lab='luisterlab';
module.exports=async(req,res)=>{
 res.setHeader('Cache-Control','no-store');
 try{
  if(req.method!=='POST')s.fail(405,'Gebruik POST.');s.originCheck(req);const b=s.body(req);let out;
  if(b.action==='login')out=await s.login(req,res,b,lab);
  else if(b.action==='logout'){await s.logout(req,res,lab);out={ok:true};}
  else if(b.action==='me'){const u=await s.auth(req,null,true,lab);out=u.role==='admin'?{role:'admin',username:'beheer'}:s.publicUser(u);}
  else if(b.action==='changePassword'){
   if(await s.isLinked(req,lab))s.fail(403,'Wijzig je wachtwoord via SFC LeerLab.');
   const u=await s.auth(req,null,true,lab);
   if(!['student','teacher'].includes(u.role))s.fail(403,'Geen toegang.');
   if(typeof b.password!=='string'||b.password!==b.confirmPassword)s.fail(400,'De nieuwe wachtwoorden komen niet overeen.');
   await s.limit('password:'+u.id,6,900);
   if(!await s.verifyPassword(b.current,u.password))s.fail(400,'Huidig wachtwoord klopt niet.');
   if(b.current===b.password)s.fail(400,'Kies een nieuw wachtwoord.');
   const password=await s.hashPassword(b.password);
   const v=await s.mutate(u.username,old=>{if(old.id!==u.id||old.version!==u.version)s.fail(401,'Meld opnieuw aan.');return {...old,password,mustChange:false,version:s.random()};});
   await s.session(req,res,{role:s.recordRole(v),username:v.username,id:v.id,version:v.version},lab);out=s.publicUser(v);
  }else if(b.action==='history'){const u=await s.auth(req,'student',false,lab);out={results:await r.history(u)};}
  else if(b.action==='reminder'){const u=await s.auth(req,'student',false,lab);if(!['basis','gemiddeld','uitdagend'].includes(b.level))s.fail(400,'Kies een geldig niveau.');out={items:b.level==='uitdagend'?[]:r.reminder(await r.history(u),b.level)};}
  else s.fail(400,'Onbekende actie.');
  return res.status(200).json(out);
 }catch(e){return s.sendError(res,e);}
};
