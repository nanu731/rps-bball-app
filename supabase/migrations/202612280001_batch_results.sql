CREATE OR REPLACE FUNCTION team_private.scoped_results(p_team_id uuid, p_season_id uuid, p_game_id uuid, p_game_ids uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
declare a uuid:=team_private.member_actor(p_team_id);result jsonb;
begin
    if p_game_ids is not null then
      if p_season_id is not null or p_game_id is not null or cardinality(p_game_ids) not between 1 and 30
         or (select count(*) from public.games where team_id=p_team_id and id=any(p_game_ids))<>cardinality(p_game_ids)
      then raise exception 'Results scope unavailable' using errcode='42501'; end if;
    else
  if (p_season_id is null)=(p_game_id is null) then raise exception 'Choose one season or game' using errcode='22023';end if;
 if p_season_id is not null and not exists(select 1 from public.web_seasons where team_id=p_team_id and id=p_season_id) or p_game_id is not null and not exists(select 1 from public.games where team_id=p_team_id and id=p_game_id) then raise exception 'Results scope unavailable' using errcode='42501';end if;
  end if; with games as (
  select g.id,g.team_id,g.date,g.opponent,g.home_away,g.game_type,g.game_roster,team_private.web_game_report_data(g) as finish_report from public.games g where g.team_id=p_team_id and
  (g.id=any(p_game_ids) or g.id=p_game_id or exists(select 1 from public.web_season_games sg where sg.team_id=p_team_id and sg.game_id=g.id and sg.season_id=p_season_id))
 ), versions as (
  select v.id,v.game_id,v.dataset_type,v.records,v.covered_roster,v.opponent_box from public.stat_datasets d join public.stat_versions v on v.id=d.published_version_id and v.dataset_id=d.id and v.game_id=d.game_id and v.team_id=d.team_id join games g on g.id=d.game_id where d.team_id=p_team_id and v.status='published' and (d.dataset_type<>'box_scores' or not coalesce((g.finish_report->>'started')::boolean,false) or v.id=(g.finish_report#>>'{box,version_id}')::uuid)
 ), charts as (
  select s.id,s.game_id,s.title,s.accepted_snapshot_id as snapshot_id,x.document->'session'->'players' as players,s.box_shooting,
   (select coalesce(jsonb_agg(last_change->'after' order by event_id),'[]') from (
    select distinct on (change->>'eventID') change as last_change,change->>'eventID' as event_id from jsonb_array_elements(x.document->'session'->'changes') with ordinality as entry(change,n) order by change->>'eventID',n desc
   ) latest where last_change->'after'<>'null'::jsonb) as events
  from public.web_sessions s join public.web_session_snapshots x on x.id=s.accepted_snapshot_id and x.team_id=s.team_id and x.session_id=s.id join games g on g.id=s.game_id where s.team_id=p_team_id and s.kind='game' and (not coalesce((g.finish_report->>'started')::boolean,false) or s.accepted_snapshot_id=(g.finish_report#>>'{chart,snapshot_id}')::uuid)
 )
 select jsonb_build_object('games',coalesce((select jsonb_agg(to_jsonb(g) order by g.date,g.id) from games g),'[]'),
 'versions',coalesce((select jsonb_agg(to_jsonb(v) order by v.game_id,v.dataset_type) from versions v),'[]'),
 'charts',coalesce((select jsonb_agg(to_jsonb(c) order by c.game_id,c.id) from charts c),'[]')) into result;
 if octet_length(result::text)>4194304 then raise exception 'Results exceed the display limit; choose an individual game' using errcode='22023';end if;
 return result;
end $function$;
revoke all on function team_private.scoped_results(uuid,uuid,uuid,uuid[]) from public,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION public.web_results_batch(p_team_id uuid, p_game_ids uuid[])
 RETURNS jsonb
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
  select team_private.scoped_results(p_team_id,null,null,p_game_ids)
$function$;
revoke all on function public.web_results_batch(uuid,uuid[]) from public,anon,service_role;
grant execute on function public.web_results_batch(uuid,uuid[]) to authenticated;
CREATE OR REPLACE FUNCTION public.web_results(p_team_id uuid, p_season_id uuid DEFAULT NULL::uuid, p_game_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
  select team_private.scoped_results(p_team_id,p_season_id,p_game_id,null)
$function$;
