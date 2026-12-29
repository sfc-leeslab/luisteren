'use strict';
const s=require('../lib/security'),goals=require('../lib/goals');
module.exports=async(req,res)=>{res.setHeader('Cache-Control','no-store');try{
 if(req.method!=='POST')s.fail(405,'Gebruik POST.');s.originCheck(req);
 const u=await s.auth(req,'student',false,'luisterlab');await s.limit('goals:'+u.id,90,60);
 const state=await goals.state(u,{labs:['luisterlab']});const week=await require('../lib/week-task').student(u,'luisterlab').catch(()=>null);return res.status(200).json({...state,week});
}catch(e){return s.sendError(res,e);}};
