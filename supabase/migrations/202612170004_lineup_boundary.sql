alter table team_private.plus_minus add column lineup_changed_at timestamptz;

-- Stamp the lineup while holding the game lock. An observation is stamped
-- at statement start, before reading the revision, never at response time.
do $migration$
declare
  body text:=pg_get_functiondef('public.web_plus_minus(uuid,uuid,text,jsonb)'::regprocedure);
begin
  body:=replace(body,$a$return jsonb_build_object('revision',coalesce((select revision$a$,
    $a$return jsonb_build_object('serverMs',floor(extract(epoch from statement_timestamp())*1000),'revision',coalesce((select revision$a$);
  body:=replace(body,$a$lineup_revision=case when r.runs$a$,
    $a$lineup_changed_at=case when r.runs<>p_input->'runs' then clock_timestamp() else lineup_changed_at end,
     lineup_revision=case when r.runs$a$);
  body:=replace(body,$a$coalesce((p_input->>'observed')::bigint,0)<r.lineup_revision$a$,
    $a$(coalesce((p_input->>'observed')::bigint,0)<r.lineup_revision and
       not coalesce(r.lineup_changed_at is not null and
         (p_input->>'earliestMs')::bigint between
           ceil(extract(epoch from r.lineup_changed_at)*1000)+75 and floor(extract(epoch from statement_timestamp())*1000),false))$a$);
  if position('serverMs' in body)=0 or position('lineup_changed_at=case' in body)=0 or position('earliestMs' in body)=0 then
    raise exception 'Unexpected plus/minus function definition';
  end if;
  execute body;
end $migration$;
