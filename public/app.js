'use strict';
const $=id=>document.getElementById(id),m=(tag,t,cl)=>{const e=document.createElement(tag);if(t!=null)e.textContent=t;if(cl)e.className=cl;return e;};
let account=null,settings=null,exercise=null,media=null,yt=null,audioURL=null,active=false,plays=0,ready=false,serial=0,firstFinished=false,revealing=false;
const panel=id=>{for(const n of ['login','change','staff','setup','exercise','report','history'])$(n).hidden=n!==id;$('labMain').classList.toggle('exercise-mode',id==='exercise');window.scrollTo(0,0);};
async function call(route,action,b={}){const r=await fetch('/api/'+route,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...b})});const d=await r.json();if(!r.ok)throw Error(d.error||'Er ging iets mis.');return d;}
async function run(button,fn){if(button?.disabled)return;$('error').textContent='';if(button)button.disabled=true;try{await fn();}catch(e){$('error').textContent=e.message;}finally{if(button)button.disabled=false;update();if(!$('setup').hidden)updateAvailability();}}
function stop(){serial++;ready=false;active=false;firstFinished=false;revealing=false;if(yt){try{yt.destroy();}catch{}yt=null;}if(media){media.pause();media.src='';media=null;}if(audioURL){URL.revokeObjectURL(audioURL);audioURL=null;}$('player').replaceChildren();exercise=null;update();}
async function configure(u){account=u;$('nav').hidden=!u;$('who').textContent=u?.username||'';$('historyBtn').hidden=u?.role!=='student';$('home').hidden=u?.role!=='student';window.SFCGoal?.show(u?.role==='student'&&!u.mustChange);if(!u)return panel('login');if(u.mustChange)return panel('change');if(u.role!=='student')return panel('staff');await setup();}
$('toggle').onclick=()=>{const p=$('pw');p.type=p.type==='password'?'text':'password';$('toggle').textContent=p.type==='password'?'Tonen':'Verbergen';};
$('loginForm').onsubmit=e=>{e.preventDefault();run(e.submitter,async()=>{const u=await call('account','login',{username:$('code').value,password:$('pw').value});$('pw').value='';$('pw').type='password';await configure(u);});};
$('logout').onclick=()=>run($('logout'),async()=>{await call('account','logout');stop();location.reload();});
async function setup(){stop();settings=null;panel('setup');$('start').disabled=true;settings=await call('practice','setup');$('profile').textContent=settings.profile?'Leerstofpakket '+settings.profile+' · '+account.group:'Er is nog geen leerstofpakket ingesteld.';$('mode').querySelector('[value=assigned]').hidden=!settings.assignment;$('mode').querySelector('[value=week]').hidden=!settings.weekFragment;$('mode').querySelector('[value=fresh]').hidden=!settings.aiEnabled;if($('mode').selectedOptions[0]?.hidden)$('mode').value='library';
 $('skill').replaceChildren(new Option('Afwisselende luistervaardigheden',''),...Object.entries(settings.skills).map(([v,t])=>new Option(t,v)));
 $('assignment').hidden=!settings.assignment;$('assignment').textContent=settings.assignment?'Klasfragment: '+settings.assignment.title+'. Kies Klasfragment van je leerkracht.':'';
 $('target').hidden=!settings.target;$('target').textContent=settings.target?'Gerichte opdracht: '+settings.target.label+' · '+settings.target.level:'';
 if(settings.target){$('skill').value=settings.target.skill;$('level').value=settings.target.level;}
 $('reminder').replaceChildren(...settings.reminder.map(x=>m('p',x.label+' — '+x.tip)));$('reminder').hidden=!settings.reminder.length;updateAvailability();}
function updateAvailability(){if(!settings)return;const mode=$('mode').value;if(mode==='week'&&settings.weekFragment){$('level').value=settings.weekFragment.level;if(settings.weekFragment.topic)$('skill').value=settings.weekFragment.topic;if(settings.weekFragment.count)$('count').value=String(settings.weekFragment.count);}const skill=$('skill').value,level=mode==='assigned'&&settings.assignment?settings.assignment.level:$('level').value;$('challengeNotice').hidden=level!=='uitdagend';$('genreBox').hidden=mode!=='fresh';$('level').disabled=mode==='assigned'||mode==='week';$('skill').disabled=mode==='assigned';if(mode==='assigned'&&settings.assignment)$('level').value=settings.assignment.level;$('advice').hidden=!skill||mode==='assigned'||!settings.advice?.[skill];$('advice').textContent='Aanbevolen niveau: '+(settings.advice?.[skill]||'basis');const n=settings.available.filter(z=>z.level===level&&(!skill||z.skills.includes(skill))&&(mode!=='approved-ai'||z.source==='ai')).length;$('available').textContent=mode==='fresh'?'AI maakt een nieuw kort gesproken fragment. Het is niet vooraf nagekeken.':mode==='assigned'?'Je leraar heeft het fragment gekozen.':mode==='week'?'Weekopdracht: '+(settings.weekFragment?.title||'niet beschikbaar')+ '.':n+' passende gepubliceerde fragmenten.';$('start').disabled=!settings.profile||(mode==='library'||mode==='approved-ai')&&!n||mode==='assigned'&&!settings.assignment||mode==='week'&&!settings.weekFragment||mode==='fresh'&&!settings.aiEnabled;}
$('advice').onclick=()=>{const v=settings?.advice?.[$('skill').value];if(v){$('level').value=v;updateAvailability();}};
for(const id of ['mode','level','skill'])$(id).onchange=updateAvailability;
$('setupForm').onsubmit=e=>{e.preventDefault();run(e.submitter,async()=>{const z=await call('practice','start',{mode:$('mode').value,level:$('level').value,skill:$('skill').disabled?'':$('skill').value,count:Number($('count').value),genre:$('genre').value});begin(z);});};
$('home').onclick=$('again').onclick=()=>run(null,setup);
function update(){if(!$('plays'))return;$('plays').textContent=exercise?(exercise.views==null?'Onbeperkt luisteren':plays+' / '+exercise.views+' luisterbeurten'):'';
 $('play').disabled=!exercise||!ready||!active&&exercise.views!=null&&plays>=exercise.views;$('pause').disabled=!ready||!active;$('play').textContent=active?'▶ Hervatten':'▶ Luisteren';}
function showQuestions(questions){
 $('questions').replaceChildren(...questions.map((q,i)=>{const box=m('div',null,'question'),l=m('label',(i+1)+'. '+q.question);l.htmlFor='a'+i;const t=m('textarea');t.id=l.htmlFor;t.required=true;t.maxLength=1500;box.append(l,t);return box;}));
 $('questions').hidden=false;$('grade').hidden=false;$('questionGate').hidden=true;$('revealRetry').hidden=true;
 $('exerciseHeading').textContent='Beantwoord de vragen';$('exerciseIntro').textContent='Beluister het volledige fragment en beantwoord de vragen. De vragen volgen de volgorde van het fragment.';
}
async function revealQuestions(){
 if(!exercise?.questionsLocked||!firstFinished||revealing)return;
 const seq=serial,id=exercise.id;revealing=true;
 $('gateMessage').textContent='Je hebt de eerste luisterbeurt voltooid. De vragen worden geladen…';$('revealRetry').hidden=true;
 try{
  const result=await call('practice','reveal',{id});
  if(seq!==serial||exercise?.id!==id)return;
  if(!Array.isArray(result.questions)||result.questions.length!==exercise.questionCount)throw Error('Niet alle vragen konden worden geladen.');
  exercise.questions=result.questions;exercise.questionsLocked=false;showQuestions(result.questions);
 }catch(e){
  if(seq!==serial||exercise?.id!==id)return;
  $('gateMessage').textContent='De eerste luisterbeurt is voltooid, maar de vragen konden niet worden geladen. '+e.message;
  $('revealRetry').hidden=false;
 }finally{if(seq===serial)revealing=false;}
}
$('revealRetry').onclick=()=>revealQuestions();
function finishListen(seq){
 if(seq!==serial||!exercise||!active)return;
 active=false;firstFinished=true;update();
 if(exercise.questionsLocked)void revealQuestions();
}
function begin(z){stop();exercise=z;plays=0;active=false;const seq=serial;
 $('title').textContent=z.title;$('source').textContent=z.source==='ai'?'AI-gegenereerde stem · '+z.level:z.source==='youtube'?'Authentiek YouTube-fragment · '+z.level:'Audio van de leerkracht · '+z.level;
 if(z.questionsLocked){
  $('questions').replaceChildren();$('questions').hidden=true;$('grade').hidden=true;
  $('questionGate').hidden=false;$('revealRetry').hidden=true;
  $('gateMessage').textContent='Uitdagend niveau: beluister het fragment eerst helemaal. De vragen verschijnen automatisch zodra je eerste luisterbeurt is afgelopen.';
  $('exerciseHeading').textContent='Beluister eerst het fragment';$('exerciseIntro').textContent='Je krijgt de vragen pas na de eerste volledige luisterbeurt.';
 }else showQuestions(z.questions);
 panel('exercise');$('playerStatus').textContent='Fragment laden…';
 if(z.source==='youtube'){
  const node=m('div');node.id='ytplayer';$('player').append(node);
  const init=()=>{if(serial!==seq||!exercise)return;yt=new YT.Player(node,{host:'https://www.youtube-nocookie.com',videoId:z.media,playerVars:{controls:0,disablekb:1,playsinline:1,rel:0,origin:location.origin},events:{onReady:()=>{if(serial!==seq)return;ready=true;$('playerStatus').textContent='Klaar om te luisteren.';update();},onStateChange:e=>{if(serial!==seq)return;if(e.data===0){finishListen(seq);}else if(e.data===1&&!active){try{yt.pauseVideo();}catch{}}},onError:()=>{if(serial!==seq)return;$('playerStatus').textContent='Deze video kan niet worden afgespeeld. Kies een ander fragment.';ready=false;update();}}});};
  if(window.YT?.Player)init();else{window.onYouTubeIframeAPIReady=init;if(!document.querySelector('script[data-youtube]')){const t=m('script');t.dataset.youtube='1';t.src='https://www.youtube.com/iframe_api';t.onerror=()=>{$('playerStatus').textContent='YouTube-speler kon niet worden geladen.';};document.head.append(t);}}
 }else{
  media=m(!z.audio&&/\.(mp4|webm)(?:$|\?)/i.test(z.media||'')?'video':'audio');media.preload='metadata';media.setAttribute('aria-label','Luisterfragment');
  if(z.audio){const bytes=Uint8Array.from(atob(z.audio),c=>c.charCodeAt(0));audioURL=URL.createObjectURL(new Blob([bytes],{type:'audio/wav'}));media.src=audioURL;}else media.src=z.media;
  media.onloadedmetadata=()=>{if(serial!==seq)return;ready=true;$('playerStatus').textContent='Klaar om te luisteren.';update();};media.onended=()=>finishListen(seq);media.onerror=()=>{if(serial===seq){$('playerStatus').textContent='Audio kon niet worden afgespeeld.';ready=false;update();}};$('player').append(media);
 }update();
}
$('play').onclick=async()=>{if(!ready||!exercise)return;if(!active){if(exercise.views!=null&&plays>=exercise.views)return;plays++;active=true;if(media)media.currentTime=0;else yt.seekTo(0,true);}try{if(media)await media.play();else yt.playVideo();}catch{$('playerStatus').textContent='Afspelen mislukt. Probeer opnieuw.';}update();};
$('pause').onclick=()=>{if(media)media.pause();else if(yt)yt.pauseVideo();update();};
function render(record,parent){parent.append(m('h3',record.title+' · '+record.points+'/'+record.max));for(const q of record.items){const box=m('div',null,'question '+(q.points===2?'good':q.points>0?'partial':'bad'));box.append(m('strong',q.question+' · '+q.points+'/2'),m('p','Jouw antwoord: '+q.student),m('p','Voorbeeldantwoord: '+q.answer),m('p','Feedback: '+q.feedback));parent.append(box);}}
$('answerForm').onsubmit=e=>{e.preventDefault();run($('grade'),async()=>{if(!exercise)throw Error('Start een oefening.');if(exercise.questionsLocked)throw Error('Beluister eerst het volledige fragment.');const answers=exercise.questions.map((_,i)=>$('a'+i).value.trim());if(answers.some(a=>!a))throw Error('Beantwoord alle vragen.');const reflection=await window.SFCReflection.ask();if(!reflection)return;const d=await call('practice','grade',{id:exercise.id,answers,reflection});stop();$('results').replaceChildren();render(d.record,$('results'));panel('report');window.SFCGoal?.refresh();});};
$('print').onclick=()=>window.print();$('historyBtn').onclick=()=>run(null,async()=>{stop();const d=await call('account','history');$('historyRows').replaceChildren();for(const r of d.results){const box=m('details');box.append(m('summary',new Date(r.date).toLocaleDateString('nl-BE')+' · '+r.title+' · '+r.points+'/'+r.max));render(r,box);$('historyRows').append(box);}if(!d.results.length)$('historyRows').textContent='Je hebt nog geen resultaten.';panel('history');});
call('account','me').then(configure).catch(()=>configure(null));
