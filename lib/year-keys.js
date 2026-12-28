'use strict';
const prefix='sfc:schrijflab:v2:';
const CONFIG=prefix+'year:config';
const initial='2026-2027';
const LABS=['schrijflab','leeslab','taallab','woordlab','luisterlab','spreeklab'];
const validYear=y=>typeof y==='string'&&/^20\d\d-20\d\d$/.test(y)&&Number(y.slice(5))===Number(y.slice(0,4))+1;
const yearOf=u=>validYear(u?.schoolYear)?u.schoolYear:initial;
function currentCalendarYear(now=new Date()){
 const [y,m]=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Brussels',year:'numeric',month:'2-digit'}).format(now).split('-').map(Number);
 const start=m>=9?y:y-1;return start+'-'+(start+1);
}
function expiry(year,keepYears){if(!validYear(year)||!Number.isInteger(keepYears)||keepYears<1||keepYears>8)throw Error('Ongeldige bewaartermijn');return Math.floor(Date.UTC(Number(year.slice(5))+keepYears,8,1)/1000);}
function activeKey(lab,id){const names={schrijflab:'history:',leeslab:'read:history:',taallab:'taal:history:',woordlab:'woord:history:',luisterlab:'listen:history:',spreeklab:'speak:history:'};if(!LABS.includes(lab))throw Error('Ongeldig lab');return prefix+names[lab]+id;}
function archiveKey(lab,id,year){if(!LABS.includes(lab)||!validYear(year))throw Error('Ongeldig archief');return prefix+'archive:'+id+':'+year+':'+lab;}
function archiveMeta(id,year){if(!validYear(year))throw Error('Ongeldig archief');return prefix+'archive:'+id+':'+year+':meta';}
const draftKeys=id=>[prefix+'read:exercise:'+id,prefix+'taal:exercise:'+id,prefix+'woord:exercise:'+id,prefix+'listen:exercise:'+id,prefix+'speak:exercise:'+id];
const configShape=(keepYears)=>({initial,keepYears,expiry:Object.fromEntries(Array.from({length:30},(_,i)=>{const a=2026+i,y=a+'-'+(a+1);return [y,expiry(y,keepYears)];}))});
// Lua snippet inserted BEFORE the append, checks expiry before writing.
// Per account year, not calendar date; legacy accounts belong to initial year.
function appendLua(account,key,value,configKey){
 return 'local yc=redis.call("GET",'+configKey+'); local exp=nil; if yc then local c=cjson.decode(yc); exp=tonumber(c.expiry['+account+'.schoolYear or c.initial]); if not exp or exp<=tonumber(redis.call("TIME")[1]) then return 0 end end; redis.call("LPUSH",'+key+','+value+'); if exp then redis.call("EXPIREAT",'+key+',exp) else redis.call("EXPIRE",'+key+',15552000) end; ';
}
// Delete every archived payload and metadata along with account; no caller-supplied key.
const deleteArchiveLua='local stored=cjson.decode(ARGV[2]); for yr,_ in pairs(stored.archiveYears or {}) do for _,l in ipairs({"schrijflab","leeslab","taallab","woordlab","luisterlab","spreeklab","meta"}) do redis.call("DEL","'+prefix+'archive:"..stored.id..":"..yr..":"..l) end end; ';
module.exports={prefix,CONFIG,initial,LABS,validYear,yearOf,currentCalendarYear,expiry,activeKey,archiveKey,archiveMeta,draftKeys,configShape,appendLua,deleteArchiveLua};
