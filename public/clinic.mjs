import {ru,localize} from './ru.mjs';
const $=id=>document.getElementById(id);
const messages={invalid:'Проверьте введённые данные.',access:'Доступ не подтверждён.',stale:'Данные изменились. Обновите список.',busy:'Слишком много запросов. Попробуйте чуть позже.',unavailable:'Это время уже занято или достигнут лимит записей.',offline:'Не удалось подключиться. Проверьте свои визиты перед повторной попыткой.',setup:'Запись временно недоступна.'};
let config,chosen,move,sequence=0,view='book',pendingId,writing=false,latest=[],session=0;
const note=t=>{$('notice').textContent=t;};
const clock=m=>String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
const dateText=d=>new Intl.DateTimeFormat('ru-RU',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:'UTC'}).format(new Date(d+'T12:00Z'));
const dayPlus=(d,n)=>new Date(Date.parse(d)+n*86400000).toISOString().slice(0,10);
const text=(tag,s)=>{const e=document.createElement(tag);e.textContent=s;return e;};
function button(s,click){const b=text('button',s);b.type='button';b.onclick=guard(click);return b;}
function guard(fn){return async e=>{e?.preventDefault();try{await fn(e);}catch(error){note(messages[error.message]||messages.offline);}};}
let activeKey='',issuedKey='',openAfterBooking=false;
function patientKey(){if(!activeKey)throw Error('access');return activeKey;}
function lockCard(){
 session++;sequence++;activeKey='';issuedKey='';openAfterBooking=false;
 for(const id of ['issuedKey','key','visits','rewards','notice'])$(id).textContent='';
 for(const id of ['loginKey','patient','phone','waitPhone'])$(id).value='';
 $('cardQR').removeAttribute('src');$('issued').hidden=true;endMove();
}
$('newCard').onclick=()=>{issuedKey=Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');$('issuedKey').textContent=issuedKey;$('issued').hidden=false;};
$('accept').onclick=guard(async()=>{const key=issuedKey;if(!key)return;lockCard();activeKey=key;history.replaceState(null,'','#book');await navigate();});
$('unlock').onclick=guard(async()=>{const key=$('loginKey').value.trim();if(!/^[a-f0-9]{64}$/.test(key))throw Error('invalid');lockCard();activeKey=key;await navigate();});
$('lock').onclick=guard(async()=>{lockCard();await navigate();});
window.addEventListener('pagehide',lockCard);
window.addEventListener('pageshow',e=>{if(e.persisted)navigate();});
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
 $('news').textContent=[...(c.preview?['Тестовая клиника. Используйте вымышленные имя и номер телефона.']:[]),...c.announcements].join(' · ');$('faq').replaceChildren(...c.faq.map(f=>{const d=text('details','');d.append(text('summary',f.question),text('p',f.answer));return d;}));
}
function updateSave(){ $('save').disabled=writing||!chosen; }
async function loadSlots(reset=true){
 const ticket=++sequence;
 if(reset){chosen=null;pendingId=null;latest=[];$('slots').replaceChildren();}
 updateSave();if(!config)return;
 const s=selectedService();$('advice').textContent=s?.advice||'';$('duration').textContent=s?'Продолжительность: '+s.minutes+' мин.':'';
 const day=$('day').value;
 if(!s||!day||day<config.today||day>$('day').max){$('load').textContent='Выберите дату в ближайшие 90 дней.';return;}
 if(reset)$('load').textContent='Проверяем расписание…';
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
 $('load').textContent=today.length?(today.length<=3?'Осталось мало мест.':'Выберите свободное время.'):'В этот день нет свободных мест. Выберите другую дату или закажите звонок.';
 if(!today.length){
  for(const x of list.slice(0,3))btns.push(button(dateText(x.day)+' · '+clock(x.start),async()=>{$('day').value=x.day;await loadSlots();const i=latest.filter(v=>v.day===x.day).findIndex(v=>v.start===x.start);if(i>=0)[...$('slots').children].find(b=>b.textContent===clock(x.start))?.click();}));
  if(!list.length && dayPlus(day,7)<=$('day').max)btns.push(button('Следующая неделя',()=>{$('day').value=dayPlus(day,7);return loadSlots();}));
 }
 const weekday=new Date(day+'T12:00:00Z').getUTCDay();
 const ticks=new Set();
 for(const shift of config.shifts.filter(h=>h.dentist===$('dentist').value&&(h.weekday===weekday||h.weekday===day))){
  for(let t=Math.ceil(shift.start/15)*15;t+s.minutes+s.buffer<=shift.end;t+=15)ticks.add(t);
 }
 const unavailable=[...ticks].filter(t=>!today.some(x=>x.start===t)).map(t=>{const b=text('button',clock(t)+' · Недоступно');b.disabled=true;return b;});
 const combined=[...btns,...unavailable].sort((a,b)=>a.textContent.localeCompare(b.textContent,'ru'));
 $('slots').replaceChildren(...combined);updateSave();
}
const phoneOK=v=>/^\+?[0-9 ()-]{7,22}$/.test(v)&&v.replace(/\D/g,'').length>=7;
function endMove(){move=null;chosen=null;pendingId=null;$('mode').textContent='Данные визита';$('contact').hidden=false;$('stopMove').hidden=true;$('save').textContent='Подтвердить запись';}
$('stopMove').onclick=guard(async()=>{endMove();await loadSlots();});
$('booking').onsubmit=guard(async()=>{
 if(writing||!chosen)return;
 const b={id:move?.id||(pendingId??=crypto.randomUUID()),day:chosen.day,start:chosen.start,service:$('service').value,dentist:$('dentist').value};
 if(move)b.revision=move.revision;else{b.name=$('patient').value.trim();b.phone=$('phone').value.trim();if(!b.name||!phoneOK(b.phone))throw Error('invalid');}
 const moving=!!move;writing=true;updateSave();
 try{await api(moving?'/move':'/book',{body:b,personal:true});endMove();$('patient').value='';$('phone').value='';openAfterBooking=true;location.hash='mine';note(moving?'Визит перенесён.':'Вы записаны на приём.');}
 catch(e){if(e.message==='unavailable'||e.message==='stale')await loadSlots();throw e;}
 finally{writing=false;updateSave();}
});
for(const id of ['service','dentist','day'])$(id).onchange=guard(()=>loadSlots());
$('wait').onsubmit=guard(async()=>{const phone=$('waitPhone').value.trim();if(!phoneOK(phone)||!$('day').value)throw Error('invalid');await api('/callback',{personal:true,body:{phone,day:$('day').value}});note('Заявка на звонок принята.');$('waitPhone').value='';});
const states={booked:'Запланирован',done:'Завершён',cancelled:'Отменён'};
let renderedVisits='';
async function mine(background=false){
 const ticket=++session;
 if(background!==true){renderedVisits='';$('visits').textContent='Загружаем визиты…';$('rewards').replaceChildren();
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(patientKey()));
 const reference=Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
 const qr=qrcode(0,'M');qr.addData(location.origin+'/admin#card='+reference);qr.make();
 $('cardQR').src=qr.createDataURL(5,20);
 }
 const d=await api('/mine',{personal:true});if(ticket!==session||view!=='mine')return;
 const snapshot=JSON.stringify(d);if(background===true&&renderedVisits===snapshot)return;renderedVisits=snapshot;
 $('visits').replaceChildren(...d.visits.map(v=>{
  const card=text('article','');card.append(text('h2',ru(v.service_label)),text('p',dateText(v.day)+' · '+clock(v.start)+' · '+ru(v.dentist_label)),text('p',states[v.status]));
  if(v.status==='booked'&&Date.parse(v.day+'T'+clock(v.start)+':00+04:00')>Date.now()){
   card.append(button('Перенести',()=>{move=v;$('mode').textContent='Перенос визита';$('contact').hidden=true;$('stopMove').hidden=false;$('save').textContent='Подтвердить перенос';$('service').value=config.services.some(s=>s.id===v.service)?v.service:config.services[0].id;$('dentist').value=config.dentists.some(s=>s.id===v.dentist)?v.dentist:config.dentists[0].id;$('day').value=v.day;location.hash='book';}),
   button('Отменить визит',()=>{const confirm=button('Да, отменить',async()=>{await api('/cancel',{personal:true,body:{id:v.id,revision:v.revision}});note('Визит отменён.');await mine();});card.replaceChildren(text('p','Отменить визит на '+dateText(v.day)+'?'),confirm,button('Сохранить визит',mine));}));
  }return card;
 }));if(!d.visits.length)$('visits').textContent='У вас пока нет записей.';
 const rewards=[['Три визита с ребёнком',d.loyalty.children,3,'Colgate или игрушка'],['Пять визитов за два месяца',d.loyalty.frequent,5,'Бесплатная чистка специальными инструментами']];
 $('rewards').replaceChildren(...rewards.map(([label,n,max,gift])=>{const c=text('article',''),p=document.createElement('progress');p.max=max;p.value=Math.min(n,max);p.setAttribute('aria-label',label);c.append(text('h2',label),p,text('p',n+' / '+max+' · '+(n>=max?'Доступен подарок: ':'Подарок: ')+gift));return c;}));
}
$('reveal').onclick=guard(()=>{$('key').textContent=patientKey();});
$('logout').onclick=$('lock').onclick;
$('ask').onsubmit=guard(()=>{
 const q=$('question').value.trim().toLowerCase();if(!q)throw Error('invalid');
 const tel=config?.phone?' Телефон клиники: '+config.phone+'.':'';
 let a;
 if(/дых|глот|вокруг глаза/i.test(q))a='При затруднённом дыхании или глотании либо отёке вокруг глаза срочно обратитесь за экстренной помощью.';
 else if(/бол|отёк|отек|опух/i.test(q))a='При сильной боли или отёке свяжитесь со стоматологом сегодня.'+tel+' Если трудно дышать или глотать, обратитесь за экстренной помощью.';
 else if(/работ|график/i.test(q)&&config){
  const days=['Воскресенье','Понедельник','Вторник','Среда','Четверг','Пятница','Суббота'];
  a=config.shifts.filter(x=>x.dentist===$('dentist').value).map(x=>(days[x.weekday]??x.weekday)+': '+clock(x.start)+'–'+clock(x.end)).join('. ')||'Расписание врача пока не указано.';
 }
 else if(/перенос|перенести/i.test(q))a='В разделе «Мои визиты» нажмите «Перенести», выберите время и подтвердите.';
 else if(/отмен/i.test(q))a='В разделе «Мои визиты» выберите запись и подтвердите отмену.';
 else if(/бонус|подар/i.test(q))a='Три подтверждённых визита с ребёнком дают право на подарок. Пять визитов за два месяца — на специальную чистку.';
 else if(/ключ|устройств/i.test(q))a='Сохраните личный ключ в разделе «Мои визиты». На другом устройстве введите его там же.';
 else if(/свобод|мест|время/i.test(q))a=latest.length?'Ближайшее свободное время: '+dateText(latest[0].day)+' · '+clock(latest[0].start)+'. При записи мы проверим время ещё раз.':'Выберите врача и дату в разделе записи.';
 else if(/готов|еда|есть|чистить|принести/i.test(q))a=selectedService()?.advice;
 else if(/контакт|звон/i.test(q))a=tel;
 else a=config?.faq.find(f=>f.question.toLowerCase()===q||f.question.split(/[^а-яё]+/).some(w=>w.length>=4&&q.includes(w.toLowerCase())))?.answer;
 $('answer').textContent=a||'Для такого вопроса пока нет ответа. Можно заказать обратный звонок.';
});
async function navigate(){
 const requested=location.hash.slice(1);view=['book','mine','help'].includes(requested)?requested:'book';
 const locked=!activeKey&&view!=='help';
 $('access').hidden=!locked;$('lock').hidden=!activeKey;
 for(const id of ['book','mine','help'])$(id).hidden=locked||id!==view;
 if(locked)return;
 if(view!=='mine'){$('key').textContent='';}
 if(view==='mine')await mine();
 if(view==='book')await loadSlots();
}
window.addEventListener('hashchange',guard(async()=>{
 if(!openAfterBooking && !move)lockCard();
 openAfterBooking=false;await navigate();
}));
await guard(async()=>{await navigate();settings(localize(await api('/config')));await navigate();})();
setInterval(guard(async()=>{if(document.hidden)return;settings(localize(await api('/config')));if(activeKey&&view==='book'&&!writing)await loadSlots(false);}),5000);

document.addEventListener('visibilitychange',guard(async()=>{if(activeKey&&!document.hidden&&view==='book')await loadSlots(false);}));
setInterval(guard(async()=>{if(activeKey&&view==='mine'&&!document.hidden)await mine(true);}),15000);
