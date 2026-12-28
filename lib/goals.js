'use strict';
const s=require('./security'),y=require('./year-keys'),crypto=require('node:crypto');
const valid=g=>g&&y.LABS.includes(g.lab)&&[3,5,10].includes(g.target)&&Number.isFinite(Date.parse(g.at));
const id=g=>g.id||crypto.createHash('sha256').update(g.lab+'|'+g.target+'|'+g.at).digest('hex');
const history=u=>Array.isArray(u.completedGoals)?u.completedGoals.filter(valid):[];
const allowed=(u,l)=>s.labsFor(u)[l]===true;
function sameAccount(a,b){if(!b||a.id!==b.id||a.version!==b.version||y.yearOf(a)!==y.yearOf(b)||!b.active)s.fail(401,'Meld opnieuw aan.');}
async function progress(u,g){
 const k=y.activeKey(g.lab,u.id),start=Date.parse(g.at),n=Number(await s.redis('LLEN',k));let done=0;
 for(let i=0;i<n&&done<g.target;i+=50){
  for(const raw of await s.redis('LRANGE',k,i,i+49)||[]){
   let r;try{r=JSON.parse(raw);}catch{continue;}
   const t=Date.parse(g.lab==='schrijflab'?r?.at:r?.date);
   if(Number.isFinite(t)&&t>=start)done++;
   if(done>=g.target)return g.target;
  }
 }
 return done;
}
async function state(u,{reconcile=true,labs=y.LABS}={}){
 const g=u.learningGoal, visible=l=>labs.includes(l)&&(!reconcile||allowed(u,l));
 const completed=history(u).filter(x=>visible(x.lab)).reverse();
 if(!valid(g)||!visible(g.lab))return {goal:null,completedGoals:completed};
 const done=await progress(u,g),goal={...g,id:id(g),done};
 if(done<g.target||!reconcile)return {goal,completedGoals:completed};
 try{
  const v=await s.mutate(u.username,old=>{
   sameAccount(u,old);
   if(!valid(old.learningGoal)||id(old.learningGoal)!==id(g)||!allowed(old,g.lab))return old;
   const h=history(old);
   const item={...goal,year:y.yearOf(old),completedAt:new Date().toISOString()};
   const next={...old,completedGoals:h.some(x=>id(x)===id(g))?h:[...h,item]};delete next.learningGoal;return next;
  });
  return {goal:valid(v.learningGoal)&&visible(v.learningGoal.lab)?{...v.learningGoal,id:id(v.learningGoal),done:await progress(v,v.learningGoal)}:null,completedGoals:history(v).filter(x=>visible(x.lab)).reverse()};
 }catch(e){if(e.status!==409)throw e;const fresh=await s.user(u.username);sameAccount(u,fresh);return state(fresh,{reconcile:false,labs:labs.filter(l=>allowed(fresh,l))});}
}
async function set(u,b){
 if(!allowed(u,b.lab)||!y.LABS.includes(b.lab)||![3,5,10].includes(b.target)||!['nieuw','geoefend','verbeterd'].includes(b.reflection))s.fail(400,'Kies een geldig leerdoel.');
 await state(u);
 const v=await s.mutate(u.username,old=>{
  sameAccount(u,old);if(!allowed(old,b.lab))s.fail(403,'Geen toegang tot dit lab.');
  const current=old.learningGoal;
  if(valid(current)&&allowed(old,current.lab)){
   if(current.lab!==b.lab||current.target!==b.target)s.fail(409,'Rond eerst je huidige leerdoel af of stop het.');
   return {...old,learningGoal:{...current,reflection:b.reflection}};
  }
  return {...old,learningGoal:{id:crypto.randomUUID(),lab:b.lab,target:b.target,reflection:b.reflection,at:new Date().toISOString()}};
 });
 return state(v);
}
async function cancel(u,b){
 await state(u);
 const v=await s.mutate(u.username,old=>{
  sameAccount(u,old);
  if(!valid(old.learningGoal)||id(old.learningGoal)!==b.id)return old;
  const next={...old};delete next.learningGoal;return next;
 });return state(v);
}
module.exports={state,set,cancel,progress};
