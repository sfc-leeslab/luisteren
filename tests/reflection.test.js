'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),s=require('../lib/security'),r=require('../lib/listen-results');
test('one finished listening exercise saves its pre-submission reflection with its score',async()=>{
 const original=s.redis,student={id:'p',username:'p',version:'v',schoolYear:'2026-2027'};
 const reflection={ease:'hard',preparation:'well',independence:'some',next:'practice',note:'Meer oefenen.'};
 let saved=null;
 s.redis=async(cmd,lua,n,...rest)=>{assert.equal(cmd,'EVAL');saved=JSON.parse(rest.slice(n)[4]);return 1;};
 try{const record=await r.finish(student,{raw:'draft',data:{id:'e',revealed:true,level:'basis',questions:[{question:'Wat?',answer:'Iets',category:'kern'}]}},['Geen idee'],[{points:0,feedback:'Probeer opnieuw.'}],reflection);assert.deepEqual(saved.reflection,reflection);assert.equal(saved.points,0);assert.equal(record.max,2);}finally{s.redis=original;}
});
