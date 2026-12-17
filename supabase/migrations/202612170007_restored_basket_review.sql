-- Keep the existing late-play marker while an unresolved play is worth zero.
do $migration$
declare body text:=pg_get_functiondef('public.web_plus_minus(uuid,uuid,text,jsonb)'::regprocedure);
begin
 body:=replace(body,$a$if next_plays->(entry.key::int)<>'[0,0]'::jsonb then
         r.pending_attribution:=r.pending_attribution||jsonb_build_array(entry.key::int);
       end if;$a$,'r.pending_attribution:=r.pending_attribution||jsonb_build_array(entry.key::int);');
 body:=replace(body,'   select coalesce(jsonb_agg(v order by v::int),''[]'') into r.pending_attribution
     from jsonb_array_elements(r.pending_attribution) v where next_plays', $code$
   select r.delayed_zero || coalesce(jsonb_object_agg(key,true),'{}') into r.delayed_zero
     from jsonb_each(r.play_indexes)
     where r.pending_attribution @> jsonb_build_array(value) and next_plays->(value::int)='[0,0]'::jsonb;
   select coalesce(jsonb_agg(v order by v::int),'[]') into r.pending_attribution
     from jsonb_array_elements(r.pending_attribution) v where next_plays$code$);
 body:=replace(body,'r.moves:=r.moves-i::text;', $code$
     if r.plays->i='[0,0]'::jsonb then
       select r.delayed_zero || coalesce(jsonb_object_agg(key,true),'{}') into r.delayed_zero
         from jsonb_each(r.play_indexes) where value::int=i;
     end if;
     r.moves:=r.moves-i::text;$code$);
 body:=replace(body,'set flags=r.flags,moves=r.moves,pending_attribution=', 'set delayed_zero=r.delayed_zero,flags=r.flags,moves=r.moves,pending_attribution=');
 if position('where value::int=i;' in body)=0 or position('where r.pending_attribution @>' in body)=0 or position('set delayed_zero=r.delayed_zero,flags' in body)=0 then raise exception 'Unknown review contract'; end if;
 execute body;
end $migration$;
