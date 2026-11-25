-- Synthetic roster and practice workflow. All fixture writes roll back.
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
declare t uuid:='dd000000-0000-4000-8000-000000000004';
begin
  begin perform public.web_import_roster(t,(public.team_access(t)->>'access_revision')::bigint,'[]'); raise exception 'Manager imported roster';
  exception when insufficient_privilege then null; end;
end $$;
set local request.jwt.claims='{"sub":"dd000000-0000-4000-8000-000000000001","session_id":"dd000000-0000-4000-8000-000000000008","exp":4102444800}';
do $$
declare
 t uuid:='dd000000-0000-4000-8000-000000000004'; practice uuid:='dd000000-0000-4000-8000-000000000005';
 player uuid:=gen_random_uuid(); op uuid:=gen_random_uuid(); rows jsonb; ack jsonb;
begin
 rows:=jsonb_build_array(jsonb_build_object('id',player,'first','TEST ONLY','last','Person','number','00'));
 begin perform public.web_import_roster(t,(public.team_access(t)->>'access_revision')::bigint,rows||rows);
  raise exception 'Duplicate ID committed'; exception when sqlstate 'PT409' then null; end;
 if jsonb_array_length(public.web_roster(t)->'players')<>0 then raise exception 'Partial import';end if;
 perform public.web_import_roster(t,(public.team_access(t)->>'access_revision')::bigint,rows);
 perform public.web_append_practice_activity(t,practice,gen_random_uuid(),'Recorded warmup');
 begin perform public.web_add_practice_player(t,practice,player,1,op); raise exception 'Stale revision accepted';
 exception when sqlstate 'PT409' then null;end;
 ack:=public.web_add_practice_player(t,practice,player,2,op);
 if (ack->>'revision')::int<>3 or public.web_session_receipt(t,op)->>'session_id'<>practice::text or
    public.web_add_practice_player(t,practice,player,2,op)<>ack then raise exception 'Incorrect append receipt'; end if;
 perform public.team_archive_roster(t,player,1,(public.team_access(t)->>'access_revision')::bigint);
 if jsonb_array_length(public.web_roster(t)->'players')<>0 then raise exception 'Retired player remained active';end if;
end $$;
reset role;
do $$
declare snapshots jsonb[];
begin
 select array_agg(document->'session' order by revision) into snapshots from public.web_session_snapshots
   where session_id='dd000000-0000-4000-8000-000000000005';
 if cardinality(snapshots)<>3 or snapshots[2]->'players'<>'[]' or
    snapshots[2]->'observations'<>snapshots[3]->'observations' or
    snapshots[3]->'players'->0->>'number'<>'00' then raise exception 'Practice history was not preserved'; end if;
end $$;
rollback;
