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

