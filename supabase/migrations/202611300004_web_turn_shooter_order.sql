-- A saved turn may carry the manager's chosen rotation order.
begin;
do $migration$
declare
 definition text := pg_get_functiondef('team_private.web_document(uuid,uuid,text,jsonb,jsonb)'::regprocedure);
 marker text := '''supersedes'',''withdrawn'',''correctedAt'']);';
begin
 if cardinality(string_to_array(definition,marker)) <> 2 then
   raise exception 'Unexpected observation validator';
 end if;
 execute replace(definition,marker,'''supersedes'',''withdrawn'',''correctedAt'',''shooterOrder'']);'||$guard$
 if p?'shooterOrder' then
   if p_kind <> 'practice' or p->'template'->>'id' is distinct from '92b0e320-f0e6-44c9-bd56-f9b5e27daa04'
      or jsonb_typeof(p->'shooterOrder') <> 'array' then
     raise exception 'Invalid shooting turn order' using errcode='22023';
   end if;
   if jsonb_array_length(p->'shooterOrder') not between 1 and 500
      or exists(select 1 from jsonb_array_elements_text(p->'shooterOrder') as ord(pid)
                group by pid having pid is null or not(pid=any(players)) or count(*)>1) then
     raise exception 'Invalid shooters in turn order' using errcode='22023';
   end if;
 end if;
 $guard$);
end $migration$;
commit;
