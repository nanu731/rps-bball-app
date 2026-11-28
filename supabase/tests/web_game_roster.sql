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
  t uuid:='cd000000-0000-4000-8000-000000000001'; g uuid:=gen_random_uuid(); p uuid; bench uuid; result jsonb; again jsonb;
begin
  perform pg_temp.sign_in(1);
  perform public.team_apply_staff_preset(t,'ad000000-0000-4000-8000-000000000002','manager',(public.team_access(t)->>'access_revision')::bigint);
  p:=public.team_save_roster(p_team_id=>t,p_display_name=>'TEST ONLY A',p_jersey_number=>'7',p_expected_access_revision=>(public.team_access(t)->>'access_revision')::bigint);
  bench:=public.team_save_roster(p_team_id=>t,p_display_name=>'TEST ONLY B',p_jersey_number=>'9',p_expected_access_revision=>(public.team_access(t)->>'access_revision')::bigint);
  perform pg_temp.sign_in(2);
  begin perform public.web_create_rostered_game(t,g,current_date,'TEST ONLY opponent','home','regularSeason','{}'); raise exception 'Accepted empty roster'; exception when invalid_parameter_value then null; end;
  begin perform public.web_create_rostered_game(t,g,current_date,'TEST ONLY opponent','home','regularSeason',array[p,gen_random_uuid()]); raise exception 'Accepted outside player'; exception when invalid_parameter_value then null; end;
  result:=public.web_create_rostered_game(t,g,current_date,'TEST ONLY opponent','home','regularSeason',array[p]);
  again:=public.web_create_rostered_game(t,g,current_date,'TEST ONLY opponent','home','regularSeason',array[p]);
  if result<>again or jsonb_array_length(result->'game_roster')<>2 or
    not (result->'game_roster' @> jsonb_build_array(jsonb_build_object('id',p,'available',true),jsonb_build_object('id',bench,'available',false))) then
    raise exception 'Wrong game-day snapshot'; end if;
  begin perform public.web_create_rostered_game(t,g,current_date,'TEST ONLY opponent','home','regularSeason',array[bench]); raise exception 'Retried with different squad'; exception when sqlstate 'PT409' then null; end;
  perform pg_temp.sign_in(3);
  if public.web_results(t,p_game_id=>g)#>'{games,0,game_roster}' is distinct from result->'game_roster' then raise exception 'Wrong game readback'; end if;
  begin perform public.web_create_rostered_game(t,gen_random_uuid(),current_date,'TEST ONLY opponent','home','regularSeason',array[p]); raise exception 'Player created game'; exception when insufficient_privilege then null; end;
  begin perform public.web_add_game_player(t,g,bench); raise exception 'Player changed availability'; exception when insufficient_privilege then null; end;
  perform pg_temp.sign_in(2);
  result:=public.web_add_game_player(t,g,bench);
  if not result->'game_roster' @> jsonb_build_array(jsonb_build_object('id',bench,'available',true,'selectedAtCreation',false)) or result is distinct from public.web_add_game_player(t,g,bench) then
    raise exception 'Substitution did not retain roster history or retry safely'; end if;
end $$;
rollback;
