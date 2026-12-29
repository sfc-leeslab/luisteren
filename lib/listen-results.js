'use strict';
const s=require('./security'),y=require('./year-keys'),lib=require('./listen-library');
const draft=id=>s.prefix+'listen:exercise:'+id,historyKey=id=>y.activeKey('luisterlab',id);
const categories=lib.skills;
const check='local raw=redis.call("HGET",KEYS[1],ARGV[1]); if not raw then return 0 end; local u=cjson.decode(raw); if u.id~=ARGV[2] or u.version~=ARGV[3] or not u.active or u.mustChange or not u.labs or u.labs.luisterlab~=true or (u.role and u.role~="student") then return 0 end; ';
async function history(u){return (await s.redis('LRANGE',historyKey(u.id),0,99)||[]).map(JSON.parse);}
function reminder(rows,level){const last=rows.find(r=>r.level===level)||rows[0];return Object.entries(last?.categories||{}).filter(([,v])=>v.points<v.max*.75).map(([k,v])=>({label:categories[k],points:v.points,max:v.max,tip:'Luister bewust naar '+categories[k].toLowerCase()+'.'}));}
const publicQuestions=qs=>qs.map(q=>({question:q.question,category:categories[q.category]}));
async function create(u,z,profile,qs,views,focus){
 const d={id:s.random(),version:u.version,year:y.yearOf(u),profile,title:z.title,fragmentId:z.id||'',source:z.source,level:z.level,genre:z.genre,focus:focus||'',text:z.text,questions:qs,views,revealed:z.level!=='uitdagend',createdAt:new Date().toISOString()};
 const ok=await s.redis('EVAL',check+'redis.call("SET",KEYS[2],ARGV[4],"EX",7200); return 1',2,s.users,draft(u.id),u.username,u.id,u.version,JSON.stringify(d));if(Number(ok)!==1)s.fail(401,'Account is gewijzigd.');
 return {id:d.id,title:d.title,source:d.source,level:d.level,views,questionsLocked:!d.revealed,questionCount:qs.length,questions:d.revealed?publicQuestions(qs):[]};
}
async function load(u,id){
 if(typeof id!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(id))s.fail(400,'Ongeldige oefening.');
 const raw=await s.redis('GET',draft(u.id)),data=JSON.parse(raw||'null');if(!data||data.id!==id||data.version!==u.version||data.year!==y.yearOf(u))s.fail(409,'Oefening verlopen, vervangen of al ingediend.');
 return {raw,data};
}
// Release only the authenticated pupil's still-current draft. The media-ended
// event is a pedagogical client signal, not independently verified watch-time.
async function reveal(u,id){
 const ex=await load(u,id);
 if(ex.data.revealed!==false)return {questions:publicQuestions(ex.data.questions)};
 const lua=check+'if redis.call("GET",KEYS[2])~=ARGV[4] then return -1 end; local ttl=redis.call("PTTL",KEYS[2]); if ttl<=0 then return -1 end; redis.call("SET",KEYS[2],ARGV[5],"PX",ttl); return 1';
 const ok=await s.redis('EVAL',lua,2,s.users,draft(u.id),u.username,u.id,u.version,ex.raw,JSON.stringify({...ex.data,revealed:true}));
 if(Number(ok)!==1)s.fail(409,'Oefening gewijzigd of verlopen. Probeer opnieuw.');
 return {questions:publicQuestions(ex.data.questions)};
}
function requireRevealed(ex){if(ex.data.revealed===false)s.fail(409,'Beluister eerst het volledige fragment voordat je de vragen beantwoordt.');}
function summary(d,answers,results){const categories={};let points=0;const items=d.questions.map((q,i)=>{const a=results[i],g=categories[q.category]??={points:0,max:0};g.points+=a.points;g.max+=2;points+=a.points;return {...q,student:answers[i],...a,max:2};});return {id:d.id,date:new Date().toISOString(),level:d.level,profile:d.profile,title:d.title,fragmentId:d.fragmentId,source:d.source,genre:d.genre,focus:d.focus,points,max:items.length*2,categories,items};}
async function finish(u,ex,answers,results,reflection){
 requireRevealed(ex);const record={...summary(ex.data,answers,results),...(reflection?{reflection}:{})};
 const lua=check+'if redis.call("GET",KEYS[2])~=ARGV[4] then return -1 end; '+y.appendLua('u','KEYS[3]','ARGV[5]','KEYS[4]')+'redis.call("DEL",KEYS[2]); return 1';
 const ok=await s.redis('EVAL',lua,4,s.users,draft(u.id),historyKey(u.id),y.CONFIG,u.username,u.id,u.version,ex.raw,JSON.stringify(record));if(Number(ok)!==1)s.fail(409,'Oefening al verwerkt, vervangen of account gewijzigd. Geen dubbel resultaat opgeslagen.');
 return record;
}
function advice(rows,profile,skill){
 const levels=['basis','gemiddeld','uitdagend'];
 const evidence=levels.map(level=>{
  const relevant=rows.filter(x=>x.profile===profile&&x.level===level&&x.categories?.[skill]?.max>0).slice(0,5);
  const points=relevant.reduce((n,x)=>n+x.categories[skill].points,0),max=relevant.reduce((n,x)=>n+x.categories[skill].max,0);
  return {enough:relevant.length>=2&&max>=20,ratio:max?points/max:null};
 });
 // Per profile and listening skill, a proven higher level also counts when
 // lower levels have not been practised. Retain the original evidence floor.
 let current=-1;
 for(let i=levels.length-1;i>=0;i--)if(evidence[i].enough&&evidence[i].ratio>=.60){current=i;break;}
 if(current<0)return 'basis';
 const next=evidence[current+1];
 return levels[evidence[current].ratio>=.85&&next&&(!next.enough||next.ratio>=.60)?current+1:current];
}
module.exports={advice,history,reminder,create,load,reveal,requireRevealed,summary,finish,categories};
