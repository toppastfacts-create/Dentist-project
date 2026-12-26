import {ru} from './ru.mjs';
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
async function api(path,{body,token,personal=false}={}){
 if(!window.FERN_API)throw Error('setup');
 const headers={};if(token)headers.Authorization='Bearer '+token;
 if(body)headers['Content-Type']='application/json';
 const res=await fetch(window.FERN_API+path,{method:body?'POST':'GET',headers,body:body?JSON.stringify(body):undefined,cache:'no-store',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(15000)});
 const data=await res.json();if(!res.ok)throw Error(data.code||'offline');return data;
}
const states={booked:'Запланирован',done:'Завершён',cancelled:'Отменён'};
let refreshId=0,lastSnapshot='',signedIn=false;
async function staff(){
 const request=++refreshId;
 const token=$('staffKey').value,day=$('staffDay').value;if(!day)throw Error('invalid');
 if(reference){await showCard(token);if(!reference||request!==refreshId)return;$('staffForm').hidden=true;$('disconnect').hidden=false;signedIn=true;$('dashboardLink').hidden=false;note('Карта пациента проверена.');return;}
 const d=await api('/staff/day?day='+encodeURIComponent(day),{token});
 if(request!==refreshId||day!==$('staffDay').value)return;
 signedIn=true;
 const snapshot=JSON.stringify([day,d,Math.floor(Date.now()/60000)]);
 if(snapshot===lastSnapshot)return;
 const checked=new Set(Array.from(document.querySelectorAll('#staffList input:checked'),el=>el.value));
 lastSnapshot=snapshot;$('staffList').replaceChildren(text('h2','Визиты на выбранный день: '+d.visits.length));
 if(!d.visits.length)$('staffList').append(text('p','На этот день записей пока нет.'));
 $('staffKey').closest('label').hidden=true; $('disconnect').hidden=false; note('Вход выполнен.');
 for(const v of d.visits){const c=text('article','');c.append(text('h2',clock(v.start)+' · '+v.name),text('p',[v.phone,ru(v.service_label),ru(v.dentist_label),states[v.status]].join(' · ')));
  if(v.status==='booked' && Date.parse(v.day+'T00:00:00+04:00')+(v.start+v.minutes)*60000<=Date.now()){const label=text('label','На приёме был ребёнок'),child=document.createElement('input');child.type='checkbox';child.value=v.id;child.checked=checked.has(v.id);label.prepend(child);c.append(label,button('Подтвердить завершение визита',async()=>{await api('/staff/confirm',{token,body:{id:v.id,revision:v.revision,child:child.checked}});await staff();}));}$('staffList').append(c);}
 if(d.upcoming.length){
  $('staffList').append(text('h2','Ближайшие записи после сегодня'));
  for(const v of d.upcoming)$('staffList').append(button([dateText(v.day),clock(v.start),v.name].join(' · '),()=>openDay(v.day)));
 }
 $('staffList').append(text('h2','Заявки на обратный звонок: '+d.callbacks.length));for(const r of d.callbacks){const c=text('article','');c.append(text('p',r.phone+' · '+dateText(r.day)),button('Закрыть заявку',async()=>{await api('/staff/callback',{token,body:{id:r.id}});await staff();}));$('staffList').append(c);}
}
$('staffForm').onsubmit=guard(async()=>{
 const token=$('staffKey').value.trim();
 if(token){
  const response=await fetch('/staff/remember',{method:'POST',headers:{Authorization:'Bearer '+token}});
  if(!response.ok)throw Error(response.status===403?'access':'offline');
  $('staffKey').value='';
 }
 await staff();
});

$('staffDay').value=new Date(Date.now()+14400000).toISOString().slice(0,10);
const fragment=location.hash.slice(1);
let reference=/^card=([a-f0-9]{64})$/.exec(fragment)?.[1];
const ticket=reference?'':fragment;
async function showCard(token){
 if(!reference)return;
 const d=await api('/staff/card?ref='+reference,{token});
 if(!reference)return;
 const panel=$('card');panel.replaceChildren(text('h2','Карта пациента'),text('p','Визиты с ребёнком: '+d.loyalty.children+' / 3 · Визиты за два месяца: '+d.loyalty.frequent+' / 5'));
 if(!d.visits.length)panel.append(text('p','Записей пока нет.'));
 for(const v of d.visits)panel.append(text('h3',v.name),text('p',[dateText(v.day),clock(v.start),ru(v.service_label),ru(v.dentist_label),states[v.status]].join(' · ')),button('Открыть расписание на '+dateText(v.day),()=>openDay(v.day)));
}
async function openDay(day){
 reference=null;lastSnapshot='';$('card').replaceChildren();$('dashboardLink').hidden=true;$('staffForm').hidden=false;
 $('staffDay').value=day;await staff();$('staffList').scrollIntoView({block:'start'});
}
history.replaceState(null,'',location.pathname);
$('disconnect').onclick=guard(async()=>{await fetch('/unpair-phone',{method:'POST'});location.reload();});
$('staffDay').onchange=guard(staff);
(async()=>{
 try{
  if(ticket){try{await staff();return;}catch(error){if(error.message!=='access')throw error;}
 const result=await fetch('/pair-phone',{method:'POST',headers:{Authorization:'Bearer '+ticket}});if(!result.ok)throw Error('expired');}
  await staff();
 }catch(e){note(e.message==='expired'?'Этот одноразовый код уже использован или истёк. Откройте кабинет в браузере, где вы подключали телефон. Для нового браузера нужен новый код.':'Для входа используйте личный QR-код сотрудника или ключ.');}
})();

async function refreshStaff(){
 if(!signedIn||document.hidden)return;
 try{await staff();}catch(error){
 if(error.message==='access'){signedIn=false;lastSnapshot='';$('staffList').replaceChildren();$('card').replaceChildren();$('staffForm').hidden=false;$('staffKey').closest('label').hidden=false;}
 note(messages[error.message]||messages.offline);
 }
}
setInterval(refreshStaff,15000);
document.addEventListener('visibilitychange',refreshStaff);
