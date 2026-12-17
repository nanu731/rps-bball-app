begin;

-- Keep the nine-argument form for games without an initial plus/minus recorder.
create function public.web_create_assigned_game(p_team_id uuid,p_game_id uuid,p_date date,p_opponent text,p_home_away text,
  p_game_type text,p_player_ids uuid[],p_box_user_id uuid,p_chart_user_id uuid,p_plus_user_id uuid) returns jsonb
language plpgsql security definer set search_path=pg_catalog as $$
declare a uuid:=team_private.statistics_actor(p_team_id); g public.games;
  initial jsonb:=jsonb_build_object('box',p_box_user_id,'chart',p_chart_user_id,'plus_minus',p_plus_user_id); existed boolean;
begin
  if p_plus_user_id is null or not team_private.is_owner(p_team_id,a) then
    raise exception 'Owner required to assign at creation' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_game_id::text,0));
  select exists(select 1 from public.games where id=p_game_id) into existed;
  perform public.web_create_rostered_game(p_team_id,p_game_id,p_date,p_opponent,p_home_away,p_game_type,p_player_ids);
  if existed then
    select * into strict g from public.games where team_id=p_team_id and id=p_game_id;
    if g.initial_seats is distinct from initial then raise exception 'Game setup changed' using errcode='PT409'; end if;
  else
    if p_box_user_id is not null then perform public.web_assign_game_seat(p_team_id,p_game_id,'box',p_box_user_id,0); end if;
    if p_chart_user_id is not null then perform public.web_assign_game_seat(p_team_id,p_game_id,'chart',p_chart_user_id,0); end if;
    perform public.web_plus_minus(p_team_id,p_game_id,'assign',jsonb_build_object('user',p_plus_user_id,'revision',0));
    update public.games set initial_seats=initial where id=p_game_id returning * into g;
  end if;
  return to_jsonb(g);
end $$;
revoke all on function public.web_create_assigned_game(uuid,uuid,date,text,text,text,uuid[],uuid,uuid,uuid) from public,anon;
grant execute on function public.web_create_assigned_game(uuid,uuid,date,text,text,text,uuid[],uuid,uuid,uuid) to authenticated;

create or replace function public.web_team_work(p_team_id uuid) returns jsonb
language plpgsql security definer set search_path=pg_catalog as $$
declare
  actor uuid := team_private.member_actor(p_team_id);
  is_owner boolean := team_private.is_owner(p_team_id,actor);
  record_session boolean := team_private.has_capability(p_team_id,actor,'sessions.record');
  run_clock boolean := team_private.has_capability(p_team_id,actor,'sessions.clock');
  review_session boolean := team_private.has_capability(p_team_id,actor,'sessions.review');
  reopen_session boolean := team_private.has_capability(p_team_id,actor,'sessions.reopen');
  review_stats boolean := team_private.has_capability(p_team_id,actor,'stats.review');
  reopen_stats boolean := team_private.has_capability(p_team_id,actor,'datasets.reopen');
begin
  return (with work as (
    select seat.kind, g.id as target, g.opponent as title, g.date, 'assigned'::text as reason,
      null::text as hoop, coalesce(s.updated_at,g.created_at) as saved_at, s.id as session
    from public.games g
    cross join lateral (values ('box',g.box_user_id),('chart',g.chart_user_id)) seat(kind,holder)
    left join public.web_sessions s on seat.kind='chart' and s.team_id=g.team_id and s.game_id=g.id and s.box_shooting
    where g.team_id=p_team_id and g.game_roster is not null and g.date>=current_date and seat.holder=actor
      and team_private.game_seat_eligible(p_team_id,actor,seat.kind)
    union all
    select 'plus_minus',g.id,g.opponent,g.date,'assigned',null,g.created_at,null
    from public.games g join team_private.plus_minus pm on pm.game_id=g.id
    where g.team_id=p_team_id and g.game_roster is not null and g.date>=current_date
      and pm.recorder=actor and not pm.finished and team_private.game_seat_eligible(p_team_id,actor,'box')
    union all
    select 'chart',s.game_id,s.title,s.session_date,
      case when g.game_roster is null and record_session and s.recorder_user_id=actor then 'assigned' else 'clock' end,
      null,s.updated_at,s.id
    from public.web_sessions s join public.games g on g.team_id=s.team_id and g.id=s.game_id
    where s.team_id=p_team_id and s.kind='game' and s.status='draft' and s.session_date>=current_date and
      ((g.game_roster is null and record_session and s.recorder_user_id=actor) or
       (run_clock and s.clock_user_id=actor and (g.game_roster is null or g.chart_user_id is distinct from actor
        or not team_private.game_seat_eligible(p_team_id,actor,'chart'))))
    union all
    select 'practice',s.id,s.title,s.session_date,'assigned',h.hoop,s.updated_at,s.id
    from public.web_sessions s join team_private.web_spot_hoop_recorders h
      on h.team_id=s.team_id and h.session_id=s.id
    where s.team_id=p_team_id and s.status='draft' and s.session_date>=current_date and record_session
      and h.recorder_user_id=actor
    union all
    select case when s.kind='game' then 'chart' else 'practice' end,coalesce(s.game_id,s.id),s.title,s.session_date,
      case when s.edit_requested_by is not null and reopen_session and (is_owner or s.edit_requested_by<>actor)
        then 'correction' else 'review' end,null,s.updated_at,s.id
    from public.web_sessions s where s.team_id=p_team_id and
      ((s.status='submitted' and review_session) or
       (s.edit_requested_by is not null and reopen_session and (is_owner or s.edit_requested_by<>actor)))
    union all
    select 'review',g.id,g.opponent,g.date,'review',null,max(v.updated_at),null
    from public.stat_versions v join public.games g on g.team_id=v.team_id and g.id=v.game_id
    where v.team_id=p_team_id and v.status='submitted' and review_stats
    group by g.id,g.opponent,g.date
    union all
    select 'review',g.id,g.opponent,g.date,'correction',null,max(e.created_at),null
    from public.stat_edit_requests e join public.stat_versions v on v.team_id=e.team_id and v.id=e.source_version_id
    join public.games g on g.team_id=v.team_id and g.id=v.game_id
    where e.team_id=p_team_id and e.status='pending' and reopen_stats and (is_owner or e.requester_user_id<>actor)
    group by g.id,g.opponent,g.date
  )
  select coalesce(jsonb_agg(to_jsonb(w) order by (w.reason in ('assigned','clock')) desc,w.date,w.target,w.reason,w.hoop,w.session),'[]'::jsonb)
  from (select * from work order by (reason in ('assigned','clock')) desc,date,target,reason,hoop,session limit 25) w);
end $$;

notify pgrst,'reload schema';
commit;
