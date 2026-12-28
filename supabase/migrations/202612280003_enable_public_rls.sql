-- Keep the managed trigger where present. Never replace an existing trigger.
do $install$
begin
  if not exists (select 1 from pg_event_trigger where evtname='ensure_rls') then
    create function team_private.enable_public_rls() returns event_trigger
    language plpgsql set search_path=pg_catalog as $fn$
    declare cmd record;
    begin
      for cmd in select * from pg_event_trigger_ddl_commands()
        where schema_name='public' and object_type in ('table','partitioned table')
      loop
        execute format('alter table %s enable row level security',cmd.objid::regclass);
      end loop;
    end $fn$;
    revoke all on function team_private.enable_public_rls() from public,anon,authenticated,service_role;
    create event trigger ensure_rls on ddl_command_end
      when tag in ('CREATE TABLE','CREATE TABLE AS','SELECT INTO')
      execute function team_private.enable_public_rls();
  end if;
end $install$;
do $check$
begin
  begin
    create table public.teamstats_rls_probe_20261228 (id int);
    if not (select relrowsecurity from pg_class where oid='public.teamstats_rls_probe_20261228'::regclass) then
      raise exception 'Row security was not enabled';
    end if;
    raise exception using errcode='Z0001',message='Roll back only the temporary probe';
  exception when sqlstate 'Z0001' then null;
  end;
end $check$;
