-- A saved plan pins its protocol. Existing keys, observations and receipts keep their original meaning.
begin;

create or replace function team_private.web_spot_valid_key(hoop text) returns boolean
language sql immutable set search_path=pg_catalog as $$
 select coalesce(hoop~'^Hoop [1-9][0-9]?( / Run ([2-9]|[1-9][0-9]{1,15})| / Drill [0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12} / (12|25|25v2))?$',false)
$$;

create or replace function team_private.web_guard_spot_submission(t uuid,s uuid,d jsonb) returns void
language plpgsql set search_path=pg_catalog as $$
begin
 if exists (
  select 1 from team_private.web_spot_hoop_recorders r where r.team_id=t and r.session_id=s and not exists (
   select 1 from jsonb_array_elements(d#>'{session,observations}') records(o)
   where team_private.web_spot_kind(o)=2 and o->>'note'=r.hoop and o->'values'->>'count'=case when right(r.hoop,7)=' / 25v2' then '9' when right(r.hoop,5)=' / 25' then '8' else '5' end
    and not coalesce((o->>'withdrawn')::boolean,false)
    and not exists (select 1 from jsonb_array_elements(d#>'{session,observations}') later(x)
      where x->>'supersedes'=o->>'id')
  )
 ) then raise exception 'Finish every started shooting hoop before submitting' using errcode='PT409'; end if;
end $$;

-- Patch only protocol checks so device ownership, replay and end-practice checks stay intact.
do $migration$
declare
 body text;
 patch record;
begin
 body := pg_get_functiondef('team_private.web_validate_spot_hoop(text,jsonb,jsonb,text[])'::regprocedure);
 for patch in select * from (values
  ($from$long_drill boolean:=right(hoop,5)=' / 25'$from$, $to$single_spots boolean:=right(hoop,7)=' / 25v2'; long_drill boolean:=right(hoop,5)=' / 25' or single_spots$to$),
  ($from$case when long_drill and kind=2 then 2$from$, $to$case when single_spots and kind=2 then 3 when long_drill and kind=2 then 2$to$),
  ($from$case when long_drill and kind=2 then 'Rotations$from$, $to$case when single_spots and kind=2 then 'Rotations 1 to 8; 9 means the group finished.' when long_drill and kind=2 then 'Rotations$to$),
  ($from$case when long_drill then '^[1-8]$'$from$, $to$case when single_spots then '^[1-9]$' when long_drill then '^[1-8]$'$to$),
  ($from$(long_drill and ($from$, $to$(single_spots and spot = case rotation
         when '4' then 'Left corner three' when '5' then 'Left wing three'
         when '6' then 'Top of key three' when '7' then 'Right wing three'
         when '8' then 'Right corner three' end) or
       (long_drill and not single_spots and ($to$)
 ) changes(marker, replacement) loop
  if cardinality(string_to_array(body,patch.marker)) <> 2 then
   raise exception 'Unexpected shooting protocol definition: %', patch.marker;
  end if;
  body := replace(body,patch.marker,patch.replacement);
 end loop;
 execute body;
 body := pg_get_functiondef('public.web_save_spot_hoop(uuid,uuid,text,integer,jsonb,uuid)'::regprocedure);
 for patch in select * from (values
  ($from$when '25' then p->'template'->>'id' is not distinct from '92b0e320-f0e6-44c9-bd56-f9b5e27daa07'$from$, $to$when '25' then p->'template'->>'id' is not distinct from '92b0e320-f0e6-44c9-bd56-f9b5e27daa07'
      and p->'template'->>'version' is not distinct from '1'
    when '25v2' then p->'template'->>'id' is not distinct from '92b0e320-f0e6-44c9-bd56-f9b5e27daa07'
      and p->'template'->>'version' is not distinct from '2'$to$)
 ) changes(marker, replacement) loop
  if cardinality(string_to_array(body,patch.marker)) <> 2 then
   raise exception 'Unexpected shooting protocol definition: %', patch.marker;
  end if;
  body := replace(body,patch.marker,patch.replacement);
 end loop;
 execute body;
end $migration$;
commit;
