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
 let enabled=false,seq=0;
 async function refresh(){
  if(!enabled)return;const card=document.getElementById('sfcGoalCard');if(!card)return;const n=++seq;
  try{const response=await fetch('/api/goal',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:'{}'});if(!response.ok)throw Error();const d=await response.json();if(!enabled||n!==seq)return;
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
  }catch{if(n===seq){card.hidden=true;card.replaceChildren();}}
 }
 function show(v){enabled=!!v;seq++;const card=document.getElementById('sfcGoalCard');if(card){card.hidden=true;card.replaceChildren();}if(enabled)refresh();}
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});
 window.SFCGoal={show,refresh,progress,content,names};
})();
