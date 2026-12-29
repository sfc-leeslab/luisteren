'use strict';
const s=require('../lib/security'),m=require('../lib/monitor');
module.exports=async(req,res)=>{res.setHeader('Cache-Control','no-store');try{
 if(req.method!=='POST')return res.status(403).json({error:'Geen toegang.'});
 const b=s.body(req);if(!m.verify(b))return res.status(403).json({error:'Geen toegang.'});
 const data=await m.local(b);if(data.replay)return res.status(403).json({error:'Geen toegang.'});
 return res.status(200).json(data);
}catch{return res.status(503).json({error:'Controle niet beschikbaar.'});}};
