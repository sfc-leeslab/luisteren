'use strict';
module.exports=(_req,res)=>{res.setHeader('Cache-Control','no-store');return res.status(410).json({error:'Deze oude route is uitgeschakeld. Gebruik de beveiligde LuisterLab-versie.'});};
