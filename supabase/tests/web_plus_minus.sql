-- Isolated synthetic actors. Exercise the exact read endpoint used by team members.
begin;
insert into auth.users(id,email,email_confirmed_at)
select ('ae000000-0000-4000-8000-00000000000'||n)::uuid,'pmtest-'||n||'@example.invalid',now() from generate_series(1,6) n;
insert into auth.sessions(id,user_id)
select ('be000000-0000-4000-8000-00000000000'||n)::uuid,('ae000000-0000-4000-8000-00000000000'||n)::uuid from generate_series(1,6) n;
insert into public.teams(id,name,owner_auth_uuid) values('ce000000-0000-4000-8000-000000000001','TEST ONLY games','ae000000-0000-4000-8000-000000000001');
insert into public.team_memberships(team_id,user_id,status,web_role)
select 'ce000000-0000-4000-8000-000000000001',('ae000000-0000-4000-8000-00000000000'||n)::uuid,'active',r from (values(2,'manager'),(3,'player'),(4,'coach'),(5,'manager'),(6,'manager'))roles(n,r);
create function pg_temp.sign_in(n int) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',jsonb_build_object('sub','ae000000-0000-4000-8000-00000000000'||n,'session_id','be000000-0000-4000-8000-00000000000'||n,'exp',4102444800)::text,true);
end $$;
set local role authenticated;
do $$
declare
  t uuid:='ce000000-0000-4000-8000-000000000001'; owner_id uuid:='ae000000-0000-4000-8000-000000000001';
  manager uuid:='ae000000-0000-4000-8000-000000000002'; coach uuid:='ae000000-0000-4000-8000-000000000004';
  player uuid:='ae000000-0000-4000-8000-000000000003';
  coach_box uuid:=gen_random_uuid(); coach_chart uuid:=gen_random_uuid(); cap text; seat text;
  second_manager uuid:='ae000000-0000-4000-8000-000000000005';
  g uuid:=gen_random_uuid(); bad_game uuid:=gen_random_uuid(); sid uuid:=gen_random_uuid();
  p uuid; ids uuid[]:='{}'; state jsonb; result jsonb; doc jsonb; v jsonb; item jsonb; acl bigint; session_epoch bigint;
begin
  perform pg_temp.sign_in(1);
  perform public.team_apply_staff_preset(t,manager,'manager',(public.team_access(t)->>'access_revision')::bigint);
  perform public.team_apply_staff_preset(t,second_manager,'manager',(public.team_access(t)->>'access_revision')::bigint);
  perform public.team_apply_staff_preset(t,coach,'coach',(public.team_access(t)->>'access_revision')::bigint);

  perform public.team_apply_staff_preset(t,'ae000000-0000-4000-8000-000000000006','manager',(public.team_access(t)->>'access_revision')::bigint);
  for i in 1..12 loop
    acl:=(public.team_access(t)->>'access_revision')::bigint;
    p:=public.team_save_roster(p_team_id=>t,p_display_name=>(array['Ari','Morgan','Sam','Casey','Alex','Sky','Taylor','Jo','Kit','Drew','Rae','Finn'])[i]||' Test',p_jersey_number=>(i+6)::text,p_expected_access_revision=>acl);
    ids:=array_append(ids,p);
  end loop;
  perform public.web_create_assigned_game(t,g,current_date,'TEST ONLY lineup','home','regularSeason',ids,manager,second_manager);
  perform pg_temp.sign_in(3);
  begin
    perform public.web_plus_minus(t,g,'assign',jsonb_build_object('user',player,'revision',0));
    raise exception 'Player could claim a station';
  exception when insufficient_privilege then null; end;
  perform pg_temp.sign_in(2);
  begin
    perform public.web_plus_minus(t,g,'assign',jsonb_build_object('user',manager,'revision',0));
    raise exception 'Box manager could claim two stations';
  exception when insufficient_privilege then null; end;
  perform pg_temp.sign_in(6);
  state:=public.web_plus_minus(t,g,'assign','{"revision":0,"user":"ae000000-0000-4000-8000-000000000006"}');
  doc:=jsonb_build_array(jsonb_build_object('five',ids[1:5],'at',0,'adjust','[0,0]'::jsonb));
  begin
    perform public.web_plus_minus(t,g,'save',jsonb_build_object('revision',1,'runs',jsonb_set(doc,'{0,five,0}',to_jsonb(ids[2]))));
    raise exception 'Accepted duplicate player';
  exception when invalid_parameter_value then null; end;
  state:=public.web_plus_minus(t,g,'save',jsonb_build_object('revision',1,'runs',doc));
  perform pg_temp.sign_in(2);
  item:='{"before":[0,0],"score":[2,0],"seat":1}';
  perform public.web_plus_minus(t,g,'score',item);
  perform public.web_plus_minus(t,g,'score',item);
  perform pg_temp.sign_in(6);
  state:=public.web_plus_minus(t,g);
  assert state->'plays'='[[2,0]]'::jsonb;
  begin
    perform public.web_plus_minus(t,g,'save',jsonb_build_object('revision',2,'runs',doc));
    raise exception 'Stale substitution succeeded';
  exception when sqlstate 'PT409' then null; end;
  doc:=doc||jsonb_build_array(jsonb_build_object('five',ids[2:6],'at',1,'adjust','[0,0]'::jsonb));
  perform public.web_plus_minus(t,g,'save',jsonb_build_object('revision',3,'runs',doc));
  perform pg_temp.sign_in(2);
  perform public.web_plus_minus(t,g,'score','{"before":[2,0],"score":[0,0],"seat":1}');
  perform pg_temp.sign_in(6);
  state:=public.web_plus_minus(t,g,'save',jsonb_build_object('revision',5,'runs',doc,'finish',true));
  assert state->'plays'='[[0,0]]'::jsonb;
  perform pg_temp.sign_in(2);
  perform public.web_plus_minus(t,g,'score',item);
  perform pg_temp.sign_in(6);
  state:=public.web_plus_minus(t,g);
  assert state->'plays'='[[0,0]]'::jsonb;
  assert state->'runs'=doc;
  assert state->>'lateScore'='true';
  perform pg_temp.sign_in(1);
  g:=gen_random_uuid();
  perform public.web_create_assigned_game(t,g,current_date,'TEST ONLY batch','home','regularSeason',ids,manager,second_manager);
  perform pg_temp.sign_in(2);
  item:='{"before":[0,0],"score":[2,0],"seat":1}';
  declare b uuid:=gen_random_uuid(); payload jsonb:=jsonb_build_array(item,'{"seat":1,"before":[2,0],"score":[0,0]}'::jsonb,item);
  begin
    perform public.web_score_batch(t,g,b,payload);
    perform public.web_score_batch(t,g,b,payload);
    begin
      perform public.web_score_batch(t,g,b,jsonb_build_array(item));
      raise exception 'Accepted changed replay';
    exception when sqlstate 'PT409' then null; end;
  end;
  perform pg_temp.sign_in(1);
  g:=gen_random_uuid();
  perform public.web_create_assigned_game(t,g,current_date,'TEST ONLY correction','home','regularSeason',ids,manager,second_manager);
  perform pg_temp.sign_in(6);
  perform public.web_plus_minus(t,g,'assign','{"revision":0,"user":"ae000000-0000-4000-8000-000000000006"}');
  perform public.web_plus_minus(t,g,'save',jsonb_build_object('revision',1,'runs',doc-1));
  perform pg_temp.sign_in(2);
  perform public.web_plus_minus(t,g,'score','{"before":[0,0],"score":[3,0],"seat":1,"playId":"10000000-0000-4000-8000-000000000001"}');
  perform pg_temp.sign_in(6);
  perform public.web_plus_minus(t,g,'save',jsonb_build_object('revision',3,'runs',doc));
  perform pg_temp.sign_in(2);
  assert public.web_plus_minus(t,g,'revision') ? 'serverMs';
  -- Keep the database clock fixed inside this DO statement.
  execute 'reset role';
  update team_private.plus_minus set lineup_changed_at=statement_timestamp()-interval '1 second' where game_id=g;
  execute 'set local role authenticated';
  perform public.web_plus_minus(t,g,'score','{"before":[3,0],"score":[5,0],"observed":3,"seat":1,"playId":"10000000-0000-4000-8000-000000000002"}'::jsonb
    ||jsonb_build_object('earliestMs',floor(extract(epoch from statement_timestamp())*1000)-500));
  perform public.web_plus_minus(t,g,'score','{"before":[5,0],"score":[4,0],"seat":1,"playId":"10000000-0000-4000-8000-000000000001"}');
  perform pg_temp.sign_in(6);
  assert public.web_plus_minus(t,g)->'plays'='[[2,0],[2,0]]'::jsonb;
  perform pg_temp.sign_in(2);
  perform public.web_plus_minus(t,g,'score','{"before":[4,0],"score":[4,3],"observed":3,"seat":1,"playId":"10000000-0000-4000-8000-000000000003"}');
  perform pg_temp.sign_in(6);
  state:=public.web_plus_minus(t,g);
  assert state->'pending'='[2]'::jsonb;
  begin
    perform public.web_plus_minus(t,g,'save',jsonb_build_object('revision',state->'revision','runs',doc,'finish',true));
    raise exception 'Signed off before reviewing delayed play';
  exception when sqlstate 'PT409' then null; end;
  state:=public.web_plus_minus(t,g,'review',jsonb_build_object('revision',state->'revision','op','flag','run',0,'side',1,'pts',3));
  state:=public.web_plus_minus(t,g,'review',jsonb_build_object('revision',state->'revision','op','move','play',2,'run',0,'flag',state#>>'{flags,0,id}'));
  assert state->'plays'='[[2,0],[2,0],[0,3]]'::jsonb;
  assert state->'pending'='[]'::jsonb and state#>>'{moves,2,run}'='0';
  state:=public.web_plus_minus(t,g,'review',jsonb_build_object('revision',state->'revision','op','reopen','play',2));
  assert state->'pending'='[2]'::jsonb and jsonb_array_length(state->'flags')=1;
  state:=public.web_plus_minus(t,g,'review',jsonb_build_object('revision',state->'revision','op','dismiss','flag',state#>>'{flags,0,id}'));
  begin
    perform public.web_plus_minus(t,g,'save',jsonb_build_object('revision',state->'revision','runs',state->'runs','finish',true));
    raise exception 'Reversal lost the delayed review';
  exception when sqlstate 'PT409' then null; end;
  state:=public.web_plus_minus(t,g,'review',jsonb_build_object('revision',state->'revision','op','move','play',2,'run',0));
  perform pg_temp.sign_in(2);
  perform public.web_plus_minus(t,g,'score','{"before":[4,3],"score":[4,2],"seat":1,"playId":"10000000-0000-4000-8000-000000000003"}');
  perform pg_temp.sign_in(6);
  assert public.web_plus_minus(t,g)->'plays'='[[2,0],[2,0],[0,2]]'::jsonb;
  perform pg_temp.sign_in(2);
  perform public.web_plus_minus(t,g,'score','{"before":[4,2],"score":[4,2],"seat":1,"delayed":true,"playId":"10000000-0000-4000-8000-000000000004"}');
  perform pg_temp.sign_in(6);
  assert public.web_plus_minus(t,g)->'pending'='[]'::jsonb;
  perform pg_temp.sign_in(2);
  perform public.web_plus_minus(t,g,'score','{"before":[4,2],"score":[4,4],"seat":1,"delayed":true,"playId":"10000000-0000-4000-8000-000000000005"}');
  perform public.web_plus_minus(t,g,'score','{"before":[4,4],"score":[6,4],"seat":1,"playId":"10000000-0000-4000-8000-000000000004"}');
  perform pg_temp.sign_in(6);
  state:=public.web_plus_minus(t,g);
  assert state->'pending'='[3,4]'::jsonb;
  state:=public.web_plus_minus(t,g,'review',jsonb_build_object('revision',state->'revision','op','move','play',3,'run',0));
  assert state->'pending'='[4]'::jsonb and state#>>'{moves,3,run}'='0';
  assert state->'plays'='[[2,0],[2,0],[0,2],[2,0],[0,2]]'::jsonb;
  -- Undo, reverse the attribution at zero, then restore the same play.
  perform pg_temp.sign_in(2);
  perform public.web_plus_minus(t,g,'score','{"before":[6,4],"score":[4,4],"seat":1,"playId":"10000000-0000-4000-8000-000000000004"}');
  perform pg_temp.sign_in(6);
  state:=public.web_plus_minus(t,g);
  state:=public.web_plus_minus(t,g,'review',jsonb_build_object('revision',state->'revision','op','reopen','play',3));
  perform pg_temp.sign_in(2);
  perform public.web_plus_minus(t,g,'score','{"before":[4,4],"score":[6,4],"seat":1,"playId":"10000000-0000-4000-8000-000000000004"}');
  perform pg_temp.sign_in(6);
  state:=public.web_plus_minus(t,g);
  assert state->'pending'='[3,4]'::jsonb and state->'score'='[6,4]'::jsonb;
  perform pg_temp.sign_in(3);
  assert public.web_plus_minus(t,g)->'runs'='[]'::jsonb;
end $$;
rollback;
