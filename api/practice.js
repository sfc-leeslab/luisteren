'use strict';
const s=require('../lib/security'),y=require('../lib/year-keys'),lib=require('../lib/listen-library'),ai=require('../lib/listen-ai'),r=require('../lib/listen-results');
const week=require('../lib/week-task');
const enabled=()=>process.env.LISTEN_AI_ENABLED==='true';
module.exports=async(req,res)=>{
 res.setHeader('Cache-Control','no-store');try{
 if(req.method!=='POST')s.fail(405,'Gebruik POST.');s.originCheck(req);
 const u=await s.auth(req,'student',false,'luisterlab'),b=s.body(req);let out;
 if(b.action==='setup'){
  const profile=await lib.profile(u.group),a=await lib.getAssignment(u.group),rows=await r.history(u);
  const fragments=(await lib.metadata()).filter(x=>x.status==='published'&&x.profiles.includes(profile));
  const assigned=a?.schoolYear===y.yearOf(u)?fragments.find(x=>x.id===a.id):null;
  const assignedLevel=assigned?lib.assignmentLevel(assigned,a):null;
  const target=u.practiceTargets?.luisterlab,wt=await week.read(u,'luisterlab').catch(()=>null),weekFragment=wt?.filter?.fragmentId&&wt.due>=week.day(Date.now())?fragments.find(x=>x.id===wt.filter.fragmentId&&lib.fragmentLevels(x).includes(wt.filter.level)):null;
  out={weekFragment:weekFragment?{title:weekFragment.title,level:wt.filter.level,topic:wt.filter.topic||'',count:wt.filter.count||null}:null,profile,skills:lib.skills,aiEnabled:enabled(),available:fragments.flatMap(x=>lib.fragmentLevels(x).map(level=>({level,skills:x.skills,source:x.source}))),assignment:assigned&&assignedLevel?{title:assigned.title,level:assignedLevel,views:a.views}:null,
   advice:Object.fromEntries(Object.keys(lib.skills).map(skill=>[skill,r.advice(rows,profile,skill)])),target:target?.year===y.yearOf(u)&&target.group===u.group?{skill:target.skill,level:target.level,label:target.label}:null,reminder:r.reminder(rows,'gemiddeld')};
 }else if(b.action==='start'){
  if(![5,8,10].includes(b.count)||!lib.levels.includes(b.level)||!['library','approved-ai','assigned','fresh','week'].includes(b.mode)||b.skill&&!Object.hasOwn(lib.skills,b.skill))s.fail(400,'Kies geldige oefeninstellingen.');
  await s.limit('listen:start:'+u.id,10,3600);const seen=new Set((await r.history(u)).map(x=>x.fragmentId));
  let fragment,profile,assignedViews,audio=null;
  if(b.mode==='fresh'){
   if(!enabled())s.fail(403,'Nieuwe AI-fragmenten zijn nog niet vrijgegeven.');
   profile=await lib.profile(u.group);if(!lib.profiles.includes(profile))s.fail(409,'Kies eerst een klassikaal leerstofpakket.');
   if(!lib.genres.includes(b.genre))s.fail(400,'Kies een tekstsoort.');
   const v=await ai.voice(u,{profile,level:b.level,genre:b.genre,skill:b.skill});fragment={title:'Nieuw AI-fragment · '+b.genre,source:'ai',text:v.text,level:b.level,genre:b.genre};audio=v.audio.toString('base64');
  }else if(b.mode==='week'){const t=await week.read(u,'luisterlab');if(!t?.filter?.fragmentId||t.due<week.day(Date.now())||t.filter.level!==b.level||t.filter.topic&&t.filter.topic!==b.skill||t.filter.count&&t.filter.count!==b.count)s.fail(409,'De weekopdracht is gewijzigd. Vernieuw.');({fragment,profile,assignedViews}=await lib.available(u,{...b,fragmentId:t.filter.fragmentId},seen));}else ({fragment,profile,assignedViews}=await lib.available(u,b,seen));
  // The selected or assigned exercise level controls questions, listening limits and saved results.
  const focus=b.mode==='assigned'&&b.skill&&!fragment.skills.includes(b.skill)?'':b.skill||'';
  const qs=await ai.questions(u,fragment,b.count,focus,profile);
  out={...await r.create(u,fragment,profile,qs,assignedViews!==undefined?assignedViews:fragment.level==='basis'?null:fragment.level==='gemiddeld'?3:2,focus),media:fragment.media||null,audio};
 }else if(b.action==='reveal'){
  await s.limit('listen:reveal:'+u.id,30,3600);out=await r.reveal(u,b.id);
 }else if(b.action==='grade'){
  const reflection=require("../lib/reflection").read(b.reflection);const ex=await r.load(u,b.id),answers=b.answers;r.requireRevealed(ex);if(!Array.isArray(answers)||answers.length!==ex.data.questions.length||answers.some(a=>typeof a!=='string'||!a.trim()||a.length>1500))s.fail(400,'Beantwoord alle vragen (maximaal 1500 tekens).');
  // Avoid sending readily recognizable contact identifiers to the AI.
  const safe=answers.map(a=>a.replace(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi,'[e-mailadres]').replace(/(?:\+\d{1,3}[\s.-]?)?(?:\d[\s.-]?){9,15}/g,'[nummer]'));
  const graded=await ai.grade(u,ex.data,safe);out={record:await r.finish(u,ex,safe,graded,reflection)};
 }else s.fail(400,'Onbekende actie.');
 return res.status(200).json(out);
 }catch(e){return s.sendError(res,e);}
};
