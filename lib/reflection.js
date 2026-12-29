'use strict';
// Stable values shared by all labs. Never pass this information to the grading AI.
const choices={
 ease:{smooth:'Heel vlot',good:'Best goed',hard:'Een beetje moeilijk',veryHard:'Heel moeilijk'},
 preparation:{well:'Goed gestudeerd of geoefend',fair:'Behoorlijk gestudeerd of geoefend',little:'Een beetje gestudeerd of geoefend',none:'Niet gestudeerd of geoefend',notNeeded:'Voorbereiden was niet nodig'},
 independence:{alone:'Alles zelf',some:'Een beetje hulp',much:'Veel hulp'},
 next:{same:'Op dezelfde manier oefenen',study:'De leerstof beter bekijken',practice:'Extra oefeningen maken',help:'Hulp vragen',harder:'Een moeilijkere oefening proberen'}
};
function read(v,required=false){
 if(v===undefined&&!required)return null; // older clients and historic records
 if(!v||typeof v!=='object'||Array.isArray(v))throw Object.assign(Error('Vul eerst je zelfreflectie in.'),{status:400});
 const out={};
 for(const [k,opts] of Object.entries(choices)){
  if(typeof v[k]!=='string'||!Object.hasOwn(opts,v[k]))throw Object.assign(Error('Beantwoord alle vier de reflectievragen.'),{status:400});
  out[k]=v[k];
 }
 if(v.note!==undefined&&(typeof v.note!=='string'||v.note.length>500))throw Object.assign(Error('Je toelichting mag maximaal 500 tekens lang zijn.'),{status:400});
 out.note=(v.note||'').trim().replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g,' ');
 if(/\b[^\s@]+@[^\s@]+\.[a-z]{2,}\b|\b\d{7,}\b/i.test(out.note))throw Object.assign(Error('Vermeld geen contactgegevens in je reflectie.'),{status:400});
 return out;
}
function existing(v){try{return read(v)}catch{return null}}
function signal(v,points,max,pending=0){
 const r=existing(v);
 return !!(r&&['well','fair'].includes(r.preparation)&&pending===0&&Number.isFinite(points)&&Number.isFinite(max)&&max>0&&points/max<.5);
}
function display(v){const r=existing(v);return r?{ease:choices.ease[r.ease],preparation:choices.preparation[r.preparation],independence:choices.independence[r.independence],next:choices.next[r.next],note:r.note}:null;}
module.exports={choices,read,existing,signal,display};
