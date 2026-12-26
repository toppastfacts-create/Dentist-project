// Bind this file to the clinic's private Google Sheet. Run install() once as its owner.
const tabs = {
 'Բժիշկներ': [['Կոդ','Անուն'],['ani','Բժիշկ Անի']],
 'Ծառայություններ': [['Կոդ','Անուն','Տևողություն՝ րոպե','Ընդմիջում՝ րոպե','Նախապատրաստում'],
  ['check','Զննում',30,10,'Ժամանեք 10 րոպե շուտ։ Բերեք ձեր դեղերի ցանկն ու նախորդ հետազոտությունները, եթե ունեք։'],
  ['clean','Ատամների մաքրում',45,15,'Խոզանակեք ատամներն ինչպես սովորաբար։ Եթե կլինիկան սնվելու հատուկ ցուցում է տվել, հետևեք դրան։'],
  ['consult','Խորհրդատվություն',30,0,'Նախապես գրի առեք ձեր հարցերը և բերեք առկա նկարներն ու փաստաթղթերը։'],
  ['child','Մանկական այց',30,15,'Եկեք երեխայի հետ 10 րոպե շուտ։ Բերեք նրա դեղերի ցանկն ու նախորդ հետազոտությունները։ Սնվելու ցուցումները ճշտեք կլինիկայից։']],
 'Ժամեր': [['Բժշկի կոդ','Շաբաթվա օր՝ 1–7','Սկիզբ','Ավարտ'],['ani','1','09:00','17:00']],
 'Փակումներ': [['Բժշկի կոդ կամ *','Ամսաթիվ','Սկիզբ','Ավարտ']],
 'Լուրեր': [['Հայտարարություն']],
 'Հարցեր': [['Հարց','Պատասխան'],['Ի՞նչ բերել այցին։','Բերեք ձեր դեղերի ցանկը և առկա հետազոտությունների արդյունքները։']],
 'Կապ': [['Կլինիկայի հեռախոս']],
 'Վիճակ': [['Վերջին արդյունք']]
};
function onOpen(){ SpreadsheetApp.getUi().createMenu('Ֆեռն Դենթալ').addItem('Համաժամացնել հիմա','syncNow').addToUi(); }
function install(){
 const ss=SpreadsheetApp.getActive();
 PropertiesService.getScriptProperties().setProperty('SHEET_ID',ss.getId());
 Object.keys(tabs).forEach(name=>{
  if(ss.getSheetByName(name)) return;
  const sh=ss.insertSheet(name), data=tabs[name];
  sh.getRange(1,1,sh.getMaxRows(),data[0].length).setNumberFormat('@');
  sh.getRange(1,1,data.length,data[0].length).setValues(data);
  sh.setFrozenRows(1); sh.getRange(1,1,1,data[0].length).setFontWeight('bold').setBackground('#dcebdc');
  sh.autoResizeColumns(1,data[0].length);
 });
 const handlers=ScriptApp.getProjectTriggers().map(t=>t.getHandlerFunction());
 if(!handlers.includes('syncEdit')) ScriptApp.newTrigger('syncEdit').forSpreadsheet(ss).onEdit().create();
 if(!handlers.includes('syncNow')) ScriptApp.newTrigger('syncNow').timeBased().everyMinutes(5).create();
 const props=PropertiesService.getScriptProperties();
 let key=props.getProperty('SYNC_SECRET');
 if(!key){key=Utilities.getUuid()+Utilities.getUuid();props.setProperty('SYNC_SECRET',key);}
 const fingerprint=Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,key).map(x=>('0'+((x+256)%256).toString(16)).slice(-2)).join('');
 ss.getSheetByName('Վիճակ').getRange('B2').setValue(fingerprint);
 onOpen();syncNow();installReport();setupActions(ss,props);
}
function syncEdit(e){if(e.range.getSheet().getName()==="Записи"){changeVisit(e);return;}if(Object.keys(tabs).includes(e.range.getSheet().getName()) && e.range.getSheet().getName()!=='Վիճակ')syncNow();}
function syncNow(){
 const lock=LockService.getScriptLock(); if(!lock.tryLock(1000))return;
 try{
  const p=PropertiesService.getScriptProperties(), ss=SpreadsheetApp.openById(p.getProperty('SHEET_ID'));
  const status=ss.getSheetByName('Վիճակ').getRange('A2');
  try{
   function rows(name){return ss.getSheetByName(name).getDataRange().getDisplayValues().slice(1).filter(r=>r.some(v=>v.trim())).map(r=>r.map(v=>v.trim()));}
   function minute(v){if(!/^(?:[01]?\d|2[0-3]):[0-5]\d$|^24:00$/.test(v))throw Error(); const a=v.split(':');return Number(a[0])*60+Number(a[1]);}
   function number(v){if(!/^\d+$/.test(v))throw Error(); return Number(v);}
   const config={
    dentists:rows('Բժիշկներ').map(([id,name])=>({id,name})),
    services:rows('Ծառայություններ').map(([id,name,m,b,advice])=>({id,name,minutes:number(m),buffer:number(b),advice})),
    shifts:rows('Ժամեր').filter(r=>r[0]).map(([dentist,n,s,e])=>{if(/^\d{4}-\d{2}-\d{2}$/.test(n))return {dentist,weekday:n,start:minute(s),end:minute(e)};const day=number(n);if(day<1||day>7)throw Error();return {dentist,weekday:day%7,start:minute(s),end:minute(e)};}),
    blocks:rows('Փակումներ').map(([dentist,day,s,e])=>({dentist,day,start:minute(s),end:minute(e)})),
    announcements:rows('Լուրեր').map(r=>r[0]),faq:rows('Հարցեր').map(([question,answer])=>({question,answer})),phone:''
   };
   const body=JSON.stringify(config), sig=Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,body,Utilities.Charset.UTF_8));
   if(sig===p.getProperty('LAST_OK'))return;
   const url=p.getProperty('API_URL'), secret=p.getProperty('SYNC_SECRET');
   if(!url||!url.startsWith('https://')||!secret)throw Error();
   const result=UrlFetchApp.fetch(url.replace(/\/$/,'')+'/sync',{method:'post',contentType:'application/json',followRedirects:false,muteHttpExceptions:true,headers:{Authorization:'Bearer '+secret},payload:JSON.stringify({version:Date.now(),config})});
   if(result.getResponseCode()!==200)throw Error();
   p.setProperty('LAST_OK',sig);status.setValue('Թարմացված է · '+new Date().toISOString());
  }catch(e){status.setValue('Չհաջողվեց համաժամացնել։ Ստուգեք ժամերը, հեռախոսը և լրացված տողերը։ Նախորդ կարգավորումները պահպանվել են։');}
 }finally{lock.releaseLock();}
}

function installReport(){
 const p=PropertiesService.getScriptProperties(),ss=SpreadsheetApp.openById(p.getProperty('SHEET_ID'));
 let key=p.getProperty('REPORT_SECRET');
 if(!key){key=Utilities.getUuid()+Utilities.getUuid();p.setProperty('REPORT_SECRET',key);}
 const fingerprint=Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,key).map(x=>('0'+((x+256)%256).toString(16)).slice(-2)).join('');
 ss.getSheetByName('Վիճակ').getRange('B3').setValue(fingerprint);
 if(!ScriptApp.getProjectTriggers().some(t=>t.getHandlerFunction()==='refreshReport'))ScriptApp.newTrigger('refreshReport').timeBased().everyMinutes(5).create();
 refreshReport();
}
function refreshReport(){
 const lock=LockService.getScriptLock();if(!lock.tryLock(5000))return;
 try{
  const p=PropertiesService.getScriptProperties(),ss=SpreadsheetApp.openById(p.getProperty('SHEET_ID'));
  const sh=ss.getSheetByName('Записи')||ss.insertSheet('Записи');
  const url=p.getProperty('API_URL').replace(/\/$/,'')+'/sheet/appointments';
  const response=UrlFetchApp.fetch(url,{headers:{Authorization:'Bearer '+p.getProperty('REPORT_SECRET')},muteHttpExceptions:true,followRedirects:false});
  if(response.getResponseCode()!==200){sh.getRange('A1').setValue('Не удалось обновить список. Код '+response.getResponseCode());return;}
  const states={booked:'Запланирован',cancelled:'Отменён',done:'Завершён'};
  const rows=[['Дата','Время (Ереван)','Врач','Статус']];
  const visits=JSON.parse(response.getContentText()).visits;visitOptions(sh,visits);
  for(const v of visits){
   const time=String(Math.floor(v.start/60)).padStart(2,'0')+':'+String(v.start%60).padStart(2,'0');
   rows.push([v.day,time,v.dentist_label==='Բժիշկ Անի'?'Доктор Ани':"'"+v.dentist_label,states[v.status]]);
  }
  const last=sh.getLastRow();
  if(rows.length+1>sh.getMaxRows())sh.insertRowsAfter(sh.getMaxRows(),rows.length+1-sh.getMaxRows());
  sh.getRange(2,1,rows.length,4).setNumberFormat('@').setValues(rows);
  if(last>rows.length+1)sh.getRange(rows.length+2,1,last-rows.length-1,4).clearContent();
  sh.getRange('A1').setValue('Обновлено: '+Utilities.formatDate(new Date(),'Asia/Yerevan','dd.MM.yyyy HH:mm')+' (Ереван)');
  sh.getRange('A2:D2').setFontWeight('bold').setBackground('#dcebdc');sh.setFrozenRows(2);sh.autoResizeColumns(1,4);
 }finally{lock.releaseLock();}
}

function setupActions(ss,p){
 const sh=ss.getSheetByName('Записи');
 const admin=Session.getEffectiveUser();
 const guard=sh.getRange('G:J').protect().setDescription('Управление визитами');
 guard.addEditor(admin);guard.removeEditors(guard.getEditors().filter(e=>e.getEmail()!==admin.getEmail()));
 if(guard.canDomainEdit())guard.setDomainEdit(false);
 p.setProperty('ACTION_SHEET',String(sh.getSheetId()));
 let key=p.getProperty('ACTION_KEY');
 if(!key){key=Utilities.getUuid()+Utilities.getUuid();p.setProperty('ACTION_KEY',key);}
 const digest=Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,key).map(x=>('0'+((x+256)%256).toString(16)).slice(-2)).join('');
 ss.getSheetByName('Վիճակ').getRange('B4').setValue(digest);
 sh.getRange('G1:G6').setValues([['Управление визитом'],['Выберите визит'],['Новая дата (ДД.ММ.ГГГГ)'],['Новое время (ЧЧ:ММ)'],['Выполнить действие'],['Результат']]);
 sh.getRange('H2:H5').setNumberFormat('@');
 sh.getRange('H5').setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['Перенести','Отменить визит']).setAllowInvalid(false).build());
 sh.autoResizeColumn(7);sh.setColumnWidth(8,360);
}
function visitOptions(sh,visits){
 const choices=visits.filter(v=>v.status==='booked').map(v=>v.day+' '+String(Math.floor(v.start/60)).padStart(2,'0')+':'+String(v.start%60).padStart(2,'0')+' · '+v.dentist_label+' · '+v.id+'@'+v.revision);
 const last=sh.getLastRow();
 if(last>1)sh.getRange(2,10,last-1,1).clearContent();
 if(choices.length)sh.getRange(2,10,choices.length,1).setValues(choices.map(x=>[x]));
 sh.hideColumns(10);
 sh.getRange('H2').setDataValidation(SpreadsheetApp.newDataValidation().requireValueInRange(sh.getRange(2,10,Math.max(1,choices.length),1),true).setAllowInvalid(false).build());
}
function changeVisit(e){
 const sh=e.range.getSheet(),p=PropertiesService.getScriptProperties();
 if(String(sh.getSheetId())!==p.getProperty('ACTION_SHEET')||e.range.getA1Notation()!=='H5'||!['Перенести','Отменить визит'].includes(e.value))return;
 const [choice,rawDay,time,action]=sh.getRange('H2:H5').getDisplayValues().flat();
 if(action!==e.value)return;
 const day=rawDay.split('.').length===3?rawDay.split('.').reverse().join('-'):rawDay;
 const match=/([a-f0-9-]{36})@(\d+)$/.exec(choice);
 sh.getRange('H5').clearContent();
 const result=sh.getRange('H6');
 if(!match){result.setValue('Выберите визит в списке.');return;}
 const body={id:match[1],revision:Number(match[2]),action:action==='Перенести'?'move':'cancel'};
 if(body.action==='move'){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||!/^([01]?\d|2[0-3]):[0-5]\d$/.test(time)){result.setValue('Введите дату и время ЧЧ:ММ.');return;}
  const [h,m]=time.split(':').map(Number);body.day=day;body.start=h*60+m;
 }
 const url=p.getProperty('API_URL').replace(/\/$/,'')+'/sheet/change';
 const res=UrlFetchApp.fetch(url,{method:'post',contentType:'application/json',headers:{Authorization:'Bearer '+p.getProperty('ACTION_KEY')},payload:JSON.stringify(body),followRedirects:false,muteHttpExceptions:true});
 if(res.getResponseCode()===200){
  sh.getRange('H2:H4').clearContent();
  result.setValue(body.action==='move'?'Визит перенесён: '+day+' '+time:'Визит отменён.');
 }else result.setValue('Изменение не выполнено. Проверьте смену врача в «Ժամեր», свободное время и выбранную запись.');
 refreshReport();
}
