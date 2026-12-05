-- The optional side belongs to the saved station. Existing observations keep their original keys.
begin;
create or replace function team_private.web_spot_valid_key(hoop text) returns boolean
language sql immutable set search_path=pg_catalog as $$
 select coalesce(hoop~'^Hoop [1-9][0-9]?( / Run ([2-9]|[1-9][0-9]{1,15})| / Drill [0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12} / (25|(12|25v2)( / Left)?))?$',false)
$$;

-- Preserve the existing validation, device, permission and replay checks on these RPCs.
do $migration$
declare
 patch record;
 body text;
begin
 for patch in select * from (values
  ('team_private.web_validate_spot_hoop(text,jsonb,jsonb,text[])',
   $from$single_spots boolean:=right(hoop,7)=' / 25v2';$from$,
   $to$single_spots boolean:=split_part(hoop,' / ',3)='25v2';$to$),
  ('team_private.web_validate_spot_hoop(text,jsonb,jsonb,text[])',
   $from$spot:=parts[3];$from$,
   $to$spot:=parts[3];
   -- Mirror the location for validation only. Store the actual court location from the note.
   if split_part(hoop,' / ',4)='Left' then
    spot:=case when starts_with(spot,'Left ') then 'Right '||substr(spot,6)
               when starts_with(spot,'Right ') then 'Left '||substr(spot,7)
               else spot end;
   end if;$to$),
  ('team_private.web_guard_spot_submission(uuid,uuid,jsonb)',
   $from$case when right(r.hoop,7)=' / 25v2' then '9' when right(r.hoop,5)=' / 25' then '8' else '5' end$from$,
   $to$case split_part(r.hoop,' / ',3) when '25v2' then '9' when '25' then '8' else '5' end$to$),
  ('public.web_save_spot_hoop(uuid,uuid,text,integer,jsonb,uuid)',
   $from$-- Planned station keys are bound$from$,
   $to$-- The existing team lock serializes both sides of a station, including first saves.
 if exists (
  select 1 from team_private.web_spot_hoop_recorders r
  where r.team_id=p_team_id and r.session_id=s.id
    and (r.hoop=p_hoop||' / Left' or p_hoop=r.hoop||' / Left')
 ) then raise exception 'This hoop has already started on the other side' using errcode='PT409'; end if;
 -- Planned station keys are bound$to$)
 ) changes(signature,marker,replacement) loop
  body:=pg_get_functiondef(patch.signature::regprocedure);
  if cardinality(string_to_array(body,patch.marker))<>2 then
   raise exception 'Unexpected shooting contract in %',patch.signature;
  end if;
  execute replace(body,patch.marker,patch.replacement);
 end loop;
end $migration$;
commit;
