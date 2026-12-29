'use strict';
(()=>{
 const questions=[
 ['ease','Hoe ging de oefening?',[['smooth','Heel vlot'],['good','Best goed'],['hard','Een beetje moeilijk'],['veryHard','Heel moeilijk']]],
 ['preparation','Hoe goed was je voorbereid?',[['well','Ik had goed gestudeerd of geoefend.'],['fair','Ik had behoorlijk gestudeerd of geoefend.'],['little','Ik had een beetje gestudeerd of geoefend.'],['none','Ik had niet gestudeerd of geoefend.'],['notNeeded','Ik hoefde me niet voor te bereiden.']]],
 ['independence','Hoe zelfstandig heb je gewerkt?',[['alone','Ik kon alles zelf.'],['some','Ik had een beetje hulp nodig.'],['much','Ik had veel hulp nodig.']]],
 ['next','Wat wil je de volgende keer doen?',[['same','Op dezelfde manier verder oefenen.'],['study','De leerstof beter bekijken.'],['practice','Extra oefeningen maken.'],['help','Hulp vragen aan mijn leerkracht.'],['harder','Een moeilijkere oefening proberen.']]]
 ];
 const el=(tag,text)=>{const a=document.createElement(tag);if(text)a.textContent=text;return a;};
 let active=null;
 function ask(){
  if(active)return active;
  active=new Promise(resolve=>{
   const dialog=el('dialog'),form=el('form');dialog.className='sfc-reflection';dialog.setAttribute('aria-labelledby','sfc-reflection-title');
   const h=el('h2','Denk even na over je oefening');h.id='sfc-reflection-title';
   form.append(h,el('p','Beantwoord deze vragen voordat je je score ziet. Er zijn geen foute antwoorden. Je antwoorden veranderen je score niet.'));
   for(const [name,title,options] of questions){
    const group=el('fieldset');group.append(el('legend',title));
    for(const [value,text] of options){const label=el('label'),input=el('input');input.type='radio';input.name=name;input.value=value;input.required=true;label.append(input,document.createTextNode(text));group.append(label);}
    form.append(group);
   }
   const label=el('label','Wil je nog iets vertellen? (niet verplicht)'),note=el('textarea');note.name='note';note.maxLength=500;note.rows=3;note.placeholder='Bijvoorbeeld: ik vond de laatste vraag moeilijk.';label.append(note);
   form.append(label,el('p','Schrijf geen namen, wachtwoorden of contactgegevens. Je leerkracht kan je reflectie lezen.'));
   const error=el('p');error.setAttribute('role','alert');form.append(error);
   const actions=el('div');actions.className='sfc-reflection-actions';const back=el('button','Terug naar oefening'),send=el('button','Indienen en resultaat bekijken');back.type='button';send.type='submit';actions.append(back,send);form.append(actions);
   let value=null;back.addEventListener('click',()=>dialog.close());
   dialog.addEventListener('close',()=>{dialog.remove();active=null;resolve(value);},{once:true});
   form.addEventListener('submit',e=>{e.preventDefault();const data=Object.fromEntries(new FormData(form));if(/\b[^\s@]+@[^\s@]+\.[a-z]{2,}\b|\b\d{7,}\b/i.test(data.note)){error.textContent='Vermeld geen contactgegevens in je reflectie.';return;}value=data;dialog.close();});
   dialog.append(form);document.body.append(dialog);dialog.showModal();h.tabIndex=-1;h.focus();
  });
  return active;
 }
 window.SFCReflection={ask};
})();
