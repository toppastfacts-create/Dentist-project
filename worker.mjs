// All scheduling values are clinic-local minutes in Asia/Yerevan (UTC+04:00).
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const slug = v => typeof v === 'string' && /^[a-z0-9_-]{1,32}$/.test(v);
const hy = v => typeof v === 'string' && /[\u0531-\u0586\u0400-\u04ff]/u.test(v) && !/[a-z]/i.test(v) && v.length <= 650;
const int = (v,min,max) => Number.isInteger(v) && v>=min && v<=max;
function fail(status,code) { throw Object.assign(new Error(code),{status,code}); }
function need(ok) { if(!ok) fail(400,'invalid'); }
function validDay(v) { return DAY.test(v) && !isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v); }
const phoneOK = v => typeof v==='string' && /^\+?[0-9 ()-]{7,22}$/.test(v) && v.replace(/\D/g,'').length>=7;
const span = x => int(x.start,0,1439) && int(x.end,1,1440) && x.end>x.start;
export function validateConfig(c) {
  for(const k of ['dentists','services','shifts','blocks','announcements','faq']) need(Array.isArray(c[k]) && c[k].length<=400);
  for(const list of [c.dentists,c.services]) {
    need(list.length>0 && new Set(list.map(x=>x.id)).size===list.length);
    for(const x of list) need(slug(x.id) && hy(x.name));
  }
  for(const s of c.services) need(int(s.minutes,5,240) && int(s.buffer,0,120) && hy(s.advice));
  const ids=new Set(c.dentists.map(x=>x.id));
  for(const x of c.shifts) need(ids.has(x.dentist) && (int(x.weekday,0,6) || validDay(x.weekday)) && span(x));
  for(const x of c.blocks) need((x.dentist==='*'||ids.has(x.dentist)) && validDay(x.day) && span(x));
  need(c.announcements.every(hy) && c.faq.every(f=>hy(f.question)&&hy(f.answer)));
  need(c.phone==='' || phoneOK(c.phone));
}
// The same CTE drives both public offers and the write statement. D1 serializes writes.
export const slotsSQL = `WITH RECURSIVE dates(day,n) AS (
 SELECT ?1,0 UNION ALL SELECT date(day,'+1 day'),n+1 FROM dates WHERE n+1<?2
), ticks(t) AS (SELECT 0 UNION ALL SELECT t+15 FROM ticks WHERE t<1425),
options AS (
 SELECT DISTINCT day,t start,d.id dentist,p.id service,d.name dentist_label,p.name service_label,p.minutes,p.buffer
 FROM dates JOIN shifts h ON (h.weekday=dates.day OR h.weekday=CAST(strftime('%w',dates.day) AS INTEGER))
 JOIN clinicians d ON d.id=h.dentist AND d.id=?3 JOIN procedures p ON p.id=?4
 JOIN ticks ON t>=h.start AND t+p.minutes+p.buffer<=h.end
 WHERE day BETWEEN date('now','+4 hours') AND date('now','+4 hours','+90 days')
 AND unixepoch(day)+t*60-14400>unixepoch('now')
 AND NOT EXISTS(SELECT 1 FROM closures b WHERE b.day=dates.day AND b.dentist IN ('*',d.id)
 AND t<b.end AND b.start<t+p.minutes+p.buffer)
 AND NOT EXISTS(SELECT 1 FROM visits v WHERE v.dentist=d.id AND v.day=dates.day AND v.id!=?5
 AND v.status!='cancelled' AND t<v.start+v.minutes+v.buffer AND v.start<t+p.minutes+p.buffer)
)`;
export const reserveSQL=slotsSQL+` INSERT INTO visits(id,owner,name,phone,day,start,dentist,service,dentist_label,service_label,minutes,buffer)
 SELECT ?7,?8,?9,?10,day,start,dentist,service,dentist_label,service_label,minutes,buffer FROM options
 WHERE start=?6 AND (SELECT count(*) FROM visits WHERE owner=?8 AND status='booked' AND day>=date('now','+4 hours'))<5 RETURNING id`;
export const moveSQL=slotsSQL+` UPDATE visits SET (day,start,dentist,service,dentist_label,service_label,minutes,buffer)=
 (SELECT day,start,dentist,service,dentist_label,service_label,minutes,buffer FROM options WHERE start=?6),revision=revision+1
 WHERE id=?5 AND owner=?7 AND revision=?8 AND status='booked' AND unixepoch(day)+start*60-14400>unixepoch('now')
 AND EXISTS(SELECT 1 FROM options WHERE start=?6) RETURNING id`;
export const loyaltySQL=`SELECT coalesce(sum(child),0) children,count(CASE WHEN day>=
 date(?2,'start of month','-2 months','+'||(min(CAST(strftime('%d',?2) AS INTEGER),
 CAST(strftime('%d',date(?2,'start of month','-1 month','-1 day')) AS INTEGER))-1)||' days') THEN 1 END) frequent
 FROM visits WHERE owner=?1 AND status='done' AND day<=?2`;
const dateNow=()=>new Date(Date.now()+14400000).toISOString().slice(0,10);
async function hash(v) { return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v))),b=>b.toString(16).padStart(2,'0')).join(''); }
async function route(req,env,url) {
 const path=url.pathname, method=req.method, db=env.DB;
 const query=(sql,...args)=>db.prepare(sql).bind(...args);
 const rows=async(sql,...args)=>(await query(sql,...args).all()).results;
 const token=(req.headers.get('Authorization')||'').replace(/^Bearer /,'');
 const post=method==='POST';
 if(method!=='GET'&&!post) fail(405,'invalid');
 let actor;
 if(path==='/sync' && (!env.SYNC_FINGERPRINT || (await hash(token))!==env.SYNC_FINGERPRINT)) fail(403,'access');
 if(path==='/sheet/appointments' && !post){
   if(!env.REPORT_FINGERPRINT || !token || await hash(token)!==env.REPORT_FINGERPRINT)fail(403,'access');
   return {visits:await rows("SELECT id,revision,day,start,dentist_label,status FROM visits WHERE day>=date('now','+4 hours','-30 days') ORDER BY day,start,dentist_label,id")};
 }
 const staffKeys=JSON.parse(env.STAFF_KEYS||'{}');
 if(env.ADMIN_RECOVERY_KEY)staffKeys['clinic-admin']=env.ADMIN_RECOVERY_KEY;
 const sessions = 'fern_staff';
 const device = (req.headers.get('Cookie') || '').match(/(?:^|; *)fern_staff=([a-f0-9]{64})(?:;|$)/)?.[1];
 const cookie = (value,age)=>sessions+'='+value+'; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age='+age;
 if(path==='/pair-phone' && post){
   if(!/^[a-f0-9]{64}$/.test(token))fail(403,'access');
   const fresh=Array.from(crypto.getRandomValues(new Uint8Array(32)),v=>v.toString(16).padStart(2,'0')).join('');
   const row=await query("UPDATE staff_devices SET digest=?,kind='session',expires=unixepoch()+2592000 WHERE digest=? AND kind='ticket' AND expires>unixepoch() RETURNING actor",await hash(fresh),await hash(token)).first();
   if(!row)fail(403,'access');
   return new Response(null,{status:204,headers:{'Set-Cookie':cookie(fresh,2592000),'Cache-Control':'no-store'}});
 }
 if(path==='/unpair-phone' && post){
   if(device)await query("DELETE FROM staff_devices WHERE digest=?",await hash(device)).run();
   return new Response(null,{status:204,headers:{'Set-Cookie':cookie('',0),'Cache-Control':'no-store'}});
 }
 if(path.startsWith('/staff/')) {
   actor=Object.entries(staffKeys).find(([id,key])=>id && token.length>=32 && token===key)?.[0];
   if(!actor && device){
     const row=await query("SELECT actor FROM staff_devices WHERE digest=? AND kind='session' AND expires>unixepoch()",await hash(device)).first();
     if(row && Object.hasOwn(staffKeys,row.actor))actor=row.actor;
   }
   if(!actor) fail(403,'access');
 }
 if(path==='/staff/remember' && post){
   if(!actor || !token || staffKeys[actor]!==token)fail(403,'access');
   const fresh=Array.from(crypto.getRandomValues(new Uint8Array(32)),v=>v.toString(16).padStart(2,'0')).join('');
   await query("INSERT INTO staff_devices VALUES(?,?,'session',unixepoch()+2592000)",await hash(fresh),actor).run();
   return new Response(null,{status:204,headers:{'Set-Cookie':cookie(fresh,2592000),'Cache-Control':'no-store'}});
 }
 if(post && path!=='/sync' && !(await env.LIMIT.limit({key:req.headers.get('CF-Connecting-IP')||'local'})).success) fail(429,'busy');
 let b={};
 if(post) {
   if(!req.headers.get('Content-Type')?.includes('application/json')) fail(415,'invalid');
   const sizeLimit=path==='/sync'?100000:4096;
   if(Number(req.headers.get('Content-Length'))>sizeLimit) fail(413,'invalid');
   const reader=req.body?.getReader(); need(reader);
   const decoder=new TextDecoder(); let raw='',length=0;
   while(true){const {done,value}=await reader.read(); if(done) break; length+=value.length;
     if(length>sizeLimit){await reader.cancel();fail(413,'invalid');} raw+=decoder.decode(value,{stream:true});}
   try { b=JSON.parse(raw+decoder.decode()); } catch { fail(400,'invalid'); }
   need(b && typeof b==='object');
 }
 if(path==='/sheet/change' && post){
   if(!env.SHEET_ACTION_FINGERPRINT || !token || await hash(token)!==env.SHEET_ACTION_FINGERPRINT)fail(403,'access');
   need(UUID.test(b.id)&&int(b.revision,1,1000000));
   if(b.action==='cancel'){
     const changed=await query("UPDATE visits SET status='cancelled',revision=revision+1 WHERE id=? AND revision=? AND status='booked' AND unixepoch(day)+start*60-14400>unixepoch('now') RETURNING id",b.id,b.revision).first();
     if(!changed)fail(409,'stale');
   }else{
     need(b.action==='move'&&validDay(b.day)&&int(b.start,0,1439));
     const v=await query("SELECT owner,dentist,service FROM visits WHERE id=? AND revision=? AND status='booked'",b.id,b.revision).first();
     if(!v)fail(409,'stale');
     if(!await query(moveSQL,b.day,1,v.dentist,v.service,b.id,b.start,v.owner,b.revision).first())fail(409,'unavailable');
   }
   return {ok:true};
 }
 if(path==='/sync' && post) {
   validateConfig(b.config); need(Number.isSafeInteger(b.version)&&b.version>0);
   const changed=await query('INSERT INTO config VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data,version=excluded.version WHERE excluded.version>config.version RETURNING version',b.version,JSON.stringify(b.config)).first();
   if(!changed) fail(409,'stale'); return {ok:true};
 }
 if(path==='/config' && !post) {
   const c=await db.prepare('SELECT data FROM config WHERE id=1').first(); if(!c) fail(503,'setup');
   return {...JSON.parse(c.data),today:dateNow(),preview:env.CLINIC_MODE!=='live'};
 }
 if(path==='/staff/card' && !post){
   const ref=url.searchParams.get('ref');need(/^[a-f0-9]{64}$/.test(ref||''));
   return {visits:await rows('SELECT name,day,start,service_label,dentist_label,status FROM visits WHERE owner=? ORDER BY day DESC,start LIMIT 100',ref),loyalty:await query(loyaltySQL,ref,dateNow()).first()};
 }
 if(path==='/staff/day' && !post) {
   const day=url.searchParams.get('day'); need(validDay(day));
   return {visits:await rows('SELECT id,name,phone,day,start,minutes,service_label,dentist_label,status,child,revision FROM visits WHERE day=? ORDER BY start',day),
    upcoming:await rows("SELECT name,day,start FROM visits WHERE status='booked' AND day>? ORDER BY day,start,id LIMIT 30",dateNow()),
    callbacks:await rows('SELECT id,phone,day FROM callbacks WHERE closed=0 ORDER BY created LIMIT 100')};
 }
 if(path==='/staff/confirm' && post) {
   need(UUID.test(b.id) && typeof b.child==='boolean');
   const r=await query("UPDATE visits SET status='done',child=?,confirmed_by=?,confirmed_at=CURRENT_TIMESTAMP,revision=revision+1 WHERE id=? AND revision=? AND status='booked' AND unixepoch(day)+(start+minutes)*60-14400<=unixepoch('now') RETURNING id",Number(b.child),actor,b.id,b.revision).first();
   if(!r) fail(409,'stale'); return {ok:true};
 }
 if(path==='/staff/callback' && post) {
   need(UUID.test(b.id)); await query('UPDATE callbacks SET closed=1,closed_by=? WHERE id=? AND closed=0',actor,b.id).run();return {ok:true};
 }
 const publicSlots=path==='/slots'&&!post;
 if(!publicSlots && !/^[a-f0-9]{64}$/.test(token)) fail(403,'access');
 const owner=token?await hash(token):'';
 if(publicSlots || (post && ['/book','/move'].includes(path))) {
   const x=publicSlots?Object.fromEntries(url.searchParams):b;
   need(validDay(x.day)&&slug(x.dentist)&&slug(x.service));
   let exclude='';
   if(x.move || path==='/move') {
     const id=x.move||x.id; need(UUID.test(id));
     if(!await query("SELECT 1 FROM visits WHERE id=? AND owner=? AND status='booked'",id,owner).first()) fail(403,'access');
     exclude=id;
   }
   const args=[x.day,publicSlots?7:1,x.dentist,x.service,exclude];
   if(publicSlots) {
     const list=await rows(slotsSQL+' SELECT day,start FROM options ORDER BY day,start',...args);
     if(list.length) return {slots:list};
     const next=new Date(Date.parse(x.day)+7*86400000).toISOString().slice(0,10);
     const remaining=91-Math.round((Date.parse(next)-Date.parse(dateNow()))/86400000);
     if(remaining<=0 || x.day<dateNow()) return {slots:[]};
     return {slots:await rows(slotsSQL+' SELECT day,start FROM options ORDER BY day,start LIMIT 3',next,remaining,x.dentist,x.service,exclude)};
   }
   need(int(x.start,0,1439)&&UUID.test(x.id));
   let record;
   if(path==='/move') {
     need(int(b.revision,1,1000000) && exclude===x.id);
     record=await query(moveSQL,...args,x.start,owner,b.revision).first();
   } else {
     need(!exclude && typeof b.name==='string' && b.name.trim().length>0 && b.name.length<=70 && phoneOK(b.phone));
     const prior=await query('SELECT id FROM visits WHERE id=? AND owner=?',x.id,owner).first();
     if(prior) return prior;
     record=await query(reserveSQL,...args,x.start,x.id,owner,b.name.trim(),b.phone).first();
   }
   if(!record) fail(409,'unavailable'); return record;
 }
 if(path==='/mine' && !post) return {visits:await rows('SELECT id,day,start,minutes,dentist,service,dentist_label,service_label,status,revision FROM visits WHERE owner=? ORDER BY day DESC,start DESC LIMIT 100',owner),
   loyalty:await query(loyaltySQL,owner,dateNow()).first()};
 if(path==='/cancel' && post) {
   need(UUID.test(b.id)&&int(b.revision,1,1000000));
   if(!await query("UPDATE visits SET status='cancelled',revision=revision+1 WHERE id=? AND owner=? AND revision=? AND status='booked' AND unixepoch(day)+start*60-14400>unixepoch('now') RETURNING id",b.id,owner,b.revision).first()) fail(409,'stale');
   return {ok:true};
 }
 if(path==='/callback' && post) {
   need(phoneOK(b.phone)&&validDay(b.day));
   await query('INSERT INTO callbacks(id,owner,phone,day) VALUES(?,?,?,?) ON CONFLICT(owner) WHERE closed=0 DO UPDATE SET phone=excluded.phone,day=excluded.day',crypto.randomUUID(),owner,b.phone,b.day).run();return {ok:true};
 }
 fail(404,'invalid');
}
export default {async fetch(req,env) {
 const origin=req.headers.get('Origin');
 const headers={'Cache-Control':'no-store','Vary':'Origin','X-Content-Type-Options':'nosniff'};
 if(origin && origin!==env.SITE_ORIGIN) return new Response(null,{status:403,headers});
 if(origin) Object.assign(headers,{'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'Authorization, Content-Type'});
 if(req.method==='OPTIONS') return new Response(null,{status:204,headers});
 try{const result=await route(req,env,new URL(req.url));return result instanceof Response?result:Response.json(result,{headers});}
 catch(e){const conflict=String(e.message).includes('slot_conflict'); return Response.json({code:conflict?'unavailable':e.code||'offline'},{headers,status:conflict?409:e.status||503});}
}};
