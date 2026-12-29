'use strict';
const s=require('./security'),y=require('./year-keys');
const key=(group,lab)=>s.prefix+'leer:task:'+s.sha(group)+':'+lab;
async function read(u,lab){
 const t=JSON.parse(await s.redis('GET',key(u.group,lab))||'null');
 if(!t||t.group!==u.group||t.lab!==lab||(t.schoolYear||y.initial)!==y.yearOf(u))return null;
 return t;
}
const day=d=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Brussels',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(d));
function matches(lab,row,t){
 const f=t.filter||{},items=Array.isArray(row.items)?row.items:[],at=Date.parse(lab==='schrijflab'?row.at:row.date);
 const points=lab==='schrijflab'?row.grade?.score:row.points,max=lab==='schrijflab'?20:row.max;
 if(!Number.isFinite(at)||!Number.isFinite(Date.parse(t.at))||at<Date.parse(t.at)||day(at)>t.due||!Number.isFinite(points)||!Number.isFinite(max)||max<0||points<0||points>max)return false;
 if(f.level&&row.level!==f.level||f.profile&&row.profile!==f.profile||f.count&&items.length!==f.count)return false;
 if(lab==='taallab'&&(f.topic||f.level||f.count)&&row.extra===true)return false;
 if(lab==='taallab'&&f.topic&&(!items.length||items.some(x=>x.topic!==f.topic)))return false;
 if((lab==='leeslab'||lab==='luisterlab')&&f.topic&&(!items.length||items.filter(x=>x.category===f.topic).length<Math.ceil(items.length/2)))return false;
 if((lab==='schrijflab'||lab==='spreeklab')&&f.topic&&row.type!==f.topic)return false;
 if(lab==='woordlab'&&(f.topic&&row.level!==f.topic||f.listId&&(row.listId!==f.listId||row.listSource!==f.listSource)))return false;
 if(lab==='luisterlab'&&f.fragmentId&&row.fragmentId!==f.fragmentId)return false;
 return true;
}
async function count(u,lab,t){
 const k=y.activeKey(lab,u.id),n=Number(await s.redis('LLEN',k));if(!Number.isSafeInteger(n)||n<0)throw Error('Ongeldige telling');
 let done=0;for(let i=0;i<n;i+=50){const rows=await s.redis('LRANGE',k,i,i+49)||[];for(const raw of rows){let row;try{row=JSON.parse(raw);}catch{continue;}if(row&&matches(lab,row,t))done++;}}return done;
}
async function student(u,lab){const t=await read(u,lab);if(!t)return null;let done=null;try{done=await count(u,lab,t);}catch{}return {...t,done};}
module.exports={key,read,day,matches,count,student};
