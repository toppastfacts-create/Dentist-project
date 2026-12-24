const $=id=>document.getElementById(id);
const messages={invalid:'Ստուգեք լրացված տվյալները։',access:'Մուտքի բանալին չի հաստատվել։',stale:'Տվյալները փոխվել են։ Թարմացրեք ցուցակը և կրկին փորձեք։',busy:'Այս պահին հարցումները շատ են։ Մի փոքր սպասեք և կրկին փորձեք։',unavailable:'Ժամն այլևս հասանելի չէ կամ ունեք հինգ ակտիվ ամրագրում։ Ստուգեք ձեր այցերը կամ ընտրեք այլ ժամ։',offline:'Կապը խափանվել է։ Ստուգեք կապը և ձեր այցերի ցանկը՝ նախքան կրկին փորձելը։',setup:'Առցանց գրանցումը դեռ պատրաստ չէ։ Խնդրում ենք վերադառնալ ավելի ուշ։'};
let config,chosen,move,sequence=0,view='book',pendingId,writing=false,latest=[],session=0;
const note=t=>{$('notice').textContent=t;};
const clock=m=>String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
const dateText=d=>new Intl.DateTimeFormat('hy-AM',{month:'long',day:'numeric',weekday:'short',timeZone:'UTC'}).format(new Date(d+'T12:00Z'));
const dayPlus=(d,n)=>new Date(Date.parse(d)+n*86400000).toISOString().slice(0,10);
const text=(tag,s)=>{const e=document.createElement(tag);e.textContent=s;return e;};
function button(s,click){const b=text('button',s);b.type='button';b.onclick=guard(click);return b;}
function guard(fn){return async e=>{e?.preventDefault();try{await fn(e);}catch(error){note(messages[error.message]||messages.offline);}};}
function patientKey(){
 let k=localStorage.getItem('fern-access-v1');
 if(!k){k=Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');localStorage.setItem('fern-access-v1',k);}
 return k;
}
async function api(path,{body,token,personal=false}={}){
 if(!window.FERN_API)throw Error('setup');
 const headers={};if(personal)token=patientKey();if(token)headers.Authorization='Bearer '+token;
 if(body)headers['Content-Type']='application/json';
 const res=await fetch(window.FERN_API+path,{method:body?'POST':'GET',headers,body:body?JSON.stringify(body):undefined,cache:'no-store',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(15000)});
 const data=await res.json();if(!res.ok)throw Error(data.code||'offline');return data;
}
function selectedService(){return config?.services.find(s=>s.id===$('service').value);}
function settings(c){
 const before=JSON.stringify(config);config=c;if(before===JSON.stringify(c))return;
 for(const [id,rows] of [['service',c.services],['dentist',c.dentists]]){
  const old=$(id).value;$(id).replaceChildren(...rows.map(x=>new Option(x.name,x.id)));if(rows.some(x=>x.id===old))$(id).value=old;
 }
 $('day').min=c.today;$('day').max=dayPlus(c.today,90);
 if(!$('day').value||$('day').value<c.today)$('day').value=c.today;
 if(!$('staffDay').value)$('staffDay').value=c.today;
 $('news').textContent=[...(c.preview?['Փորձնական գրանցում․ օգտագործեք միայն հորինված անուն և հեռախոսահամար։ Իրական այց չի նշանակվում։']:[]),...c.announcements].join(' · ');$('faq').replaceChildren(...c.faq.map(f=>{const d=text('details','');d.append(text('summary',f.question),text('p',f.answer));return d;}));
}
function updateSave(){ $('save').disabled=writing||!chosen; }
async function loadSlots(reset=true){
 const ticket=++sequence;
 if(reset){chosen=null;pendingId=null;latest=[];$('slots').replaceChildren();}
 updateSave();if(!config)return;
 const s=selectedService();$('advice').textContent=s?.advice||'';$('duration').textContent=s?'Այցի տևողությունը՝ '+s.minutes+' րոպե։':'';
 const day=$('day').value;
 if(!s||!day||day<config.today||day>$('day').max){$('load').textContent='Ընտրեք ամսաթիվ առաջիկա 90 օրվա ընթացքում։';return;}
 if(reset)$('load').textContent='Ստուգում ենք հասանելի ժամերը…';
 const args=new URLSearchParams({day,dentist:$('dentist').value,service:s.id});
 if(move)args.set('move',move.id);
 let list;
 try{list=(await api('/slots?'+args,{personal:!!move})).slots;}catch(e){
  if(ticket!==sequence)return;chosen=null;latest=[];updateSave();$('slots').replaceChildren();$('load').textContent=messages[e.message]||messages.offline;return;
 }
 if(ticket!==sequence)return;
 latest=list;const today=list.filter(x=>x.day===day);
 if(chosen&&!today.some(x=>x.start===chosen.start&&x.day===chosen.day))chosen=null;
 const btns=today.map(x=>{const b=button(clock(x.start),()=>{chosen=x;pendingId=null;for(const other of $('slots').children)other.setAttribute('aria-pressed',String(b===other));updateSave();});b.setAttribute('aria-pressed',String(chosen?.start===x.start));return b;});
 $('load').textContent=today.length?(today.length<=3?'Մնացել են քիչ ազատ ժամեր։':'Ընտրեք այցի ժամը։'):'Այդ օրը ազատ ժամ չկա։ Կարող եք ընտրել հաջորդ ազատ ժամը կամ խնդրել հետզանգ։';
 if(!today.length){
  for(const x of list.slice(0,3))btns.push(button(dateText(x.day)+' · '+clock(x.start),async()=>{$('day').value=x.day;await loadSlots();const i=latest.filter(v=>v.day===x.day).findIndex(v=>v.start===x.start);if(i>=0)$('slots').children[i].click();}));
  if(!list.length && dayPlus(day,7)<=$('day').max)btns.push(button('Դիտել հաջորդ շաբաթը',()=>{$('day').value=dayPlus(day,7);return loadSlots();}));
 }
 $('slots').replaceChildren(...btns);updateSave();
}
const phoneOK=v=>/^\+?[0-9 ()-]{7,22}$/.test(v)&&v.replace(/\D/g,'').length>=7;
function endMove(){move=null;chosen=null;pendingId=null;$('mode').textContent='Այցի տվյալներ';$('contact').hidden=false;$('stopMove').hidden=true;$('save').textContent='Ամրագրել այցը';}
$('stopMove').onclick=guard(async()=>{endMove();await loadSlots();});
$('booking').onsubmit=guard(async()=>{
 if(writing||!chosen)return;
 const b={id:move?.id||(pendingId??=crypto.randomUUID()),day:chosen.day,start:chosen.start,service:$('service').value,dentist:$('dentist').value};
 if(move)b.revision=move.revision;else{b.name=$('patient').value.trim();b.phone=$('phone').value.trim();if(!b.name||!phoneOK(b.phone))throw Error('invalid');}
 const moving=!!move;writing=true;updateSave();
 try{await api(moving?'/move':'/book',{body:b,personal:true});endMove();$('patient').value='';$('phone').value='';location.hash='mine';note(moving?'Այցը տեղափոխված է։':'Ձեր այցը հաջողությամբ ամրագրված է։');}
 catch(e){if(e.message==='unavailable'||e.message==='stale')await loadSlots();throw e;}
 finally{writing=false;updateSave();}
});
for(const id of ['service','dentist','day'])$(id).onchange=guard(()=>loadSlots());
$('wait').onsubmit=guard(async()=>{const phone=$('waitPhone').value.trim();if(!phoneOK(phone)||!$('day').value)throw Error('invalid');await api('/callback',{personal:true,body:{phone,day:$('day').value}});note('Հետզանգի հայտը գրանցված է։');$('waitPhone').value='';});
const states={booked:'Ամրագրված',done:'Կայացած',cancelled:'Չեղարկված'};
async function mine(){
 const ticket=++session;
 $('visits').textContent='Բեռնում ենք այցերը…';$('rewards').replaceChildren();
 const d=await api('/mine',{personal:true});if(ticket!==session||view!=='mine')return;
 $('visits').replaceChildren(...d.visits.map(v=>{
  const card=text('article','');card.append(text('h2',v.service_label),text('p',dateText(v.day)+' · '+clock(v.start)+' · '+v.dentist_label),text('p',states[v.status]));
  if(v.status==='booked'&&Date.parse(v.day+'T'+clock(v.start)+':00+04:00')>Date.now()){
   card.append(button('Տեղափոխել',()=>{move=v;$('mode').textContent='Այցի տեղափոխում';$('contact').hidden=true;$('stopMove').hidden=false;$('save').textContent='Հաստատել տեղափոխումը';$('service').value=config.services.some(s=>s.id===v.service)?v.service:config.services[0].id;$('dentist').value=config.dentists.some(s=>s.id===v.dentist)?v.dentist:config.dentists[0].id;$('day').value=v.day;location.hash='book';}),
   button('Չեղարկել այցը',()=>{const confirm=button('Այո, չեղարկել',async()=>{await api('/cancel',{personal:true,body:{id:v.id,revision:v.revision}});note('Այցը չեղարկված է։');await mine();});card.replaceChildren(text('p','Չեղարկե՞լ '+dateText(v.day)+' օրվա այցը։'),confirm,button('Պահպանել այցը',mine));}));
  }return card;
 }));if(!d.visits.length)$('visits').textContent='Դեռ գրանցված այցեր չունեք։';
 const rewards=[['Երեխայի հետ երեք այց',d.loyalty.children,3,'Քոլգեյթ կամ խաղալիք'],['Հինգ այց վերջին երկու ամսում',d.loyalty.frequent,5,'Անվճար մաքրում հատուկ գործիքներով']];
 $('rewards').replaceChildren(...rewards.map(([label,n,max,gift])=>{const c=text('article',''),p=document.createElement('progress');p.max=max;p.value=Math.min(n,max);p.setAttribute('aria-label',label);c.append(text('h2',label),p,text('p',n+' / '+max+' · '+(n>=max?'Նվերը հասանելի է՝ ':'Նվեր՝ ')+gift));return c;}));
}
$('reveal').onclick=guard(()=>{$('key').textContent=patientKey();});
$('recover').onclick=guard(async()=>{const k=$('restore').value.trim();if(!/^[a-f0-9]{64}$/.test(k))throw Error('invalid');const data=await api('/mine',{token:k});if(!data.visits.length){note('Այս բանալիով այց չի գտնվել։');return;}localStorage.setItem('fern-access-v1',k);$('restore').value='';$('key').textContent='';endMove();await mine();note('Ձեր այցերը վերականգնված են։');});
$('logout').onclick=guard(async()=>{localStorage.removeItem('fern-access-v1');$('key').textContent='';endMove();await mine();note('Սարքն անջատված է նախորդ այցերից։');});
$('ask').onsubmit=guard(()=>{
 const q=$('question').value.trim().toLowerCase();if(!q)throw Error('invalid');
 const tel=config?.phone?' Զանգահարեք կլինիկա՝ '+config.phone+'։':'';
 let a;
 if(/շնչ|կուլ տալ|աչք.*ուռ|տեսողութ/.test(q))a='Եթե դժվարանում եք շնչել կամ կուլ տալ, կամ այտուցը հասնում է աչքին, անմիջապես դիմեք շտապ օգնության։ Մի սպասեք առցանց ամրագրման կամ հետզանգի։';
 else if(/ցավ|ուռ|այտուց|թարախ/.test(q))a='Ցավում ենք, որ անհանգստություն ունեք։ Ուժեղ ցավի կամ այտուցի դեպքում այսօր կապվեք ատամնաբույժի հետ։'+tel+' Շնչելու կամ կուլ տալու դժվարության դեպքում անմիջապես դիմեք շտապ օգնության։';
 else if(/աշխատանք|աշխատում|բաց է/.test(q)&&config){
  const days=['Կիրակի','Երկուշաբթի','Երեքշաբթի','Չորեքշաբթի','Հինգշաբթի','Ուրբաթ','Շաբաթ'];
  a=config.shifts.filter(x=>x.dentist===$('dentist').value).map(x=>days[x.weekday]+'՝ '+clock(x.start)+'–'+clock(x.end)).join('։ ')||'Ընտրված բժշկի աշխատանքային ժամերը դեռ նշված չեն։';
 }
 else if(/ազատ|տեղ|ժամ/.test(q))a=latest.length?'Ընտրված բժշկի մոտ հաջորդ ազատ ժամը՝ '+dateText(latest[0].day)+' · '+clock(latest[0].start)+'։ Ամրագրելիս ժամը կրկին ստուգվում է։':'Բացեք գրանցման բաժինը և ընտրեք բժշկին ու օրը՝ ազատ ժամերը ստուգելու համար։';
 else if(/պատրաստ|սնվել|ուտել|խոզանակ|բերել/.test(q))a=selectedService()?.advice;
 else if(/կապ|զանգ/.test(q))a=tel;
 else a=config?.faq.find(f=>f.question===q||f.question.split(/[^Ա-Ֆա-ֆ]+/).some(w=>w.length>=4&&q.includes(w.toLowerCase())))?.answer;
 $('answer').textContent=a||'Այս հարցի համար հաստատված պատասխան դեռ չկա։ Կարող եք օգտվել հետզանգի բաժնից։';
});
async function staff(){
 const token=$('staffKey').value,day=$('staffDay').value;if(!token||!day)throw Error('invalid');
 $('staffList').replaceChildren();const d=await api('/staff/day?day='+encodeURIComponent(day),{token});if(view!=='staff')return;
 for(const v of d.visits){const c=text('article','');c.append(text('h2',clock(v.start)+' · '+v.name),text('p',[v.phone,v.service_label,v.dentist_label,states[v.status]].join(' · ')));
  if(v.status==='booked'){const label=text('label','Երեխան ներկա է եղել'),child=document.createElement('input');child.type='checkbox';label.prepend(child);c.append(label,button('Հաստատել կայացած այցը',async()=>{await api('/staff/confirm',{token,body:{id:v.id,revision:v.revision,child:child.checked}});await staff();}));}$('staffList').append(c);}
 $('staffList').append(text('h2','Հետզանգի հայտեր'));for(const r of d.callbacks){const c=text('article','');c.append(text('p',r.phone+' · '+dateText(r.day)),button('Նշել որպես սպասարկված',async()=>{await api('/staff/callback',{token,body:{id:r.id}});await staff();}));$('staffList').append(c);}
}
$('staffForm').onsubmit=guard(staff);
async function navigate(){
 const requested=location.hash.slice(1);view=['book','mine','help','staff'].includes(requested)?requested:'book';
 for(const id of ['book','mine','help','staff'])$(id).hidden=id!==view;
 if(view!=='staff'){$('staffKey').value='';$('staffList').replaceChildren();}
 if(view!=='mine'){$('key').textContent='';$('restore').value='';}
 if(view==='mine')await mine();
 if(view==='book')await loadSlots();
}
window.addEventListener('hashchange',guard(navigate));
await guard(async()=>{await navigate();settings(await api('/config'));await navigate();})();
setInterval(guard(async()=>{if(document.hidden)return;settings(await api('/config'));if(view==='book'&&!writing)await loadSlots(false);}),30000);
