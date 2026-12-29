'use strict';
const s=require('./security'),y=require('./year-keys');
const PREFIX=s.prefix+'listen:',INDEX=PREFIX+'library',contentKey=id=>PREFIX+'fragment:'+id,assignmentKey=group=>PREFIX+'class:'+s.sha(group);
const profiles=['1A','1B','2A','2B'],levels=['basis','gemiddeld','uitdagend'];
// Existing single-level fragments remain available at their original level.
const fragmentLevels=z=>Array.isArray(z?.levels)?levels.filter(x=>z.levels.includes(x)):levels.includes(z?.level)?[z.level]:[];
const defaultLevel=z=>fragmentLevels(z).includes(z?.level)?z.level:fragmentLevels(z)[0];
const assignmentLevel=(z,a)=>a?.level===undefined?defaultLevel(z):fragmentLevels(z).includes(a.level)?a.level:null;
const genres=['interview','nieuwsbericht','podcast','verhaal','instructie','gesprek','reportage'];
const skills={kern:'Kerninformatie en hoofdgedachte',verband:'Verbanden, oorzaak en gevolg',woorden:'Woordbetekenis in context',afleiden:'Afleiden en interpreteren',structuur:'Bedoeling en structuur',kritisch:'Standpunt en argumentatie'};
const validId=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{43}$/.test(v);
const clean=(v,min,max)=>typeof v==='string'&&v.trim().length>=min&&v.trim().length<=max?v.trim():null;
const parse=v=>v?JSON.parse(v):null;
function youtube(value){try{const u=new URL(value);if(u.protocol!=='https:'||u.username||u.password||u.port)return null;const host=u.hostname.toLowerCase().replace(/^www\./,'');let id=host==='youtu.be'?u.pathname.slice(1):['youtube.com','m.youtube.com','youtube-nocookie.com'].includes(host)?u.searchParams.get('v')||u.pathname.match(/^\/(embed|shorts|live)\/([\w-]{11})$/)?.[2]:null;return /^[\w-]{11}$/.test(id||'')?id:null;}catch{return null;}}
function mediaURL(value){try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&/^[a-z0-9-]+\.public\.blob\.vercel-storage\.com$/i.test(u.hostname)&&u.pathname.startsWith('/sfc-listen/')?u.href:null;}catch{return null;}}
function validate(b){
 const title=clean(b.title,3,100),text=clean(b.text,200,14000);
 const requested=b.levels===undefined?[b.level]:b.levels;
 if(!Array.isArray(requested)||!requested.length||requested.some(x=>!levels.includes(x)))s.fail(400,'Kies minstens één geldig niveau.');
 const allowed=levels.filter(x=>requested.includes(x));
 if(!title||!text||!genres.includes(b.genre)||!Array.isArray(b.profiles)||!b.profiles.length||b.profiles.some(x=>!profiles.includes(x))||!Array.isArray(b.skills)||!b.skills.length||b.skills.some(x=>!Object.hasOwn(skills,x)))s.fail(400,'Vul titel, transcript, niveau, pakket, tekstsoort en luistervaardigheden in.');
 const source=b.source;
 if(!['youtube','audio','ai'].includes(source))s.fail(400,'Kies een geldige bron.');
 const media=source==='youtube'?youtube(b.url):mediaURL(b.url);
 if(!media)s.fail(400,'Gebruik een geldige YouTube-link of een via LuisterLab opgeslagen audiobestand.');
 if(b.rights!==true)s.fail(400,'Bevestig het gebruiksrecht en dat het fragment geen leerlinggegevens bevat.');
 return {title,text,level:allowed.includes(b.level)?b.level:allowed[0],levels:allowed,genre:b.genre,profiles:[...new Set(b.profiles)],skills:[...new Set(b.skills)],source,media,rights:true};
}
function staff(actor){s.staffOnly(actor);s.requireLab(actor,'luisterlab');}
async function metadata(){return (await s.redis('HVALS',INDEX)||[]).map(JSON.parse);}
async function get(id){if(!validId(id))s.fail(400,'Ongeldig fragment.');const z=parse(await s.redis('GET',contentKey(id)));if(!z)s.fail(404,'Fragment niet gevonden.');return z;}
function publicMeta(z){const {text,...v}=z;return v;}
async function list(actor){staff(actor);return (await metadata()).filter(x=>actor.role==='admin'||x.status==='published'||x.owner===actor.id).sort((a,b)=>b.updated.localeCompare(a.updated));}
async function detail(actor,id){staff(actor);const z=await get(id);if(actor.role!=='admin'&&z.status!=='published'&&z.owner!==actor.id)s.fail(403,'Geen toegang tot dit fragment.');return z;}
async function save(actor,b){
 staff(actor);const v=validate(b);let old=null;if(b.id){old=await detail(actor,b.id);if(actor.role!=='admin'&&(old.owner!==actor.id||old.status==='published'||old.status==='archived'))s.fail(403,'Alleen beheer kan dit fragment aanpassen.');if(old.version!==b.version)s.fail(409,'Fragment intussen gewijzigd.');}
 if(b.status==='published'&&actor.role!=='admin')s.fail(403,'Alleen beheer kan publiceren.');
 if(b.status==='published'&&b.reviewed!==true)s.fail(400,'Beluister het fragment en controleer de transcriptie vóór publicatie.');
 const status=b.status==='published'?'published':b.status==='archived'&&actor.role==='admin'?'archived':actor.role==='admin'&&b.status==='draft'?'draft':'review';
 const z={...v,id:old?.id||s.random(),owner:old?.owner||actor.id||'beheer',status,updated:new Date().toISOString(),version:s.random()};
 const meta=publicMeta(z);
 const lua="local old=redis.call('HGET',KEYS[1],ARGV[1]); if ARGV[2]=='' then if old or redis.call('HLEN',KEYS[1])>=200 then return 0 end else if not old or cjson.decode(old).version~=ARGV[2] then return 0 end end; redis.call('HSET',KEYS[1],ARGV[1],ARGV[3]); redis.call('SET',KEYS[2],ARGV[4]); return 1";
 const ok=await s.redis('EVAL',lua,2,INDEX,contentKey(z.id),z.id,old?.version||'',JSON.stringify(meta),JSON.stringify(z));if(Number(ok)!==1)s.fail(409,'Bibliotheek vol (maximaal 200) of fragment intussen gewijzigd.');
 return meta;
}
async function profile(group){return parse(await s.redis('GET',s.prefix+'taal:class:'+group))?.profile||'';}
async function getAssignment(group){return parse(await s.redis('GET',assignmentKey(group)));}
async function assignment(actor,b){
 staff(actor);const group=s.className(b.group);if(!s.canReadGroup(actor,group))s.fail(403,'Geen toegang tot deze klas.');
 const p=await profile(group);
 if(b.action==='assignment')return {profile:p,assignment:await getAssignment(group)};
 const pupils=(await s.redis('HVALS',s.users)||[]).map(JSON.parse).filter(u=>s.recordRole(u)==='student'&&u.active&&u.group===group);
 const years=[...new Set(pupils.map(y.yearOf))];if(years.length!==1)s.fail(409,'Kies een klas met één actief schooljaar.');
 if(b.action==='assignment-clear'){await s.redis('DEL',assignmentKey(group));return {ok:true};}
 const z=await get(b.id);if(z.status!=='published'||!z.profiles.includes(p))s.fail(400,'Kies een gepubliceerd fragment voor het pakket van deze klas.');
 if(b.views!==undefined&&b.views!==null&&![1,2,3].includes(b.views))s.fail(400,'Kies 1, 2, 3 of onbeperkt luisteren.');
 const level=b.level===undefined?defaultLevel(z):b.level;
 if(!fragmentLevels(z).includes(level))s.fail(400,'Kies een niveau dat voor dit fragment is vrijgegeven.');
 const a={id:z.id,title:z.title,level,schoolYear:years[0],at:new Date().toISOString(),...(b.views!==undefined?{views:b.views}:{})};await s.redis('SET',assignmentKey(group),JSON.stringify(a),'EX',15552000);return a;
}
function choose(candidates,seen,rng=Math.random){const fresh=candidates.filter(z=>!seen.has(z.id));const pool=fresh.length?fresh:candidates;return pool.length?pool[Math.min(pool.length-1,Math.floor(rng()*pool.length))]:null;}
async function available(u,b,seen){
 const p=await profile(u.group);if(!profiles.includes(p))s.fail(409,'Laat de beheerder eerst het leerstofpakket van je klas instellen.');
 const all=(await metadata()).filter(z=>z.status==='published'&&z.profiles.includes(p));
 const a=await getAssignment(u.group),assigned=a?.schoolYear===y.yearOf(u)?all.find(z=>z.id===a.id):null;
 let z,level;
 if(b.mode==='assigned'){if(!assigned||!assignmentLevel(assigned,a))s.fail(409,'Er is geen beschikbaar klasfragment op het klaargezette niveau.');z=assigned;level=assignmentLevel(z,a);}
 else if(b.mode==='week'){level=b.level;z=all.find(x=>x.id===b.fragmentId&&fragmentLevels(x).includes(level)&&(!b.skill||x.skills.includes(b.skill)));}
 else {level=b.level;z=choose(all.filter(x=>fragmentLevels(x).includes(level)&&(!b.skill||x.skills.includes(b.skill))&&(b.mode!=='approved-ai'||x.source==='ai')),seen);}
 if(!z)s.fail(409,'Geen passend gepubliceerd fragment. Kies een ander niveau of vaardigheid.');
 const full=await get(z.id);if(full.status!=='published'||full.version!==z.version||!fragmentLevels(full).includes(level))s.fail(409,'Fragment gewijzigd. Probeer opnieuw.');
 return {fragment:{...full,level},profile:p,...(b.mode==='assigned'&&Object.hasOwn(a,'views')?{assignedViews:a.views}:{})};
}
module.exports={profiles,levels,fragmentLevels,defaultLevel,assignmentLevel,genres,skills,youtube,mediaURL,validate,staff,list,detail,save,profile,getAssignment,assignment,choose,available,metadata};
