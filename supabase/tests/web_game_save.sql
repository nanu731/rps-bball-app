-- Isolated synthetic actors. Exercise the exact read endpoint used by team members.
begin;
insert into auth.users(id,email,email_confirmed_at)
select ('ad000000-0000-4000-8000-00000000000'||n)::uuid,'gamesave-'||n||'@example.invalid',now() from generate_series(1,4) n;
insert into auth.sessions(id,user_id)
select ('bd000000-0000-4000-8000-00000000000'||n)::uuid,('ad000000-0000-4000-8000-00000000000'||n)::uuid from generate_series(1,4) n;
insert into public.teams(id,name,owner_auth_uuid) values('cd000000-0000-4000-8000-000000000001','TEST ONLY games','ad000000-0000-4000-8000-000000000001');
insert into public.team_memberships(team_id,user_id,status,web_role)
select 'cd000000-0000-4000-8000-000000000001',('ad000000-0000-4000-8000-00000000000'||n)::uuid,'active',r from (values(2,'manager'),(3,'player'),(4,'coach'))roles(n,r);
create function pg_temp.sign_in(n int) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',jsonb_build_object('sub','ad000000-0000-4000-8000-00000000000'||n,'session_id','bd000000-0000-4000-8000-00000000000'||n,'exp',4102444800)::text,true);
end $$;
set local role authenticated;
do $$
declare
  t uuid:='cd000000-0000-4000-8000-000000000001'; g uuid:=gen_random_uuid(); p uuid; v jsonb; item jsonb; first_save jsonb; corrected jsonb; result jsonb;
begin
  perform pg_temp.sign_in(1);
  perform public.team_apply_staff_preset(t,'ad000000-0000-4000-8000-000000000002','manager',(public.team_access(t)->>'access_revision')::bigint);
  perform public.team_apply_staff_preset(t,'ad000000-0000-4000-8000-000000000004','coach',(public.team_access(t)->>'access_revision')::bigint);
  p:=public.team_save_roster(p_team_id=>t,p_display_name=>'TEST ONLY Player',p_jersey_number=>'7',p_expected_access_revision=>(public.team_access(t)->>'access_revision')::bigint);
  perform pg_temp.sign_in(2);
  perform public.stats_create_game(t,g,current_date,'TEST ONLY game','home','regularSeason');
  v:=public.stats_open_draft(t,g,'box_scores');
  item:=jsonb_build_object('version_id',v->>'id','expected_revision',v->'revision','result_id',gen_random_uuid(),'records',
    jsonb_build_array(jsonb_build_object('gameID',g,'playerID',p,'values','{"points":2,"assists":0}'::jsonb)),
    'covered_roster',jsonb_build_array(jsonb_build_object('id',p,'version',1)));
  first_save:=public.web_save_game_stats(t,g,jsonb_build_array(item))->0;
  perform pg_temp.sign_in(3);
  result:=public.web_results(t,p_game_id=>g)->'versions'->0;
  if result->>'id' is distinct from first_save->>'id' or result#>'{records,0,values}' is distinct from '{"points":2,"assists":0}'::jsonb then
    raise exception 'Player could not read exactly what the manager saved'; end if;
  begin perform public.web_save_game_stats(t,g,jsonb_build_array(item)); raise exception 'Player wrote stats'; exception when insufficient_privilege then null; end;
  perform pg_temp.sign_in(4);
  item:=item||jsonb_build_object('version_id',first_save->>'id','expected_revision',first_save->'revision','result_id',gen_random_uuid());
  item:=jsonb_set(item,'{records,0,values,points}','3');
  corrected:=public.web_save_game_stats(t,g,jsonb_build_array(item))->0;
  begin perform public.web_save_game_stats(t,g,jsonb_build_array(item)); raise exception 'Stale correction accepted'; exception when sqlstate 'PT409' then null; end;
  perform pg_temp.sign_in(3);
  if (public.web_results(t,p_game_id=>g)#>'{versions,0,records,0,values,points}') is distinct from '3'::jsonb or
    corrected->>'base_published_version_id' is distinct from first_save->>'id' or
    (select records#>'{0,values,points}' from public.stat_versions where id=(first_save->>'id')::uuid) is distinct from '2'::jsonb then
    raise exception 'Correction did not preserve history or team readback'; end if;
  perform pg_temp.sign_in(2);
  item:=item||jsonb_build_object('version_id',corrected->>'id','expected_revision',corrected->'revision','result_id',gen_random_uuid());
  item:=jsonb_set(item,'{records,0,values,threesMade}','5');
  begin perform public.web_save_game_stats(t,g,jsonb_build_array(item)); raise exception 'Invalid score published'; exception when invalid_parameter_value then null; end;
  if has_function_privilege('anon','public.web_save_game_stats(uuid,uuid,jsonb)','execute') then raise exception 'Anonymous writer'; end if;
end $$;
rollback;
