import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import api,{slotsSQL,reserveSQL,moveSQL,loyaltySQL,validateConfig} from './worker.mjs';

const schema=readFileSync(new URL('./0001_clinic.sql',import.meta.url),'utf8');
const day=new Date(Date.now()+3*86400000).toISOString().slice(0,10);
const config={dentists:[{id:'ani',name:'Անի'}],services:[{id:'s',name:'Զննում',minutes:30,buffer:15,advice:'Բերեք դեղերի ցանկը։'}],shifts:[{dentist:'ani',weekday:new Date(day).getUTCDay(),start:540,end:720}],blocks:[],announcements:[],faq:[],phone:'+374 00 000000'};
function dbAt(file=':memory:'){
 const db=new DatabaseSync(file); db.exec(schema);
 db.prepare('INSERT INTO config VALUES(1,1,?)').run(JSON.stringify(config));return db;
}
const params=(start,id)=>[day,1,'ani','s','',start,id,'owner','Անի','12345678'];
// node:sqlite binds numbered SQLite parameters by their numeric names.
const bind=args=>Object.fromEntries(args.map((v,i)=>[i+1,v]));
function offer(db){return db.prepare(slotsSQL+' SELECT start FROM options ORDER BY start').all(bind([day,1,'ani','s',''])).map(x=>x.start);}
function place(db,t,id){return db.prepare(reserveSQL).get(bind(params(t,id)));}
if(!isMainThread){
 const db=new DatabaseSync(workerData.file);db.exec('PRAGMA busy_timeout=5000');
 parentPort.postMessage('ready');Atomics.wait(new Int32Array(workerData.gate),0,0);
 const row=place(db,workerData.t,workerData.id);db.close();parentPort.postMessage(!!row);
}else{
test('two connections compete for overlapping visits including buffer; exactly one commits',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'fern-')),file=join(dir,'race.sqlite'),gate=new SharedArrayBuffer(4);
 const db=dbAt(file);db.exec('PRAGMA journal_mode=WAL');db.close();
 let ready=0;
 try{
 const result=await Promise.all([540,570].map(t=>new Promise((resolve,reject)=>{
   const w=new Worker(new URL(import.meta.url),{workerData:{file,gate,t,id:String(t)}});
   w.on('message',v=>{if(v==='ready'){if(++ready===2){Atomics.store(new Int32Array(gate),0,1);Atomics.notify(new Int32Array(gate),0);}}else resolve(v);});w.on('error',reject);
 })));assert.deepEqual(result.sort(),[false,true]);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
test('dated shift only admits its exact date',()=>{
 const db=dbAt(),c=structuredClone(config);c.shifts[0].weekday=day;validateConfig(c);
 db.prepare('UPDATE config SET data=?').run(JSON.stringify(c));assert(offer(db).includes(540));
 const next=new Date(Date.parse(day)+7*86400000).toISOString().slice(0,10);
 assert.deepEqual(db.prepare(slotsSQL+' SELECT start FROM options').all(bind([next,1,'ani','s',''])),[]);
 db.close();
});
test('shift end, partial closure, changed service duration and failed reschedule',()=>{
 const db=dbAt();assert(offer(db).includes(675));assert(!offer(db).includes(690));
 assert(place(db,540,'old'));assert(place(db,600,'other'));
 const move=db.prepare(moveSQL);
 assert.equal(move.get(bind([day,1,'ani','s','old',585,'owner',1])),undefined);
 assert.equal(db.prepare("SELECT start FROM visits WHERE id='old'").get().start,540);
 const c=structuredClone(config);c.blocks=[{day,dentist:'*',start:645,end:660}];c.services[0].minutes=45;
 db.prepare('UPDATE config SET data=?').run(JSON.stringify(c));
 assert.equal(place(db,645,'blocked'),undefined);
 assert(move.get(bind([day,1,'ani','s','old',660,'owner',1])));
 assert.equal(db.prepare("SELECT minutes FROM visits WHERE id='old'").get().minutes,45);db.close();
});
test('clinic confirmation controls child reward and rolling two-calendar-month reward',()=>{
 const db=dbAt();const insert=db.prepare("INSERT INTO visits(id,owner,name,phone,dentist,service,dentist_label,service_label,day,start,minutes,buffer,status,child) VALUES(?,?,'','','ani','s','','',?,540,30,0,?,?)");
 const reward=()=>({...db.prepare(loyaltySQL).get(bind(['patient','2026-04-30']))});
 for(const [i,d] of ['2026-02-27','2026-02-28','2026-03-01','2026-03-10','2026-04-01'].entries())insert.run(String(i),'patient',d,'done',i<2?1:0);
 insert.run('future','patient','2026-05-01','booked',0);insert.run('cancel','patient','2026-04-20','cancelled',0);insert.run('someone','other','2026-04-15','done',1);
 assert.deepEqual(reward(),{children:2,frequent:4});
 insert.run('five','patient','2026-04-25','booked',0);assert.deepEqual(reward(),{children:2,frequent:4});
 db.exec("UPDATE visits SET status='done',child=1 WHERE id='five'");assert.deepEqual(reward(),{children:3,frequent:5});db.close();
});
test('invalid sheet snapshot is rejected',()=>{validateConfig(config);assert.throws(()=>validateConfig({...config,shifts:[{dentist:'missing',weekday:2,start:540,end:720}]}));});
test('staff and sheet routes enforce separate credentials',async()=>{
 const req=(p,key)=>new Request('https://clinic.invalid'+p,{headers:{Authorization:'Bearer '+key}});
 const env={STAFF_SECRET:'staff',SYNC_SECRET:'sync'};
 assert.equal((await api.fetch(req('/staff/day','sync'),env)).status,403);
 assert.equal((await api.fetch(req('/sync','staff'),env)).status,403);
});
}
