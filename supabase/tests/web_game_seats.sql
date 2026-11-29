-- Isolated synthetic actors. Exercise the exact read endpoint used by team members.
begin;
insert into auth.users(id,email,email_confirmed_at)
select ('ad000000-0000-4000-8000-00000000000'||n)::uuid,'gamesave-'||n||'@example.invalid',now() from generate_series(1,5) n;
insert into auth.sessions(id,user_id)
select ('bd000000-0000-4000-8000-00000000000'||n)::uuid,('ad000000-0000-4000-8000-00000000000'||n)::uuid from generate_series(1,5) n;
insert into public.teams(id,name,owner_auth_uuid) values('cd000000-0000-4000-8000-000000000001','TEST ONLY games','ad000000-0000-4000-8000-000000000001');
insert into public.team_memberships(team_id,user_id,status,web_role)
select 'cd000000-0000-4000-8000-000000000001',('ad000000-0000-4000-8000-00000000000'||n)::uuid,'active',r from (values(2,'manager'),(3,'player'),(4,'coach'),(5,'manager'))roles(n,r);
create function pg_temp.sign_in(n int) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',jsonb_build_object('sub','ad000000-0000-4000-8000-00000000000'||n,'session_id','bd000000-0000-4000-8000-00000000000'||n,'exp',4102444800)::text,true);
end $$;
set local role authenticated;
do $$
declare
  t uuid:='cd000000-0000-4000-8000-000000000001'; owner_id uuid:='ad000000-0000-4000-8000-000000000001';
  manager uuid:='ad000000-0000-4000-8000-000000000002'; coach uuid:='ad000000-0000-4000-8000-000000000004';
  player uuid:='ad000000-0000-4000-8000-000000000003';
  coach_box uuid:=gen_random_uuid(); coach_chart uuid:=gen_random_uuid(); cap text; seat text;
  second_manager uuid:='ad000000-0000-4000-8000-000000000005';
  g uuid:=gen_random_uuid(); bad_game uuid:=gen_random_uuid(); sid uuid:=gen_random_uuid();
  p uuid; state jsonb; result jsonb; doc jsonb; v jsonb; item jsonb; acl bigint; session_epoch bigint;
begin
  perform pg_temp.sign_in(1);
  perform public.team_apply_staff_preset(t,manager,'manager',(public.team_access(t)->>'access_revision')::bigint);
  perform public.team_apply_staff_preset(t,second_manager,'manager',(public.team_access(t)->>'access_revision')::bigint);
  perform public.team_apply_staff_preset(t,coach,'coach',(public.team_access(t)->>'access_revision')::bigint);
  acl:=(public.team_access(t)->>'access_revision')::bigint;
  p:=public.team_save_roster(p_team_id=>t,p_display_name=>'TEST ONLY A',p_jersey_number=>'7',p_expected_access_revision=>acl);
  acl:=(public.team_access(t)->>'access_revision')::bigint;
  begin perform public.web_create_assigned_game(t,bad_game,current_date,'TEST ONLY','home','regularSeason',array[p],manager,player);
    raise exception 'Assigned player or partly created game'; exception when insufficient_privilege then null; end;
  if exists(select 1 from public.games where id=bad_game) then raise exception 'Partial creation'; end if;
  perform public.web_create_assigned_game(t,g,current_date,'TEST ONLY','home','regularSeason',array[p],manager,null);
  state:=public.web_game_seats(t,g);
  if state#>>'{box,user_id}'<>manager::text or state#>'{chart,user_id}'<>'null'::jsonb or jsonb_array_length(state->'candidates')<>4 then raise exception 'Wrong initial seats'; end if;
  perform pg_temp.sign_in(3);
  if public.web_game_seats(t,g)#>>'{box,eligible}'<>'false' then raise exception 'Player can claim'; end if;
  begin perform public.web_assign_game_seat(t,g,'chart','ad000000-0000-4000-8000-000000000003',0);
    raise exception 'Player claimed chart'; exception when insufficient_privilege then null; end;
  perform pg_temp.sign_in(2);
  begin perform public.web_assign_game_seat(t,g,'chart',manager,0); raise exception 'Double claim'; exception when sqlstate 'PT409' then null; end;
  begin perform public.web_assign_game_seat(t,g,'chart',second_manager,0); raise exception 'Nonowner assigned other'; exception when insufficient_privilege then null; end;
  v:=public.stats_open_draft(t,g,'box_scores');
  item:=jsonb_build_object('version_id',v->>'id','expected_revision',v->'revision','result_id',gen_random_uuid(),'seat_revision',1,
    'records',jsonb_build_array(jsonb_build_object('gameID',g,'playerID',p,'values','{"assists":2}'::jsonb)),
    'covered_roster',jsonb_build_array(jsonb_build_object('id',p,'version',1)));
  perform pg_temp.sign_in(5);
  state:=public.web_assign_game_seat(t,g,'chart',second_manager,0);
  if state#>>'{chart,user_id}'<>second_manager::text or state->'candidates'<>'[]'::jsonb then raise exception 'Claim failed'; end if;
  begin perform public.web_save_game_stats(t,g,jsonb_build_array(item)); raise exception 'Other manager edited box'; exception when insufficient_privilege then null; end;
  doc:=jsonb_build_object('schema',1,'session',jsonb_build_object('id',sid,'kind','game','title','TEST ONLY','date',current_date::text,
    'venue','home','season','regularSeason','players',jsonb_build_array(jsonb_build_object('id',p,'version',1,'name','TEST ONLY A','number','7')),
    'spots',to_jsonb(array['a','b','c','d','e','f','g','h','i']),'protocol','','plan','[]'::jsonb,'shooting','{}'::jsonb,'ft','{}'::jsonb,
    'observations','[]'::jsonb,'changes','[]'::jsonb,'savedAt','2037-01-01T12:00:00Z','courtBox',true));
  begin perform public.web_session_command(t,gen_random_uuid(),'create_shared',sid,0,acl,doc,jsonb_build_object('game_id',g,'seat_revision',0));
    raise exception 'Stale chart creation'; exception when sqlstate 'PT409' then null; end;
  result:=public.web_session_command(t,gen_random_uuid(),'create_shared',sid,0,acl,doc,jsonb_build_object('game_id',g,'seat_revision',1));
  session_epoch:=(result#>>'{session,assignment_revision}')::bigint;
  perform pg_temp.sign_in(1);
  begin perform public.web_session_command(t,gen_random_uuid(),'save_shared',sid,1,acl,doc,jsonb_build_object('assignment_revision',session_epoch));
    raise exception 'Owner edited someone else’s chart'; exception when insufficient_privilege then null; end;
  begin perform public.web_session_command(t,gen_random_uuid(),'assign',sid,1,acl,null,jsonb_build_object('recorder_user_id',owner_id,'clock_user_id',owner_id,'assignment_revision',session_epoch));
    raise exception 'Old assignment API bypassed seat'; exception when insufficient_privilege then null; end;
  perform public.web_assign_game_seat(t,g,'chart',owner_id,1);
  perform public.web_assign_game_seat(t,g,'chart',second_manager,2);
  result:=public.web_session_state(t,sid);
  if result#>>'{session,clock_user_id}'<>second_manager::text or result#>>'{session,recorder_user_id}'<>second_manager::text or
    (result#>>'{session,assignment_revision}')::bigint<>session_epoch+2 then raise exception 'Chart or clock handoff failed'; end if;
  perform public.web_assign_game_seat(t,g,'box',owner_id,1);
  perform public.web_assign_game_seat(t,g,'box',manager,2);
  begin perform public.web_assign_game_seat(t,g,'box',owner_id,1); raise exception 'ABA reassignment'; exception when sqlstate 'PT409' then null; end;
  result:=public.web_create_assigned_game(t,g,current_date,'TEST ONLY','home','regularSeason',array[p],manager,null);
  if result->>'chart_user_id'<>second_manager::text then raise exception 'Creation replay reset chart'; end if;
  perform pg_temp.sign_in(2);
  begin perform public.web_save_game_stats(t,g,jsonb_build_array(item)); raise exception 'ABA box save'; exception when sqlstate 'PT409' then null; end;
  begin perform public.stats_save_draft(t,(v->>'id')::uuid,(v->>'revision')::bigint,item->'records',item->'covered_roster'); raise exception 'Unfenced legacy box save'; exception when sqlstate 'PT409' then null; end;
  perform public.web_save_game_stats(t,g,jsonb_build_array(item||jsonb_build_object('seat_revision',3)));
  perform pg_temp.sign_in(5);
  begin perform public.web_session_command(t,gen_random_uuid(),'save_shared',sid,1,acl,doc,jsonb_build_object('assignment_revision',session_epoch)); raise exception 'ABA chart save'; exception when sqlstate 'PT409' then null; end;
  perform public.web_session_command(t,gen_random_uuid(),'save_shared',sid,1,acl,doc,jsonb_build_object('assignment_revision',session_epoch+2));

  perform pg_temp.sign_in(1);
  perform public.web_create_assigned_game(t,coach_box,current_date,'TEST ONLY box','home','regularSeason',array[p],coach,null);
  perform public.web_create_assigned_game(t,coach_chart,current_date,'TEST ONLY chart','away','regularSeason',array[p],null,coach);
  if not public.web_game_seat_candidates(t) @> jsonb_build_array(jsonb_build_object('id',coach,'box',true,'chart',true))
    then raise exception 'Owner cannot pick coach for both types of assignment'; end if;
  perform pg_temp.sign_in(4);
  state:=public.web_team_work(t);
  if jsonb_array_length(state)<>2 or not state @> jsonb_build_array(
    jsonb_build_object('kind','box','target',coach_box,'reason','assigned','session',null),
    jsonb_build_object('kind','chart','target',coach_chart,'reason','assigned','session',null))
    then raise exception 'Missing coach seats before recording'; end if;
  begin perform public.web_assign_game_seat(t,coach_chart,'box',coach,0); raise exception 'Coach claimed both seats'; exception when sqlstate 'PT409' then null; end;
  begin perform public.web_assign_game_seat(t,g,'chart',coach,3); raise exception 'Coach replaced another recorder'; exception when insufficient_privilege then null; end;
  perform pg_temp.sign_in(5);
  state:=public.web_team_work(t);
  if jsonb_array_length(state)<>1 or not state @> jsonb_build_array(jsonb_build_object('kind','chart','target',g,'session',sid,'reason','assigned'))
    then raise exception 'Existing assigned chart must link to its session once'; end if;
  perform pg_temp.sign_in(1);
  perform public.web_assign_game_seat(t,g,'chart',coach,3);
  perform pg_temp.sign_in(5);
  state:=public.web_team_work(t);
  if jsonb_array_length(state)<>1 or state->0->>'reason'<>'clock' then raise exception 'Handed-off chart lost independent clock assignment'; end if;

  foreach cap in array array['stats.record','stats.publish','sessions.record','sessions.publish'] loop
    seat:=case when cap like 'stats.%' then 'box' else 'chart' end;
    perform pg_temp.sign_in(1);
    perform public.team_set_capability(t,coach,cap,false,(public.team_access(t)->>'access_revision')::bigint);
    begin perform public.web_assign_game_seat(t,case seat when 'box' then coach_box else coach_chart end,seat,coach,1);
      raise exception 'Partial capabilities allowed % assignment',seat; exception when insufficient_privilege then null; end;
    perform pg_temp.sign_in(4);
    if public.web_team_work(t) @> jsonb_build_array(jsonb_build_object('kind',seat,'reason','assigned'))
      then raise exception 'Seat still appears without %',cap; end if;
    perform pg_temp.sign_in(1);
    perform public.team_set_capability(t,coach,cap,true,(public.team_access(t)->>'access_revision')::bigint);
    perform public.team_set_capability(t,player,cap,true,(public.team_access(t)->>'access_revision')::bigint);
  end loop;
  perform pg_temp.sign_in(3);
  if public.web_game_seats(t,g)#>>'{box,eligible}'<>'false' or public.web_game_seats(t,g)#>>'{chart,eligible}'<>'false'
    or public.web_team_work(t)<>'[]' then raise exception 'Grants alone made player eligible'; end if;
  perform pg_temp.sign_in(1);
  perform public.team_set_membership(t,coach,'removed',(public.team_access(t)->>'access_revision')::bigint);
  begin perform public.web_assign_game_seat(t,coach_box,'box',coach,1); raise exception 'Removed coach eligible'; exception when insufficient_privilege then null; end;
  perform pg_temp.sign_in(4);
  begin perform public.web_team_work(t); raise exception 'Removed coach read assignments'; exception when insufficient_privilege then null; end;

  -- Recorder handoff on older sessions must work after the former clock holder loses access.
  perform pg_temp.sign_in(2);
  sid:=gen_random_uuid();
  doc:=jsonb_set(doc,'{session}',((doc->'session')-'courtBox')||jsonb_build_object('id',sid,'kind','practice'));
  result:=public.web_session_command(t,gen_random_uuid(),'create',sid,0,(public.team_access(t)->>'access_revision')::bigint,doc,'{}');
  perform pg_temp.sign_in(1);
  perform public.team_set_capability(t,manager,'sessions.clock',false,(public.team_access(t)->>'access_revision')::bigint);
  acl:=(public.team_access(t)->>'access_revision')::bigint;
  session_epoch:=(result#>>'{session,assignment_revision}')::bigint;
  begin perform public.web_session_command(t,gen_random_uuid(),'assign',sid,1,acl,null,
    jsonb_build_object('recorder_user_id',second_manager,'clock_user_id',player,'assignment_revision',session_epoch));
    raise exception 'Assigned an ineligible new clock holder'; exception when insufficient_privilege then null; end;
  result:=public.web_session_command(t,gen_random_uuid(),'assign',sid,1,acl,null,
    jsonb_build_object('recorder_user_id',second_manager,'clock_user_id',manager,'assignment_revision',session_epoch));
  if result#>>'{session,clock_user_id}' is distinct from manager::text or result#>>'{session,recorder_user_id}' is distinct from second_manager::text then
    raise exception 'Recorder-only handoff failed'; end if;
end $$;
rollback;
