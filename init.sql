CREATE TABLE config(id INTEGER PRIMARY KEY CHECK(id=1), version INTEGER NOT NULL, data TEXT NOT NULL CHECK(json_valid(data)));
CREATE TABLE visits(
 id TEXT PRIMARY KEY, owner TEXT NOT NULL, name TEXT NOT NULL, phone TEXT NOT NULL,
 dentist TEXT NOT NULL, service TEXT NOT NULL, dentist_label TEXT NOT NULL, service_label TEXT NOT NULL,
 day TEXT NOT NULL, start INTEGER NOT NULL, minutes INTEGER NOT NULL, buffer INTEGER NOT NULL,
 status TEXT NOT NULL DEFAULT 'booked' CHECK(status IN ('booked','done','cancelled')),
 child INTEGER NOT NULL DEFAULT 0 CHECK(child IN (0,1)), revision INTEGER NOT NULL DEFAULT 1,
 confirmed_by TEXT, confirmed_at TEXT
);
CREATE INDEX visit_schedule ON visits(dentist,day,start) WHERE status!='cancelled';
CREATE INDEX visit_owner ON visits(owner,status,day);
CREATE TABLE callbacks(id TEXT PRIMARY KEY,owner TEXT NOT NULL,phone TEXT NOT NULL,day TEXT NOT NULL,created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,closed INTEGER NOT NULL DEFAULT 0,closed_by TEXT);
CREATE UNIQUE INDEX one_open_callback ON callbacks(owner) WHERE closed=0;
CREATE TRIGGER reserve_insert BEFORE INSERT ON visits WHEN EXISTS(
 SELECT 1 FROM visits v WHERE v.dentist=NEW.dentist AND v.day=NEW.day AND v.status!='cancelled'
 AND NEW.start<v.start+v.minutes+v.buffer AND v.start<NEW.start+NEW.minutes+NEW.buffer)
 BEGIN SELECT RAISE(ABORT,'slot_conflict'); END;
CREATE TRIGGER reserve_move BEFORE UPDATE OF day,start,dentist,minutes,buffer ON visits WHEN EXISTS(
 SELECT 1 FROM visits v WHERE v.id!=NEW.id AND v.dentist=NEW.dentist AND v.day=NEW.day AND v.status!='cancelled'
 AND NEW.start<v.start+v.minutes+v.buffer AND v.start<NEW.start+NEW.minutes+NEW.buffer)
 BEGIN SELECT RAISE(ABORT,'slot_conflict'); END;
CREATE VIEW clinicians AS SELECT j.value->>'id' id,j.value->>'name' name FROM config,json_each(config.data,'$.dentists') j;
CREATE VIEW procedures AS SELECT j.value->>'id' id,j.value->>'name' name,j.value->>'minutes' minutes,j.value->>'buffer' buffer FROM config,json_each(config.data,'$.services') j;
CREATE VIEW shifts AS SELECT j.value->>'dentist' dentist,j.value->>'weekday' weekday,j.value->>'start' start,j.value->>'end' end FROM config,json_each(config.data,'$.shifts') j;
CREATE VIEW closures AS SELECT j.value->>'dentist' dentist,j.value->>'day' day,j.value->>'start' start,j.value->>'end' end FROM config,json_each(config.data,'$.blocks') j;


INSERT INTO config VALUES(1,1,'{"dentists":[{"id":"ani","name":"Բժիշկ Անի"}],"services":[{"id":"check","name":"Զննում","minutes":30,"buffer":10,"advice":"Ժամանեք 10 րոպե շուտ։ Բերեք ձեր դեղերի ցանկն ու նախորդ հետազոտությունները, եթե ունեք։"},{"id":"clean","name":"Ատամների մաքրում","minutes":45,"buffer":15,"advice":"Խոզանակեք ատամներն ինչպես սովորաբար։ Եթե կլինիկան սնվելու հատուկ ցուցում է տվել, հետևեք դրան։"},{"id":"consult","name":"Խորհրդատվություն","minutes":30,"buffer":0,"advice":"Նախապես գրի առեք ձեր հարցերը և բերեք առկա նկարներն ու փաստաթղթերը։"},{"id":"child","name":"Մանկական այց","minutes":30,"buffer":15,"advice":"Եկեք երեխայի հետ 10 րոպե շուտ։ Բերեք նրա դեղերի ցանկն ու նախորդ հետազոտությունները։ Սնվելու ցուցումները ճշտեք կլինիկայից։"}],"shifts":[{"dentist":"ani","weekday":1,"start":540,"end":1020}],"blocks":[],"announcements":[],"faq":[{"question":"Ի՞նչ բերել այցին։","answer":"Բերեք ձեր դեղերի ցանկը և առկա հետազոտությունների արդյունքները։"}],"phone":""}');
CREATE TABLE IF NOT EXISTS staff_devices(digest TEXT PRIMARY KEY,actor TEXT NOT NULL,kind TEXT NOT NULL,expires INTEGER NOT NULL);
