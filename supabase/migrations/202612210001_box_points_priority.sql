create or replace function team_private.web_game_report_data(g public.games) returns jsonb
language plpgsql stable set search_path=pg_catalog as $$
declare
 sources jsonb; f team_private.web_game_finishes; box jsonb; chart jsonb;
 choices jsonb:='{}'; zero_decisions jsonb:='{}'; roster jsonb:=g.game_roster; started boolean;
begin
 if g.game_roster is null then return null; end if;
 select exists(select 1 from team_private.web_game_finishes where team_id=g.team_id and game_id=g.id) into started;
 if started then
   sources:=team_private.web_game_sources(g);
   select * into f from team_private.web_game_finishes where team_id=g.team_id and game_id=g.id
     and role='chart' and chart_snapshot_id=(sources#>>'{chart,snapshot_id}')::uuid order by confirmation_id desc limit 1;
   if found then
     chart:=sources->'chart'||jsonb_build_object('actor_id',f.actor_id,'actor_name',f.actor_name,'confirmed_at',f.confirmed_at);
     roster:=f.game_roster;
   end if;
   select * into f from team_private.web_game_finishes where team_id=g.team_id and game_id=g.id
     and role='box' and box_version_id=(sources#>>'{box,version_id}')::uuid order by confirmation_id desc limit 1;
   -- The latest signoff covers this roster only while every zero-event player has an explicit decision.
   if found and f.game_roster=g.game_roster and
     f.participation ?& team_private.web_zero_players(g.game_roster,sources->'box',chart) then
     box:=sources->'box'||jsonb_build_object('actor_id',f.actor_id,'actor_name',f.actor_name,'confirmed_at',f.confirmed_at);
     roster:=f.game_roster;
     zero_decisions:=f.participation;
     choices:=zero_decisions;
   end if;
 end if;
 choices:=choices||coalesce((select jsonb_object_agg(player,'played'::text)
   from unnest(team_private.web_recorded_players(box,chart)) player),'{}');
 return jsonb_build_object('started',started,'status',case when box is not null and chart is not null then 'final'
   when box is not null or chart is not null then 'partial' else 'open' end,
   'points_priority',case when g.date >= date '2026-12-19' then 'box' else 'chart' end,
   'game_roster',roster,'box',box,'chart',chart,'zero_decisions',zero_decisions,'participation',choices);
end $$;
