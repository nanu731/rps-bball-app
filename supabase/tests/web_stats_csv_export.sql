-- Synthetic SQL-role checks; Auth/JWT stand-ins, not hosted/browser evidence. Roll back every fixture.
begin;
insert into auth.users(id,email,email_confirmed_at)
select ('ac000000-0000-4000-8000-00000000000'||n)::uuid,'csv-'||n||'@example.invalid',now() from generate_series(1,5) n;
insert into auth.sessions(id,user_id)
select ('bc000000-0000-4000-8000-00000000000'||n)::uuid,('ac000000-0000-4000-8000-00000000000'||n)::uuid from generate_series(1,5) n;
insert into public.teams(id,name,owner_auth_uuid) values
('cc000000-0000-4000-8000-000000000011','TEST ONLY CSV','ac000000-0000-4000-8000-000000000001'),
('cc000000-0000-4000-8000-000000000012','TEST ONLY OTHER CSV','ac000000-0000-4000-8000-000000000005');
insert into public.team_memberships(team_id,user_id,status,web_role)
select 'cc000000-0000-4000-8000-000000000011',('ac000000-0000-4000-8000-00000000000'||n)::uuid,'active',r
from (values(2,'coach'),(3,'manager'),(4,'player')) roles(n,r);
create function pg_temp.sign_in(n int) returns void language plpgsql as $$
begin perform set_config('request.jwt.claims',jsonb_build_object('sub','ac000000-0000-4000-8000-00000000000'||n,
'session_id','bc000000-0000-4000-8000-00000000000'||n,'role','authenticated','exp',4102444800)::text,true); end $$;
create temporary table csv_fixture(key text,value uuid);
grant select,insert on csv_fixture to authenticated;
set local role authenticated;
do $$
declare t uuid:='cc000000-0000-4000-8000-000000000011';g uuid:=gen_random_uuid();g2 uuid:=gen_random_uuid();
 s uuid:=gen_random_uuid();p uuid;v jsonb;r jsonb;args jsonb;
begin
 perform pg_temp.sign_in(1);
 perform public.team_apply_staff_preset(t,'ac000000-0000-4000-8000-000000000002','coach',(public.team_access(t)->>'access_revision')::bigint);
 perform public.team_apply_staff_preset(t,'ac000000-0000-4000-8000-000000000003','manager',(public.team_access(t)->>'access_revision')::bigint);
 p:=public.team_save_roster(t,'TEST CSV player','1',(public.team_access(t)->>'access_revision')::bigint);
 perform public.stats_create_game(t,g,'2037-01-01','TEST CSV opponent','home','regularSeason');
 perform public.stats_create_game(t,g2,'2037-01-02','TEST CSV second','home','regularSeason');
 r:=public.web_results_batch(t,array[g2,g]);
 if jsonb_array_length(r->'games')<>2 or r->'games'->0 is distinct from public.web_results(t,null,g)->'games'->0
   or r->'games'->1 is distinct from public.web_results(t,null,g2)->'games'->0 then
   raise exception 'Batched game results changed'; end if;
 begin perform public.web_results_batch(t,array[g,g]); raise exception 'Duplicate accepted';
 exception when insufficient_privilege then null; end;
 begin perform public.web_results_batch(t,array[g,gen_random_uuid()]); raise exception 'Unknown game accepted';
 exception when insufficient_privilege then null; end;
 perform pg_temp.sign_in(5);
 begin perform public.web_results_batch(t,array[g,g2]); raise exception 'Other team accepted';
 exception when insufficient_privilege then null; end;
 perform pg_temp.sign_in(1);
 perform public.team_save_season(t,s,'TEST CSV season',(public.team_access(t)->>'access_revision')::bigint);
 perform public.team_assign_season_game(t,s,g,null,(public.team_access(t)->>'access_revision')::bigint);
 v:=public.stats_open_draft(t,g,'box_scores');
 v:=public.stats_save_draft(t,(v->>'id')::uuid,(v->>'revision')::bigint,
   jsonb_build_array(jsonb_build_object('gameID',g,'playerID',p,'values','{"points":0,"assists":null}'::jsonb)),
   jsonb_build_array(jsonb_build_object('id',p,'version',1)));
 v:=public.stats_complete(t,(v->>'id')::uuid,(v->>'revision')::bigint,true);
 v:=public.stats_publish(t,(v->>'id')::uuid,(v->>'revision')::bigint);
 insert into csv_fixture values('game',g),('season',s),('player',p);
 for n in 1..5 loop
  perform pg_temp.sign_in(n);
  if n<=2 then
   if public.web_stats_export_access(t)->>'allowed' <> 'true' then raise exception 'Owner/coach export hidden';end if;
   r:=public.web_stats_export(t,p_game_id=>g);
   if jsonb_array_length(r#>'{results,games}')<>1 or r#>>'{results,games,0,id}'<>g::text or
     r#>>'{results,versions,0,id}'<>v->>'id' or r#>'{results,versions,0,records,0,values,points}'<>'0'::jsonb or
     r#>'{results,versions,0,records,0,values,assists}'<>'null'::jsonb then raise exception 'Wrong game export';end if;
   r:=public.web_stats_export(t,p_season_id=>s);
   if jsonb_array_length(r#>'{results,games}')<>1 then raise exception 'Wrong season export';end if;
   r:=public.web_stats_export(t,p_player_id=>p);
   if r->>'player_id'<>p::text or jsonb_array_length(r#>'{results,games}')<>2 then raise exception 'Wrong player scope';end if;
   begin perform public.web_stats_export(t,p_game_id=>g,p_season_id=>s);raise exception 'Mixed scope accepted';exception when invalid_parameter_value then null;end;
   begin perform public.web_stats_export(t,p_player_id=>gen_random_uuid());raise exception 'Unknown player accepted';exception when insufficient_privilege then null;end;
   begin perform public.web_stats_export(t,p_game_id=>gen_random_uuid());raise exception 'Unknown game accepted';exception when insufficient_privilege then null;end;
   begin perform public.web_stats_export(t,p_season_id=>gen_random_uuid());raise exception 'Unknown season accepted';exception when insufficient_privilege then null;end;
   begin perform public.web_stats_export('cc000000-0000-4000-8000-000000000012');raise exception 'Cross-team export accepted';exception when insufficient_privilege then null;end;
  else
   if n<5 and public.web_stats_export_access(t)->>'allowed' <> 'false' then raise exception 'Manager/player export shown';end if;
   -- Manager has the same recording/publication preset as coach, but cannot export.
   begin perform public.web_stats_export(t);raise exception 'Unprivileged all-game export';exception when insufficient_privilege then null;end;
   begin perform public.web_stats_export(t,p_game_id=>g);raise exception 'Unprivileged game export';exception when insufficient_privilege then null;end;
   begin perform public.web_stats_export(t,p_season_id=>s);raise exception 'Unprivileged season export';exception when insufficient_privilege then null;end;
   begin perform public.web_stats_export(t,p_player_id=>p);raise exception 'Unprivileged player export';exception when insufficient_privilege then null;end;
  end if;
 end loop;
 if has_function_privilege('anon','public.web_stats_export(uuid,uuid,uuid,uuid)','execute') or
 has_function_privilege('anon','public.web_stats_export_access(uuid)','execute') or
 has_function_privilege('authenticated','team_private.can_export_web_stats(uuid,uuid)','execute') then raise exception 'Unexpected export grants';end if;
end $$;
reset role;
-- Role changes take effect on the next request despite existing manager/coach capability grants.
update public.team_memberships set web_role='manager' where user_id='ac000000-0000-4000-8000-000000000002';
set local role authenticated;
select pg_temp.sign_in(2);
do $$ begin
 if public.web_stats_export_access('cc000000-0000-4000-8000-000000000011')->>'allowed'<>'false' then raise exception 'Stale coach role';end if;
 begin perform public.web_stats_export('cc000000-0000-4000-8000-000000000011');raise exception 'Downgraded coach exported';exception when insufficient_privilege then null;end;
end $$;
reset role;
update public.team_memberships set web_role='coach',status='removed' where user_id='ac000000-0000-4000-8000-000000000002';
set local role authenticated;
do $$ begin
 begin perform public.web_stats_export('cc000000-0000-4000-8000-000000000011');raise exception 'Revoked coach exported';exception when insufficient_privilege then null;end;
end $$;
reset role;
delete from auth.sessions where user_id='ac000000-0000-4000-8000-000000000001';
set local role authenticated;
select pg_temp.sign_in(1);
do $$ begin
 begin perform public.web_stats_export('cc000000-0000-4000-8000-000000000011');raise exception 'Revoked owner session exported';exception when insufficient_privilege then null;end;
end $$;
rollback;
