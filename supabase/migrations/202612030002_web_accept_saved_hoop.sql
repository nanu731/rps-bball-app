-- An ended report may use the shared count without releasing the recorder's device.
begin;
alter table team_private.web_spot_hoop_recorders
 add column accepted_report_epoch uuid,
 add column accepted_report_count integer check (accepted_report_count >= 0);

create or replace function team_private.web_practice_finish_info(s public.web_sessions, doc jsonb)
returns jsonb language sql stable set search_path=pg_catalog as $$
 with counts as (
  select team_private.web_spot_hoop(o) as hoop, count(*) as n
  from jsonb_array_elements(doc#>'{session,observations}') o group by 1
 )
 select jsonb_build_object('ended_at',s.practice_ended_at,'revision',s.revision,
   'pending_hoops',coalesce(jsonb_agg(r.hoop order by r.hoop) filter(where not r.confirmed),'[]'),
   'confirmed_hoops',coalesce(jsonb_agg(r.hoop order by r.hoop) filter(where r.confirmed),'[]'),
   'legacy_hoops',coalesce(jsonb_agg(r.hoop order by r.hoop)
      filter(where r.recording_device is null and r.recorder_user_id=team_private.actor() and not r.confirmed),'[]'),
   'hoop_versions',coalesce(jsonb_object_agg(r.hoop,r.station_version)
      filter(where r.recorder_user_id=team_private.actor()),'{}'),
   'acknowledged_hoops',coalesce(jsonb_agg(r.hoop order by r.hoop)
      filter(where not r.confirmed and r.station_version=r.accepted_report_epoch and counts.n=r.accepted_report_count),'[]'),
   'acknowledgeable_hoops',coalesce(jsonb_object_agg(r.hoop,jsonb_build_object('count',counts.n,'version',r.station_version))
      filter(where s.practice_ended_at is not null and s.accepted_snapshot_id=s.current_snapshot_id
        and not r.confirmed and (r.station_version is distinct from r.accepted_report_epoch or counts.n is distinct from r.accepted_report_count)
        and team_private.web_permission(s.team_id,'spot_hoop_shared')
        and (r.recorder_user_id=team_private.actor() or exists(select 1 from public.teams t where t.id=s.team_id and t.owner_auth_uuid=team_private.actor()))),'{}')
 )
 from team_private.web_spot_hoop_recorders r join counts on counts.hoop=r.hoop
 where r.team_id=s.team_id and r.session_id=s.id
$$;

create function public.web_acknowledge_practice_hoop(p_team_id uuid,p_session_id uuid,p_hoop text,
 p_expected_count integer,p_expected_version uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare ar bigint; actor uuid; owner_id uuid; s public.web_sessions; station team_private.web_spot_hoop_recorders;
 doc jsonb; saved_count integer;
begin
 select access_revision,owner_auth_uuid into ar,owner_id from public.teams where id=p_team_id for update;
 actor:=team_private.command_actor(p_team_id,ar);
 if not team_private.web_permission(p_team_id,'spot_hoop_shared') then
   raise exception 'Practice recording access required' using errcode='42501'; end if;
 select * into s from public.web_sessions where team_id=p_team_id and id=p_session_id and kind='practice' for update;
 if not found then raise exception 'Practice unavailable' using errcode='42501'; end if;
 select * into station from team_private.web_spot_hoop_recorders where team_id=p_team_id and session_id=s.id and hoop=p_hoop for update;
 if not found or (actor is distinct from owner_id and actor is distinct from station.recorder_user_id) then
   raise exception 'Only the assigned recorder or team owner can use saved totals' using errcode='42501'; end if;
 if s.practice_ended_at is null or s.accepted_snapshot_id is null or s.current_snapshot_id is distinct from s.accepted_snapshot_id then
   raise exception 'End practice and share current entries before using saved totals' using errcode='PT409'; end if;
 select document into strict doc from public.web_session_snapshots where id=s.accepted_snapshot_id;
 select count(*) into saved_count from jsonb_array_elements(doc#>'{session,observations}') o where team_private.web_spot_hoop(o)=p_hoop;
 if station.confirmed or station.station_version is distinct from p_expected_version or saved_count=0 or saved_count is distinct from p_expected_count then
   raise exception 'Refresh the report before accepting the saved entries' using errcode='PT409'; end if;
 if station.accepted_report_epoch is distinct from station.station_version or station.accepted_report_count is distinct from saved_count then
   update team_private.web_spot_hoop_recorders set accepted_report_epoch=station.station_version, accepted_report_count=saved_count
    where team_id=p_team_id and session_id=s.id and hoop=p_hoop;
   perform team_private.audit(p_team_id,actor,'web_session.accept_saved_hoop',s.id);
 end if;
 return team_private.web_practice_finish_info(s,doc);
end $$;
revoke all on function public.web_acknowledge_practice_hoop(uuid,uuid,text,integer,uuid) from public,anon,authenticated;
grant execute on function public.web_acknowledge_practice_hoop(uuid,uuid,text,integer,uuid) to authenticated;
notify pgrst,'reload schema';
commit;
