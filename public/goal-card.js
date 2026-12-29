'use strict';
(()=>{
 const names={schrijflab:'SchrijfLab',leeslab:'LeesLab',taallab:'TaalLab',woordlab:'WoordLab',luisterlab:'LuisterLab'};
 const m=(tag,t,cls)=>{const e=document.createElement(tag);if(t!=null)e.textContent=t;if(cls)e.className=cls;return e;};
 function progress(g){
  const row=m('div',null,'sfc-goal-progress'),p=m('progress');p.max=g.target;p.value=Math.min(g.done||0,g.target);p.setAttribute('aria-label','Voortgang leerdoel');row.append(p,m('strong',p.value+'/'+g.target));return row;
 }
 function content(g){const box=m('div');box.append(m('p','Maak '+g.target+' oefeningen in '+names[g.lab]+'.'),progress(g),m('p',g.done>=g.target?'Goed gedaan! Je hebt je leerdoel bereikt.':'Goed bezig! Nog '+(g.target-(g.done||0))+' '+(g.target-(g.done||0)===1?'oefening':'oefeningen')+' te gaan.'));return box;}
 // A dismissal is a local display preference, not a change to the goal or its history.
 const storageKey='sfc-luisterlab-dismissed-goals-v1';
 const dismissed=new Set();
 const goalKey=g=>g.id||[g.lab,g.at,g.target].join('|');
 function savedDismissals(){
  try{const values=JSON.parse(localStorage.getItem(storageKey)||'[]');return Array.isArray(values)?values.filter(v=>typeof v==='string'):[];}catch{return [];}
 }
 function isDismissed(g){const key=goalKey(g);return dismissed.has(key)||savedDismissals().includes(key);}
 function dismiss(g,card){
  const key=goalKey(g);dismissed.add(key);
  try{localStorage.setItem(storageKey,JSON.stringify([...new Set([...savedDismissals().filter(v=>v!==key),key])].slice(-100)));}catch{}
  card.hidden=true;card.replaceChildren();
 }
 const weekLab='luisterlab';
 function weekCard(card){
  let el=document.getElementById('sfcWeekCard');
  if(!el){el=m('section',null,'sfc-goal-card');el.id='sfcWeekCard';el.hidden=true;card.before(el);}
  return el;
 }
 function setChoice(id,value){
  if(value===undefined||value===null||value==='')return true;
  const el=document.getElementById(id);if(!el||![...el.options||[]].some(o=>o.value===String(value)&&!o.disabled&&!o.hidden)||el.disabled&&el.value!==String(value))return false;
  el.value=String(value);el.dispatchEvent(new Event('change',{bubbles:true}));return el.value===String(value);
 }
 async function applyWeek(f){
  if(window.SFCWeekApply)return window.SFCWeekApply(f,setChoice);
  const el=id=>document.getElementById(id);
  if(weekLab==='schrijflab'){
   if(!el('type')?.getClientRects().length)return false;
   if(el('answer')?.value?.trim()&&!confirm('Je hebt al een tekst geschreven. Wil je de oefeninstellingen aanpassen?'))return false;
   return setChoice('mode','oefenen')&&setChoice('type',f.topic)&&setChoice('level',f.level);
  }
  if(weekLab==='leeslab')return !!el('readFocus')?.getClientRects().length&&setChoice('readFocus',f.topic)&&setChoice('level',f.level)&&setChoice('count',f.count);
  if(weekLab==='taallab'){
   if(!el('studentTopics')?.getClientRects().length||!setChoice('track','regular')||!setChoice('level',f.level)||!setChoice('count',f.count))return false;
   if(f.topic){const inputs=[...el('studentTopics').querySelectorAll('input[type=checkbox]')];if(!inputs.some(x=>x.value===f.topic&&!x.disabled))return false;for(const x of inputs){x.checked=x.value===f.topic;x.dispatchEvent(new Event('change',{bubbles:true}));}}
   return true;
  }
  if(weekLab==='spreeklab')return !!el('type')?.getClientRects().length&&setChoice('type',f.topic)&&setChoice('level',f.level);
  if(weekLab==='luisterlab')return !!el('skill')?.getClientRects().length&&setChoice('mode',f.fragmentId?'week':'library')&&setChoice('skill',f.topic)&&setChoice('level',f.level)&&setChoice('count',f.count);
  return false;
 }
 function renderWeek(card,t){
  const el=weekCard(card);el.replaceChildren();el.hidden=!t;if(!t)return;
  el.append(m('h3','Opdracht van mijn leerkracht'),m('p',t.label||'Vrij oefenen'),m('p',(t.done===null?'Voortgang niet beschikbaar':t.done+' / '+t.target+' oefeningen')+' · uiterlijk '+t.due));
  if(t.done!==null){const bar=m('progress');bar.max=t.target;bar.value=Math.min(t.done,t.target);el.append(bar);}
  if(Object.keys(t.filter||{}).length&&t.due>=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Brussels',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())){
   const b=m('button','Instellingen van mijn opdracht gebruiken');b.type='button';const feedback=m('p');feedback.setAttribute('role','status');
   b.onclick=async()=>{b.disabled=true;try{feedback.textContent=await applyWeek(t.filter)?'Instellingen toegepast. Start de oefening wanneer je klaar bent.':'Open eerst het startscherm van dit lab en controleer de beschikbare instellingen.';}catch{feedback.textContent='Instellingen niet beschikbaar. Controleer je opdracht in LeerLab.';}finally{b.disabled=false;}};el.append(b,feedback);
  }
 }
  let enabled=false,seq=0;
 async function refresh(){
  if(!enabled)return;const card=document.getElementById('sfcGoalCard');if(!card)return;const n=++seq;
  try{const response=await fetch('/api/goal',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:'{}'});if(!response.ok)throw Error();const d=await response.json();if(!enabled||n!==seq)return;renderWeek(card,d.week);
   card.replaceChildren();const g=d.goal||d.completedGoals?.[0];card.hidden=!g||(!d.goal&&isDismissed(g));if(card.hidden)return;
   const heading=m('div',null,'sfc-goal-heading');
   heading.append(m('h3',d.goal?'🎯 Mijn persoonlijke leerdoel':'✓ Leerdoel bereikt'));
   if(!d.goal){
    const close=m('button','×','sfc-goal-dismiss');close.type='button';
    close.setAttribute('aria-label','Melding over bereikt leerdoel sluiten');close.title='Melding sluiten';
    close.addEventListener('click',()=>dismiss(g,card));heading.append(close);
   }
   card.append(heading,content(g));
   const a=m('a',d.goal?'Bekijk mijn leerdoel in LeerLab':'Kies een nieuw leerdoel in LeerLab');a.href='https://sfc-leerlab.vercel.app/';card.append(a);
  }catch{if(n===seq){card.hidden=true;card.replaceChildren();renderWeek(card,null);}}
 }
 function show(v){enabled=!!v;seq++;const card=document.getElementById('sfcGoalCard');if(card){card.hidden=true;card.replaceChildren();renderWeek(card,null);}if(enabled)refresh();}
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});
 window.SFCGoal={show,refresh,progress,content,names};
})();
