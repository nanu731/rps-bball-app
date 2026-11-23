-- Run against an isolated migrated database. All fixture writes roll back.
begin;
insert into auth.users(id,email,email_confirmed_at) values
 ('dd000000-0000-4000-8000-000000000001','owner-activity@example.invalid',now()),
 ('dd000000-0000-4000-8000-000000000002','manager-activity@example.invalid',now());
insert into auth.sessions(id,user_id) values
 ('dd000000-0000-4000-8000-000000000003','dd000000-0000-4000-8000-000000000002'),
 ('dd000000-0000-4000-8000-000000000008','dd000000-0000-4000-8000-000000000001');
insert into public.teams(id,name,owner_auth_uuid) values
 ('dd000000-0000-4000-8000-000000000004','TEST ONLY activity','dd000000-0000-4000-8000-000000000001');
insert into public.team_memberships(team_id,user_id,status,web_role) values
 ('dd000000-0000-4000-8000-000000000004','dd000000-0000-4000-8000-000000000002','active','manager');
insert into public.capability_grants(team_id,user_id,capability,issued_by) values
 ('dd000000-0000-4000-8000-000000000004','dd000000-0000-4000-8000-000000000002','sessions.manage','dd000000-0000-4000-8000-000000000001');
insert into public.web_sessions(id,team_id,kind,author_user_id,title,session_date,recorder_user_id,clock_user_id)
 select 'dd000000-0000-4000-8000-000000000005',id,'practice',owner_auth_uuid,'TEST ONLY practice',current_date,owner_auth_uuid,owner_auth_uuid
 from public.teams where id='dd000000-0000-4000-8000-000000000004';
insert into public.web_session_snapshots(team_id,session_id,revision,author_user_id,document)
select team_id,id,1,author_user_id,jsonb_build_object('schema',1,'session',jsonb_build_object(
 'id',id,'kind',kind,'title',title,'date',session_date,'venue','home','season','regularSeason','players',jsonb_build_array(),
 'spots',to_jsonb(array['a','b','c','d','e','f','g','h','i']),'protocol','','plan',jsonb_build_array(jsonb_build_object(
 'id','dd000000-0000-4000-8000-000000000009','name','Warmup','instructions','','minutes','5')),
 'shooting','{}'::jsonb,'ft','{}'::jsonb,'observations','[]'::jsonb,'changes','[]'::jsonb,'savedAt',now()))
 from public.web_sessions where id='dd000000-0000-4000-8000-000000000005';
update public.web_sessions s set current_snapshot_id=snap.id from public.web_session_snapshots snap
 where snap.session_id=s.id and s.id='dd000000-0000-4000-8000-000000000005';

set local role authenticated;
set local request.jwt.claims='{"sub":"dd000000-0000-4000-8000-000000000002","session_id":"dd000000-0000-4000-8000-000000000003","exp":4102444800}';
do $$
declare
 t uuid:='dd000000-0000-4000-8000-000000000004'; s uuid:='dd000000-0000-4000-8000-000000000005';
 cmd uuid:='dd000000-0000-4000-8000-000000000006'; ack jsonb;
begin
 ack:=public.web_append_practice_activity(t,s,cmd,'  Stretches  ');
 if ack<>jsonb_build_object('session_id',s,'operation_id',cmd,'revision',2) or
    public.web_append_practice_activity(t,s,cmd,'Stretches')<>ack then raise exception 'Unexpected receipt';end if;
 begin perform public.web_append_practice_activity(t,s,cmd,'Scrimmage'); raise exception 'Changed replay accepted';
 exception when sqlstate 'PT409' then null;end;
 begin perform public.web_append_practice_activity(t,s,gen_random_uuid(),E' \t ');
 raise exception 'Blank activity accepted';exception when invalid_parameter_value then null;end;
 perform public.web_append_practice_activity(t,s,'dd000000-0000-4000-8000-000000000007','Scrimmage');
end $$;
set local request.jwt.claims='{"sub":"dd000000-0000-4000-8000-000000000001","session_id":"dd000000-0000-4000-8000-000000000008","exp":4102444800}';
do $$ begin
 perform public.web_append_practice_activity('dd000000-0000-4000-8000-000000000004','dd000000-0000-4000-8000-000000000005',
 'dd000000-0000-4000-8000-000000000006','Another activity');
 raise exception 'Different actor reused an observation ID';exception when sqlstate 'PT409' then null; end $$;
set local request.jwt.claims='{"sub":"dd000000-0000-4000-8000-000000000002","session_id":"dd000000-0000-4000-8000-000000000003","exp":4102444800}';
reset role;
do $$
declare docs jsonb[]; observations jsonb;
begin
 select array_agg(document->'session' order by revision) into docs from public.web_session_snapshots
  where session_id='dd000000-0000-4000-8000-000000000005';
 observations:=docs[3]->'observations';
 if cardinality(docs)<>3 or docs[1]->'observations'<>'[]' or
    (docs[1]-'observations'-'savedAt')<>(docs[3]-'observations'-'savedAt') or
    jsonb_array_length(observations)<>2 or observations->0<>docs[2]->'observations'->0 or
    observations->0->>'note'<>'Stretches' or observations->1->>'note'<>'Scrimmage' then
   raise exception 'Activity history or practice data changed';end if;
 if (select count(*) from public.team_audit_events where action='web_session.append_activity'
     and target_id='dd000000-0000-4000-8000-000000000005')<>2 then raise exception 'Wrong audit count';end if;
 if has_function_privilege('anon','public.web_append_practice_activity(uuid,uuid,uuid,text)','execute') then
   raise exception 'Unexpected anonymous execution';end if;
end $$;

update public.web_sessions set status='submitted' where id='dd000000-0000-4000-8000-000000000005';
set local role authenticated;
do $$ begin
 perform public.web_append_practice_activity('dd000000-0000-4000-8000-000000000004','dd000000-0000-4000-8000-000000000005',gen_random_uuid(),'Rejected');
 raise exception 'Submitted practice changed';exception when sqlstate 'PT409' then null; end $$;
reset role;
update public.capability_grants set revoked_at=now() where user_id='dd000000-0000-4000-8000-000000000002';
set local role authenticated;
do $$ begin
 perform public.web_append_practice_activity('dd000000-0000-4000-8000-000000000004','dd000000-0000-4000-8000-000000000005',
 'dd000000-0000-4000-8000-000000000006','Stretches');
 raise exception 'Revoked recorder recovered receipt';exception when insufficient_privilege then null; end $$;
rollback;
