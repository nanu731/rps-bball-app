begin;
alter table public.games drop constraint games_game_type_check;
alter table public.games add constraint games_game_type_check
  check (game_type in ('regularSeason','playoff','scrimmage'));

-- Extend game creation and chart metadata without changing their existing checks.
do $$
declare
  target regprocedure;
  definition text;
  previous text := '(''regularSeason'',''playoff'')';
begin
  foreach target in array array[
    'public.stats_create_game(uuid,uuid,date,text,text,text)'::regprocedure,
    'team_private.web_document(uuid,uuid,text,jsonb,jsonb)'::regprocedure
  ] loop
    definition := pg_get_functiondef(target);
    if cardinality(string_to_array(definition,previous)) <> 2 then
      raise exception 'Unexpected game type validation in %', target;
    end if;
    execute replace(definition,previous,'(''regularSeason'',''playoff'',''scrimmage'')');
  end loop;
end $$;
commit;
