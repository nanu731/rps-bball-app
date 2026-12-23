begin;
-- Keep the existing projection, finished-game rules and response limit in one
-- implementation. Older clients retain the exact three-argument interface.
do $migration$
declare
  body text := (select prosrc from pg_proc where oid='public.web_results(uuid,uuid,uuid)'::regprocedure);
  start_scope text := 'if (p_season_id is null)=(p_game_id is null)';
  query_start text := 'with games as (';
  game_filter text := '(g.id=p_game_id or exists';
begin
  if cardinality(string_to_array(body,start_scope))<>2 or
     cardinality(string_to_array(body,query_start))<>2 or
     cardinality(string_to_array(body,game_filter))<>2 or
     position('team_private.member_actor(p_team_id)' in body)=0 or
     position('4194304' in body)=0 then
    raise exception 'Unrecognized web_results scope';
  end if;
  body := split_part(body,start_scope,1) || $guard$
    if p_game_ids is not null then
      if p_season_id is not null or p_game_id is not null or cardinality(p_game_ids) not between 1 and 30
         or (select count(*) from public.games where team_id=p_team_id and id=any(p_game_ids))<>cardinality(p_game_ids)
      then raise exception 'Results scope unavailable' using errcode='42501'; end if;
    else
  $guard$ || start_scope || split_part(split_part(body,start_scope,2),query_start,1) ||
  ' end if; ' || query_start || split_part(body,query_start,2);
  body := replace(body,game_filter,'(g.id=any(p_game_ids) or g.id=p_game_id or exists');
  execute format('create function team_private.scoped_results(p_team_id uuid,p_season_id uuid,p_game_id uuid,p_game_ids uuid[]) returns jsonb language plpgsql security definer set search_path=pg_catalog as %L',body);
end $migration$;
revoke all on function team_private.scoped_results(uuid,uuid,uuid,uuid[]) from public, anon, authenticated;
create or replace function public.web_results(p_team_id uuid,p_season_id uuid default null,p_game_id uuid default null)
returns jsonb language sql security definer set search_path=pg_catalog as $$
  select team_private.scoped_results(p_team_id,p_season_id,p_game_id,null)
$$;
create function public.web_results_batch(p_team_id uuid,p_game_ids uuid[])
returns jsonb language sql security definer set search_path=pg_catalog as $$
  select team_private.scoped_results(p_team_id,null,null,p_game_ids)
$$;
revoke all on function public.web_results_batch(uuid,uuid[]) from public,anon;
grant execute on function public.web_results_batch(uuid,uuid[]) to authenticated;
notify pgrst,'reload schema';
commit;
